// 物理と遊びの進行をひとまとめにしたもの。ブラウザの worker と、Node の道具（焼き込み・払い出し率の測定）が同じものを使う。
import { PusherPhysics, SUBSTEP, MAX_COINS } from './physics.js';
import { Game } from './game.js';
import { ODDS } from './odds.js';
import { L } from './layout.js';

export class PusherSim {
  constructor(RAPIER, { rnd = Math.random, odds = ODDS, game = true } = {}) {
    this.rnd = rnd;
    this.odds = odds;
    this.ph = new PusherPhysics(RAPIER);
    this.game = game ? new Game(rnd, odds) : null;
    this.payoutT = 0;
    this.orbT = 0;
    this.count = { inserted: 0, won: 0, lost: 0, orbWon: 0, orbLost: 0, checker: 0, payoutOut: 0 };
  }

  randomQuat() {
    // 少し傾いた、向きばらばらの姿勢
    const rnd = this.rnd;
    const a = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.7 + (rnd() < 0.5 ? Math.PI : 0);
    const c = Math.cos(tilt / 2), s = Math.sin(tilt / 2);
    const t = { x: Math.cos(a) * s, y: 0, z: Math.sin(a) * s, w: c };
    const ya = rnd() * Math.PI * 2, yc = Math.cos(ya / 2), ys = Math.sin(ya / 2);
    return { x: t.x * yc - t.z * ys, y: t.w * ys, z: t.z * yc + t.x * ys, w: t.w * yc };
  }

  // 投入口からメダルを 1 枚入れる（払い出しのメダルも同じ口から出る）
  _feed(x) {
    const rnd = this.rnd;
    const cx = Math.max(-L.WALL_X + 2.2, Math.min(L.WALL_X - 2.2, x));
    return this.ph.addCoin(cx, L.SLOT_Y, L.SLOT_Z, this.randomQuat(),
      { x: (rnd() - 0.5) * 7, y: 2, z: 30 + rnd() * 9 },
      { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 6 });
  }

  insertCoin(x) {
    const c = this._feed(x);
    if (c) this.count.inserted++;
    return c;
  }

  insertBall(x, color) {
    const cx = Math.max(-L.WALL_X + 3, Math.min(L.WALL_X - 3, x));
    return this.ph.addBall(cx, L.SLOT_Y + 6, L.SLOT_Z + 2.2, color, { x: (this.rnd() - 0.5) * 4, y: 0, z: 14 });
  }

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
    if (!g) return;
    g.step(SUBSTEP);
    // 払い出し：投入口から、間をあけて 1 枚ずつ
    if (g.payoutQueue > 0) {
      this.payoutT -= SUBSTEP;
      if (this.payoutT <= 0 && ph.coins.length < MAX_COINS - 20) {
        const x = (this.rnd() - 0.5) * 2 * (L.WALL_X - 3);
        if (this._feed(x)) { g.payoutQueue--; this.count.payoutOut++; events.push({ type: 'payout', x }); }
        this.payoutT = this.odds.TIME.payoutEvery;
      }
    }
    if (g.orbQueue > 0) {
      this.orbT -= SUBSTEP;
      if (this.orbT <= 0) {
        g.orbQueue--;
        this.orbT = 0.8;
        if (ph.balls.length < this.odds.ORBS_ON_FIELD_MAX) {
          const color = Math.floor(this.rnd() * 4), x = (this.rnd() - 0.5) * 24;
          this.insertBall(x, color);
          events.push({ type: 'orbIn', x, color });
        } else { g.payoutQueue += this.odds.ORB_FALLBACK_PAY; g.stats.paid += this.odds.ORB_FALLBACK_PAY; }
      }
    }
  }
}
