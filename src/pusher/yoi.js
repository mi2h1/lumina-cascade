// 宵祭り（スロットの AT）の進み具合。入ると、メダルを入れなくてもリールが自動で回り、小さい当たりがよく出る。
//   入り方 … 7 がそろう（必ず）、提灯がそろう（ときどき）、天井（宵祭りに入らないまま決まった回数まわす）
//   1 夜（1 セット）は決まった回転数。使いきると、続くかどうかを決める。7 がそろった夜は、必ず続く
//   上乗せ … 宵祭りのあいだにチェッカーを通すと、ときどき回転数が増える
//   灯籠 … 提灯がそろうたびに 1 つ灯り、10 個で中央クルーン（center.js）へ挑戦できる
// 数字は odds.js の YOI。回転そのものは game.js が進める。
// 知らせ（game.events）：
//   yoiStart { from: 'seven' | 'lantern' | 'ceiling', spins, duration } … はじまりの演出
//   yoiAdd { spins, left, gate } … 上乗せ
//   yoiLantern { count, max } … 灯籠が 1 つ灯った（同じ瞬間に win も来る。pay は 0）
//   yoiCenter {} … 灯籠がそろった（このあと centerStart が来る）
//   yoiJudge { set, duration, reveal } → reveal 秒後に yoiResult { keep, sure, set } … 続くかどうか
//   yoiEnd { total, sets, duration } … おわりの演出
export class Yoi {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.pending = null; // 入ることが決まった（はじまるのを待っている）。中身は入り方
    this.since = 0; // 前の宵祭りから回した数（天井まで数える）
    this.set = 0; this.left = 0; this.total = 0; this.lanterns = 0;
    this.sure = false; // この夜は、続くことが決まっている
    this.force = null; // 確認用：次の「続くか」の結果を決めておく
    this.stats = { count: 0, from: {}, sets: 0, spins: 0, paid: 0, adds: 0, added: 0, centers: 0, best: 0 };
  }

  get O() { return this.g.odds.YOI; }
  // 画面へ毎回送る、いまの様子
  get view() { return { active: this.active, set: this.set, left: this.left, total: this.total, lanterns: this.lanterns, toCeiling: this.O.CEILING - this.since, sure: this.sure }; }
  _say(e) { this.g.events.push(e); }

  // ふだんの回転が 1 回終わるごとに呼ぶ。win = 当たりの行（外れは null）
  onBaseSpin(win) {
    const O = this.O, p = win ? O.ENTRY[win.symbol] || 0 : 0;
    this.since++;
    if (this.pending) return;
    if (p > 0 && (p >= 1 || this.g.rnd() < p)) this.pending = win.symbol;
    else if (this.since >= O.CEILING) this.pending = 'ceiling';
  }

  start() {
    const O = this.O, from = this.pending;
    this.pending = null; this.active = true; this.since = 0;
    this.set = 1; this.left = O.SPINS; this.total = 0; this.lanterns = 0; this.sure = false;
    this.stats.count++; this.stats.sets++; this.stats.from[from] = (this.stats.from[from] || 0) + 1;
    this._say({ type: 'yoiStart', from, spins: this.left, duration: O.TIME.intro });
  }

  // 当たりの行が決まったとき（枚数は game.js が払う）
  onWin(win) {
    const O = this.O;
    this.total += win.pay; this.stats.paid += win.pay;
    if (win.symbol === 'seven') this.sure = true;
    if (!win.lantern) return;
    this.lanterns++;
    this._say({ type: 'yoiLantern', count: this.lanterns, max: O.LANTERNS });
    if (this.lanterns < O.LANTERNS) return;
    this.lanterns = 0; this.stats.centers++;
    this.g.centerQueue.push('yoi');
    this._say({ type: 'yoiCenter' });
  }

  // チェッカーを通った：上乗せの抽選（大滝のメダルは数が多すぎるので、そのあいだは上乗せしない）
  onChecker(gate) {
    const O = this.O, rnd = this.g.rnd;
    if (!this.active || this.g.fallsBusy || this.g.state === 'yoiJudge' || this.g.state === 'yoiEnd' || rnd() >= O.ADD_P) return;
    let u = rnd(), n = O.ADD[0].spins;
    for (const a of O.ADD) { n = a.spins; if ((u -= a.p) < 0) break; }
    this.left += n; this.stats.adds++; this.stats.added += n;
    this._say({ type: 'yoiAdd', spins: n, left: this.left, gate });
  }

  judge() {
    const T = this.O.TIME;
    this.keep = this.force ?? (this.sure || this.g.rnd() < this.O.KEEP); this.force = null; this.told = false;
    this._say({ type: 'yoiJudge', set: this.set, duration: T.judge, reveal: T.reveal });
  }
  // 続くかを見せているあいだ（t = 始まってからの秒数）。返すもの：次の状態（まだなら null）
  judging(t) {
    const T = this.O.TIME;
    if (!this.told && t >= T.reveal) { this.told = true; this._say({ type: 'yoiResult', keep: this.keep, sure: this.sure, set: this.set + (this.keep ? 1 : 0) }); }
    if (t < T.judge) return null;
    if (this.keep) { this.set++; this.left = this.O.SPINS; this.sure = false; this.stats.sets++; return 'idle'; }
    this.stats.best = Math.max(this.stats.best, this.total);
    this._say({ type: 'yoiEnd', total: this.total, sets: this.set, duration: T.end });
    return 'yoiEnd';
  }
  end() { this.active = false; }
}
