// 中央クルーンのまわりの水面と、そこを流れる灯籠。台の屋根（庇）の上いっぱいに広がる。中央のカメラで映すあいだだけ見える（centerview.js の group に入れる）。
// 灯籠はゆっくり塔をまわり、水面には、その明かりが揺れて映る（鏡の撮影はせず、灯籠の位置から計算で描く）。
import * as THREE from 'three';
import { L } from './layout.js';
import { INK, F_MINCHO, makeCanvas, rng } from './lettering.js';

const COS30 = Math.cos(Math.PI / 6), TAU = Math.PI * 2;
const P = { N: 54, Y: 45.62, EDGE: L.HEX_APOTHEM, R0: 38.5, R1: L.HEX_APOTHEM - 4, W: 2.6, H: 4.5, TURN: 0.012 }; // 灯籠の数、水面の高さ、水面の縁、灯籠の流れる範囲、灯籠の幅と高さ、まわる速さ（ラジアン/秒）

// 灯籠の紙（左から、字のある面、字の無い面、上の口）
function paperArt() {
  const S = 256, [c, x] = makeCanvas(S * 3, S);
  const g = x.createRadialGradient(S / 2, S * 0.66, 10, S / 2, S * 0.6, S * 0.72);
  g.addColorStop(0, '#fff0c4'); g.addColorStop(0.45, '#f6bd66'); g.addColorStop(1, '#a8521a');
  const w = S * 0.065;
  for (let k = 0; k < 2; k++) {
    x.save(); x.translate(k * S, 0); x.fillStyle = g; x.fillRect(0, 0, S, S);
    // 面は縦長なので、字は、そのぶん縦を縮めて描いておく
    if (k === 0) { x.save(); x.translate(S / 2, S * 0.47); x.scale(1, P.W / P.H); x.fillStyle = INK.sumi; x.font = `400 ${S * 0.72}px ${F_MINCHO}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('灯', 0, 0); x.restore(); }
    x.fillStyle = '#120a06'; x.fillRect(0, 0, S, w * 0.7); x.fillRect(0, S - w, S, w); x.fillRect(0, 0, w, S); x.fillRect(S - w, 0, w, S);
    if (k === 1) { x.fillRect(S / 2 - w * 0.2, 0, w * 0.4, S); for (const v of [0.33, 0.66]) x.fillRect(0, S * v, S, w * 0.28); } // 桟
    x.restore();
  }
  // 上の口：木の枠の中で、火が明るい
  x.translate(S, 0); x.fillStyle = '#120a06'; x.fillRect(S, 0, S, S);
  const h = x.createRadialGradient(S * 1.5, S / 2, 4, S * 1.5, S / 2, S * 0.5);
  h.addColorStop(0, '#fff6da'); h.addColorStop(0.35, '#ffce7a'); h.addColorStop(1, '#4a1c08');
  x.fillStyle = h; x.fillRect(S + w * 1.4, w * 1.4, S - w * 2.8, S - w * 2.8);
  return c;
}

export function buildPond() {
  const group = new THREE.Group(), rnd = rng(417);
  // 灯籠の置き場所：互いに離して散らす（みな同じ速さでまわるので、ぶつからない）
  const list = [];
  for (let gap = 9.6, miss = 0; list.length < P.N;) {
    const r = Math.sqrt(P.R0 ** 2 + (P.R1 ** 2 - P.R0 ** 2) * rnd()), a = rnd() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (list.some((q) => Math.hypot(q.x - x, q.z - z) < gap)) { if (++miss > 300) { gap *= 0.95; miss = 0; } continue; }
    list.push({ x, z, r, a, yaw: rnd() * TAU, ph: rnd() * TAU, red: rnd() < 0.2 });
  }
  const spots = list.map(() => new THREE.Vector4());
  const U = { uSpot: { value: spots }, uPondT: { value: 0 }, uPondGain: { value: 1 } };
  // ---- 水面 ----
  const water = new THREE.MeshBasicMaterial({ color: 0x000000 });
  water.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPondW;').replace('#include <project_vertex>', '#include <project_vertex>\nvPondW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vPondW;\nuniform vec4 uSpot[${P.N}];\nuniform float uPondT, uPondGain;`)
      .replace('#include <opaque_fragment>', `{
        vec2 q = vPondW.xz; vec3 v = normalize(vPondW - cameraPosition); float hd = max(length(v.xz), 1e-3), tn = -v.y / hd; vec2 u = v.xz / hd, s = vec2(-u.y, u.x);
        // さざ波（向きの違う波を重ねる）
        float t = uPondT;
        float w1 = sin(dot(q, vec2(0.9, 0.5)) + t * 1.1), w2 = sin(dot(q, vec2(-0.6, 1.3)) - t * 1.4 + w1), w3 = sin(dot(q, vec2(0.4, 3.1)) + t * 2.0 + w2 * 1.4), w4 = sin(dot(q, vec2(2.7, -1.2)) - t * 1.7 + w1);
        float side = (w1 + w2) * 0.10 + (w3 + w4) * 0.13, lift = w3 * 0.5 + w2 * 0.35;
        vec3 c = vec3(0.0035, 0.007, 0.014) * (1.0 + 0.45 * w2 * w3);
        for (int i = 0; i < ${P.N}; i++) {
          vec2 d = uSpot[i].xy - q; float d2 = dot(d, d);
          if (d2 > 150.0) continue;
          float al = dot(d, u), ht = al * tn + lift * smoothstep(0.0, 3.0, al), la = dot(d, s) + side * clamp(al, 0.0, 4.0);
          float body = (1.0 - smoothstep(0.9, 2.1, abs(la))) * smoothstep(0.1, 1.0, ht) * (1.0 - smoothstep(2.6, 7.0, ht)) * step(0.0, al);
          vec3 tone = mix(vec3(1.0, 0.50, 0.16), vec3(1.0, 0.16, 0.05), uSpot[i].w);
          c += tone * uSpot[i].z * (body * 0.42 * (0.72 + 0.28 * w3) + 0.055 * exp(-d2 * 0.05) * (1.0 + 0.5 * w4));
        }
        outgoingLight = c * uPondGain; }
        #include <opaque_fragment>`);
  };
  water.customProgramCacheKey = () => 'pond';
  const hexGeo = new THREE.CircleGeometry(P.EDGE / COS30, 6); hexGeo.rotateX(-Math.PI / 2);
  const wm = new THREE.Mesh(hexGeo, water); wm.position.y = P.Y; group.add(wm);
  // ---- 縁：朱塗りの低い框と、真鍮の細い筋 ----
  const shu = new THREE.MeshStandardMaterial({ color: 0x7a1509, roughness: 0.35, emissive: 0x2a0602, emissiveIntensity: 1 }), brass = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26, emissive: 0x3a2408 });
  const len = (2 * P.EDGE * Math.tan(Math.PI / 6));
  for (let k = 0; k < 6; k++) {
    const f = new THREE.Group(); f.rotation.y = (k * Math.PI) / 3; group.add(f);
    const a = new THREE.Mesh(new THREE.BoxGeometry(len + 0.9, 1.5, 1.6), shu); a.position.set(0, P.Y + 0.4, P.EDGE); f.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(len + 0.9, 0.16, 0.3), brass); b.position.set(0, P.Y + 1.2, P.EDGE - 0.6); f.add(b);
  }
  // ---- 灯籠：紙の箱と、木の浮き ----
  const tex = new THREE.CanvasTexture(paperArt()); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const bg = new THREE.BoxGeometry(P.W, P.H, P.W), uv = bg.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const f = i >> 2, k = f === 2 || f === 3 ? 2 : f < 2 ? 1 : 0; uv.setX(i, (uv.getX(i) + k) / 3); }
  const paper = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: tex }), P.N);
  const raft = new THREE.InstancedMesh(new THREE.BoxGeometry(P.W + 1.0, 0.45, P.W + 1.0), new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.7 }), P.N);
  paper.frustumCulled = raft.frustumCulled = false; group.add(paper, raft);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  let t = 0;
  const view = {
    group,
    // gain = 明るさ（SJP の直前は、ほかの灯りと一緒に落ちる）
    update(dt, gain = 1) {
      t += dt; U.uPondT.value = t; U.uPondGain.value = gain;
      list.forEach((o, i) => {
        const a = o.a - t * P.TURN, r = o.r + 0.6 * Math.sin(t * 0.23 + o.ph), x = Math.cos(a) * r, z = Math.sin(a) * r, fl = 0.9 + 0.07 * Math.sin(t * 5.3 + o.ph * 3) + 0.05 * Math.sin(t * 11.7 + o.ph);
        q.setFromEuler(e.set(0.03 * Math.sin(t * 0.9 + o.ph), o.yaw + 0.25 * Math.sin(t * 0.17 + o.ph), 0.03 * Math.cos(t * 0.8 + o.ph)));
        const y = P.Y + 0.08 * Math.sin(t * 1.1 + o.ph);
        raft.setMatrixAt(i, m.compose(p.set(x, y + 0.15, z), q, one));
        paper.setMatrixAt(i, m.compose(p.set(x, y + 0.37 + P.H / 2, z), q, one));
        const g = fl * gain * 0.95; paper.setColorAt(i, o.red ? col.setRGB(g, g * 0.36, g * 0.22) : col.setRGB(g, g * 0.9, g * 0.78));
        spots[i].set(x, z + L.CENTER_Z, fl, o.red ? 1 : 0);
      });
      paper.instanceMatrix.needsUpdate = raft.instanceMatrix.needsUpdate = true; paper.instanceColor.needsUpdate = true;
    },
  };
  view.update(0);
  return view;
}

