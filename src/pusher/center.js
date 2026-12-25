// 中央の巨大クルーンの抽選（SJP チャレンジ）。小クルーンの「JP」の穴か、宵祭りの灯籠 10 個で挑戦できる。
// 玉の動きは小クルーンと同じ計算（croon.js）を、大きい皿（CENTER_DISH）で行う。結果は先に決めず、玉の動きで決まる。
// 皿は面ぜんたいが画面で、8 つの穴の中身は挑戦ごとに並べ直す（_deal）。数字は odds.js の CENTER。
//   sjp  … SJP。たまっている枚数（this.sjp）を、大滝（falls.js）で払う。払うと、はじめの枚数に戻る
//   coin … 中くらいの当たり、miss … はずれ（少しだけ払い、SJP の枚数が増える）
// 知らせ（game.events）：
//   centerStart { from: 'croon' | 'yoi', holes: [{ kind, coins }], sjp, duration }   … はじまり（duration 秒後に玉が入る）
//   centerThrow { color }                                                           … 玉が皿へ入った
//   centerResult { hole, kind, coins, sjp, duration }                               … 入った穴（sjp = このあとの SJP の枚数）
//   centerEnd { kind, coins }                                                       … おわり（ここから払い出しが始まる）
// 玉が当たった・落ちた出来事は events に { type: 'center', phase: 'hit' | 'drop', … }（中身は croon.js と同じ）
import { Croon, CENTER_DISH } from './croon.js';

export class CenterFlow {
  constructor(sim) {
    this.sim = sim;
    this.croon = new Croon(sim.rnd, CENTER_DISH, 'center');
    this.state = 'idle'; // idle → intro → roll → show → idle
    this.t = 0;
    this.sjp = sim.odds.CENTER.SJP.start; // いまの SJP の枚数
    this.holes = this._deal();
    this.force = []; // 確認用：入った穴の結果（kind）を、順に決めておく
    this.count = { draws: 0, kinds: {}, coins: 0, sjps: 0, sjpCoins: 0, best: 0, timeMax: 0 };
  }

  get busy() { return this.state !== 'idle'; }
  _say(e) { this.sim.game.events.push(e); }
  _go(state, t) { this.state = state; this.t = t; }

  // 穴の中身を並べる：SJP の穴は 1〜3 個（なるべく離す）、中くらいの当たり、残りは、はずれ
  _deal() {
    const O = this.sim.odds.CENTER, rnd = this.sim.rnd, n = CENTER_DISH.HOLES;
    let u = rnd(), jps = 1;
    for (const j of O.JPS) { jps = j.n; if ((u -= j.p) < 0) break; }
    const holes = Array.from({ length: n }, () => null), at = Math.floor(rnd() * n);
    for (let i = 0; i < jps; i++) holes[(at + Math.round((i * n) / jps)) % n] = { kind: 'sjp', coins: 0 };
    const rest = holes.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
    for (const coins of O.PRIZES) holes[rest.splice(Math.floor(rnd() * rest.length), 1)[0]] = { kind: 'coin', coins };
    for (const i of rest) holes[i] = { kind: 'miss', coins: O.MISS };
    return holes;
  }

  step(events, dt) {
    const g = this.sim.game, O = this.sim.odds.CENTER, n0 = events.length;
    this.croon.step(dt, events);
    if (!g) return;
    if (this.state === 'idle') {
      // ほかの抽選と、前の大滝が終わってから始める
      if (g.centerQueue.length === 0 || g.state !== 'idle' || this.sim.croon.busy || this.sim.falls.busy) return;
      const from = g.centerQueue.shift();
      this.holes = this._deal(); this.count.draws++;
      this._say({ type: 'centerStart', from, holes: this.holes, sjp: this.sjp, duration: O.TIME.intro });
      this._go('intro', O.TIME.intro);
      return;
    }
    if (this.t > 0) this.t -= dt;
    if (this.state === 'intro' && this.t <= 0) {
      this.color = Math.floor(this.sim.rnd() * 4);
      this.croon.launch(this.color, O.ENTRY, 1);
      this._say({ type: 'centerThrow', color: this.color });
      this._go('roll', 0);
      return;
    }
    if (this.state === 'roll') {
      this.count.timeMax = Math.max(this.count.timeMax, this.croon.t);
      for (let i = n0; i < events.length; i++) if (events[i].type === 'center' && events[i].phase === 'drop') this._result(events[i].hole);
      return;
    }
    if (this.state === 'show' && this.t <= 0) {
      const { kind, coins } = this.last;
      g.stats.paid += coins;
      if (coins >= O.FALLS_MIN) this.sim.falls.add(coins); else g._pay(coins, 1);
      this._say({ type: 'centerEnd', kind, coins });
      this._go('idle', 0);
    }
  }

  _result(hole) {
    const O = this.sim.odds.CENTER, S = O.SJP, f = this.force.shift(), h = (f && this.holes.find((p) => p.kind === f)) || this.holes[hole];
    const coins = h.kind === 'sjp' ? this.sjp : h.coins, c = this.count;
    if (h.kind === 'sjp') { this.sjp = S.start; c.sjps++; c.sjpCoins += coins; c.best = Math.max(c.best, coins); }
    else this.sjp = Math.min(S.max, this.sjp + S.step);
    c.kinds[h.kind] = (c.kinds[h.kind] || 0) + 1; c.coins += coins;
    this.last = { kind: h.kind, coins };
    const duration = O.TIME.show[h.kind];
    this._say({ type: 'centerResult', hole: f ? this.holes.indexOf(h) : hole, kind: h.kind, coins, sjp: this.sjp, duration });
    this._go('show', duration);
  }
}
