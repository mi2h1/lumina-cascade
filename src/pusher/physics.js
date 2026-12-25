// メダルの物理（Rapier）。ブラウザと、初期状態を焼く Node の道具の両方から使う。
import { L, trayFrontZ } from './layout.js';

export const MAX_COINS = 900;
export const MAX_BALLS = 8;
const TRAY_HY = (L.TRAY_TOP + 2) / 2; // 押し板の当たり判定の半分の高さ
const TRAY_CY = L.TRAY_TOP - TRAY_HY;
// 調整用：tools/jitter.mjs から値を差し替えて比べられる（ふだんは空で、下の既定値が使われる）
const OPT = globalThis.__physOpt || {};
const G = 981; // 重力（cm/s²）
export const SUBSTEP = 1 / 120; // 物理の刻み（メダルが薄いので細かく刻む）

export class PusherPhysics {
  constructor(RAPIER) {
    this.R = RAPIER;
    const w = (this.world = new RAPIER.World({ x: 0, y: -G, z: 0 }));
    w.timestep = SUBSTEP;
    w.numSolverIterations = OPT.iter ?? 4;
    if (OPT.pgs) w.numInternalPgsIterations = OPT.pgs;
    // 接触の硬さ。柔らかい（60 以下）と、押されたメダルどうしがめり込んで前へ流れなくなる（測って確かめた）。
    // 硬くすると重なったメダルが細かく揺れやすいので、そちらは _calm で抑える
    w.integrationParameters.contact_natural_frequency = OPT.freq ?? 120;
    this.time = 0;
    this.coins = []; // { body, pv: 前の刻みの速度, id }
    this.balls = []; // { body, color }
    this.impacts = []; // 音のための衝突の記録
    this.trackImpacts = false;
    this._buildStatic();
    this._buildTray();
  }

  _fixedBox(cx, cy, cz, hx, hy, hz, friction = 0.25, restitution = 0.15) {
    const R = this.R;
    const d = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setFriction(friction).setRestitution(restitution);
    return this.world.createCollider(d);
  }

  _buildStatic() {
    const W = L.WALL_X;
    // 下段テーブル（奥の広い部分と、手前の細い部分）
    const zb = L.TABLE_BACK_Z;
    this._fixedBox(0, -6, (zb + L.NOTCH_Z) / 2, W, 6, (L.NOTCH_Z - zb) / 2, 0.22);
    this._fixedBox(0, -6, (L.NOTCH_Z + L.FRONT_Z) / 2, L.NOTCH_X, 6, (L.FRONT_Z - L.NOTCH_Z) / 2, 0.22);
    // 側壁
    const zc = (zb + L.GLASS_Z) / 2, zh = (L.GLASS_Z - zb) / 2;
    this._fixedBox(-W - 1, 14, zc, 1, 30, zh, 0.15);
    this._fixedBox(W + 1, 14, zc, 1, 30, zh, 0.15);
    // 手前のガラス
    this._fixedBox(0, 14, L.GLASS_Z + 1, W + 2, 30, 1, 0.1);
    // 奥の壁（押し板の上面すれすれから上）
    // 押し板とは重なってよい（固定物と押し板は互いに当たらない）ので、すき間を作らない
    this._fixedBox(0, 2 + 21, L.BACK_Z - 1, W + 2, 21, 1, 0.15);
    // 天井（投げ込まれたメダルが飛び出さないように）
    this._fixedBox(0, L.WALL_TOP + 1, zc, W + 2, 1, zh);
  }

