// 小クルーン：席と席のあいだの皿で、玉を回して抽選する。結果は先に決めず、玉の動きで決まる。
// 画面には触れない。物理の時間で進めるので、worker でも Node の道具でも同じに動く。
// 6 つの穴は同じ形で等間隔に並び、皿はゆっくり回っているので、どの穴も同じ確率（1/6）になる。割合は、穴に割り当てる中身（POCKETS）の数で決める。
// 座標は皿の中心が原点（x = 右、y = 上、z = 手前）。y = 0 は穴の並ぶ谷の高さ。
//
// 玉は、回転面（皿）と穴の縁だけに触れる球として解く（Rapier の三角形の面では、継ぎ目で跳ねるため）。

export const CROON = {
  BALL_R: 1.55, // フィールドのオーブと同じ玉
  R: 8.6, // 皿の内のり半径（外の壁）
  HOLES: 6,
  HOLE_AT: 4.35, // 穴の中心の、皿の中心からの距離
  HOLE_R: 1.6, // 穴の半径
  SLOPE: 0.16, // 外側の面の勾配（中心へ向かって下がる）
  CONE: 0.42, // 中央の山の勾配
  CROWN: 0.2, // 穴と穴のあいだの盛り上がり（玉が、あいだで止まらないように）
  SPIN: 0.42, // 皿の回る速さ（rad/秒）
  WALL_H: 2.6, // 外の壁の高さ（見た目用）
  V0: [88, 128], // 投げ込まれる速さ（cm/秒）
  DRAG: 0.1, ROLL: 2, // 速さの抑え：速さに比例するぶん（1/秒）と、転がり抵抗（cm/秒²）
  TIME_MAX: 25, // これより長く回っていたら、抵抗を増やして終わらせる
  K: 1, // 皿の面の丸みと深さの倍率
};
// 中央の巨大クルーンの皿（SJP の抽選。進行は center.js）。形は小クルーンの 2.1 倍で、穴は 8 つ
const K = 2.1;
export const CENTER_DISH = {
  ...CROON, K, HOLES: 8, BALL_R: 1.55 * K, R: 8.6 * K, HOLE_AT: 5.2 * K, HOLE_R: 1.6 * K, CONE: 0.3, CROWN: 0.2, SPIN: 0.3, WALL_H: 2.6 * K,
  V0: [150, 205], DRAG: 0.075, TIME_MAX: 30,
};
const G = 981, STEP = 1 / 480, STEPPED = 5 / 7; // 転がる球は、斜面の加速が 5/7 になる
const TAU = Math.PI * 2;

// 皿の面の高さ（穴は考えない）。a = 皿に付いた角度
export function croonHeight(r, a, C = CROON) {
  const w = (r - C.HOLE_AT) / C.K, base = (w >= 0 ? C.SLOPE : C.CONE) * (Math.sqrt(w * w + 0.09) - 0.3);
  const near = Math.exp(-((w / 1.1) ** 2));
  return C.K * (base + C.CROWN * near * (0.5 - 0.5 * Math.cos(C.HOLES * a))); // 穴の中心で 0、穴と穴のまん中で最大
}

export class Croon {
  // C = 皿の形（CROON か CENTER_DISH）、type = 出来事の名前
  constructor(rnd = Math.random, C = CROON, type = 'croon') {
    this.rnd = rnd; this.C = C; this.type = type;
    this.angle = rnd() * TAU; // 皿の向き
    this.ball = null; // { x, y, z, vx, vy, vz, q: 姿勢, color }
    this.t = 0;
    this._acc = 0;
  }

  get busy() { return this.ball !== null; }

  // 玉を投げ込む。at = 入る所の角度（皿の外から見た向き）、dir = 回る向き（+1 / -1）
  launch(color = 0, at = 0, dir = 1) {
    const C = this.C, r = C.R - C.BALL_R - 0.15, v = C.V0[0] + this.rnd() * (C.V0[1] - C.V0[0]), a = at + (this.rnd() - 0.5) * 0.1;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    this.ball = { x, y: croonHeight(r, 0, C) + C.BALL_R + 1.2, z, vx: -Math.sin(a) * v * dir, vy: 0, vz: Math.cos(a) * v * dir, q: [0, 0, 0, 1], color };
    this.t = 0; this._acc = 0;
  }

  // events には { type: 'croon', phase: 'hit'（壁や縁に当たった。s = 強さ）/ 'drop'（穴に落ちた。hole = 穴の番号）, … } を積む
  step(dt, events) {
    this.angle = (this.angle + this.C.SPIN * dt) % TAU;
    if (!this.ball) return;
    this.t += dt; this._acc += dt;
    while (this._acc >= STEP && this.ball) { this._acc -= STEP; this._sub(STEP, events); }
  }

