// 小クルーンの見た目：隣の席との境の三角の台に据えた「水盤」。回る皿、6 つの穴と中身の札、透明な囲い、縁の灯り。
// その奥に、落としたオーブが下から 1 個ずつ押し込まれて積み上がる透明な筒と、筒の上からあふれた玉が皿をひとまわりして飛び込む、丸棒の樋。
// 抽選そのもの（玉の動き・入った穴）は croon.js と croonflow.js が決める。ここは、届いた状態を映すだけ。
//   皿の形 … croon.js の croonHeight(r, a) と同じ面。皿は croon.angle で回る（mesh.rotation.y = -angle）
//   座標   … 皿の中心が原点（x = 右、z = 手前。角度は x = cos、z = sin）。高さは、穴の並ぶ谷が Y0
import * as THREE from 'three';
import { L } from './layout.js';
import { CROON, croonHeight } from './croon.js';
import { ODDS } from './odds.js';
import { orbGeometry, orbGeometryLite, orbMaterial, ORB_COLORS } from './orbs.js';
import { glassMaterial } from './cabinet.js';
import { mergeStatic } from './merge.js';
import { ledTime, WARM, ledPanelGLSL } from './leds.js';
import { dishCanvas, washiCanvas } from './croonart.js';
import { throatMaterial, throatGeometry } from './pond.js';

const C = CROON, TAU = Math.PI * 2;
export const CV = {
  Y0: L.DECK_Y + 3.9, // 穴の並ぶ谷の高さ（穴の下に、玉が沈む深さ 3.6cm の受けがある）
  DRUM_R: 10.0, // 皿を載せた胴の半径
  CUP: 3.6, // 穴の受けの深さ
  REST_Y: -2.0, // 入った玉が、穴の中で止まる高さ（玉の中心。皿の谷から）
  TUBE_A: Math.atan2(-Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6)), // 皿から見た、筒の向き（塔の中心へ向かう境の線）
  TUBE_D: L.CROON_T - L.TUBE_T, // 皿の中心から筒の中心まで
  STEP: 3.14, // 筒の中の、玉と玉の間隔
  SLOTS: ODDS.TUBE_SIZE, // 筒に入る数。いちばん上（5 個目）は、筒の口の上の籠の中で、そこから樋へ転がり出る
  RAIL_R: 10.3, // 樋が皿をまわる半径（玉の中心）
  GATE_A: 0.15, // 樋の途中の、行灯の形の揚げ筒（穴に入った玉は、台の中を通ってここへ戻り、もう一度投げ込まれる）
};
CV.RIM_Y = CV.Y0 + croonHeight(C.R, 0); // 皿の外の縁（囲いの足もと）
CV.WALL_TOP = CV.RIM_Y + C.WALL_H;
CV.TUBE_X = Math.cos(CV.TUBE_A) * CV.TUBE_D; CV.TUBE_Z = Math.sin(CV.TUBE_A) * CV.TUBE_D;
CV.TOP_Y = L.TUBE_Y + (CV.SLOTS - 1) * CV.STEP; // いちばん上の玉の中心

// 樋の道筋（玉の中心が通る線。皿の中心が原点）。筒の上の籠から接線で出て、皿のまわりを左回り（角度の増える向き）にほぼ 1 周しながら下り、
// 囲いの上をまたいで内側へ寄り、端から飛び出して、皿へ入る所（角度 O.ENTRY）へ落ちる。
// 返すもの：{ pts: [{ x, y, z, tx, tz, t: そこまでの秒数 }], iEnd: 丸棒の終わる点, iGate: 揚げ筒の出口の点 }
let railCache = null;
export function croonRail() {
  if (railCache) return railCache;
  const E = ODDS.CROON.ENTRY + TAU, RS = CV.RAIL_R, beta = Math.acos(RS / CV.TUBE_D), aQ = CV.TUBE_A + beta; // 筒から引いた接線が、円に触れる所
  const rLaunch = C.R - C.BALL_R - 0.15, yLaunch = CV.Y0 + croonHeight(rLaunch, 0) + C.BALL_R + 1.2; // croon.js の launch と同じ所
  const aEnd = E - 0.9, aIn = aEnd - 1.5, rEnd = 7.0, yEnd = CV.WALL_TOP + C.BALL_R + 0.3; // 丸棒の終わり：囲いの上の縁を、すき間をあけて越えた所
  const raw = [];
  const P0 = { x: CV.TUBE_X, z: CV.TUBE_Z }, Q = { x: Math.cos(aQ) * RS, z: Math.sin(aQ) * RS };
  for (let i = 0; i <= 12; i++) raw.push({ x: P0.x + ((Q.x - P0.x) * i) / 12, z: P0.z + ((Q.z - P0.z) * i) / 12 });
  const n = 150;
  for (let i = 1; i <= n; i++) {
    const a = aQ + ((aEnd - aQ) * i) / n, s = Math.max(0, (a - aIn) / (aEnd - aIn)), r = RS - (RS - rEnd) * s * s * (3 - 2 * s);
    raw.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, a });
  }
  const iEnd = raw.length - 1;
  // 高さ：道のりに比例して下る
  let len = 0; const acc = [0];
  for (let i = 1; i <= iEnd; i++) { len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z); acc.push(len); }
  raw.forEach((p, i) => { p.y = CV.TOP_Y - (CV.TOP_Y - yEnd) * (acc[i] / len); });
  // 端から飛び出して、皿へ入る所まで（放物線）
  const m = 14;
  for (let i = 1; i <= m; i++) { const u = i / m, a = aEnd + (E - aEnd) * u, r = rEnd + (rLaunch - rEnd) * u; raw.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: yEnd + (yLaunch - yEnd) * u * u }); }
  // 進む向きと、転がる玉の速さから決まる時刻（v² = v0² + 2・(5/7)g・下った高さ）
  let t = 0;
  const pts = raw.map((p, i) => {
    const q = raw[Math.min(raw.length - 1, i + 1)], o = raw[Math.max(0, i - 1)], dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz) || 1;
    if (i) { const pr = raw[i - 1], ds = Math.hypot(p.x - pr.x, p.y - pr.y, p.z - pr.z), v = Math.sqrt(14 * 14 + 2 * 700 * (CV.TOP_Y - (p.y + pr.y) / 2)); t += ds / v; }
    return { x: p.x, y: p.y, z: p.z, tx: dx / d, tz: dz / d, t };
  });
  let iGate = 12; for (let i = 13; i <= iEnd; i++) if (raw[i].a <= CV.GATE_A) iGate = i;
  return (railCache = { pts, iEnd, iGate, time: t });
}