  _buildTray() {
    const R = this.R;
    const z = trayFrontZ(0) - L.TRAY_LEN / 2;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, TRAY_CY, z),
    );
    // 当たり判定は下段の面より下まで伸ばす（メダルが下に噛み込まないように）
    this.world.createCollider(
      R.ColliderDesc.cuboid(L.WALL_X + 0.5, TRAY_HY, L.TRAY_LEN / 2).setFriction(0.3).setRestitution(0.1),
      body,
    );
    // チェッカーの門の柱（前の縁の上に立つ）
    for (const cx of L.CHECKER_X) for (const s of [-1, 1]) {
      this.world.createCollider(
        R.ColliderDesc.cuboid(L.POST_W / 2, L.POST_H / 2, L.POST_D / 2)
          .setTranslation(cx + s * (L.CHECKER_W + L.POST_W) / 2, L.TRAY_TOP + L.POST_H / 2 - TRAY_CY, L.TRAY_LEN / 2 - L.POST_D / 2)
          .setFriction(0.2).setRestitution(0.1),
        body,
      );
    }
    this.tray = body;
  }

  get trayZ() {
    return trayFrontZ(this.time);
  }

  addCoin(x, y, z, q = { x: 0, y: 0, z: 0, w: 1 }, v = null, av = null, asleep = false) {
    if (this.coins.length >= MAX_COINS) return null;
    const R = this.R;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(q)
      .setLinearDamping(0.05)
      .setAngularDamping(OPT.adamp ?? 0.6)
      .setCcdEnabled(true);
    if (v) desc.setLinvel(v.x, v.y, v.z);
    if (av) desc.setAngvel(av);
    const body = this.world.createRigidBody(desc);
    const cd = R.ColliderDesc.cylinder(L.COIN_H / 2, L.COIN_R);
    this.world.createCollider(
      cd.setFriction(OPT.fric ?? 0.13).setRestitution(0.12).setDensity(7.8),
      body,
    );
    if (asleep) body.sleep();
    const c = { body, up: false, pv: v ? [v.x, v.y, v.z] : [0, 0, 0], id: this._nextId = (this._nextId || 0) + 1 };
    this.coins.push(c);
    return c;
  }

  addBall(x, y, z, color = 0, v = null) {
    const R = this.R;
    const desc = R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.1).setAngularDamping(1.2).setCcdEnabled(true);
    if (v) desc.setLinvel(v.x, v.y, v.z);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(R.ColliderDesc.ball(L.BALL_R).setFriction(0.35).setRestitution(0.25).setDensity(1.3), body);
    const b = { body, color, pv: [0, 0, 0], id: this._nextBall = (this._nextBall || 0) + 1 };
    this.balls.push(b);
    return b;
  }

  // 1 刻み進める。落ちたものは out に積む
  step(out) {
    if (!this.frozen) this.time += SUBSTEP;
    const zf = trayFrontZ(this.time);
    this.tray.setNextKinematicTranslation({ x: 0, y: TRAY_CY, z: zf - L.TRAY_LEN / 2 });
    this.world.step();
    this._calm(OPT.calm ?? 0.3);

    const track = this.trackImpacts;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      const b = c.body;
      if (b.isSleeping()) continue;
      const p = b.translation();
      if (p.y < -9) {
        const lose = p.z < L.FRONT_Z - 0.2 && Math.abs(p.x) > L.NOTCH_X - 0.2;
        out.push({ type: 'coin', win: !lose, x: p.x, z: p.z });
        this.world.removeRigidBody(b);
        this.coins[i] = this.coins[this.coins.length - 1];
        this.coins.pop();
        continue;
      }
      // チェッカー：押し板の上にいたメダルが、門の柱のあいだ（柱より低い所）を通って前の縁を越えた。
      // ほかのメダルに乗って柱の上を越えたものは数えない
      const up = p.y > L.TRAY_TOP && p.z < zf;
      if (c.up && !up && p.z >= zf && p.y < L.TRAY_TOP + L.CHECKER_SENSE_H) {
        for (let g = 0; g < L.CHECKER_X.length; g++) {
          if (Math.abs(p.x - L.CHECKER_X[g]) < L.CHECKER_W / 2) { out.push({ type: 'checker', gate: g, x: p.x }); break; }
        }
      }
      c.up = up;
      if (track) {
        const v = b.linvel();
        // 速度の急な変化 = 何かに当たった。落下中の加速（下向き）は数えない
        const dx = v.x - c.pv[0], dy = Math.max(0, v.y - c.pv[1]), dz = v.z - c.pv[2];
        const dv = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dv > 7) this.impacts.push({ x: p.x, y: p.y, z: p.z, s: dv, ball: false });
        c.pv[0] = v.x; c.pv[1] = v.y; c.pv[2] = v.z;
      }
    }
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const c = this.balls[i];
      const b = c.body;
      const p = b.translation();
      if (p.y < -9) {
        const lose = p.z < L.FRONT_Z - 0.2 && Math.abs(p.x) > L.NOTCH_X - 0.2;
        out.push({ type: 'ball', win: !lose, x: p.x, z: p.z, color: c.color });
        this.world.removeRigidBody(b);
        this.balls.splice(i, 1);
        continue;
      }
      if (track && !b.isSleeping()) {
        const v = b.linvel();
        const dx = v.x - c.pv[0], dy = Math.max(0, v.y - c.pv[1]), dz = v.z - c.pv[2];
        const dv = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dv > 12) this.impacts.push({ x: p.x, y: p.y, z: p.z, s: dv, ball: true });
        c.pv[0] = v.x; c.pv[1] = v.y; c.pv[2] = v.z;
      }
    }
  }

  // がたつきを抑える：ほぼ止まっていて、ほぼ水平に寝ているメダルの「水平軸まわりの回転」を弱める。
  // 接触を硬くすると、重なったメダルが細かく揺れ続けるため。大きく傾いたもの（縁から倒れ落ちる途中など）には手を出さない。
  _calm(k) {
    for (const { body } of this.coins) {
      const a = body.angvel();
      if (a.x * a.x + a.z * a.z < 0.01) continue;
      const v = body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z > 36) continue;
      const q = body.rotation();
      const up = 1 - 2 * (q.x * q.x + q.z * q.z);
      if (up < 0.95 && up > -0.95) continue;
      body.setAngvel({ x: a.x * k, y: a.y, z: a.z * k }, false);
    }
  }

  // 保存用：いまの状態を数値の並びにする
  snapshot() {
    const r = (n) => Math.round(n * 1e4) / 1e4;
    return {
      time: this.time,
      coins: this.coins.map(({ body }) => {
        const p = body.translation(), q = body.rotation();
        return [r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w)];
      }),
      balls: this.balls.map(({ body, color }) => {
        const p = body.translation();
        return [r(p.x), r(p.y), r(p.z), color];
      }),
    };
  }

  restore(s) {
    this.time = s.time;
    const zf = trayFrontZ(this.time);
    this.tray.setTranslation({ x: 0, y: TRAY_CY, z: zf - L.TRAY_LEN / 2 });
    for (const c of s.coins) this.addCoin(c[0], c[1], c[2], { x: c[3], y: c[4], z: c[5], w: c[6] });
    for (const b of s.balls) this.addBall(b[0], b[1], b[2], b[3]);
  }
}
