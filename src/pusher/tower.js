// メダルタワー：上段（押し板）がいちばん奥まで引いて止まり、下段の床から、輪に並べたメダルの塔がせり上がる。終わると、台座ごと前へ運ばれて、立ったまま下段に残る。
// そのあとは、ほかのメダルと同じように押されていき、手前の縁で崩れ落ちる。次の塔は、前の塔を押しながら出てくる。
// 画面には触れない。せり上がっているあいだは、塔をひとつの柱（動く当たり判定）として扱い、その中のメダルは並びだけを持つ。
// 運び終わると、1 本の重い円柱として立ち（stand）、ほかのメダルに押される。傾くか、手前の縁に来たら、同じ位置・同じ番号のまま物理のメダルへ入れ替わって崩れる（fall。崩れ方は物理まかせ）。床に散らばっていたメダルは、塔の上に載って持ち上がるか、縁から滑り落ちる。
// 枚数：add で入れた数（count.in）＝ 物理のメダルにした数（count.out）＋ まだ塔にある数（n と stood）
import { L } from './layout.js';

export const TOWER = {
  RING: 7, // 1 段の枚数
  RING_R: 2.94, // 輪の半径（メダルの中心まで）。隣どうしのすき間は 0.05cm
  Z: -3.6, // 塔の中心。液晶の下の当て板（z = -8.2）とオーブのレールのあいだを、どこまでも高く伸びられる位置
  FULL: 196, // ふつうの塔の、1 本の上限（28 段。高さ 5cm）
  TALL: 588, // 大塔の上限（84 段。高さ 15cm。液晶の前まで伸びる）
  ROOM: 20, // 物理のメダルにするとき、盤面の上限まで残しておく枚数
  PITCH: L.COIN_H + 0.002, // 段の高さ
  RISE: 1.1, RISE_TALL: 2.0, // せり上がる速さ（cm/秒）
  Z_OUT: 8.0, // 確定したとき、台座ごと前へ運ぶ先。塔のうしろに、オーブ（直径 3.1）が落ちて転がれる隙間があく
  TIP: Math.cos((5 * Math.PI) / 180), EDGE: 1.2, // 立っている塔が、これだけ傾くか、中心が手前の縁からこの距離まで来たら、ばらばらのメダルに崩れる
  MASS: 60, // 立っている塔の重さ（メダル何枚ぶんか。本当の重さだと、メダルでは押せない）
  RETRACT: 1.6, SETTLE: 0.4, PUSH: 2.8, SLIDE: 4.2, // 上段が引く時間、伸びきってから動きだすまで、上段が往復へ戻る時間、塔を運ぶ時間（秒）
};
const T = TOWER;
// ベクトルを、四元数 q で回す
function turn(q, x, y, z) {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}
const COIN_MASS = 7.8 * Math.PI * L.COIN_R ** 2 * L.COIN_H;
const OUT_R = T.RING_R + L.COIN_R;

export class Tower {
  constructor(sim) {
    this.sim = sim;
    this.state = 'idle'; // idle → retract（いつもの往復のいちばん奥を待って、さらに引く）→ build → ending（伸びきるのを待つ）→ settle → slide（前へ運ぶ）→ idle
    this.n = 0; // 塔の枚数
    this.z = T.Z; // 塔の中心の z
    this.h = 0; // いま床から出ている高さ
    this.t = 0;
    this.limit = T.FULL; this.tall = false;
    this.coins = []; // { id, x, z, a: 向き, layer }
    this.body = null;
    this.standing = []; // 運び終わって立っている塔（{ body, coins: [{ id, x, y, z, a }]（円柱の中心からの位置）, h }）
    this.count = { in: 0, out: 0, built: 0 };
  }

  get ready() { return this.state === 'build' && this.h >= this.height - 1e-4; }
  get height() { return Math.ceil(this.n / T.RING) * T.PITCH; }
  // あと何枚足せるか（段の途中で切らない）
  get room() { const r = Math.min(this.limit, this.sim.ph.capacity + this.n - T.ROOM - this.sim.ph.coins.length) - this.n; return Math.max(0, Math.floor(r / T.RING) * T.RING); }

  // tall = 大塔（上限が高く、せり上がるのも速い）
  begin(tall = false) { if (this.state !== 'idle') return false; this.limit = tall ? T.TALL : T.FULL; this.tall = tall; this.state = 'retract'; this.t = 0; this.sim.lanes.reaim(); this.sim.ph.trayRetract(L.TOWER_BACK, T.RETRACT); return true; }

  // n 枚ぶん高くする。入った枚数を返す（上限で切る。残りは呼んだ側が次の塔へ回す）
  add(n) {
    const k = Math.min(n, this.room), rnd = this.sim.rnd;
    for (let i = 0; i < k; i++) {
      const layer = Math.floor(this.n / T.RING), a = ((this.n % T.RING) + (layer % 2) * 0.5) * ((Math.PI * 2) / T.RING);
      // 上の段が、あとから下に足されるように見せるため、段の番号は「下から数えた順」ではなく「入れた順」（先に入れた段ほど上にある）
      this.coins.push({ id: this.sim.ph.newId(), x: Math.sin(a) * T.RING_R + (rnd() - 0.5) * 0.04, z: Math.cos(a) * T.RING_R + (rnd() - 0.5) * 0.04, a: rnd() * 6.283, layer });
      this.n++;
    }
    this.count.in += k; this.sim.ph.reserved += k;
    return k;
  }

