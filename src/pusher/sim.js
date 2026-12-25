// 物理と遊びの進行をひとまとめにしたもの。ブラウザの worker と、Node の道具（焼き込み・払い出し率の測定）が同じものを使う。
import { PusherPhysics, SUBSTEP } from './physics.js';
import { Game } from './game.js';
import { ODDS } from './odds.js';
import { L, orbRailPath } from './layout.js';
import { Fleet } from './fleet.js';
import { Lanes } from './lanes.js';
import { Tower } from './tower.js';
import { CroonFlow } from './croonflow.js';
import { Ejectors } from './ejectors.js';
import { CenterFlow } from './center.js';
import { Falls } from './falls.js';

// 供給の筒に、はじめに入っている玉の色（下から上）。画面側も同じものから始める
export const SUPPLY_START = Array.from({ length: L.SUPPLY_N }, (_, k) => (k * 3 + 1) % 4);

export class PusherSim {
  constructor(RAPIER, { rnd = Math.random, odds = ODDS, game = true } = {}) {
    this.rnd = rnd;
    this.odds = odds;
    this.ph = new PusherPhysics(RAPIER);
    this.game = game ? new Game(rnd, odds) : null;
    this.fleet = new Fleet(this); // 宝船の船団（大きい払い出しを運ぶ）
    this.lanes = new Lanes(this); // メダルの投入レーン（左右 2 本）
    this.tower = new Tower(this); // メダルタワー
    this.croon = new CroonFlow(this); // 小クルーンの抽選
    this.falls = new Falls(this); // 大滝（SJP などの払い出しを、波で落とす）
    this.center = new CenterFlow(this); // 中央の巨大クルーンの抽選
    this.ejectors = new Ejectors(this); // メダルの射出口（左右の壁。小さい払い出しを 1 枚ずつ飛ばす）
    this.orbT = 0;
    this.lift = 0; // 筒の玉を押し上げている残り秒数
    this.supply = SUPPLY_START.slice(); // 筒の中の玉の色（下から上）
    this.nextOrb = 0;
    this.count = { inserted: 0, won: 0, lost: 0, orbWon: 0, orbLost: 0, checker: 0, payoutOut: 0 };
  }

  // まだフィールドへ出していない払い出しの枚数（射出口の順番待ち、船団の順番待ち、荷舟に積んであるぶん）
  get owed() { const g = this.game; return g ? g.payoutQueue + g.shipWaiting + this.fleet.carrying + this.croon.owed + this.falls.left : 0; }

  randomQuat() {
    // 少し傾いた、向きばらばらの姿勢
    const rnd = this.rnd;
    const a = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.7 + (rnd() < 0.5 ? Math.PI : 0);
    const c = Math.cos(tilt / 2), s = Math.sin(tilt / 2);
    const t = { x: Math.cos(a) * s, y: 0, z: Math.sin(a) * s, w: c };
    const ya = rnd() * Math.PI * 2, yc = Math.cos(ya / 2), ys = Math.sin(ya / 2);
    return { x: t.x * yc - t.z * ys, y: t.w * ys, z: t.z * yc + t.x * ys, w: t.w * yc };
  }

  // 奥の壁の前からメダルを 1 枚入れる（確認用。払い出しは射出口（ejectors.js）から、投入は投入レーン（lanes.js）から出る）
  _feed(x) {
    const rnd = this.rnd;
    const cx = Math.max(-L.WALL_X + 2.2, Math.min(L.WALL_X - 2.2, x));
    return this.ph.addCoin(cx, L.SLOT_Y, L.SLOT_Z, this.randomQuat(),
      { x: (rnd() - 0.5) * 7, y: 2, z: 30 + rnd() * 9 },
      { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 6 });
  }

  // 供給の筒の口から、レールへオーブを放す。口の前がまだふさがっているときは出さずに null を返す
  insertBall(color) {
    const s = (this.railStart ||= orbRailPath().pts[0]);
    for (const { body } of this.ph.balls) {
      const p = body.translation();
      if (Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < L.BALL_R * 2 + 0.5) return null;
    }
    // 出る勢いを少しだけばらつかせる（毎回同じ所に落ちないように）
    return this.ph.addBall(s.x, s.y + 0.01, s.z, color, { x: 0, y: -4, z: 9 + this.rnd() * 14 }, true);
  }

  // 投入レーン：side（-1 左 / +1 右）のレーンを、奥の壁の x へ向ける
  laneAim(side, x) { this.lanes.aim(side, x); }
  // 投入レーンへ 1 枚入れる（溝を転がり、先端から盤面へ出る）。settle = 向ききってから蹴り出す
  laneInsert(side, settle = false) { this.lanes.insert(side, settle); this.count.inserted++; }

  // 1 刻み進める。events には物理の出来事（落下など）が積まれる
  step(events) {
    const ph = this.ph, g = this.game, n0 = events.length;
    ph.step(events);
    for (let i = n0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'coin') { if (ev.win) this.count.won++; else this.count.lost++; }
      else if (ev.type === 'ball') {
        if (ev.win) { this.count.orbWon++; if (g) g.onOrbWon(ev.color); } else this.count.orbLost++;
      } else if (ev.type === 'checker') { this.count.checker++; if (g) g.onChecker(ev.gate); }
    }
    this.lanes.step(events, SUBSTEP);
    this.tower.step(events, SUBSTEP);
    this.croon.step(events, SUBSTEP);
    this.center.step(events, SUBSTEP);
    if (!g) return;
    g.centerBusy = this.center.busy; g.fallsBusy = this.falls.busy;
    g.croonBusy = this.croon.onScreen;
    g.step(SUBSTEP);
    // 払い出し：左右の射出口から、間をあけて 1 枚ずつ、交互に飛ばす
    this.ejectors.step(events, SUBSTEP);
    // 大きい払い出しは、船団が運んで落とす
    this.fleet.step(events, SUBSTEP);
    this.falls.step(events, SUBSTEP);
    // オーブ：筒の下から新しい玉を押し込み、いちばん上の玉が口まで上がったら、レールへ放す
    if (this.lift > 0) {
      this.lift -= SUBSTEP;
      if (this.lift <= 0) {
        const color = this.supply[this.supply.length - 1];
        if (this.insertBall(color)) { this.supply.pop(); this.supply.unshift(this.nextOrb); this.orbT = 0.5; events.push({ type: 'orbIn', color }); }
        else this.lift = 0.05; // 前の玉がまだ口の前にいる：上がったまま待つ
      }
    } else if (g.orbQueue > 0 && this.tower.state === 'idle') { // 塔が建っているあいだは、玉が塔に当たるので出さない
      this.orbT -= SUBSTEP;
      if (this.orbT <= 0) {
        g.orbQueue--;
        if (ph.balls.length < this.odds.ORBS_ON_FIELD_MAX) {
          this.nextOrb = Math.floor(this.rnd() * 4);
          this.lift = L.SUPPLY_LIFT;
          events.push({ type: 'orbLift', color: this.nextOrb });
        } else { this.orbT = 0.9; g.payoutQueue += this.odds.ORB_FALLBACK_PAY; g.stats.paid += this.odds.ORB_FALLBACK_PAY; }
      }
    }
  }
}
