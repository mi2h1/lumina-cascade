// メダルの物理（Rapier）。ブラウザと、初期状態を焼く Node の道具の両方から使う。
import { L, trayFrontZ, orbRailPath, lcdPlate } from './layout.js';

export const MAX_COINS = 1000;
export const MAX_BALLS = 8;
const TRAY_HY = (L.TRAY_TOP + 2) / 2; // 押し板の当たり判定の半分の高さ
const TRAY_CY = L.TRAY_TOP - TRAY_HY;
// 調整用：tools/jitter.mjs から値を差し替えて比べられる（ふだんは空で、下の既定値が使われる）
const OPT = globalThis.__physOpt || {};
const BALL_DAMP = 0.1; // 玉の速さの抑え（レールの外）
export const G = 981; // 重力（cm/s²）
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
    this.trayT = 0; // 押し板の往復の時計（タワーのあいだは止まる）
    this.reserved = 0;
    this.trayRate = 1; // 往復の速さの倍率（大滝のあいだは速くなる。falls.js）
    this._rate = 1; // いまの倍率（なめらかに変える）
    this.trayMode = 'swing';
    this._trayZ = trayFrontZ(0);
    this.coins = []; // { body, pv: 前の刻みの速度, id }
    this.balls = []; // { body, color }
    this.impacts = []; // 音のための衝突の記録
    this.trackImpacts = false;
    this._buildStatic();
    this._buildRail();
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
    // 奥の壁（押し板の上面すれすれから上）。液晶のくぼみの所だけ、あけてある
    // 押し板とは重なってよい（固定物と押し板は互いに当たらない）ので、すき間を作らない
    const py = L.LCD_PIVOT_Y, hw = L.LCD_HALF_W, top = 44;
    this._fixedBox(0, (2 + py) / 2, L.BACK_Z - 1, W + 2, (py - 2) / 2, 1, 0.15); // 液晶より下
    // 上段の奥の帯：かき出しの桟と表示器の面。奥の壁より少し前に出ているので、当たりも同じ面にする（立ったメダルが、桟の中へ埋まって見えないように）。
    // 上の端は奥へ傾けて、メダルの載る段を作らない
    {
      const zf = L.BACK_Z + L.BACK_FACE, zb = L.BACK_Z - 1, y1 = L.SLOT_Y + 0.74, pts = [];
      for (const x of [-W - 1, W + 1]) pts.push(x, 2, zb, x, 2, zf, x, y1, zf, x, y1 + 0.6, L.BACK_Z, x, y1 + 0.6, zb);
      this.world.createCollider(this.R.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(0.15).setRestitution(0.15));
    }
    for (const s of [-1, 1]) this._fixedBox(s * (hw + W + 2) / 2, (py + top) / 2, L.BACK_Z - 1, (W + 2 - hw) / 2, (top - py) / 2, 1, 0.15); // 液晶の両脇
    this._fixedBox(0, (L.SHIP_Y + 0.3 + top) / 2, L.BACK_Z - 1, hw, (top - L.SHIP_Y - 0.3) / 2, 1, 0.15); // 船の走路より上
    this._buildFall();
    this._buildEjectors();
    // 天井（投げ込まれたメダルが飛び出さないように）
    this._fixedBox(0, L.WALL_TOP + 1, zc, W + 2, 1, zh);
  }

  // メダルの滝：倒した液晶の保護板（荷舟の落としたメダルが滑り落ちる面）、両脇の透明な囲い、くぼみの壁、下の縁の返し（棚と当て板）
  _buildFall() {
    const R = this.R, P = lcdPlate(), hw = L.LCD_HALF_W;
    const tilted = (hx, hy, hz, x, t, n, ang, fr, re) => {
      const c = P.at(t, n);
      this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, c.y, c.z)
        .setRotation({ x: Math.sin(ang / 2), y: 0, z: 0, w: Math.cos(ang / 2) }).setFriction(fr).setRestitution(re));
    };
    // 保護板（ガラス。よく滑る）。上の端から先は、走路の下まで立つ背板が受ける
    tilted(hw, P.len / 2 + 0.3, 0.5, 0, P.len / 2 + 0.3, -0.5, -P.a, 0.08, 0.08);
    const topZ = P.at(P.len).z;
    this._fixedBox(0, (L.LCD_TOP_Y + L.SHIP_Y) / 2 - 0.3, topZ - 0.6, hw, (L.SHIP_Y - L.LCD_TOP_Y) / 2 + 0.3, 0.5, 0.1, 0.08);
    // 両脇の囲い（板の面に立つ、透明な細い立ち上がり）と、くぼみの壁
    for (const s of [-1, 1]) {
      tilted(0.1, P.len / 2, L.FALL_RIB_H / 2, s * L.FALL_RIB_X, P.len / 2, L.FALL_RIB_H / 2, -P.a, 0.1, 0.1);
      this._fixedBox(s * (hw + 0.5), (L.LCD_PIVOT_Y + L.SHIP_Y) / 2, (topZ - 1.5 + L.BACK_Z) / 2, 0.5, (L.SHIP_Y - L.LCD_PIVOT_Y) / 2, (L.BACK_Z - topZ + 1.5) / 2, 0.1, 0.1);
    }
    // 返し：前下がりの小さな棚。棚から下は、奥の帯のひさしまで詰まった台（メダルが棚の下へ回り込んで、ひさしの上に残らないように）。
    // 継ぎ目や角にメダルの縁が掛かって残らないよう、棚と台はひとつの形にし、棚の面は保護板の中まで伸ばしておく
    const b = L.FALL_SHELF_DROP, fw = L.FALL_HALF_W;
    {
      const zf = P.z0 + Math.cos(b) * L.FALL_SHELF_LEN, yf = P.y0 - Math.sin(b) * L.FALL_SHELF_LEN; // 棚の前の端
      const zb = L.BACK_Z, yb = P.y0 + Math.tan(b) * (P.z0 - zb), y0 = L.SLOT_Y + 0.74; // 棚の面を奥の壁まで伸ばした点と、ひさしの上面
      const pts = [];
      for (const x of [-fw, fw]) pts.push(x, y0, zb, x, yb, zb, x, yf, zf, x, y0, zf);
      this.world.createCollider(R.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(0.1).setRestitution(0.05));
    }
    // その前に立つ透明な当て板と、両端をふさぐ板
    const [sy0, sy1] = L.FALL_STOP_Y;
    this._fixedBox(0, (sy0 + sy1) / 2, L.FALL_STOP_Z + 0.1, fw, (sy1 - sy0) / 2, 0.1, 0.1, 0.05);
    for (const s of [-1, 1]) this._fixedBox(s * (fw + 0.1), (L.FALL_END_Y + sy1) / 2, (P.z0 + L.FALL_STOP_Z) / 2, 0.1, (sy1 - L.FALL_END_Y) / 2, (L.FALL_STOP_Z - P.z0) / 2 + 0.3, 0.1, 0.05);
  }

  // メダルの射出口の箱（左右の壁）。屋根は中央へ向けて下がっていて、上に載ったメダルは滑り落ちる。壁の中まで伸ばして、壁とのあいだにすき間を作らない
  _buildEjectors() {
    const E = L.EJECT, [y0, y1] = E.BOX_Y, [z0, z1] = E.BOX_Z, xw = L.WALL_X + 0.5;
    for (const s of [-1, 1]) {
      const pts = [];
      for (const z of [z0, z1]) pts.push(s * xw, y0, z, s * E.X, y0, z, s * E.X, y1, z, s * xw, E.ROOF_Y + (0.5 * (E.ROOF_Y - y1)) / (L.WALL_X - E.X), z);
      this.world.createCollider(this.R.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(0.1).setRestitution(0.1));
    }
  }

  // オーブのレール：2 本の丸棒（玉が載る）と、両側の外れ止め。道筋は layout.js の orbRailPath
  _buildRail() {
    const R = this.R, { pts, end } = orbRailPath();
    this.railEnd = end;
    const rod = (a, b, r = L.RAIL_ROD_R) => {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
      // カプセルは y 軸向き。a → b の向きへ回す
      const ux = dx / len, uy = dy / len, uz = dz / len;
      const ax = uz, az = -ux, s = Math.hypot(ax, az), ang = Math.atan2(s, uy), h = Math.sin(ang / 2) / (s || 1);
      this.world.createCollider(R.ColliderDesc.capsule(len / 2, r)
        .setTranslation((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
        .setRotation({ x: ax * h, y: 0, z: az * h, w: Math.cos(ang / 2) })
        .setFriction(0.3).setRestitution(0.05));
    };
    const off = (p, side, down) => ({ x: p.x + p.tz * side, y: p.y - down, z: p.z - p.tx * side });
    const g = L.RAIL_GAUGE / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      rod(off(pts[i], g, L.RAIL_DROP), off(pts[i + 1], g, L.RAIL_DROP));
      rod(off(pts[i], -g, L.RAIL_DROP), off(pts[i + 1], -g, L.RAIL_DROP));
    }
    // 外れ止め：内側と外側（壁側）の両方に、始めから端まで
    const guard = (list, side) => { for (let i = 0; i + 1 < list.length; i++) rod(off(list[i], side * L.RAIL_GUARD, -0.25), off(list[i + 1], side * L.RAIL_GUARD, -0.25)); };
    guard(pts, 1); guard(pts, -1);
  }

  _buildTray() {
    const R = this.R;
    const z = trayFrontZ(0) - L.TRAY_LEN / 2;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, TRAY_CY, z),
    );
    // 当たり判定は下段の面より下まで伸ばす（メダルが下に噛み込まないように）
    // 前の縁の中央は半円にへこんでいるので、左右・奥・半円のまわり（細い柱に分ける）の凸な形をつないで作る
    const B = L.BAY_R, hl = L.TRAY_LEN / 2, hw = L.WALL_X + 0.5;
    const part = (desc) => this.world.createCollider(desc.setFriction(0.3).setRestitution(0.1), body);
    for (const s of [-1, 1]) part(R.ColliderDesc.cuboid((hw - B) / 2, TRAY_HY, hl).setTranslation(s * (hw + B) / 2, 0, 0));
    part(R.ColliderDesc.cuboid(B, TRAY_HY, hl - B / 2).setTranslation(0, 0, -B / 2));
    const N = 12;
    for (let i = 0; i < N; i++) {
      const pts = [];
      for (const k of [i, i + 1]) {
        const a = (k / N) * Math.PI, x = -Math.cos(a) * B, z = hl - Math.sin(a) * B;
        for (const y of [-TRAY_HY, TRAY_HY]) pts.push(x, y, z, x, y, hl - B - 0.02);
      }
      part(R.ColliderDesc.convexHull(new Float32Array(pts)));
    }
    this.tray = body;
  }

  // 押し板の前面の位置。いつもは往復（swing）。タワーのときは、いちばん奥から、さらに引いて（wait → pull）止まり（hold）、前へ出て（push）往復に戻る
  get trayZ() { return this._trayZ; }
  // 新しく出してよい枚数の上限（塔に積んである枚数 reserved は、崩れたときに要るので空けておく）
  get capacity() { return MAX_COINS - this.reserved; }
  trayRetract(z, sec) { this._pull = { z, sec, t: 0 }; this.trayMode = 'wait'; }
  trayPush(sec) { this._pull = { z: this._trayZ, sec, t: 0 }; this.trayMode = 'push'; }
  _moveTray() {
    const P = L.TRAY_PERIOD, back = L.TRAY_MID - L.TRAY_AMP, front = L.TRAY_MID + L.TRAY_AMP, p = this._pull;
    const ease = (u) => u * u * (3 - 2 * u);
    if (this.trayMode === 'swing' || this.trayMode === 'wait') {
      const a = (this.trayT / P + 0.25) % 1; // 0 = いちばん奥
      this._rate += (this.trayRate - this._rate) * SUBSTEP * 1.5;
      this.trayT += SUBSTEP * this._rate;
      const b = (this.trayT / P + 0.25) % 1;
      if (this.trayMode === 'wait' && b < a) { this.trayMode = 'pull'; this._trayZ = back; } else this._trayZ = trayFrontZ(this.trayT);
    } else if (this.trayMode === 'pull') {
      p.t += SUBSTEP; this._trayZ = back + (p.z - back) * ease(Math.min(1, p.t / p.sec));
      if (p.t >= p.sec) this.trayMode = 'hold';
    } else if (this.trayMode === 'push') {
      p.t += SUBSTEP; this._trayZ = p.z + (front - p.z) * ease(Math.min(1, p.t / p.sec));
      if (p.t >= p.sec) { this.trayMode = 'swing'; this.trayT = (Math.floor(this.trayT / P) + 0.25) * P; } // いちばん前から、往復の続き
    }
    return this._trayZ;
  }

  newId() { return (this._nextId = (this._nextId || 0) + 1); }

  // タワーの柱：床から出てくる円柱。上の面の高さで動かす
  addLift(r, h, z) {
    const R = this.R, body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -h / 2, z));
    this.world.createCollider(R.ColliderDesc.cylinder(h / 2, r).setFriction(0.2).setRestitution(0), body);
    body._half = h / 2; body._z = z;
    return body;
  }
  moveLift(body, top) { body.setNextKinematicTranslation({ x: 0, y: top - body._half, z: body._z }); }
  // 立っている塔：ひとつの重い円柱として、ほかのメダルに押される
  addPillar(r, h, z, mass) {
    const R = this.R, body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, h / 2 + 0.004, z).setLinearDamping(0.4).setAngularDamping(1.5));
    this.world.createCollider(R.ColliderDesc.cylinder(h / 2, r).setFriction(0.13).setRestitution(0).setMass(mass), body);
    return body;
  }
  removeLift(body) { this.world.removeRigidBody(body); }

  addCoin(x, y, z, q = { x: 0, y: 0, z: 0, w: 1 }, v = null, av = null, asleep = false, id = this.newId()) {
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
    const c = { body, up: false, pv: v ? [v.x, v.y, v.z] : [0, 0, 0], id };
    this.coins.push(c);
    return c;
  }

  // rail = true：レールに載せて出す（離れるまで、速さを抑える）
  addBall(x, y, z, color = 0, v = null, rail = false) {
    const R = this.R;
    const desc = R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(rail ? L.RAIL_DRAG : BALL_DAMP).setAngularDamping(1.2).setCcdEnabled(true);
    if (v) desc.setLinvel(v.x, v.y, v.z);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(R.ColliderDesc.ball(L.BALL_R).setFriction(0.35).setRestitution(0.25).setDensity(1.3), body);
    const b = { body, color, rail, pv: [0, 0, 0], id: this._nextBall = (this._nextBall || 0) + 1, born: this.time };
    this.balls.push(b);
    return b;
  }

  // 1 刻み進める。落ちたものは out に積む
  step(out) {
    if (!this.frozen) this.time += SUBSTEP;
    const zf = this.frozen ? this._trayZ : this._moveTray();
    this.tray.setNextKinematicTranslation({ x: 0, y: TRAY_CY, z: zf - L.TRAY_LEN / 2 });
    this.world.step();
    this._calm(OPT.calm ?? 0.3);

    // 滝の途中（保護板や返しの上）で眠ってしまったメダルを起こす。ほかのメダルに押さえられたまま眠ると、支えが外れても動き出さないことがあるため
    if ((this._tick = (this._tick || 0) + 1) % 30 === 0) {
      for (const { body } of this.coins) if (body.isSleeping() && body.translation().y > L.SLOT_Y) body.setLinvel({ x: 0, y: 0, z: -8 }, true); // 当て板の上の縁に載ったものは、奥（返しの中）へ落とす
    }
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
      // チェッカー：押し板の上にいたメダル（c.up）が、前面の窓の前を、上から下へ横切った。
      // 横切ったら c.up を下ろすので、また押し板の上に載らないかぎり、同じメダルは二度と数えない
      if (p.y > L.TRAY_TOP && p.z < zf) c.up = true;
      else if (c.up && p.y < L.CHECKER_Y) {
        c.up = false;
        if (p.z >= zf && p.z < zf + L.CHECKER_REACH) {
          const g = L.CHECKER_X.findIndex((x) => Math.abs(p.x - x) < L.CHECKER_W / 2);
          if (g >= 0) out.push({ type: 'checker', gate: g, x: p.x });
        }
      }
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
      // レールを離れたら、速さの抑えをやめる
      if (c.rail && ((p.x > this.railEnd.x && p.y < this.railEnd.y + 1) || p.y < this.railEnd.y - 1.5)) { c.rail = false; b.setLinearDamping(BALL_DAMP); }
      if (p.y < -9) {
        const lose = p.z < L.FRONT_Z - 0.2 && Math.abs(p.x) > L.NOTCH_X - 0.2;
        out.push({ type: 'ball', win: !lose, x: p.x, z: p.z, color: c.color, age: this.time - c.born });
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
    this.time = this.trayT = s.time;
    const zf = (this._trayZ = trayFrontZ(this.time));
    this.tray.setTranslation({ x: 0, y: TRAY_CY, z: zf - L.TRAY_LEN / 2 });
    for (const c of s.coins) this.addCoin(c[0], c[1], c[2], { x: c[3], y: c[4], z: c[5], w: c[6] });
    for (const b of s.balls) this.addBall(b[0], b[1], b[2], b[3]);
  }
}