// ---- 皿の穴の口金：穴の内側の、旋盤で挽いた真鍮の筒。口もとが明るく、奥へ向かって闇に沈む（大小どちらのクルーンでも使う）----
export const THROAT = 1.25; // 照りの強さ
let throatTex = null;
function throatArt() {
  const W = 512, H = 128, [c, x] = makeCanvas(W, H), rnd = rng(88);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f2c878'); g.addColorStop(0.18, '#b27c34'); g.addColorStop(0.55, '#4a2c0c'); g.addColorStop(1, '#000000');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,232,170' : '20,10,0'},${0.05 + rnd() * 0.12})`; x.fillRect(0, y, W, 1); }
  // まわりの明かりの照り返し（丸い面なので、縦の帯になる）
  x.globalCompositeOperation = 'multiply';
  const s = x.createLinearGradient(0, 0, W, 0); for (let i = 0; i <= 16; i++) { const u = i / 16, v = Math.round(255 * (0.5 + 0.3 * Math.sin(u * TAU * 2 + 0.6) + 0.2 * Math.sin(u * TAU * 3))); s.addColorStop(u, `rgb(${v},${v},${v})`); }
  x.fillStyle = s; x.fillRect(0, 0, W, H);
  return c;
}
export function throatMaterial() {
  if (!throatTex) { throatTex = new THREE.CanvasTexture(throatArt()); throatTex.colorSpace = THREE.SRGBColorSpace; throatTex.wrapS = THREE.RepeatWrapping; }
  return new THREE.MeshStandardMaterial({ color: 0x6b4a1c, map: throatTex, metalness: 0.9, roughness: 0.35, emissive: 0xffffff, emissiveMap: throatTex, emissiveIntensity: THROAT, side: THREE.BackSide });
}
export const throatGeometry = (r, depth, seg = 40) => new THREE.CylinderGeometry(r, r * 0.985, depth, seg, 1, true);