  finish() { if (this.state === 'build') this.state = 'ending'; }

  // いまの各メダルの高さ（床の下にある段も含む）。先に入れた段が上
  coinY(c) { return this.h - (c.layer + 0.5) * T.PITCH; }

  // 立っている塔の枚数
  get stood() { let n = 0; for (const s of this.standing) n += s.coins.length; return n; }

  // まだ物理のメダルになっていない、塔のメダルの位置と姿勢を f(id, x, y, z, qx, qy, qz, qw) に渡す
  each(f) {
    for (const c of this.coins) { const y = this.coinY(c); if (y > -L.COIN_H) f(c.id, c.x, y, this.z + c.z, 0, Math.sin(c.a / 2), 0, Math.cos(c.a / 2)); }
    for (const s of this.standing) this._eachOf(s, f);
  }
  _eachOf(s, f) {
    const p = s.body.translation(), q = s.body.rotation();
    for (const c of s.coins) {
      const [x, y, z] = turn(q, c.x, c.y, c.z), sa = Math.sin(c.a / 2), ca = Math.cos(c.a / 2);
      f(c.id, p.x + x, p.y + y, p.z + z, q.x * ca - q.z * sa, q.w * sa + q.y * ca, q.z * ca + q.x * sa, q.w * ca - q.y * sa);
    }
  }

  step(events, dt) {
    const ph = this.sim.ph;
    for (let i = this.standing.length - 1; i >= 0; i--) {
      const { body } = this.standing[i], p = body.translation(), q = body.rotation();
      if (1 - 2 * (q.x * q.x + q.z * q.z) < T.TIP || p.z > L.FRONT_Z - T.EDGE || p.y < 0) this._shatter(i, events);
    }
    if (this.state === 'idle') return;
    this.t += dt;
    if (this.state === 'retract') {
      if (ph.trayMode === 'hold') { this.state = 'build'; this.t = 0; this.h = 0; events.push({ type: 'tower', phase: 'open' }); }
      return;
    }
    if (this.state === 'build' || this.state === 'ending') {
      if (this.h < this.height) {
        this.h = Math.min(this.height, this.h + (this.tall ? T.RISE_TALL : T.RISE) * dt);
        if (!this.body) this.body = ph.addLift(OUT_R - 0.05, (this.limit / T.RING) * T.PITCH, T.Z);
        ph.moveLift(this.body, this.h);
      } else if (this.state === 'ending') { this.state = 'settle'; this.t = 0; }
      return;
    }
    if (this.state === 'settle') { if (this.t >= T.SETTLE) { this.state = 'slide'; this.t = 0; ph.trayPush(T.PUSH); events.push({ type: 'tower', phase: 'slide', n: this.n }); } return; }
    if (this.state === 'slide') {
      const u = Math.min(1, this.t / T.SLIDE);
      this.z = T.Z + (T.Z_OUT - T.Z) * u * u * (3 - 2 * u);
      if (this.body) { this.body._z = this.z; ph.moveLift(this.body, this.h); }
      if (u >= 1 && ph.trayMode === 'swing') this._release(events);
    }
  }

  // 運び終わった：台座を外して、立っている塔にする
  _release(events) {
    const ph = this.sim.ph, h = this.h;
    if (this.body) { ph.removeLift(this.body); this.body = null; }
    if (this.n) {
      const coins = this.coins.map((c) => ({ id: c.id, x: c.x, y: this.coinY(c) - h / 2, z: c.z, a: c.a }));
      this.standing.push({ body: ph.addPillar(OUT_R - 0.02, h, this.z, T.MASS * COIN_MASS), coins, h });
      this.count.built++;
    }
    events.push({ type: 'tower', phase: 'stand', n: this.n });
    this.coins = []; this.n = 0; this.h = 0; this.state = 'idle'; this.t = 0; this.z = T.Z;
    this.sim.lanes.reaim();
  }

  // 崩れる：円柱を外して、同じ位置・同じ動きのまま、物理のメダルにする
  _shatter(i, events) {
    const ph = this.sim.ph, s = this.standing[i], p = s.body.translation(), v = s.body.linvel(), w = s.body.angvel();
    const list = [];
    this._eachOf(s, (...c) => list.push(c));
    ph.removeLift(s.body);
    this.standing.splice(i, 1);
    ph.reserved -= list.length;
    for (const [id, x, y, z, qx, qy, qz, qw] of list) {
      const rx = x - p.x, ry = y - p.y, rz = z - p.z;
      ph.addCoin(x, y, z, { x: qx, y: qy, z: qz, w: qw }, { x: v.x + w.y * rz - w.z * ry, y: v.y + w.z * rx - w.x * rz, z: v.z + w.x * ry - w.y * rx }, { x: w.x, y: w.y, z: w.z }, false, id);
    }
    this.count.out += list.length;
    events.push({ type: 'tower', phase: 'fall', n: list.length, z: p.z });
  }
}
