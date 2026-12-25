// 中央の巨大クルーンの見た目：塔のてっぺん（庇の穴の中）に据えた大きな水盤と、その真上に下がる大提灯。
// 皿は面ぜんたいが液晶で、8 つの穴の中身（centerStart の holes）を映す。提灯の口から出た大玉が、丸棒の樋をひとまわり下って、皿の奥（O.ENTRY）へ飛び込む。
// 皿のまわりには、各席を向いた SJP の表示器（7 セグメント）。抽選そのもの（玉の動き・入った穴）は croon.js と center.js が決める。ここは、届いた状態を映すだけ。
// 席からは庇に隠れて見えないので、中央のカメラで映すあいだだけ group を見せる（main.js）。
//   座標 … group の原点は塔の中心（x = 0、z = L.CENTER_Z）の床。皿は ZV.Y0 が穴の並ぶ谷（角度は x = cos、z = sin）
// このファイルには、塔の胴の水門（大滝。buildFallsGate）と、中央のカメラの画面に重ねる字（CenterOverlay）も置く。
import * as THREE from 'three';
import { L } from './layout.js';
import { CENTER_DISH, croonHeight } from './croon.js';
import { ODDS } from './odds.js';
import { glassMaterial } from './cabinet.js';
import { mergeStatic } from './merge.js';
import { ledTime, WARM, ledStrip, ledPanelGLSL } from './leds.js';
import { drawCenterDish, lanternCanvas, sjpFaceCanvas, SJP_FACE, gateCanvas } from './centerart.js';
import { makeCanvas } from './lettering.js';
import { buildPond, THROAT, throatMaterial, throatGeometry } from './pond.js';

const C = CENTER_DISH, TAU = Math.PI * 2, COS30 = Math.cos(Math.PI / 6);
const H = (r, a = 0) => croonHeight(r, a, C);
export const ZV = {
  Y0: 50.0, // 穴の並ぶ谷の高さ（塔のてっぺんの上）
  DECK_Y: 45.45, // 庇の上面にかぶせる、六角の台の下面
  DRUM_R: C.R + 2.4, // 皿を載せた胴の半径
  CUP: 7.4, REST_Y: -2.3, // 穴の受けの深さと、入った玉が止まる高さ（玉の中心。谷から）
  LANT: 27.5, // 大提灯の下の口輪の下面（谷から）
  LANT_R0: 7.6, LANT_R1: 13.4, LANT_H: 27, // 提灯の口の半径、胴のいちばん太い所、胴の高さ
  SKIRT: { a0: 22.7, y0: 49.0, a1: 30.6, y1: 46.35 }, // 胴のまわりを一周する六角の斜面：上の縁と下の縁の、中心から辺までの距離と高さ。SJP の表示はこの面に埋め込む
  GOLD: new THREE.Color(1.0, 0.66, 0.2), // 大玉の色（金）
};
ZV.RIM_Y = ZV.Y0 + H(C.R); // 皿の外の縁
ZV.WALL_TOP = ZV.RIM_Y + C.WALL_H;
ZV.LANT_Y = ZV.Y0 + ZV.LANT;

// 樋の道筋（玉の中心が通る線。皿の中心が原点、高さは谷から）。提灯の口から真下へ出て、皿の上を左回り（角度の増える向き）に 1 周あまり、
// 外へ広がりながら下り、端から飛び出して、皿へ入る所（角度 O.ENTRY）へ落ちる。
// 返すもの：{ pts: [{ x, y, z, tx, tz, t: そこまでの秒数 }], iStart: 丸棒の始まる点, iEnd: 丸棒の終わる点 }
let railCache = null;
export function centerRail() {
  if (railCache) return railCache;
  const E = ODDS.CENTER.ENTRY, rL = C.R - C.BALL_R - 0.15, yL = H(rL) + C.BALL_R + 1.2; // croon.js の launch と同じ所
  const aEnd = E - 1.05, yEnd = yL + 6.2, r0 = 3.3, yTop = ZV.LANT - 2.2 - C.BALL_R - 0.25, aS = aEnd - TAU * 1.08;
  const raw = [], x0 = Math.cos(aS) * r0, z0 = Math.sin(aS) * r0, nd = 6, n = 150;
  for (let i = 0; i < nd; i++) raw.push({ x: x0, z: z0, y: yTop + 9 * (1 - i / nd) }); // 提灯の中から、口を抜けて落ちてくる
  const iStart = raw.length;
  for (let i = 0; i <= n; i++) { const s = i / n, a = aS + (aEnd - aS) * s, r = r0 + (rL - r0) * s * (2 - s); raw.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); }
  const iEnd = raw.length - 1;
  // 高さ：道のりに比例して下る
  let len = 0; const acc = [];
  for (let i = iStart; i <= iEnd; i++) { if (i > iStart) len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z); acc[i] = len; }
  for (let i = iStart; i <= iEnd; i++) raw[i].y = yTop - (yTop - yEnd) * (acc[i] / len);
  // 端から飛び出して、皿へ入る所まで（放物線）
  const m = 16;
  for (let i = 1; i <= m; i++) { const u = i / m, a = aEnd + (E - aEnd) * u; raw.push({ x: Math.cos(a) * rL, z: Math.sin(a) * rL, y: yEnd + (yL - yEnd) * u * u }); }
  // 進む向きと、転がる玉の速さから決まる時刻
  let t = 0;
  const pts = raw.map((p, i) => {
    const j = Math.max(i, iStart), q = raw[Math.min(raw.length - 1, j + 1)], o = raw[Math.max(iStart, j - 1)], dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz) || 1;
    if (i) {
      const pr = raw[i - 1], ds = Math.hypot(p.x - pr.x, p.y - pr.y, p.z - pr.z), ym = (p.y + pr.y) / 2;
      const v = i < iStart ? Math.sqrt(400 + 1960 * (yTop + 9 - ym)) : Math.sqrt(30 * 30 + 1400 * Math.max(0, yTop - Math.max(ym, yEnd)) + 1960 * Math.max(0, yEnd - ym));
      t += ds / v;
    }
    return { x: p.x, y: p.y, z: p.z, tx: dx / d, tz: dz / d, t };
  });
  return (railCache = { pts, iStart, iEnd, time: t, mouth: { x: x0, z: z0 }, yTop });
}