// 縁の灯り：乳白の拡散板の輪。ふだんは弱く、ゆっくり息をする。玉が回っているあいだは、玉のいる方角が明るくなって、玉を追いかける。
// 穴に入ると、輪ぜんたいが脈を打つ（色は、入った穴の中身による）
function rimLight() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: ledTime, uBall: { value: 0 }, uRoll: { value: 0 }, uFlash: { value: 0 }, uColor: { value: new THREE.Color(...WARM) }, uIdle: { value: 0.3 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBall, uRoll, uFlash, uIdle; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float a = 1.5707963 - vUv.x * 6.2831853; // 筒の形の u は、z の向きから測る。皿の角度（x = cos、z = sin）に直す
        float d = abs(mod(a - uBall + 3.14159265, 6.2831853) - 3.14159265);
        float prof = smoothstep(1.0, 0.45, abs(vUv.y - 0.5) * 2.0);
        float on = uIdle * (0.85 + 0.15 * sin(uTime * 0.9 + a));
        on = mix(on, 0.18 + 1.5 * exp(-d * d * 2.6), uRoll);
        on += uFlash * (0.7 + 0.6 * pow(0.5 + 0.5 * sin(a * 6.0 - uTime * 9.0), 2.0));
        vec3 warm = vec3(${WARM.map((v) => v.toFixed(2)).join(', ')});
        gl_FragColor = vec4(mix(warm, uColor, min(1.0, uFlash * 1.4)) * on * 3.0 * prof + vec3(0.03, 0.028, 0.024) * prof, 1.0);
      }`,
  });
}

let sharedMats = null;
function mats() {
  return (sharedMats ||= {
    chrome: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.07 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06 }),
    cup: new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.55, side: THREE.BackSide }),
    paper: (() => { const t = new THREE.CanvasTexture(washiCanvas()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.15, 1.08, 1.0) }); })(),
    clear: new THREE.MeshPhysicalMaterial({ color: 0xc8d6dc, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.12, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
  });
}

// 筒の中の玉：下から 1 個ずつ押し込まれて積み上がる。5 個目が入ると、いちばん上の玉が籠まで押し上げられ、そこから樋へ出ていく（take）。
// 残りは、抽選が済むと下へ沈む（drain）
class TubeStack {
  constructor(parent, layer, lite) {
    this.parent = parent; this.layer = layer; this.lite = lite;
    this.items = []; // 下から上（{ mesh, color }）
    this.pending = [];
    this.free = [];
    this.shift = 0; // 押し上げの残り（1 → 0）
    this.sink = -1; // 沈んでいる時間（負なら止まっている）
    this.onLand = null;
  }
  _mesh(color) {
    const m = this.free.pop() || new THREE.Mesh(this.lite ? orbGeometryLite : orbGeometry, orbMaterial(color));
    m.material = orbMaterial(color); m.visible = true; m.rotation.set(color * 1.3 + this.items.length, color * 2.1, 0);
    if (this.layer != null) m.layers.set(this.layer);
    if (!m.parent) this.parent.add(m);
    return m;
  }
  get busy() { return this.sink >= 0; }
  push(color) {
    if (this.busy || this.items.length >= CV.SLOTS) { this.pending.push(color); return; }
    this.items.unshift({ mesh: this._mesh(color), color });
    this.shift = 1;
    this._place();
  }
  // いちばん上（籠の中）の玉を取り出す。無ければ null
  take() {
    if (this.items.length < CV.SLOTS) return null;
    const it = this.items.pop(); it.mesh.visible = false; this.free.push(it.mesh);
    return it.color;
  }
  drain() { if (this.items.length) this.sink = 0; else this._refill(); }
  _refill() { const p = this.pending; this.pending = []; for (const c of p) this.push(c); }
  _place() {
    const e = this.shift * this.shift * (3 - 2 * this.shift), drop = this.sink > 0 ? 210 * this.sink * this.sink : 0;
    this.items.forEach((it, k) => {
      const y = L.TUBE_Y + (k - e) * CV.STEP - drop;
      it.mesh.position.set(CV.TUBE_X, y, CV.TUBE_Z);
      it.mesh.visible = y > L.DECK_Y + 0.6; // 台の中にいるあいだは見えない
    });
  }
  update(dt) {
    if (this.sink >= 0) {
      this.sink += dt; this._place();
      if (this.items.every((it) => !it.mesh.visible)) { for (const it of this.items) this.free.push(it.mesh); this.items = []; this.sink = -1; this._refill(); }
      return;
    }
    if (this.shift > 0) {
      this.shift = Math.max(0, this.shift - dt / 0.32); this._place();
      if (this.shift === 0) { if (this.onLand) this.onLand(this.items.length - 1); if (this.pending.length && this.items.length < CV.SLOTS) this.push(this.pending.shift()); }
    }
  }
}

// 小クルーンと筒をひとつ作る。lite = 隣の席の飾り（動かない）
export function buildCroon(renderer, { envCube, layer = null, lite = false, balls = [] } = {}) {
  const M = mats(), { chrome, brass, black } = M;
  const group = new THREE.Group();
  group.position.set(L.CROON_X, 0, L.CROON_Z);
  const fixed = new THREE.Group(); group.add(fixed);
  const seg = lite ? 28 : 64;
  const add = (m, x = 0, y = 0, z = 0, parent = fixed) => { m.position.set(x, y, z); parent.add(m); return m; };
  const cyl = (r0, r1, h, y, mat = chrome, s = seg, open = false) => add(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, s, 1, open), mat), 0, y, 0);
  const hoop = (r, tr, y, mat = chrome, x = 0, z = 0) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, tr, lite ? 6 : 10, seg), mat); t.rotation.x = Math.PI / 2; return add(t, x, y, z); };
  const rod = (a, b, r, mat = chrome) => {
    const va = new THREE.Vector3(a.x, a.y, a.z), vb = new THREE.Vector3(b.x, b.y, b.z), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), lite ? 5 : 8), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    fixed.add(m); return m;
  };
  const ball = (p, r, mat = chrome) => add(new THREE.Mesh(new THREE.SphereGeometry(r, lite ? 6 : 10, 6), mat), p.x, p.y, p.z);

  // ---- 胴：黒い艶の太鼓に、メッキの台輪と真鍮の帯。上の縁の下に、乳白の灯りの輪 ----
  const D = CV.DRUM_R, y0 = L.DECK_Y, yr = CV.RIM_Y;
  cyl(D + 0.55, D + 0.75, 0.5, y0 + 0.25);
  cyl(D + 0.1, D + 0.3, 0.36, y0 + 0.68, brass);
  cyl(D, D, yr - y0 - 0.9, (yr + y0 + 0.9) / 2 - 0.05, black, seg, true);
  hoop(D + 0.02, 0.09, y0 + 1.75, brass);
  const rim = rimLight();
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(D + 0.06, D + 0.06, 0.62, seg, 1, true), rim); m.userData.noMerge = true; add(m, 0, yr - 0.62); }
  cyl(D + 0.22, D + 0.16, 0.26, yr - 0.14, chrome, seg, true);
  // 上の縁の面（囲いの外）：メッキの輪
  { const g = new THREE.RingGeometry(C.R - 0.02, D + 0.2, seg); g.rotateX(-Math.PI / 2); add(new THREE.Mesh(g, chrome), 0, yr + 0.001); }
  hoop(D + 0.12, 0.1, yr, chrome);

  // ---- 透明な低い囲いと、上の縁のメッキの輪。留め金は真鍮 ----
  const wallMat = envCube ? glassMaterial(envCube, { gain: 0.7, lod: 0, smear: 0.4, tint: 1 }) : M.clear;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(C.R + 0.06, C.R + 0.06, C.WALL_H, seg, 1, true), wallMat);
  wall.renderOrder = 9; wall.userData.noMerge = true; if (layer != null) wall.layers.set(layer);
  add(wall, 0, yr + C.WALL_H / 2);
  hoop(C.R + 0.06, 0.085, CV.WALL_TOP);
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) * TAU) / 6 + 0.3; const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, C.WALL_H + 0.1, 0.16), brass); m.rotation.y = Math.PI / 2 - a; add(m, Math.cos(a) * (C.R + 0.14), yr + C.WALL_H / 2, Math.sin(a) * (C.R + 0.14)); }

  // ---- 皿（回る）：croonHeight と同じ面に、真上から見た絵を貼る。穴は絵の透けた所。穴の縁に真鍮の輪、下に受け ----
  const bowl = new THREE.Group(); bowl.userData.keepGroup = true; bowl.position.y = CV.Y0; group.add(bowl);
  const NR = lite ? 14 : 30, NA = lite ? 48 : 96, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const r = (C.R * i) / NR, a = (j / NA) * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.push(x, croonHeight(r, a), z); uv.push(0.5 + x / (2 * C.R), 0.5 - z / (2 * C.R));
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const A = i * (NA + 1) + j, B = A + 1, Cc = A + NA + 1, Dd = Cc + 1; idx.push(A, B, Cc, B, Dd, Cc); }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx); bg.computeVertexNormals();
  // 皿の面は、ぜんたいが光る画面（液晶）。絵は、抽選の種類と穴の中身（croonStart の table / holes）から描いて貼り、皿と一緒に回す。
  // 動き（待機中の水面と灯り、回っているあいだのゆらぎ、入ったマスの点滅、切り替えの輪）はシェーダーで付けるので、絵を描き直すのは中身が変わったときだけ。
  // 画面の上には透明な保護板があり、玉はその上を転がる：玉の真下は影で暗くなり、玉の色がまわりの板に映る
  const tex = new Map();
  const dishTex = (table, holes) => {
    const key = table + JSON.stringify(holes || 0);
    if (!tex.has(key)) { const t = new THREE.CanvasTexture(dishCanvas(table, holes || undefined, lite ? 512 : 1024)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lite ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.set(key, t); }
    return tex.get(key);
  };
  const glow = { uGlowP: { value: new THREE.Vector3(0, -99, 0) }, uGlowC: { value: new THREE.Color(0, 0, 0) }, uCvBall: { value: 0 }, uCvT: ledTime,
    uCvShow: { value: lite ? 1 : 0 }, uCvRoll: { value: 0 }, uCvHit: { value: -1 }, uCvSwitch: { value: 1 }, uCvTone: { value: new THREE.Color(1, 0.7, 0.35) } };
  const bowlMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, map: dishTex('base'), emissive: 0xffffff, emissiveMap: dishTex('base'), emissiveIntensity: lite ? 0.7 : 0.95, alphaTest: 0.5, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.55 });
  bowlMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBowlW;').replace('#include <project_vertex>', '#include <project_vertex>\nvBowlW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBowlW;\nuniform vec3 uGlowP, uGlowC, uCvTone;\nuniform float uCvT, uCvShow, uCvRoll, uCvHit, uCvSwitch, uCvBall;')
      .replace('#include <emissivemap_fragment>', `${ledPanelGLSL(lite ? 72 : 100, lite ? 512 : 1024)}
        { vec2 q = (ledQv - 0.5) * 2.0; q.y = -q.y; float r = length(q), a = atan(q.y, q.x); // 皿に付いた向き（1 = 皿の半径）
          // 待機中：夜の水面に、灯籠の明かりがゆっくり巡る
          float rip = 0.5 + 0.5 * sin(r * 24.0 - uCvT * 1.2 + 1.4 * sin(a * 3.0 + uCvT * 0.17));
          vec3 water = vec3(0.010, 0.030, 0.085) * (0.65 + 0.6 * rip * rip);
          for (int k = 0; k < 5; k++) {
            float fk = float(k), la = fk * 1.2566 + uCvT * (0.045 + 0.011 * fk), lr = 0.66 + 0.17 * sin(fk * 2.3 + uCvT * 0.1);
            float d = length(q - vec2(cos(la), sin(la)) * lr);
            water += vec3(1.0, 0.50, 0.12) * (exp(-d * d * 700.0) * 1.2 + exp(-d * d * 45.0) * 0.16) * (0.8 + 0.2 * sin(uCvT * 2.0 + fk));
          }
          // 抽選中：中身の絵。回っているあいだは、輪のゆらぎが外へ流れる（どのマスも同じに）
          vec3 content = totalEmissiveRadiance * (0.9 + 0.12 * uCvRoll * sin(r * 13.0 - uCvT * 2.6));
          // 入ったマスだけが明るく脈を打ち、ほかは沈む
          if (uCvHit > -0.5) { float sec = mod(floor(a / ${(TAU / C.HOLES).toFixed(6)} + 0.5) + ${C.HOLES}.0, ${C.HOLES}.0); content *= mix(0.14, 1.2 + 0.3 * sin(uCvT * 11.0), step(abs(sec - uCvHit), 0.5)); }
          // 種類が切り替わるとき：光の輪が、まんなかから外へ走って、新しい絵をひらく
          if (uCvSwitch < 1.0) { float ring = uCvSwitch * 1.2; content = content * step(r, ring) + uCvTone * exp(-pow((r - ring) * 13.0, 2.0)) * 1.3; }
          vec3 e = mix(water, content, uCvShow) * ledDot;
          // 保護板の上の玉：真下は影、まわりには玉の色が映る
          vec3 gd = vBowlW - uGlowP; float g2 = dot(gd.xz, gd.xz);
          e *= 1.0 - 0.85 * uCvBall * (1.0 - smoothstep(0.8, 5.5, g2));
          e += uGlowC * (exp(-g2 * 0.9) * 0.55 + 0.10 / (1.0 + g2 * 0.5));
          totalEmissiveRadiance = e; }`);
  };
  bowlMat.customProgramCacheKey = () => (lite ? 'croonbowl-lite' : 'croonbowl');
  const bowlMesh = new THREE.Mesh(bg, bowlMat); bowlMesh.receiveShadow = !lite; bowlMesh.userData.noMerge = true; bowl.add(bowlMesh);
  const lamps = [], throatMat = lite ? null : throatMaterial(), throatGeo = lite ? null : throatGeometry(C.HOLE_R + 0.02, 1.4, 32);
  for (let i = 0; i < C.HOLES; i++) {
    const a = (i * TAU) / C.HOLES, x = Math.cos(a) * C.HOLE_AT, z = Math.sin(a) * C.HOLE_AT;
    const t = new THREE.Mesh(new THREE.TorusGeometry(C.HOLE_R + 0.03, 0.1, lite ? 6 : 10, lite ? 20 : 36), brass); t.rotation.x = Math.PI / 2; add(t, x, 0.05, z, bowl);
    add(new THREE.Mesh(new THREE.CylinderGeometry(C.HOLE_R + 0.04, C.HOLE_R + 0.04, CV.CUP, lite ? 16 : 28, 1, true), M.cup), x, -CV.CUP / 2 + 0.03, z, bowl);
    if (!lite) add(new THREE.Mesh(throatGeo, throatMat), x, -0.66, z, bowl);
    // 受けの底の明かり（入った穴だけ、明るく灯る）
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.06, 0.02) });
    const d = new THREE.Mesh(new THREE.CircleGeometry(C.HOLE_R, lite ? 16 : 28), lamp); d.rotation.x = -Math.PI / 2; d.userData.noMerge = true; add(d, x, -CV.CUP + 0.06, z, bowl);
    lamps.push(lamp);
  }
  // 中央の山のてっぺんの、真鍮の小さな鋲
  add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 8, 0, TAU, 0, Math.PI / 2), brass), 0, croonHeight(0, 0) - 0.06, 0, bowl);

  // ---- 筒：台の中から玉が押し込まれる足もと、透明な筒、口の上の籠 ----
  const TX = CV.TUBE_X, TZ = CV.TUBE_Z, R = L.TUBE_R + 0.2, base = L.TUBE_Y - L.BALL_R - 0.25, lip = L.TUBE_Y + (CV.SLOTS - 2) * CV.STEP + L.BALL_R + 0.2, cage = CV.TOP_Y + L.BALL_R + 0.5;
  const tc = (r0, r1, h, y, mat = chrome, s = lite ? 18 : 36) => add(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, s), mat), TX, y, TZ);
  tc(3.5, 3.8, 0.5, y0 + 0.25);
  tc(2.75, 2.95, base - y0 - 0.5, (base + y0 + 0.5) / 2, black);
  hoop(2.88, 0.08, y0 + 0.5 + (base - y0 - 0.5) * 0.5, brass, TX, TZ);
  tc(R + 0.3, R + 0.36, 0.4, base - 0.1);
  tc(R + 0.3, R + 0.3, 0.34, lip);
  hoop(R + 0.36, 0.1, (base + lip) / 2, chrome, TX, TZ);
  // 足もとの光る輪と、筒の底の明かり（玉が 5 つそろうと、脈を打つ）
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.5) });
  { const t = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.15, 8, lite ? 24 : 48), ringMat); t.rotation.x = Math.PI / 2; t.userData.noMerge = true; add(t, TX, y0 + 0.62, TZ); }
  const tubeGlass = envCube ? glassMaterial(envCube, { gain: 0.9, lod: 0, smear: 0.5, tint: 1 }) : M.clear;
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, lip - base, lite ? 20 : 40, 1, true), tubeGlass); m.renderOrder = 9; m.userData.noMerge = true; if (layer != null) m.layers.set(layer); add(m, TX, (lip + base) / 2, TZ); }
  // 籠：3 本の丸棒と笠。樋へ出る向きだけ、あけてある
  const rail = croonRail(), out = Math.atan2(rail.pts[3].z - rail.pts[0].z, rail.pts[3].x - rail.pts[0].x);
  for (const da of [1.25, Math.PI, -1.25]) { const a = out + da, x = TX + Math.cos(a) * (R + 0.36), z = TZ + Math.sin(a) * (R + 0.36); rod({ x, y: base, z }, { x, y: cage + 0.1, z }, 0.13); }
  tc(R + 0.5, R + 0.44, 0.3, cage + 0.2);
  tc(1.0, R + 0.4, 0.9, cage + 0.8);
  ball({ x: TX, y: cage + 1.55, z: TZ }, 0.62, brass);

  // ---- 樋：2 本の丸棒と、両側の外れ止め。胴の縁から立つ細い柱で受ける ----
  const { pts, iEnd } = rail, half = L.RAIL_GAUGE / 2;
  const off = (p, side, down) => ({ x: p.x + p.tz * side, y: p.y - down, z: p.z - p.tx * side });
  const line = (side, down, r) => {
    const list = []; for (let i = 1; i <= iEnd; i += lite ? 4 : 2) list.push(off(pts[i], side, down));
    list.push(off(pts[iEnd], side, down));
    const curve = new THREE.CatmullRomCurve3(list.map((p) => new THREE.Vector3(p.x, p.y, p.z)), false, 'centripetal', 0.5);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, list.length * (lite ? 1 : 2), r, lite ? 4 : 7, false), chrome); m.castShadow = !lite; fixed.add(m);
    ball(list[0], r); ball(list[list.length - 1], r * 1.5);
  };
  for (const s of [half, -half]) line(s, L.RAIL_DROP, L.RAIL_ROD_R);
  for (const s of [L.RAIL_GUARD, -L.RAIL_GUARD]) line(s, -0.25, 0.12);
  for (let i = 5; i <= iEnd; i += lite ? 12 : 6) {
    const p = pts[i], a = off(p, half, L.RAIL_DROP + 0.14), b = off(p, -half, L.RAIL_DROP + 0.14);
    rod(a, b, 0.08); rod(a, off(p, L.RAIL_GUARD, -0.25), 0.08); rod(b, off(p, -L.RAIL_GUARD, -0.25), 0.08);
  }
  // 柱：樋の内側の丸棒の下に立てる。皿のまわりを巡っているあいだは、胴の縁から
  for (const u of [0.16, 0.3, 0.44, 0.58, 0.72, 0.84]) {
    const i = Math.round(12 + (iEnd - 12) * u), p = pts[i], r = Math.hypot(p.x, p.z);
    if (r < C.R + 1.4) continue;
    const foot = off(p, -half, 0), top = off(p, -half, L.RAIL_DROP + 0.14); // 皿の側の丸棒の下
    rod({ x: foot.x, y: yr, z: foot.z }, top, 0.14); cyl(0.3, 0.36, 0.2, yr + 0.1, chrome, 12).position.set(foot.x, yr + 0.1, foot.z);
  }

  // ---- 行灯の形の揚げ筒：樋をまたぐ黒い箱。外側の 1 本足で、胴の外の台に立つ。紙の窓が、中の明かりで灯る ----
  {
    const gp = pts[rail.iGate], ga = Math.atan2(gp.z, gp.x), gx = Math.cos(ga) * (CV.RAIL_R + 0.1), gz = Math.sin(ga) * (CV.RAIL_R + 0.1), w = 4.9, hTop = gp.y + 2.5, hBot = gp.y - 2.2;
    const g = new THREE.Group(); g.position.set(gx, 0, gz); g.rotation.y = -ga; fixed.add(g); // 箱の x = 皿の外へ向く
    const b = (sx, sy, sz, mat, x, y, z) => add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat), x, y, z, g);
    for (const s of [-1, 1]) { const yb = s > 0 ? y0 : hBot - 0.4; b(0.5, hTop - yb, 3.0, black, s * (w / 2 - 0.25), (hTop + yb) / 2, 0); b(0.06, 2.6, 2.2, M.paper, s * (w / 2 + 0.01), gp.y + 0.1, 0).userData.noMerge = true; for (const dy of [-1.36, 1.46]) b(0.1, 0.12, 2.5, brass, s * (w / 2 + 0.02), gp.y + 0.1 + dy, 0);
      // 黒塗りの桟：縦 3 本と、上寄りに横 1 本
      for (const dz of [-0.55, 0, 0.55]) b(0.07, 2.6, 0.075, black, s * (w / 2 + 0.05), gp.y + 0.1, dz);
      b(0.08, 0.075, 2.2, black, s * (w / 2 + 0.05), gp.y + 0.72, 0); }
    b(w + 0.5, 0.3, 3.5, black, 0, hTop + 0.15, 0); b(w - 0.3, 0.26, 2.6, brass, 0, hTop + 0.42, 0); b(w + 0.9, 0.2, 3.9, black, 0, hTop + 0.64, 0);
    b(w, 0.4, 3.0, black, 0, hBot - 0.2, 0);
    b(1.3, 0.4, 3.6, chrome, w / 2 - 0.25, y0 + 0.2, 0);
  }

  mergeStatic(fixed);

  // 隣の席：動かない飾り
  const stack = new TubeStack(group, layer, lite);
  if (lite) {
    for (const c of balls) stack.push(c), (stack.shift = 0), stack._place();
    return { group };
  }

  // ---- 動くもの：樋を転がる玉、皿の上の玉、穴に収まった玉 ----
  const mk = (parent) => { const m = new THREE.Mesh(orbGeometry, orbMaterial(0)); m.visible = false; if (layer != null) m.layers.set(layer); parent.add(m); return m; };
  const flyMesh = mk(group), dishMesh = mk(group), restMesh = mk(bowl);
  const st = { table: 'base', color: 0, fly: null, hole: -1, rest: 0, glow: 0, show: 0, idleT: 0, hit: -1, sw: 1, shown: false, full: 0, fullTarget: 0, flash: 0, roll: 0, angle: 0, ballA: 0, lampT: new Array(C.HOLES).fill(0), kind: null, speed: 0, ballX: L.CROON_X };
  const tmpC = new THREE.Color(), axis = new THREE.Vector3(), dq = new THREE.Quaternion();
  const KIND_COLOR = { medal: [1.0, 0.62, 0.2], add: [1.0, 0.62, 0.2], tower: [1.0, 0.16, 0.05], ship: [1.0, 0.8, 0.45], jp: [1.0, 0.2, 0.1], end: [0.45, 0.6, 0.9] };
  const view = {
    group, stack, state: st, rim,
    get color() { return st.color; },
    // 落としたオーブが、筒へ入ってくる
    push(color) { stack.push(color); },
    setFull(on) { st.fullTarget = on ? 1 : 0; },
    drain() { stack.drain(); },
    // 抽選の玉を投げ込む（first = 筒の上の玉が樋を下る。それ以外は、揚げ筒から出てくる）。dur = 皿に入るまでの秒数
    // 玉の色は、筒からあふれた玉の色を、その回の終わりまで使う（同じ玉が、戻ってきて投げ込まれる）
    throwBall(first, dur, fallback = 0) {
      let i0 = rail.iGate;
      if (first) { const c = stack.take(); if (c !== null) { st.color = c; i0 = 0; } else st.color = fallback; }
      st.hole = -1; st.hit = -1; restMesh.visible = false; st.kind = null;
      const need = rail.time - rail.pts[i0].t;
      st.fly = { i: i0, t0: rail.pts[i0].t, t: -Math.max(0, dur - need), k: Math.max(1, need / Math.max(0.05, dur)) }; // 余った時間は、出る前に待つ
      flyMesh.material = orbMaterial(st.color); flyMesh.quaternion.identity();
      return need;
    },
    // 抽選の種類と穴の中身（croonStart の table / holes）。変わったら、絵を描き替えて、光の輪でひらく
    setTable(table, holes) {
      st.show = 1; st.idleT = 0;
      const t = dishTex(table, holes); if (bowlMat.map === t && st.shown) return;
      st.shown = true; st.table = table; bowlMat.map = bowlMat.emissiveMap = t; st.sw = 0; st.flash = Math.max(st.flash, 0.5);
      const c = table === 'base' ? [0.55, 0.75, 1.0] : table === 'tall' ? [1.0, 0.85, 0.45] : [1.0, 0.45, 0.2]; glow.uCvTone.value.setRGB(c[0], c[1], c[2]);
    },
    // 穴に入った
    drop(hole) { st.hole = hole; st.rest = 0; restMesh.material = orbMaterial(st.color); },
    result(kind, hole = st.hole) { st.kind = kind; st.hit = hole; st.flash = 1; const c = KIND_COLOR[kind] || WARM; rim.uniforms.uColor.value.setRGB(c[0], c[1], c[2]); },
    end() { st.hole = -1; st.kind = null; st.idleT = 2.6; }, // 結果を少し見せてから、待機中の絵へ戻る
    update(dt, cr) {
      stack.update(dt);
      st.angle = cr ? cr.angle : st.angle + C.SPIN * dt;
      bowl.rotation.y = -st.angle;
      // 樋の玉
      let lightP = null;
      if (st.fly) {
        const f = st.fly; f.t += dt * f.k;
        if (cr && cr.ball) st.fly = null; // 皿に入った（ここからは、届いた位置で描く）
        else if (f.t >= 0) {
          const tt = f.t0 + f.t; let i = f.i; while (i < pts.length - 2 && pts[i + 1].t < tt) i++;
          f.i = i;
          const a = pts[i], b = pts[i + 1], u = Math.min(1, Math.max(0, (tt - a.t) / Math.max(1e-5, b.t - a.t)));
          const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u, pm = flyMesh.position;
          if (flyMesh.visible) { const dx = x - pm.x, dz = z - pm.z, d = Math.hypot(dx, dz); if (d > 1e-4) { axis.set(dz / d, 0, -dx / d); flyMesh.quaternion.premultiply(dq.setFromAxisAngle(axis, d / L.BALL_R)); } }
          pm.set(x, y, z); flyMesh.visible = tt < rail.time + 0.08;
          lightP = pm;
        }
      }
      if (!st.fly || st.fly.t < 0) flyMesh.visible = false;
      // 皿の上の玉
      const b = cr && cr.ball;
      dishMesh.visible = !!b;
      let speed = 0;
      if (b) {
        const px = dishMesh.position.x, pz = dishMesh.position.z;
        if (st.wasBall) speed = Math.hypot(b[0] - px, b[2] - pz) / Math.max(dt, 1e-3);
        dishMesh.position.set(b[0], CV.Y0 + b[1], b[2]); dishMesh.quaternion.set(b[3], b[4], b[5], b[6]);
        dishMesh.material = orbMaterial(st.color);
        st.ballA = Math.atan2(b[2], b[0]); lightP = dishMesh.position;
      }
      st.wasBall = !!b;
      st.speed += (speed - st.speed) * (1 - Math.exp(-dt * 12));
      st.ballX = L.CROON_X + (b ? b[0] : 0);
      // 穴に収まった玉（皿と一緒に回る）
      if (st.hole >= 0) {
        st.rest = Math.min(1, st.rest + dt / 0.16);
        const a = (st.hole * TAU) / C.HOLES;
        restMesh.visible = true; restMesh.position.set(Math.cos(a) * C.HOLE_AT, -C.BALL_R * 0.6 + (CV.REST_Y + C.BALL_R * 0.6) * st.rest, Math.sin(a) * C.HOLE_AT);
      } else if (restMesh.visible) { restMesh.position.y -= 26 * dt; if (restMesh.position.y < -CV.CUP - 1.2) restMesh.visible = false; }
      // 灯り：縁の輪は玉を追い、入った穴の底が灯る
      const roll = b ? 1 : 0;
      st.roll += (roll - st.roll) * (1 - Math.exp(-dt * 6)); st.flash *= Math.exp(-dt * 1.6);
      rim.uniforms.uBall.value = st.ballA; rim.uniforms.uRoll.value = st.roll; rim.uniforms.uFlash.value = st.flash;
      for (let i = 0; i < C.HOLES; i++) {
        const on = i === st.hole ? 1 : 0; st.lampT[i] += (on - st.lampT[i]) * (1 - Math.exp(-dt * 10));
        const k = st.lampT[i], c = ORB_COLORS[st.color], pulse = 0.75 + 0.25 * Math.sin(ledTime.value * 9);
        lamps[i].color.setRGB(0.1 + c.r * 3.2 * k * pulse, 0.06 + c.g * 3.2 * k * pulse, 0.02 + c.b * 3.2 * k * pulse);
      }
      // 玉の明かりが皿にうつる
      st.glow += ((lightP && b ? 1 : 0) - st.glow) * (1 - Math.exp(-dt * 10));
      if (lightP && b) glow.uGlowP.value.set(L.CROON_X + lightP.x, lightP.y, L.CROON_Z + lightP.z);
      tmpC.copy(ORB_COLORS[st.color]).multiplyScalar(1.6 * st.glow); glow.uGlowC.value.copy(tmpC); glow.uCvBall.value = st.glow;
      // 皿の画面：抽選のあいだだけ中身を映す
      if (st.idleT > 0) { st.idleT -= dt; if (st.idleT <= 0) { st.show = 0; st.hit = -1; } }
      glow.uCvShow.value += (st.show - glow.uCvShow.value) * (1 - Math.exp(-dt * 3)); glow.uCvRoll.value = st.roll; glow.uCvHit.value = st.hit;
      st.sw = Math.min(1, st.sw + dt / 0.7); glow.uCvSwitch.value = st.sw;
      // 筒：5 つそろうと、足もとの輪と筒が脈を打つ
      st.full += (st.fullTarget - st.full) * (1 - Math.exp(-dt * 8));
      const k = st.full, blink = 0.6 + 0.4 * Math.sin(ledTime.value * 22);
      ringMat.color.setRGB(1.5 + k * 4 * blink, 0.9 + k * 3.0 * blink, 0.36 + k * 1.2 * blink);
      if (tubeGlass.uniforms) tubeGlass.uniforms.uGlow.value.setRGB(0.16 * k * blink, 0.12 * k * blink, 0.04 * k * blink);
    },
  };
  return view;
}
