// 遊びの進行：スロット（保留・回転・リーチ・当たり）、払い出しの順番待ち、オーブの筒。
// 画面には触れない。物理の時間で進めるので、ブラウザ（worker.js）でも、払い出し率を測る Node の道具でも同じに動く。
import { ODDS, STRIPS, SYMBOLS } from './odds.js';
import { resolveTubeFull } from './tube-reward.js';

const findStop = (reel, sym, rnd) => {
  const list = [];
  STRIPS[reel].forEach((s, i) => { if (s === sym) list.push(i); });
  return list[Math.floor(rnd() * list.length)];
};

export class Game {
  constructor(rnd = Math.random, odds = ODDS) {
    this.rnd = rnd;
    this.odds = odds;
    this.hold = 0; // 保留の数
    this.state = 'idle'; // idle → spin → (celebrate | rest) → idle
    this.t = 0; // いまの状態に入ってからの秒数
    this.spin = null;
    this.tube = 0; // 筒の中のオーブの数
    this.tubeBusy = 0; // 筒が光っている残り秒数
    this.payoutQueue = 0; // これからフィールドへ出すメダルの枚数
    this.orbQueue = 0; // これからフィールドへ出すオーブの数
    this.delayed = []; // 少し待ってから払い出すぶん（{ t, coins }）
    this.events = []; // 画面と音への知らせ
    this.stats = { spins: 0, overflow: 0, wins: [0, 0, 0, 0], paid: 0, paidTube: 0, orbsOut: 0, tubeFulls: 0, reaches: 0 };
  }

  // メダルがチェッカーを通った
  onChecker(gate = 0) {
    if (this.hold >= this.odds.HOLD_MAX) { this.stats.overflow++; this.events.push({ type: 'checker', gate, hold: this.hold, full: true }); return; }
    this.hold++;
    this.events.push({ type: 'checker', gate, hold: this.hold, full: false });
  }

  // オーブを手前の縁から落とした（横の落ち口に落ちたときは呼ばない）
  onOrbWon(color = 0) {
    this.tube++;
    this.events.push({ type: 'tube', count: Math.min(this.tube, this.odds.TUBE_SIZE), color });
    if (this.tube >= this.odds.TUBE_SIZE && this.tubeBusy <= 0) this._tubeFull();
  }

  _tubeFull() {
    const r = resolveTubeFull(this.odds, this.rnd);
    this.tube -= this.odds.TUBE_SIZE;
    this.tubeBusy = r.duration;
    // 落としたオーブが筒に入って光りはじめるころに、払い出しを始める
    this.delayed.push({ t: this.odds.TIME.tubeDelay, coins: r.coins });
    this.stats.paidTube += r.coins; this.stats.tubeFulls++;
    this.events.push({ type: 'tubeFull', coins: r.coins, duration: r.duration });
  }

  // 抽選：どの図柄で止まるかを決める
  _draw() {
    const o = this.odds, rnd = this.rnd;
    let u = rnd();
    for (const w of o.WINS) {
      if (u < w.p) {
        const s = SYMBOLS.indexOf(w.symbol);
        return { win: w, tier: w.tier, pay: w.pay, orb: rnd() < w.orb, reach: true, stops: [0, 1, 2].map((r) => findStop(r, s, rnd)) };
      }
      u -= w.p;
    }
    const n = SYMBOLS.length;
    if (rnd() < o.REACH_MISS) {
      // 左右がそろい、中は「ひとつ隣」で止まる（惜しい外れ）
      const s = Math.floor(rnd() * n);
      const c = findStop(1, s, rnd), len = STRIPS[1].length;
      return { win: null, tier: 0, pay: 0, orb: false, reach: true, stops: [findStop(0, s, rnd), (c + (rnd() < 0.5 ? 1 : len - 1)) % len, findStop(2, s, rnd)] };
    }
    // ふつうの外れ：左右が違う図柄
    const a = Math.floor(rnd() * STRIPS[0].length);
    let b;
    do { b = Math.floor(rnd() * STRIPS[2].length); } while (STRIPS[2][b] === STRIPS[0][a]);
    return { win: null, tier: 0, pay: 0, orb: false, reach: false, stops: [a, Math.floor(rnd() * STRIPS[1].length), b] };
  }

  step(dt) {
    const T = this.odds.TIME;
    for (let i = this.delayed.length - 1; i >= 0; i--) { const d = this.delayed[i]; d.t -= dt; if (d.t <= 0) { this.payoutQueue += d.coins; this.delayed.splice(i, 1); } }
    if (this.tubeBusy > 0) {
      this.tubeBusy -= dt;
      if (this.tubeBusy <= 0) {
        this.events.push({ type: 'tube', count: Math.min(this.tube, this.odds.TUBE_SIZE), reset: true });
        if (this.tube >= this.odds.TUBE_SIZE) this._tubeFull();
      }
    }
    this.t += dt;
    if (this.state === 'idle') {
      if (this.hold <= 0) return;
      this.hold--;
      const d = this._draw();
      // 保留がたまっているときは、外れの回転を早送りする（リーチと当たりは、ふつうの速さで見せる）
      const f = this.hold >= 1 && !d.reach ? T.fast : 1;
      const t3 = d.reach ? T.stop2 + T.reach[d.tier] : T.stop3 * f;
      this.spin = { ...d, times: [T.stop1 * f, t3, T.stop2 * f], mark: 0, rest: T.rest * f };
      this.state = 'spin'; this.t = 0;
      this.stats.spins++;
      if (d.reach) this.stats.reaches++;
      this.events.push({ type: 'spin', stops: d.stops, times: this.spin.times, reach: d.reach, tier: d.tier, hold: this.hold });
      return;
    }
    if (this.state === 'spin') {
      const s = this.spin;
      if (s.mark === 0 && this.t >= s.times[0]) { s.mark = 1; this.events.push({ type: 'stop', reel: 0 }); }
      if (s.mark === 1 && this.t >= s.times[2]) { s.mark = 2; this.events.push({ type: 'stop', reel: 2 }); if (s.reach) this.events.push({ type: 'reach', tier: s.tier }); }
      if (s.mark === 2 && this.t >= s.times[1]) {
        s.mark = 3;
        this.events.push({ type: 'stop', reel: 1 });
        if (s.win) {
          this.stats.wins[s.tier]++;
          this.stats.paid += s.pay;
          this.payoutQueue += s.pay;
          if (s.orb) { this.orbQueue++; this.stats.orbsOut++; }
          this.events.push({ type: 'win', tier: s.tier, pay: s.pay, orb: s.orb, symbol: s.win.symbol });
          this.state = 'celebrate'; this.t = 0;
        } else {
          this.events.push({ type: 'lose', reach: s.reach });
          this.state = 'rest'; this.t = 0;
        }
      }
      return;
    }
    const wait = this.state === 'celebrate' ? T.celebrate[this.spin.tier] : this.spin.rest;
    if (this.t >= wait) { this.state = 'idle'; this.t = 0; this.events.push({ type: 'idle', hold: this.hold }); }
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}
