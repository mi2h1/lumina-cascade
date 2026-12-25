// 小クルーンの抽選の進行：オーブが筒に 5 個そろうと、いちばん上の玉が皿へ飛び込み、入った穴で次が決まる。
// 結果は玉の動き（croon.js）で決まる。穴の中身は odds.js の CROON にある。
//   base  … ふだんの抽選。メダル、宝船、塔（タワーの抽選へ）、中央（JP チャレンジへ）
//   tower … 塔を建てる抽選（tall は大塔。上限が高く、足す枚数も多い）。入った穴の枚数だけ塔が伸び、「納め」に入るまで続く。塔が上限に届いたら、一度押し出して、次の塔へ続ける
// 知らせ（game.events）：{ type: 'croonStart', table, holes } / { type: 'croonResult', table, hole, kind, coins } / { type: 'croonEnd', total }
import { Croon } from './croon.js';

export class CroonFlow {
  constructor(sim) {
    this.sim = sim;
    this.croon = new Croon(sim.rnd);
    this.state = 'idle'; // idle → wait（玉が筒から皿へ向かう）→ roll → show（入った穴を見せる）→（塔なら grow →）wait … → idle
    this.table = 'base';
    this.t = 0;
    this.total = 0; // この回の合計枚数
    this.carry = 0; // 上限で入りきらず、次の塔へ回す枚数
    this.ending = false;
    this.closing = 0; // 終わったあと、液晶が合計を見せて、スロットの絵へ戻るまでの残り秒数
    this.force = []; // 確認用：入った穴の結果（kind）を、順に決めておく
    this.count = { draws: 0, sessions: 0, coins: 0, kinds: {} };
  }

  get busy() { return this.state !== 'idle'; }
  // 液晶を使っているか（宵祭りの回転は、これが終わるまで待つ）
  get onScreen() { return this.busy || this.closing > 0; }
  // まだ盤面に出ていない枚数（塔の中身と、次の塔へ回すぶん）
  get owed() { return this.sim.tower.n + this.sim.tower.stood + this.carry; }

  _say(e) { this.sim.game.events.push(e); }
  _go(state, t = 0) { this.state = state; this.t = t; }

  _throw(first) {
    const O = this.sim.odds.CROON;
    this.color = first ? this.color : Math.floor(this.sim.rnd() * 4);
    this._say({ type: 'croonStart', table: this.table, holes: O[this.table], color: this.color, first });
    this._go('wait', first ? O.TIME.first : O.TIME.next);
  }

  step(events, dt) {
    const g = this.sim.game, O = this.sim.odds.CROON, tower = this.sim.tower;
    const n0 = events.length;
    this.croon.step(dt, events);
    if (this.closing > 0) this.closing -= dt;
    if (this.state === 'idle') {
      if (!g || g.croonQueue.length === 0 || g.centerBusy || g.centerQueue.length > 0 || (g.yoi.active && g.state !== 'idle')) return; // 宵祭りのあいだは、回転の切れ目まで待つ
      this.color = g.croonQueue.shift(); this.table = 'base'; this.total = 0; this.ending = false; this.count.sessions++;
      this._throw(true);
      return;
    }
    if (this.t > 0) this.t -= dt;
    if (this.state === 'wait' && this.t <= 0) { this.croon.launch(this.color, O.ENTRY, 1); this._go('roll'); return; }
    if (this.state === 'roll') {
      for (let i = n0; i < events.length; i++) if (events[i].type === 'croon' && events[i].phase === 'drop') this._result(events[i].hole);
      return;
    }
    if (this.state === 'show' && this.t <= 0) { this._next(); return; }
    // 塔が伸びきる（または、押し出して往復に戻る）のを待つ
    if (this.state === 'grow') {
      if (tower.state === 'idle') { if (this.ending && this.carry === 0) { this._end(); return; } tower.begin(this.table === 'tall'); }
      if (tower.state !== 'build') return;
      if (this.carry > 0 && tower.room > 0) { this.carry -= tower.add(this.carry); return; }
      if (!tower.ready) return;
      if (tower.room === 0 || this.ending) { if (this.carry === 0 && !this.ending) this._throw(false); tower.finish(); return; }
      this._throw(false);
    }
  }

  _result(hole) {
    const O = this.sim.odds.CROON, f = this.force.shift(), r = (f && O[this.table].find((p) => p.kind === f)) || O[this.table][hole];
    this.last = r; this.count.draws++;
    const k = this.table + ':' + r.kind; this.count.kinds[k] = (this.count.kinds[k] || 0) + 1;
    this.total += r.coins; this.count.coins += r.coins;
    this._say({ type: 'croonResult', table: this.table, hole, kind: r.kind, coins: r.coins, total: this.total });
    this._go('show', O.TIME.show);
  }

  _next() {
    const g = this.sim.game, r = this.last;
    if (this.table !== 'base') {
      this.carry += r.coins;
      if (r.kind === 'end') this.ending = true;
      this._go('grow'); return;
    }
    if (r.kind === 'tower') {
      const O = this.sim.odds.CROON, tall = this.forceTall || this.sim.rnd() < O.TALL_P;
      this.forceTall = false;
      this.table = tall ? 'tall' : 'tower'; this.carry = tall ? O.TALL_START : r.coins; this.total = this.carry;
      if (tall) this._say({ type: 'croonTall', coins: this.carry });
      this._go('grow'); return;
    }
    if (r.kind === 'jp') g.centerQueue.push('croon'); // 中央クルーンへ
    else { g.stats.paid += r.coins; g._pay(r.coins, 1); }
    this._end();
  }

  _end() { this._say({ type: 'croonEnd', table: this.table, total: this.total }); this.closing = this.sim.odds.CROON.TIME.total + this.sim.odds.CROON.TIME.close; this._go('idle'); }
}