  _sub(h, events) {
    const C = this.C, b = this.ball, R = C.BALL_R;
    b.vy -= G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    const r = Math.hypot(b.x, b.z) || 1e-6, a = Math.atan2(b.z, b.x) - this.angle;
    // いちばん近い穴
    const k = Math.round((a / TAU) * C.HOLES), ha = (k * TAU) / C.HOLES + this.angle;
    const hx = Math.cos(ha) * C.HOLE_AT, hz = Math.sin(ha) * C.HOLE_AT, dx = b.x - hx, dz = b.z - hz, d = Math.hypot(dx, dz);
    // 触れている点：面の真上なら面、穴の上なら穴の縁
    let nx, ny, nz, gap;
    if (d >= C.HOLE_R) {
      const e = 0.02, h0 = croonHeight(r, a, C), gr = (croonHeight(r + e, a, C) - croonHeight(r - e, a, C)) / (2 * e), ga = (croonHeight(r, a + e, C) - croonHeight(r, a - e, C)) / (2 * e * r);
      const ux = b.x / r, uz = b.z / r, l = Math.sqrt(1 + gr * gr + ga * ga);
      nx = (-gr * ux + ga * uz) / l; nz = (-gr * uz - ga * ux) / l; ny = 1 / l;
      gap = (b.y - h0) * ny - R;
    } else {
      const s = d > 1e-6 ? C.HOLE_R / d : 0, ex = hx + dx * s, ez = hz + dz * s, er = Math.hypot(ex, ez), ey = croonHeight(er, Math.atan2(ez, ex) - this.angle, C);
      const px = b.x - ex, py = b.y - ey, pz = b.z - ez, l = Math.hypot(px, py, pz) || 1e-6;
      nx = px / l; ny = py / l; nz = pz / l; gap = l - R;
      if (b.y < -R * 0.6) {
        const hole = ((k % C.HOLES) + C.HOLES) % C.HOLES;
        events.push({ type: this.type, phase: 'drop', hole, t: this.t, color: b.color });
        this.ball = null; return;
      }
    }
    if (gap < 0) {
      b.x -= nx * gap; b.y -= ny * gap; b.z -= nz * gap;
      const vn = b.vx * nx + b.vy * ny + b.vz * nz;
      if (vn < 0) {
        const j = vn * (vn < -18 ? 1.3 : 1); // 強く当たったときだけ、少し跳ねる
        b.vx -= nx * j; b.vy -= ny * j; b.vz -= nz * j;
        if (vn < -14) events.push({ type: this.type, phase: 'hit', s: -vn, wall: false });
      }
      // 転がり：面に沿った重力のうち 2/7 は回転に回る
      const gt = G * (1 - STEPPED) * h; // 面に沿った重力は (0,-1,0) + n·ny
      b.vx -= nx * ny * gt; b.vy -= (ny * ny - 1) * gt; b.vz -= nz * ny * gt;
      // 抵抗は、回っている皿に対する速さにかかる
      const sx = -b.z * C.SPIN, sz = b.x * C.SPIN, wx = b.vx - sx, wz = b.vz - sz, w = Math.hypot(wx, wz);
      const late = this.t > C.TIME_MAX ? 6 : 1, f = Math.min(1, (C.DRAG * late + (C.ROLL * late) / (w + 1e-6)) * h);
      b.vx -= wx * f; b.vz -= wz * f;
    }
    // 外の壁
    const r2 = Math.hypot(b.x, b.z), lim = C.R - R;
    if (r2 > lim) {
      const ux = b.x / r2, uz = b.z / r2, vr = b.vx * ux + b.vz * uz;
      b.x = ux * lim; b.z = uz * lim;
      if (vr > 0) { const j = vr * (vr > 10 ? 1.35 : 1); b.vx -= ux * j; b.vz -= uz * j; if (vr > 14) events.push({ type: this.type, phase: 'hit', s: vr, wall: true }); }
    }
    // 見た目の回転（滑らずに転がるときの回り方）
    const ox = b.vz / R, oz = -b.vx / R, o = Math.hypot(ox, oz);
    if (o > 1e-4) {
      const s = Math.sin((o * h) / 2) / o, cx = ox * s, cz = oz * s, cw = Math.cos((o * h) / 2), [x, y, z, w] = b.q;
      const q = [cw * x + cx * w - cz * y, cw * y + cz * x - cx * z, cw * z + cz * w + cx * y, cw * w - cx * x - cz * z], l = Math.hypot(...q);
      b.q = q.map((v) => v / l);
    }
  }
}