// 縁の灯り：乳白の拡散板の輪（小クルーンと同じ作り）。玉が回っているあいだは、玉のいる方角が明るくなって、玉を追いかける
function rimLight() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: ledTime, uBall: { value: 0 }, uRoll: { value: 0 }, uFlash: { value: 0 }, uColor: { value: new THREE.Color(...WARM) }, uIdle: { value: 0.4 }, uLit: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBall, uRoll, uFlash, uIdle, uLit; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float a = 1.5707963 - vUv.x * 6.2831853;
        float d = abs(mod(a - uBall + 3.14159265, 6.2831853) - 3.14159265);
        float prof = smoothstep(1.0, 0.45, abs(vUv.y - 0.5) * 2.0);
        float on = uIdle * (0.85 + 0.15 * sin(uTime * 0.9 + a));
        on = mix(on, 0.18 + 1.5 * exp(-d * d * 2.6), uRoll);
        on += uFlash * (0.7 + 0.6 * pow(0.5 + 0.5 * sin(a * 8.0 - uTime * 9.0), 2.0));
        vec3 warm = vec3(${WARM.map((v) => v.toFixed(2)).join(', ')});
        gl_FragColor = vec4(mix(warm, uColor, min(1.0, uFlash * 1.4)) * on * 3.0 * prof * uLit + vec3(0.03, 0.028, 0.024) * prof, 1.0);
      }`,
  });
}

// 7 セグメントの表示器（4 桁。上の桁の 0 は出さない）。数字はシェーダーが描くので、数え上がっても絵を送り直さない。
// w・h = 板の大きさ（cm）、dh = 数字の高さ（cm）。桁は、本物の 4 桁の部品のように詰めて並べる
function segmentMaterial(w, h, dh) {
  return new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, // 光だけを足す（板の四角が、ガラスから浮いて見えないように）
    uniforms: { uValue: { value: 0 }, uGain: { value: 1 }, uTime: ledTime, uBlink: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uValue, uGain, uTime, uBlink; varying vec2 vUv;
      // 両端のとがった棒。x = 棒の芯からの隔たり、y = 棒に沿った位置（0〜1）
      vec2 seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); vec2 d = abs(pa - ba * h); return vec2(d.x + d.y, h); }
      void main() {
        const int MASK[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
        const float PITCH = 0.70, W = 0.225, T = 0.43, G = 0.082, R = 0.068; // 数字の高さを 1 とした、桁の送り・棒の芯の位置・継ぎ目・棒の太さの半分
        vec2 p = (vUv - 0.5) * vec2(${(w / dh).toFixed(4)}, ${(h / dh).toFixed(4)});
        p.x -= p.y * 0.11; // 少し右へ倒す
        float cx = p.x / PITCH + 2.0, fi = floor(cx), inside = step(0.0, cx) * step(cx, 4.0);
        fi = clamp(fi, 0.0, 3.0); p.x = (cx - fi - 0.5) * PITCH;
        float pw = pow(10.0, 3.0 - fi);
        int digit = int(mod(floor(uValue / pw + 0.001), 10.0));
        float shown = (uValue >= pw || fi > 2.5) ? 1.0 : 0.0;
        vec2 A[7]; vec2 B[7];
        A[0] = vec2(-W + G, T); B[0] = vec2(W - G, T);
        A[1] = vec2(W, T - G); B[1] = vec2(W, G);
        A[2] = vec2(W, -G); B[2] = vec2(W, -T + G);
        A[3] = vec2(-W + G, -T); B[3] = vec2(W - G, -T);
        A[4] = vec2(-W, -G); B[4] = vec2(-W, -T + G);
        A[5] = vec2(-W, T - G); B[5] = vec2(-W, G);
        A[6] = vec2(-W + G, 0.0); B[6] = vec2(W - G, 0.0);
        float aa = clamp(fwidth(p.y) * 0.9, 0.003, 0.03), body = 0.0, core = 0.0, off = 0.0, halo = 0.0;
        for (int k = 0; k < 7; k++) {
          vec2 d = seg(p, A[k], B[k]);
          float m = smoothstep(R + aa, R - aa, d.x), on = shown * float((MASK[digit] >> k) & 1), u = (d.y - 0.5) * 2.0;
          body = max(body, m * on * (1.0 - 0.22 * u * u)); // 棒の両端は、少し暗い
          core = max(core, on * smoothstep(R * 0.95, 0.0, d.x) * (1.0 - 0.5 * u * u));
          halo = max(halo, on * smoothstep(0.17, 0.03, d.x));
          off = max(off, m * (1.0 - on));
        }
        float g = uGain * mix(1.0, 0.35 + 0.65 * step(0.0, sin(uTime * 13.0)), uBlink);
        vec3 c = vec3(1.0, 0.27, 0.025) * body * 1.25 * g + vec3(0.75, 0.42, 0.12) * core * body * 0.75 * g + vec3(1.0, 0.22, 0.02) * halo * halo * 0.07 * g + vec3(0.034, 0.017, 0.012) * off;
        gl_FragColor = vec4(c * inside, 1.0);
      }`,
  });
}

// 表示の上下に並ぶ電球。uv.x = 並びの番号（0 = まんなか）。ふだんは 3 つに 1 つがゆっくり送られ、
// uRun = SJP が増えているあいだ、両端からまんなかの数字へ走る。uJp = 当たり、ぜんぶが交互にまたたく
function bulbMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: ledTime, uRun: { value: 0 }, uJp: { value: 0 }, uGain: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uRun, uJp, uGain; varying vec2 vUv;
      void main() {
        float id = floor(vUv.x + 0.5); vec2 c = vec2(vUv.x - id, vUv.y); // 1 = 電球の間隔
        float d = length(c), aa = fwidth(vUv.y) + 0.01, glass = smoothstep(0.30 + aa, 0.30 - aa, d);
        float on = mix(0.13, 0.95, step(fract((id - floor(uTime * 2.2)) / 3.0), 0.2));
        on = mix(on, 0.10 + 1.45 * pow(fract((abs(id) + uTime * 17.0) / 6.0), 2.5), uRun);
        on = mix(on, 0.2 + 1.2 * step(0.5, fract((id + floor(uTime * 8.0)) * 0.5)), uJp);
        vec3 e = vec3(1.0, 0.60, 0.20) * on * (glass * (0.75 + 1.5 * smoothstep(0.24, 0.0, d)) + 0.20 * exp(-d * d * 9.0));
        gl_FragColor = vec4(e * uGain * 1.5 + vec3(0.05, 0.007, 0.003) + vec3(0.05, 0.03, 0.015) * glass, 1.0);
      }`,
  });
}

// 大提灯の紙：中の灯りが透ける。uLit = 灯りの強さ、uBurn = 下から燃え上がるように灯る進み（1 = ぜんぶ灯っている）、uFire = 炎のゆらぎ
function lanternMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: map }, uLit: { value: 1 }, uBurn: { value: 1 }, uFire: { value: 0 }, uTime: ledTime },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float uLit, uBurn, uFire, uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 paper = texture2D(tMap, vUv).rgb;
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        // 中の灯り：正面ほど明るく、縁は紙を斜めに通るので暗い。上下の口輪の近くも、少し暗い
        float glow = mix(0.32, 1.2, pow(ndv, 1.3)) * (0.72 + 0.28 * sin(vUv.y * 3.14159));
        float wave = 0.03 * sin(vUv.x * 37.0 + uTime * 6.0) + 0.02 * sin(vUv.x * 71.0 - uTime * 9.0);
        float lit = smoothstep(uBurn * 1.12 - 0.02, uBurn * 1.12 - 0.1, vUv.y + wave);
        float front = exp(-pow((vUv.y + wave - uBurn * 1.12 + 0.06) * 16.0, 2.0)) * step(uBurn, 0.999);
        float flick = 1.0 + uFire * (0.16 * sin(uTime * 17.0 + vUv.y * 7.0) + 0.12 * sin(uTime * 29.0 + vUv.x * 19.0) + 0.1 * sin(uTime * 7.3));
        vec3 c = paper * vec3(2.3, 1.05, 0.6) * glow * lit * uLit * flick;
        c += vec3(1.0, 0.5, 0.1) * front * 1.2 * min(uLit, 1.0);
        c += paper * 0.03 + paper * 0.05 * pow(1.0 - ndv, 2.0); // 消えていても、紙の朱はうっすら見える
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

let sharedMats = null;
function mats() {
  return (sharedMats ||= {
    chrome: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.07 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06 }),
    matte: new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.6, metalness: 0.2 }),
    cup: new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.55, side: THREE.BackSide }),
  });
}
// 大玉：透明な殻の中に、金の芯が光る（オーブと同じ作りで、色だけが金）
let goldMat = null;
function goldBall() {
  if (goldMat) return goldMat;
  const c = ZV.GOLD;
  const mat = new THREE.MeshPhysicalMaterial({ color: c.clone().multiplyScalar(0.06), emissive: c, emissiveIntensity: 1.0, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBallTime = ledTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBallTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float f = saturate(dot(normal, normalize(vViewPosition)));
          float b = sqrt(max(0.0, 1.0 - f * f));
          float pulse = 0.9 + 0.1 * sin(uBallTime * 2.4);
          float core = smoothstep(0.66, 0.30, b), hot = smoothstep(0.34, 0.0, b), haze = 0.16 + 0.30 * (1.0 - b), rim = pow(b, 6.0) * 0.55;
          totalEmissiveRadiance = totalEmissiveRadiance * (core * 2.6 + haze + rim) * pulse + vec3(1.0) * hot * 1.6 * pulse; }`);
  };
  mat.customProgramCacheKey = () => 'ballgold';
  return (goldMat = mat);
}

