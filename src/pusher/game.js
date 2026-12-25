// 遊びの進行：スロット（保留・回転・リーチ・当たり）、払い出しの順番待ち、オーブの筒。
// 画面には触れない。物理の時間で進めるので、ブラウザ（worker.js）でも、払い出し率を測る Node の道具でも同じに動く。
import { ODDS, STRIPS, SYMBOLS } from './odds.js';
import { Yoi } from './yoi.js';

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
    this.state = 'idle'; // idle → spin → (celebrate | rest) → idle。宵祭りでは、yoiIntro・yoiJudge・yoiEnd も挟まる
    this.yoi = new Yoi(this);
    this.croonBusy = false; // 小クルーンの抽選が液晶に出ているか（終わりの合計の表示も含む。sim.js が毎回入れる）。宵祭りは、そのあいだ待つ
    this.t = 0; // いまの状態に入ってからの秒数
    this.spin = null;
    this.tube = 0; // 筒の中のオーブの数
    this.tubeBusy = 0; // 筒が光っている残り秒数
    this.payoutQueue = 0; // これからフィールドへ出すメダルの枚数
    this.orbQueue = 0; // これからフィールドへ出すオーブの数
    this.croonQueue = []; // 小クルーンの順番待ち（飛び込む玉の色）
    this.tubeColors = []; // 筒の中の玉の色（先に入った玉ほど上にある）
    this.centerQueue = []; // 中央クルーンの順番待ち（'croon' = 小クルーンから、'yoi' = 灯籠から）
    this.centerBusy = false; // 中央クルーンの抽選中か（sim.js が毎回入れる）。そのあいだは、リールを回さない
    this.shipQueue = []; // 船団が運ぶ払い出しの順番待ち（{ coins, wait: 船が着いてよい時刻までの残り秒数 }）。運ぶのは fleet.js
    this.events = []; // 画面と音への知らせ
    this.stats = { spins: 0, overflow: 0, wins: [0, 0, 0, 0], paid: 0, orbsOut: 0, tubeFulls: 0, reaches: 0 };
  }

  // メダルがチェッカーを通った
  onChecker(gate = 0) {
    this.yoi.onChecker(gate);
    if (this.hold >= this.odds.HOLD_MAX) { this.stats.overflow++; this.events.push({ type: 'checker', gate, hold: this.hold, full: true }); return; }
    this.hold++;
    this.events.push({ type: 'checker', gate, hold: this.hold, full: false });
  }

  // オーブを手前の縁から落とした（横の落ち口に落ちたときは呼ばない）
  onOrbWon(color = 0) {
    this.tube++; this.tubeColors.push(color);
    this.events.push({ type: 'tube', count: Math.min(this.tube, this.odds.TUBE_SIZE), color });
    if (this.tube >= this.odds.TUBE_SIZE && this.tubeBusy <= 0) this._tubeFull();
  }

  // 筒がいっぱい：いちばん上の玉を小クルーンの順番待ちに入れる（進めるのは croonflow.js）
  _tubeFull() {
    this.tube -= this.odds.TUBE_SIZE;
    this.tubeBusy = this.odds.TIME.tubeFull;
    this.croonQueue.push(this.tubeColors.splice(0, this.odds.TUBE_SIZE)[0]); // あふれるのは、いちばん上（最初に入った玉）
    this.stats.tubeFulls++;
    this.events.push({ type: 'tubeFull', duration: this.tubeBusy });
  }

  // 当たりの払い出し。大きい払い出しは船団に載せ（液晶の上から落とす）、小さいものは左右の射出口から 1 枚ずつ出す（ejectors.js）
  _pay(coins, tier = 0) {
    const S = this.odds.SHIP;
    if (!S || coins < S.MIN_PAY) { this.payoutQueue += coins; return; }
    const load = Math.min(coins, S.BOAT_CAP * S.BOATS_MAX);
    this.shipQueue.push({ coins: load, wait: S.lead[tier] || 0 });
    this.payoutQueue += coins - load;
  }

  // 船団の順番待ちに入っている枚数
  get shipWaiting() { let n = 0; for (const q of this.shipQueue) n += q.coins; return n; }

  // 抽選：どの図柄で止まるかを決める
  _draw() {
    const yoi = this.yoi.active, o = yoi ? this.odds.YOI : this.odds, rnd = this.rnd;
    let u = rnd();
    for (const w of o.WINS) {
      if (u < w.p) {
        const s = SYMBOLS.indexOf(w.symbol);
        return { win: w, tier: w.tier, pay: w.pay, orb: rnd() < w.orb, reach: !yoi || w.tier >= 2, stops: [0, 1, 2].map((r) => findStop(r, s, rnd)) };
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
    for (const q of this.shipQueue) if (q.wait > 0) q.wait -= dt;
    if (this.tubeBusy > 0) {
      this.tubeBusy -= dt;
      if (this.tubeBusy <= 0) {
        this.events.push({ type: 'tube', count: Math.min(this.tube, this.odds.TUBE_SIZE), reset: true });
        if (this.tube >= this.odds.TUBE_SIZE) this._tubeFull();
      }
    }
    this.t += dt;
    if (this.state === 'idle') {
      if (this.centerBusy || this.centerQueue.length > 0) return; // 中央クルーンの抽選が終わるまで待つ
      const Y = this.yoi, blocked = this.croonBusy || this.croonQueue.length > 0;
      if (Y.pending || Y.active) {
        if (blocked) return; // 小クルーンの抽選が終わるまで待つ（液晶を取り合わないように）
        if (Y.pending) { Y.start(); this._go('yoiIntro'); return; }
        if (Y.left <= 0) { Y.judge(); this._go('yoiJudge'); return; }
        Y.left--; Y.stats.spins++;
        const d = this._draw(), [a, b, c] = this.odds.YOI.TIME.stops;
        this._spin(d, [a, d.reach ? c + T.reach[d.tier] : b, c], this.odds.YOI.TIME.rest);
        return;
      }
      if (this.hold <= 0) return;
      this.hold--;
      const d = this._draw();
      // 保留がたまっているときは、外れの回転を早送りする（リーチと当たりは、ふつうの速さで見せる）
      const f = this.hold >= 1 && !d.reach ? T.fast : 1;
      const t3 = d.reach ? T.stop2 + T.reach[d.tier] : T.stop3 * f;
      this.stats.spins++;
      if (d.reach) this.stats.reaches++;
      this._spin(d, [T.stop1 * f, t3, T.stop2 * f], T.rest * f);
      return;
    }
    if (this.state === 'yoiIntro') { if (this.t >= this.odds.YOI.TIME.intro) this._go('idle'); return; }
    if (this.state === 'yoiJudge') { const next = this.yoi.judging(this.t); if (next) this._go(next); return; }
    if (this.state === 'yoiEnd') { if (this.t >= this.odds.YOI.TIME.end) { this.yoi.end(); this._go('idle'); this.events.push({ type: 'idle', hold: this.hold }); } return; }
    if (this.state === 'spin') {
      const s = this.spin;
      if (s.mark === 0 && this.t >= s.times[0]) { s.mark = 1; this.events.push({ type: 'stop', reel: 0 }); }
      if (s.mark === 1 && this.t >= s.times[2]) { s.mark = 2; this.events.push({ type: 'stop', reel: 2 }); if (s.reach) this.events.push({ type: 'reach', tier: s.tier }); }
      if (s.mark === 2 && this.t >= s.times[1]) {
        s.mark = 3;
        this.events.push({ type: 'stop', reel: 1 });
        if (!s.yoi) this.yoi.onBaseSpin(s.win);
        if (s.win) {
          if (!s.yoi) this.stats.wins[s.tier]++;
          this.stats.paid += s.pay;
          this._pay(s.pay, s.tier);
          if (s.orb) { this.orbQueue++; this.stats.orbsOut++; }
          this.events.push({ type: 'win', tier: s.tier, pay: s.pay, orb: s.orb, symbol: s.win.symbol, yoi: s.yoi, lantern: !!s.win.lantern });
          if (s.yoi) this.yoi.onWin(s.win);
          this.state = 'celebrate'; this.t = 0;
        } else {
          this.events.push({ type: 'lose', reach: s.reach });
          this.state = 'rest'; this.t = 0;
        }
      }
      return;
    }
    const wait = this.state !== 'celebrate' ? this.spin.rest : this.spin.yoi && this.spin.tier === 1 ? this.odds.YOI.TIME.win : T.celebrate[this.spin.tier];
    if (this.t >= wait) { this.state = 'idle'; this.t = 0; this.events.push({ type: 'idle', hold: this.hold }); }
  }

  _go(state) { this.state = state; this.t = 0; }
  // 回しはじめる（times = 左・中・右が止まる時刻）
  _spin(d, times, rest) {
    const yoi = this.yoi.active;
    this.spin = { ...d, times, mark: 0, rest, yoi };
    this._go('spin');
    this.events.push({ type: 'spin', stops: d.stops, times, reach: d.reach, tier: d.tier, hold: this.hold, yoi });
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}