// 中央クルーンをひとつ作る。layer = 置く層（映り込みの撮影に写さない層）
export function buildCenter(renderer, { envCube, layer = null } = {}) {
  const M = mats(), { chrome, brass, black } = M;
  const group = new THREE.Group();
  group.position.set(0, 0, L.CENTER_Z);
  group.visible = false;
  const fixed = new THREE.Group(); group.add(fixed);
  const seg = 96;
  const add = (m, x = 0, y = 0, z = 0, parent = fixed) => { m.position.set(x, y, z); parent.add(m); return m; };
  const cyl = (r0, r1, h, y, mat = chrome, s = seg, open = false) => add(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, s, 1, open), mat), 0, y, 0);
  const hoop = (r, tr, y, mat = chrome, x = 0, z = 0) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, tr, 10, seg), mat); t.rotation.x = Math.PI / 2; return add(t, x, y, z); };
  const rod = (a, b, r, mat = chrome) => {
    const va = new THREE.Vector3(a.x, a.y, a.z), vb = new THREE.Vector3(b.x, b.y, b.z), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 8), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    fixed.add(m); return m;
  };
  const ball = (p, r, mat = chrome) => add(new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6), mat), p.x, p.y, p.z);
  const hexM = (apothem, h, y, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(apothem / COS30, apothem / COS30, h, 6), mat); m.rotation.y = Math.PI / 6; return add(m, 0, y, 0); };

  // ---- 六角の台（庇の穴をふさぐ）と、胴：黒い艶の太鼓に、メッキの台輪と真鍮の帯。上の縁の下に、乳白の灯りの輪 ----
  const D = ZV.DRUM_R, y0 = ZV.DECK_Y + 0.45, yr = ZV.RIM_Y;
  hexM(31, 0.45, ZV.DECK_Y + 0.225, black);
  hexM(31.3, 0.16, ZV.DECK_Y + 0.1, brass);
  // 胴の足もとを一周する、六角の斜面。6 つの面は切れ目なくつながり、各面に SJP の表示が埋まる。稜線には、細い管の灯りが走る
  const K = ZV.SKIRT, sN = Math.hypot(K.a1 - K.a0, K.y0 - K.y1), sTilt = Math.atan2(K.y0 - K.y1, K.a1 - K.a0), sA = (K.a0 + K.a1) / 2, sY = (K.y0 + K.y1) / 2, T30 = Math.tan(Math.PI / 6);
  hexM(K.a1, K.y1 - y0, (K.y1 + y0) / 2, black);
  hexM(K.a1 + 0.12, 0.14, K.y1 - 0.09, brass);
  hexM(K.a0, 0.3, K.y0 - 0.15, black);
  // 斜面に沿った座標（x = 横、y = 斜面を上る向き、0 = 面のまんなか）での、面の半分の幅。inset = 稜線から控える量
  const faceHalf = (y, inset = 0) => (sA - y * Math.cos(sTilt)) * T30 - inset;
  const quad = (yb, yt, inset, z, mat, parent) => { // 面と同じ形（台形）の板。絵は、面の座標のまま貼る
    const b = faceHalf(yb, inset), t = faceHalf(yt, inset), g = new THREE.BufferGeometry(), W = SJP_FACE.w, Hh = SJP_FACE.h, P = [[-b, yb], [b, yb], [t, yt], [-t, yt]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [x, y, z]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => [0, 0, 1]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap(([x, y]) => [x / W + 0.5, y / Hh + 0.5]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return add(new THREE.Mesh(g, mat), 0, 0, 0, parent);
  };
  for (let k = 0; k < 6; k++) {
    const f = new THREE.Group(); f.rotation.y = ((k + 0.5) * Math.PI) / 3; fixed.add(f);
    const r0 = K.a0 / COS30, r1 = K.a1 / COS30, len = Math.hypot(r1 - r0, K.y0 - K.y1);
    const e = new THREE.Group(); e.position.set(0, sY, (r0 + r1) / 2); e.rotation.x = Math.atan2(K.y0 - K.y1, r1 - r0); f.add(e);
    const l = ledStrip({ w: len - 0.7, h: 0.34, kind: 'tube', phase: k * 0.9, gain: 1.9, idle: 0.42 });
    l.rotation.set(-Math.PI / 2, 0, Math.PI / 2); l.position.set(0, 0.13, 0); e.add(l);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, len), brass); b.position.y = 0.0; e.add(b);
  }
  cyl(D, D, yr - K.y0 + 0.1, (yr + K.y0 - 0.1) / 2, black, seg, true);
  hoop(D + 0.05, 0.16, K.y0 + 0.1, brass);
  const rim = rimLight();
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(D + 0.1, D + 0.1, 1.15, seg, 1, true), rim); m.userData.noMerge = true; add(m, 0, yr - 1.1); }
  cyl(D + 0.42, D + 0.3, 0.5, yr - 0.27, chrome, seg, true);
  { const g = new THREE.RingGeometry(C.R - 0.02, D + 0.4, seg); g.rotateX(-Math.PI / 2); add(new THREE.Mesh(g, M.matte), 0, yr + 0.001); }
  hoop(D + 0.22, 0.2, yr, chrome);

  // ---- 透明な囲いと、上の縁のメッキの輪。留め金は真鍮 ----
  const wallMat = envCube ? glassMaterial(envCube, { gain: 0.7, lod: 0, smear: 0.4, tint: 1 }) : new THREE.MeshPhysicalMaterial({ color: 0xc8d6dc, roughness: 0.04, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(C.R + 0.1, C.R + 0.1, C.WALL_H, seg, 1, true), wallMat);
  wall.renderOrder = 9; wall.userData.noMerge = true;
  add(wall, 0, yr + C.WALL_H / 2);
  hoop(C.R + 0.1, 0.16, ZV.WALL_TOP);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * TAU) / 8; const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, C.WALL_H + 0.2, 0.3), brass); m.rotation.y = Math.PI / 2 - a; add(m, Math.cos(a) * (C.R + 0.26), yr + C.WALL_H / 2, Math.sin(a) * (C.R + 0.26)); }

  // ---- 皿（回る）：croonHeight と同じ面に、真上から見た絵を貼る。穴は絵の透けた所。穴の縁に真鍮の輪、下に受け ----
  const bowl = new THREE.Group(); bowl.userData.keepGroup = true; bowl.position.y = ZV.Y0; group.add(bowl);
  const NR = 40, NA = 144, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const r = (C.R * i) / NR, a = (j / NA) * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.push(x, H(r, a), z); uv.push(0.5 + x / (2 * C.R), 0.5 - z / (2 * C.R));
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const A = i * (NA + 1) + j, B = A + 1, Cc = A + NA + 1, Dd = Cc + 1; idx.push(A, B, Cc, B, Dd, Cc); }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx); bg.computeVertexNormals();
  // 皿の面は、ぜんたいが光る画面。絵は、挑戦のはじめ（start）に 1 度だけ描いて送る。動き（回っているあいだのゆらぎ、入ったマスの点滅、SJP の扇、切り替えの輪）はシェーダーで付ける
  const DS = 1024, [dishCv, dishCtx] = makeCanvas(DS, DS);
  drawCenterDish(dishCtx, [{ kind: 'sjp', coins: 0 }, { kind: 'miss', coins: ODDS.CENTER.MISS }, { kind: 'coin', coins: ODDS.CENTER.PRIZES[0] }, { kind: 'miss', coins: ODDS.CENTER.MISS }, { kind: 'miss', coins: ODDS.CENTER.MISS }, { kind: 'coin', coins: ODDS.CENTER.PRIZES[1] }, { kind: 'miss', coins: ODDS.CENTER.MISS }, { kind: 'miss', coins: ODDS.CENTER.MISS }], DS);
  const dishTex = new THREE.CanvasTexture(dishCv); dishTex.colorSpace = THREE.SRGBColorSpace; dishTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const glow = { uGlowP: { value: new THREE.Vector3(0, -99, 0) }, uGlowC: { value: new THREE.Color(0, 0, 0) }, uCvBall: { value: 0 }, uCvT: ledTime,
    uCvRoll: { value: 0 }, uCvHit: { value: -1 }, uCvSwitch: { value: 1 }, uCvLit: { value: 1 }, uCvJp: { value: 0 }, uCvTone: { value: new THREE.Color(1, 0.7, 0.3) } };
  const bowlMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, map: dishTex, emissive: 0xffffff, emissiveMap: dishTex, emissiveIntensity: 1.2, alphaTest: 0.5, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.14, envMapIntensity: 0.1 }); // 映り込みは弱く（台の中で撮った環境には、庇の白い灯りが入っている。ここには無いもの）
  bowlMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBowlW;').replace('#include <project_vertex>', '#include <project_vertex>\nvBowlW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBowlW;\nuniform vec3 uGlowP, uGlowC, uCvTone;\nuniform float uCvT, uCvRoll, uCvHit, uCvSwitch, uCvBall, uCvLit, uCvJp;')
      .replace('#include <emissivemap_fragment>', `${ledPanelGLSL(160, DS)}
        { vec2 q = (ledQv - 0.5) * 2.0; q.y = -q.y; float r = length(q), a = atan(q.y, q.x); // 皿に付いた向き（1 = 皿の半径）
          // 回っているあいだは、輪のゆらぎが外へ流れる（どのマスも同じに）
          vec3 content = totalEmissiveRadiance * (0.92 + 0.10 * uCvRoll * sin(r * 13.0 - uCvT * 2.6));
          float sec = mod(floor(a / ${(TAU / C.HOLES).toFixed(6)} + 0.5) + ${C.HOLES}.0, ${C.HOLES}.0), mine = step(abs(sec - uCvHit), 0.5);
          // 入ったマスだけが明るく脈を打ち、ほかは沈む
          if (uCvHit > -0.5) {
            content *= mix(0.13, 1.2 + 0.3 * sin(uCvT * 11.0), mine);
            // 入った穴のまわりに、光の輪がふたつ、外へ広がる
            float ha = uCvHit * ${(TAU / C.HOLES).toFixed(6)}, hd = length(q - vec2(cos(ha), sin(ha)) * ${(C.HOLE_AT / C.R).toFixed(5)}) - ${(C.HOLE_R / C.R).toFixed(5)};
            float wv = fract(uCvT * 0.9), ring = step(abs(hd - 0.03 - 0.15 * wv), 0.006) * (1.0 - wv) + step(abs(hd - 0.03), 0.009) * (0.7 + 0.3 * sin(uCvT * 11.0));
            content += uCvTone * ring * 0.7;
          }
          // SJP：入ったマスのほかは、朱と金の扇になって回る
          if (uCvJp > 0.001) {
            float av = a / 6.2831853 * 16.0 + uCvT * 0.55, fan = step(0.5, fract(av));
            vec3 fc = mix(vec3(0.62, 0.05, 0.015), vec3(1.0, 0.60, 0.11), fan) * (0.85 + 0.35 * sin(uCvT * 8.0 - r * 7.0));
            content = mix(content, fc, uCvJp * (1.0 - mine) * step(0.265, r));
          }
          // 中身が替わるとき：光の輪が、まんなかから外へ走って、新しい絵をひらく
          if (uCvSwitch < 1.0) { float ring = uCvSwitch * 1.2; content = content * step(r, ring) + vec3(1.0, 0.62, 0.2) * exp(-pow((r - ring) * 13.0, 2.0)) * 1.3; }
          vec3 e = content * uCvLit * ledDot;
          // 保護板の上の玉：真下は影、まわりには玉の色が映る
          vec3 gd = vBowlW - uGlowP; float g2 = dot(gd.xz, gd.xz) / 4.4;
          e *= 1.0 - 0.85 * uCvBall * (1.0 - smoothstep(0.8, 5.5, g2));
          e += uGlowC * (exp(-g2 * 0.9) * 0.55 + 0.10 / (1.0 + g2 * 0.5));
          totalEmissiveRadiance = e; }`);
  };
  bowlMat.customProgramCacheKey = () => 'centerbowl';
  const bowlMesh = new THREE.Mesh(bg, bowlMat); bowlMesh.userData.noMerge = true; bowl.add(bowlMesh);
  const lamps = [], throatMat = throatMaterial(), throatGeo = throatGeometry(C.HOLE_R + 0.05, 3.2);
  for (let i = 0; i < C.HOLES; i++) {
    const a = (i * TAU) / C.HOLES, x = Math.cos(a) * C.HOLE_AT, z = Math.sin(a) * C.HOLE_AT;
    const t = new THREE.Mesh(new THREE.TorusGeometry(C.HOLE_R + 0.06, 0.2, 10, 44), brass); t.rotation.x = Math.PI / 2; add(t, x, 0.1, z, bowl);
    add(new THREE.Mesh(new THREE.CylinderGeometry(C.HOLE_R + 0.08, C.HOLE_R + 0.08, ZV.CUP, 32, 1, true), M.cup), x, -ZV.CUP / 2 + 0.06, z, bowl);
    add(new THREE.Mesh(throatGeo, throatMat), x, -1.52, z, bowl);
    // 受けの底の明かり（入った穴だけ、明るく灯る）
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.06, 0.02) });
    const d = new THREE.Mesh(new THREE.CircleGeometry(C.HOLE_R, 32), lamp); d.rotation.x = -Math.PI / 2; d.userData.noMerge = true; add(d, x, -ZV.CUP + 0.12, z, bowl);
    lamps.push(lamp);
  }
  add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 8, 0, TAU, 0, Math.PI / 2), brass), 0, H(0) - 0.12, 0, bowl);

  // ---- SJP の表示：六角の斜面の 6 面に埋め込む。裏から光る印刷（朱に金の波と提灯）を真鍮の縁で囲み、上下に電球の列。まんなかの黒い窓で、7 セグメントが光る ----
  const faceTex = new THREE.CanvasTexture(sjpFaceCanvas()); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const FACE_GAIN = 0.62;
  const faceMat = new THREE.MeshPhysicalMaterial({ color: 0x040405, emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: FACE_GAIN, roughness: 0.3, specularIntensity: 0.1, envMapIntensity: 0.5 }); // 照り返しは弱く（手前の面だけが、天井の灯りで灰色に光らないように）
  const skirtMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0a0a, roughness: 0.38, specularIntensity: 0.22, envMapIntensity: 0.5 });
  const [wx, wy, ww, wh, dh] = SJP_FACE.win, segMat = segmentMaterial(ww, wh, dh), bulbMat = bulbMaterial(), ph = SJP_FACE.h / 2 - 0.12;
  // 電球の列：間隔 0.95cm。帯の幅に合う数だけ、まんなかから左右へ同じだけ並べる
  const bulbs = (y, hw, parent) => {
    const P = 0.95, n = Math.floor(hw / P - 0.5) + 0.5, g = new THREE.PlaneGeometry(2 * n * P, 0.72), u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) - 0.5) * 2 * n, ((u.getY(i) - 0.5) * 0.72) / P);
    add(new THREE.Mesh(g, bulbMat), 0, y, 0.1, parent);
  };
  for (let k = 0; k < 6; k++) {
    const f = new THREE.Group(); f.rotation.y = (k * Math.PI) / 3; fixed.add(f);
    const p = new THREE.Group(); p.position.set(0, sY, sA); p.rotation.x = sTilt - Math.PI / 2; f.add(p);
    const bar = (w, h, d, x, y) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), brass), x, y, d / 2 + 0.04, p);
    quad(-sN / 2, sN / 2, 0, 0, skirtMat, p);
    quad(-ph - 1.02, ph + 1.02, 0.55, 0.03, brass, p); // 電球の列ごと囲む、外の縁
    quad(-ph - 0.9, ph + 0.9, 0.7, 0.05, skirtMat, p);
    quad(-ph - 0.14, ph + 0.14, 0.7, 0.07, brass, p); // 絵と電球の境の、細い縁
    quad(-ph, ph, 0.72, 0.09, faceMat, p);
    for (const s of [-1, 1]) {
      const y = s * (ph + 0.52); bulbs(y, faceHalf(y, 0.95), p);
      bar(ww + 0.5, 0.25, 0.3, wx, wy + s * (wh / 2 + 0.12)); bar(0.25, wh + 0.49, 0.3, wx + s * (ww / 2 + 0.12), wy); // 数字の窓の額（一段高い）
    }
    add(new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), segMat), wx, wy, 0.12, p);
  }

  // ---- 大提灯：朱の紙の胴（ひごの筋と、墨の字）、黒い口輪と真鍮の輪。天井から、黒い丸棒で下がる ----
  const LY = ZV.LANT_Y, LH = ZV.LANT_H;
  const lantTex = new THREE.CanvasTexture(lanternCanvas()); lantTex.colorSpace = THREE.SRGBColorSpace; lantTex.wrapS = THREE.RepeatWrapping; lantTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const lantMat = lanternMaterial(lantTex);
  {
    const prof = []; for (let i = 0; i <= 28; i++) { const t = i / 28; prof.push(new THREE.Vector2(ZV.LANT_R0 + (ZV.LANT_R1 - ZV.LANT_R0) * Math.pow(Math.sin(Math.PI * t), 0.72), LY + 1.5 + t * LH)); }
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), lantMat); body.userData.noMerge = true; body.rotation.y = -Math.PI / 3; add(body, 0, 0, 0);
    for (const [y, h] of [[LY, 1.5], [LY + 1.5 + LH, 1.7]]) { cyl(ZV.LANT_R0 + 0.3, ZV.LANT_R0 + 0.3, h, y + h / 2, black, 64); hoop(ZV.LANT_R0 + 0.32, 0.16, y + 0.12, brass); hoop(ZV.LANT_R0 + 0.32, 0.16, y + h - 0.12, brass); }
    { const g = new THREE.CircleGeometry(ZV.LANT_R0 + 0.3, 48); g.rotateX(Math.PI / 2); add(new THREE.Mesh(g, M.matte), 0, LY + 0.02, 0); }
    const top = LY + 3.2 + LH;
    { const g = new THREE.CircleGeometry(ZV.LANT_R0 + 0.3, 48); g.rotateX(-Math.PI / 2); add(new THREE.Mesh(g, M.matte), 0, top - 0.02, 0); }
    cyl(1.3, 3.2, 1.6, top + 0.8, brass, 24);
    cyl(0.6, 0.6, 150, top + 1.6 + 75, M.matte, 12);
  }

  // ---- 樋：提灯の口から、2 本の丸棒と外側の外れ止めが、皿の上をひとまわり下る ----
  const rail = centerRail(), { pts, iStart, iEnd } = rail, half = 1.9, RR = 0.24, drop = Math.sqrt((C.BALL_R + RR) ** 2 - half * half), GUARD = 3.6;
  const off = (p, side, down) => ({ x: p.x + p.tz * side, y: ZV.Y0 + p.y - down, z: p.z - p.tx * side });
  const line = (side, down, r) => {
    const list = []; for (let i = iStart; i < iEnd; i += 2) list.push(off(pts[i], side, down));
    list.push(off(pts[iEnd], side, down));
    const curve = new THREE.CatmullRomCurve3(list.map((p) => new THREE.Vector3(p.x, p.y, p.z)), false, 'centripetal', 0.5);
    fixed.add(new THREE.Mesh(new THREE.TubeGeometry(curve, list.length * 2, r, 7, false), chrome));
    ball(list[0], r * 1.2); ball(list[list.length - 1], r * 1.5);
  };
  for (const s of [half, -half]) line(s, drop, RR);
  line(GUARD, -0.5, 0.17);
  for (let i = iStart + 4; i <= iEnd; i += 9) { const p = pts[i], a = off(p, half, drop + 0.2), b = off(p, -half, drop + 0.2); rod(a, b, 0.12); rod(a, off(p, GUARD, -0.5), 0.12); }
  // 提灯の口：真鍮の短い筒
  {
    const mx = rail.mouth.x, mz = rail.mouth.z, r = C.BALL_R + 0.85;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.25, 2.2, 36, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26, side: THREE.DoubleSide }));
    add(m, mx, LY - 1.1, mz); hoop(r + 0.27, 0.16, LY - 2.2, brass, mx, mz);
  }
  // 吊り：はじめの半周は、提灯の口輪から出た真鍮の腕に下げる
  for (const s of [0.035, 0.2, 0.37]) {
    const p = pts[iStart + Math.round((iEnd - iStart) * s)], g = off(p, GUARD, -0.5), r = Math.hypot(g.x, g.z), top = { x: g.x, y: LY + 0.4, z: g.z };
    rod(g, top, 0.13);
    if (r > ZV.LANT_R0) rod({ x: (g.x / r) * (ZV.LANT_R0 - 0.2), y: LY + 0.4, z: (g.z / r) * (ZV.LANT_R0 - 0.2) }, top, 0.17, brass);
    ball(top, 0.26, brass);
  }
  // 柱：あとの半周は、胴の縁から立てた柱の腕で受ける（囲いの上をまたぐ）
  for (const s of [0.52, 0.66, 0.8, 0.93]) {
    const p = pts[iStart + Math.round((iEnd - iStart) * s)], g = off(p, GUARD, -0.5), a = Math.atan2(p.z, p.x), R = C.R + 1.35, foot = { x: Math.cos(a) * R, y: yr, z: Math.sin(a) * R }, top = { x: foot.x, y: g.y, z: foot.z };
    rod(foot, top, 0.2); rod(top, g, 0.15); ball(top, 0.24);
    cyl(0.5, 0.6, 0.3, yr + 0.15, chrome, 12).position.set(foot.x, yr + 0.15, foot.z);
  }

  mergeStatic(fixed);
  const pond = buildPond(); group.add(pond.group); // まわりの水面と灯籠

  // ---- 動くもの：樋を転がる玉、皿の上の玉、穴に収まった玉 ----
  const ballGeo = new THREE.SphereGeometry(C.BALL_R, 48, 32);
  const mk = (parent) => { const m = new THREE.Mesh(ballGeo, goldBall()); m.visible = false; parent.add(m); return m; };
  const flyMesh = mk(group), dishMesh = mk(group), restMesh = mk(bowl);
  if (layer != null) group.traverse((o) => { if (o.isMesh) o.layers.set(layer); });
  // 提灯の明かり（まわりの金物と台を照らす）。見せていないあいだも場面に置いたまま、強さだけを 0 にする（灯りの数が変わると、素材が作り直されて一瞬止まるため）
  const light = new THREE.PointLight(0xff7a3a, 0, 90, 2);
  light.position.set(0, LY - 3, L.CENTER_Z);

  const st = { fly: null, hole: -1, rest: 0, glow: 0, hit: -1, sw: 1, flash: 0, roll: 0, angle: 0, ballA: 0, lampT: new Array(C.HOLES).fill(0), kind: null, speed: 0, wasBall: false,
    sjp: ODDS.CENTER.SJP.start, hold: false, count: null, blink: 0, // 表示器の数字（hold = 結果を見せているあいだ、進行の値を追わない）
    lit: 1, litTo: 1, burn: 1, fire: 0, dark: 0, jp: 0, t: 0, plan: [] };
  const KIND_COLOR = { sjp: [1.0, 0.62, 0.15], coin: [1.0, 0.75, 0.4], miss: [0.45, 0.6, 0.9] };
  const axis = new THREE.Vector3(), dq = new THREE.Quaternion(), tmpC = new THREE.Color();
  const at = (t, fn) => st.plan.push({ t: st.t + t, fn });
  const view = {
    group, light, state: st, rail,
    // 新しい挑戦：皿の絵を描き替えて、光の輪でひらく
    start(ev) {
      drawCenterDish(dishCtx, ev.holes, DS); dishTex.needsUpdate = true;
      st.sw = 0; st.hole = -1; st.hit = -1; st.kind = null; st.hold = false; st.count = null; st.blink = 0; st.sjp = ev.sjp;
      st.litTo = 1; st.burn = 1; st.fire = 0; st.dark = 0; st.jp = 0; st.plan = []; st.flash = 0.5; restMesh.visible = false;
      rim.uniforms.uColor.value.setRGB(...WARM);
    },
    // 大玉を、提灯の口から出す。dur = 皿に入るまでの秒数。返すもの：樋を下るのにかかる秒数
    throwBall(dur) {
      const need = rail.time;
      st.fly = { i: 0, t: -Math.max(0, dur - need), k: Math.max(1, need / Math.max(0.05, dur)) }; // 余った時間は、出る前に待つ
      flyMesh.quaternion.identity();
      return need;
    },
    drop(hole) { st.hole = hole; st.rest = 0; },
    // 入った穴の結果。sjp = いちど全部の灯りが消えてから、提灯が燃えるように灯る。ほか = SJP の数字が、回って増える
    result(ev, hole = ev.hole) {
      st.kind = ev.kind; st.hit = hole; st.hole = hole; st.hold = true; st.plan = [];
      const c = KIND_COLOR[ev.kind] || WARM; rim.uniforms.uColor.value.setRGB(c[0], c[1], c[2]); glow.uCvTone.value.setRGB(c[0], c[1], c[2]);
      if (ev.kind === 'sjp') {
        st.sjp = ev.coins; st.dark = 1; st.litTo = 0; st.burn = 0; st.fire = 0;
        at(CENTER_SHOW.ignite, () => { st.litTo = 1.75; st.fire = 1; st.igniteAt = st.t; });
        at(CENTER_SHOW.blaze, () => { st.dark = 0; st.jp = 1; st.flash = 1.4; st.blink = 1; });
      } else {
        st.flash = ev.kind === 'coin' ? 1 : 0.35; st.litTo = ev.kind === 'coin' ? 1.5 : 0.5;
        const from = st.sjp, t0 = ev.kind === 'coin' ? CENTER_SHOW.countCoin : CENTER_SHOW.countMiss;
        at(t0, () => { st.count = { from, to: ev.sjp, t: 0, dur: CENTER_SHOW.countDur }; st.litTo = 1; });
      }
    },
    end() { st.hole = -1; st.hit = -1; st.kind = null; st.hold = false; st.count = null; st.blink = 0; st.dark = 0; st.jp = 0; st.litTo = 1; st.burn = 1; st.fire = 0; st.plan = []; },
    // 入った穴の、いまの位置（台の座標）
    holeWorld(hole, out) { const a = (hole * TAU) / C.HOLES + st.angle; return out.set(Math.cos(a) * C.HOLE_AT, ZV.Y0, L.CENTER_Z + Math.sin(a) * C.HOLE_AT); },
    update(dt, cr, shown) {
      st.t += dt;
      for (let i = 0; i < st.plan.length; i++) if (st.plan[i].t <= st.t) { const p = st.plan.splice(i--, 1)[0]; p.fn(); }
      st.angle = cr ? cr.angle : st.angle + C.SPIN * dt;
      if (cr && cr.state === 'idle') st.hold = false;
      // 表示器の数字：ふだんは進行の値。はずれたあとは、回って増える
      if (st.count) { const c = st.count; c.t += dt; const u = Math.min(1, c.t / c.dur); st.sjp = Math.round(c.from + (c.to - c.from) * u); if (u >= 1) st.count = null; }
      else if (!st.hold && cr) st.sjp = cr.sjp;
      segMat.uniforms.uValue.value = st.sjp; segMat.uniforms.uBlink.value = st.blink;
      // 提灯の明かり（見せていないあいだも、強さだけは決めておく）
      const k = (r) => 1 - Math.exp(-dt * r);
      st.lit += (st.litTo - st.lit) * k(st.litTo < st.lit ? 14 : 5);
      if (st.fire > 0 && st.burn < 1) st.burn = Math.min(1, st.burn + dt / (CENTER_SHOW.blaze - CENTER_SHOW.ignite));
      const flick = 1 + st.fire * (0.12 * Math.sin(st.t * 17) + 0.1 * Math.sin(st.t * 7.3));
      light.intensity = shown ? 110 * st.lit * (st.fire > 0 ? st.burn : 1) * flick : 0;
      group.visible = shown;
      if (!shown) { if (st.fly) { st.fly.t += dt * st.fly.k; if (cr && cr.ball) st.fly = null; } st.wasBall = !!(cr && cr.ball); st.speed = 0; return; }
      bowl.rotation.y = -st.angle;
      pond.update(dt, (1 - 0.88 * st.dark) * (1 + 0.5 * st.jp)); throatMat.emissiveIntensity = THROAT * (1 - 0.93 * st.dark);
      lantMat.uniforms.uLit.value = st.lit; lantMat.uniforms.uBurn.value = st.burn; lantMat.uniforms.uFire.value = st.fire;
      segMat.uniforms.uGain.value = 1 - 0.75 * st.dark; 
      // 絵と電球：増えているあいだは数字へ向かって走り、当たりでは絵ごと脈を打つ
      const bu = bulbMat.uniforms; bu.uGain.value = 1 - 0.92 * st.dark; bu.uJp.value = st.jp; bu.uRun.value += ((st.count ? 1 : 0) - bu.uRun.value) * k(8);
      faceMat.emissiveIntensity = FACE_GAIN * (1 - 0.9 * st.dark) * (1 + 0.35 * bu.uRun.value + st.jp * (0.45 + 0.35 * Math.sin(st.t * 11)));
      // 樋の玉
      let lightP = null;
      if (st.fly) {
        const f = st.fly; f.t += dt * f.k;
        if (cr && cr.ball) st.fly = null; // 皿に入った（ここからは、届いた位置で描く）
        else if (f.t >= 0) {
          const tt = f.t; let i = f.i; while (i < pts.length - 2 && pts[i + 1].t < tt) i++;
          f.i = i;
          const a = pts[i], b = pts[i + 1], u = Math.min(1, Math.max(0, (tt - a.t) / Math.max(1e-5, b.t - a.t)));
          const x = a.x + (b.x - a.x) * u, y = ZV.Y0 + a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u, pm = flyMesh.position;
          if (flyMesh.visible) { const dx = x - pm.x, dz = z - pm.z, d = Math.hypot(dx, dz); if (d > 1e-4) { axis.set(dz / d, 0, -dx / d); flyMesh.quaternion.premultiply(dq.setFromAxisAngle(axis, d / C.BALL_R)); } }
          pm.set(x, y, z); flyMesh.visible = tt < rail.time + 0.08 && y < ZV.LANT_Y - 1.0; // 提灯の中にいるあいだは見えない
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
        dishMesh.position.set(b[0], ZV.Y0 + b[1], b[2]); dishMesh.quaternion.set(b[3], b[4], b[5], b[6]);
        st.ballA = Math.atan2(b[2], b[0]); lightP = dishMesh.position;
      }
      st.wasBall = !!b;
      st.speed += (speed - st.speed) * k(12);
      // 穴に収まった玉（皿と一緒に回る）
      if (st.hole >= 0) {
        st.rest = Math.min(1, st.rest + dt / 0.2);
        const a = (st.hole * TAU) / C.HOLES;
        restMesh.visible = true; restMesh.position.set(Math.cos(a) * C.HOLE_AT, -C.BALL_R * 0.6 + (ZV.REST_Y + C.BALL_R * 0.6) * st.rest, Math.sin(a) * C.HOLE_AT);
      } else if (restMesh.visible) { restMesh.position.y -= 40 * dt; if (restMesh.position.y < -ZV.CUP - 2.5) restMesh.visible = false; }
      // 灯り：縁の輪は玉を追い、入った穴の底が灯る
      st.roll += ((b ? 1 : 0) - st.roll) * k(6); st.flash *= Math.exp(-dt * 1.6);
      rim.uniforms.uBall.value = st.ballA; rim.uniforms.uRoll.value = st.roll; rim.uniforms.uFlash.value = st.flash + st.jp * 0.6; rim.uniforms.uLit.value = 1 - st.dark;
      for (let i = 0; i < C.HOLES; i++) {
        const on = i === st.hole ? 1 : 0; st.lampT[i] += (on - st.lampT[i]) * k(10);
        const kk = st.lampT[i], c = ZV.GOLD, pulse = 0.75 + 0.25 * Math.sin(ledTime.value * 9);
        lamps[i].color.setRGB(0.1 + c.r * 3.2 * kk * pulse, 0.06 + c.g * 3.2 * kk * pulse, 0.02 + c.b * 3.2 * kk * pulse);
      }
      // 玉の明かりが皿にうつる
      st.glow += ((lightP ? 1 : 0) - st.glow) * k(10);
      if (lightP) glow.uGlowP.value.set(lightP.x, lightP.y, L.CENTER_Z + lightP.z);
      tmpC.copy(ZV.GOLD).multiplyScalar(1.6 * st.glow); glow.uGlowC.value.copy(tmpC); glow.uCvBall.value = st.glow;
      glow.uCvRoll.value = st.roll; glow.uCvHit.value = st.hit;
      glow.uCvLit.value += ((st.dark > 0 ? 0.07 : 1) - glow.uCvLit.value) * k(st.dark > 0 ? 16 : 5);
      glow.uCvJp.value += (st.jp - glow.uCvJp.value) * k(5);
      st.sw = Math.min(1, st.sw + dt / 0.9); glow.uCvSwitch.value = st.sw;
    },
  };
  return view;
}
// 結果の演出の時刻（秒。入った穴が決まってから）。立体（ここ）・カメラと字（main.js）・音（audio.js）が、同じものを使う
export const CENTER_SHOW = {
  intro: 1.5, // 前ふり（液晶）の長さ。このあと、中央のカメラへ切り替える
  yoiLead: 1.5, // 宵祭りの灯籠から来たとき、前ふりの前に、灯籠がそろった絵を見せておく時間
  cut: 0.14, // 切り替えの前後に、画面を暗く落とす時間
  ignite: 1.25, blaze: 2.35, // SJP：消えていた提灯に火が入る、燃え上がって枚数が出る
  countMiss: 1.0, countCoin: 1.7, countDur: 1.3, // はずれ・あたり：SJP の数字が増えはじめる時刻と、増えきるまで
};

// ---- 大滝の水門：塔の胴（宝船の走路のすぐ下）に付く、横長の朱塗りの門。wave で板が下へ沈んで開き、rest で上がって閉じる ----
// 席からは、門の下半分が液晶の枠に隠れる。口を上半分に置き、板は隠れる側へ沈める（上へ開くと、見えている口を板がふさいで、開閉が逆に見える）
// 落ちるメダルは物理のもの（falls.js）。ここは、門と、開いた口の中の明かりだけ
export function buildFallsGate(renderer, { drumA = 25.4, layer = null } = {}) {
  const M = mats(), group = new THREE.Group(), fixed = new THREE.Group(); group.add(fixed);
  const z0 = L.CENTER_Z + drumA, W = 25.0, yB = L.LCD_TOP_Y + 0.95, yO = yB + 0.3, OH = 1.62, DOWN = OH + 0.16, yM = yO + DOWN, yT = yM + OH + 0.12; // 門の幅、枠の下・板の納まる所の下、口の高さ、板の沈む深さ、口の下、枠の上
  const box = (sx, sy, sz, mat, x, y, z, parent = fixed) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); parent.add(m); return m; };
  // 枠：黒い艶の板に、真鍮の縁。口の下は、沈めた板が納まる所
  box(W + 1.2, yM - yO, 0.3, M.black, 0, (yM + yO) / 2, z0 + 0.15);
  box(W + 1.2, yO - yB, 0.5, M.black, 0, (yO + yB) / 2, z0 + 0.25);
  for (const s of [-1, 1]) { box(0.6, yT - yB, 0.5, M.black, s * (W / 2 + 0.3), (yT + yB) / 2, z0 + 0.25); box(0.22, yT - yB, 0.62, M.brass, s * (W / 2 + 0.71), (yT + yB) / 2, z0 + 0.31); box(0.3, yT - yB + 0.1, 0.3, M.chrome, s * (W / 2 - 0.18), (yT + yB) / 2, z0 + 0.72); }
  box(W + 1.64, 0.22, 0.62, M.brass, 0, yT + 0.11, z0 + 0.31);
  // 門の下の舌：メッキの板が、走路の下へ少し張り出す（メダルは、この先から落ちる）
  { const m = box(W - 0.6, 0.1, 3.3, M.chrome, 0, yO - 0.12, z0 + 1.9); m.rotation.x = 0.07; }
  mergeStatic(fixed);
  // 口の中：開いているあいだ、奥から電球色の明かりが漏れる
  const inner = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.012, 0.006) });
  box(W, OH, 0.05, inner, 0, yM + OH / 2, z0 + 0.06, group);
  // 板：朱塗りに金の縁。真鍮の引き金具が 2 つ
  const tex = new THREE.CanvasTexture(gateCanvas()); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22, roughness: 0.3, metalness: 0 });
  const door = new THREE.Group(); group.add(door);
  { const m = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, OH + 0.24, 0.2), [M.black, M.black, M.black, M.black, doorMat, M.black]); m.position.set(0, yM + OH / 2, z0 + 0.56); door.add(m); }
  for (const s of [-1, 1]) box(0.5, OH + 0.5, 0.12, M.brass, s * (W / 2 - 3.2), yM + OH / 2, z0 + 0.7, door);
  if (layer != null) group.traverse((o) => { if (o.isMesh) o.layers.set(layer); });
  const st = { open: 0, v: 0, lit: 0 };
  return {
    group, state: st,
    // open = 板を沈めるか、busy = 大滝の途中か（波と波のあいだも、口の明かりは弱く残る）
    update(dt, open, busy) {
      // 重い板：ばねで引かれ、行きすぎて少し戻る
      const goal = open ? 1 : 0, steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
      for (let i = 0; i < steps; i++) { st.v += ((goal - st.open) * 110 - st.v * (open ? 13 : 17)) * h; st.open += st.v * h; if (st.open < 0) { st.open = 0; st.v *= -0.25; } }
      door.position.y = -st.open * DOWN;
      st.lit += ((open ? 1 : busy ? 0.2 : 0) - st.lit) * (1 - Math.exp(-dt * 6));
      const f = st.lit * (0.9 + 0.1 * Math.sin(ledTime.value * 23));
      inner.color.setRGB(0.02 + 1.5 * f, 0.012 + 0.8 * f, 0.006 + 0.22 * f);
    },
  };
}

// ---- 中央のカメラの画面に重ねるもの：切り替えの暗転と、結果の字。描いた絵は 1 度だけ GPU へ送り、板として動かす ----
// 置く所は、画面の高さの半分を 1 とした座標（まんなかが 0、上が正、横も同じ長さの単位）。縦長の画面では、ぜんたいを縮める
export class CenterOverlay {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.black = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.black.scale.set(2, 2, 1); this.black.renderOrder = 100; this.black.frustumCulled = false; this.scene.add(this.black);
    this.sprites = []; this.quads = []; this.tex = new WeakMap(); this.t = 0; this.fade = 0;
  }
  // kind: slam（叩きつける）、pop（はじけて出る）。h = 絵の高さ（画面の高さの半分を 1 として）。life = 消えるまでの秒数（無ければ、片づけるまで残る）
  add(img, x, y, h, { t0 = 0, dur = 0.16, kind = 'pop', rot = 0, life = 0 } = {}) { this.sprites.push({ img, x, y, h, t0: this.t + t0, dur, kind, rot, life }); }
  clear() { this.sprites = []; }
  get active() { return this.fade > 0.003 || this.sprites.length > 0; }
  _quad(i) {
    if (!this.quads[i]) { const q = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); q.frustumCulled = false; this.scene.add(q); this.quads[i] = q; }
    return this.quads[i];
  }
  _tex(img) { if (!this.tex.has(img)) { const t = new THREE.CanvasTexture(img); t.colorSpace = THREE.SRGBColorSpace; this.tex.set(img, t); } return this.tex.get(img); }
  update(dt, aspect) {
    this.t += dt;
    this.sprites = this.sprites.filter((s) => !s.life || this.t < s.t0 + s.life);
    const fit = Math.min(1, aspect / 1.3); // 縦長の画面では、字を縮める
    let used = 0;
    for (const s of this.sprites) {
      const t = this.t - s.t0; if (t < 0) continue;
      const u = Math.min(1, t / s.dur), after = Math.max(0, t - s.dur);
      let sc = 1, alpha = 1, dy = 0;
      if (s.kind === 'slam') { sc = 1 + 1.5 * (1 - u) ** 2.2 + (u >= 1 ? -0.09 * Math.exp(-after * 14) * Math.cos(after * 34) : 0); alpha = Math.min(1, u * 3); dy = u >= 1 ? 0.012 * Math.exp(-after * 12) * Math.sin(after * 40) : 0; }
      else sc = u < 1 ? 1.12 * (1 - (1 - u) ** 3) : 1 + 0.12 * Math.exp(-after * 16) * Math.cos(after * 28);
      if (s.life && t > s.life - 0.2) alpha *= Math.max(0, (s.life - t) / 0.2);
      const q = this._quad(used++), h = s.h * sc * fit, w = (h * s.img.width) / s.img.height;
      q.visible = true; q.renderOrder = used; q.material.map = this._tex(s.img); q.material.opacity = alpha;
      q.position.set(s.x * fit, s.y + dy, 0); q.scale.set(w, h, 1); q.rotation.z = -s.rot;
    }
    for (let i = used; i < this.quads.length; i++) this.quads[i].visible = false;
    if (this.cam.right !== aspect) { this.cam.left = -aspect; this.cam.right = aspect; this.cam.updateProjectionMatrix(); this.black.scale.set(2 * aspect + 0.1, 2.1, 1); }
    this.black.material.opacity = this.fade; this.black.visible = this.fade > 0.003;
    this.drawn = used > 0 || this.black.visible;
  }
  render() {
    if (!this.drawn) return;
    const r = this.renderer, auto = r.autoClear;
    r.setRenderTarget(null); r.autoClear = false; r.render(this.scene, this.cam); r.autoClear = auto;
  }
}
