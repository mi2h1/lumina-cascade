// LED の列：点の並び、乳白カバー越しのにじみ、流れる点灯。
import * as THREE from 'three';

export const ledTime = { value: 0 };
// 演出：当たりのあいだは金色の速い流れ、リーチのあいだは桃色の明滅になる（自分の席と塔の LED だけ。隣の席は変わらない）
export const ledFever = { value: 0 }, ledReach = { value: 0 };

// 台全体の色の流れ（GLSL と JS で同じ式）
const THEME = [
  [0.04, 0.5, 1.0], // 青
  [0.55, 0.12, 1.0], // 紫
  [1.0, 0.1, 0.5], // 桃
  [1.0, 0.55, 0.06], // 琥珀
  [0.05, 1.0, 0.7], // 緑青
];
export function themeColor(t, out = new THREE.Color()) {
  const k = (((t % 1) + 1) % 1) * THEME.length, i = Math.floor(k), f = k - i, s = f * f * (3 - 2 * f);
  const a = THEME[i % THEME.length], b = THEME[(i + 1) % THEME.length];
  return out.setRGB(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
}
export const THEME_SPEED = 0.028;

const themeGLSL = /* glsl */ `
  vec3 themeColor(float t) {
    float k = fract(t) * 5.0; float i = floor(k); float s = smoothstep(0.0, 1.0, k - i);
    vec3 c0 = vec3(0.04, 0.5, 1.0), c1 = vec3(0.55, 0.12, 1.0), c2 = vec3(1.0, 0.1, 0.5), c3 = vec3(1.0, 0.55, 0.06), c4 = vec3(0.05, 1.0, 0.7);
    vec3 a = i < 0.5 ? c0 : i < 1.5 ? c1 : i < 2.5 ? c2 : i < 3.5 ? c3 : c4;
    vec3 b = i < 0.5 ? c1 : i < 1.5 ? c2 : i < 2.5 ? c3 : i < 3.5 ? c4 : c0;
    return mix(a, b, s);
  }`;

// すべての LED の列が 1 つの素材を共有する。列ごとの設定（個数や速さ）は頂点に持たせるので、動かない列どうしは 1 つの形にまとめられる
const ledMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: ledTime, uFever: ledFever, uReach: ledReach },
  vertexShader: /* glsl */ `
    attribute vec4 aLedA; attribute vec4 aLedB; attribute vec4 aLedTint;
    varying vec2 vUv; varying vec4 vA; varying vec4 vB; varying vec4 vTint;
    void main() { vUv = uv; vA = aLedA; vB = aLedB; vTint = aLedTint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uFever, uReach;
    varying vec2 vUv; varying vec4 vA; varying vec4 vB; varying vec4 vTint;
    ${themeGLSL}
    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    void main() {
      float uCount = vA.x, uAspect = vA.y, uMode = vA.z, uSpeed = vA.w, uPhase = vB.x, uGain = vB.y, uWave = vB.z, uWhite = vB.w;
      float x = vUv.x * uCount;
      float id = floor(x);
      vec2 c = vec2((fract(x) - 0.5) * uAspect, vUv.y - 0.5);
      float d = length(c);
      float core = smoothstep(0.30, 0.13, d);          // 発光体そのもの
      float halo = exp(-d * d * 4.5);                  // カバーの中でにじむ光
      float fill = exp(-c.y * c.y * 9.0);              // 隣どうしがつながる帯
      float on; vec3 col;
      if (uMode < 0.5) {
        float wv = 0.5 + 0.5 * sin(id * uWave - uTime * uSpeed + uPhase);
        on = 0.16 + pow(wv, 3.0);
        col = themeColor(uTime * ${THEME_SPEED.toFixed(3)} + id * 0.006 + uPhase * 0.05);
        col = mix(col, vec3(1.0), pow(wv, 10.0) * uWhite);
      } else if (uMode < 1.5) {
        on = 1.0; col = vec3(1.0, 0.97, 0.92);
      } else {
        float tw = hash(id + floor(uTime * 3.0 + hash(id) * 7.0));
        on = 0.1 + step(0.7, tw) * (0.6 + 0.4 * tw);
        col = mix(themeColor(uTime * ${THEME_SPEED.toFixed(3)} + 0.3 + hash(id) * 0.2), vec3(1.0), 0.35);
      }
      col *= vTint.rgb;
      if (uMode < 0.5 || uMode > 1.5) {
        float fv = uFever * vTint.a, rc = uReach * vTint.a;
        float chase = pow(0.5 + 0.5 * sin(id * 0.9 - uTime * 16.0), 2.0);
        col = mix(col, mix(vec3(1.0, 0.72, 0.22), vec3(1.0), chase * 0.6), fv);
        on = mix(on, 0.25 + chase, fv);
        col = mix(col, vec3(1.0, 0.08, 0.38), rc * 0.85);
        on = mix(on, 0.25 + 0.75 * (0.5 + 0.5 * sin(uTime * 9.0)), rc * 0.8);
      }
      vec3 e = col * on * uGain * (core + halo * 0.22 + fill * 0.06);
      // 消えているときの見た目：乳白カバーの奥に、粒がうっすら見える
      vec3 cover = vec3(0.035, 0.036, 0.04) + vec3(0.05) * core;
      gl_FragColor = vec4(e + cover, 1.0);
    }`,
});

// w × h（cm）の帯に count 個の LED。mode: 0 = 流れる色、1 = 白（照明）、2 = またたき
export function ledStrip({ w, h, count, mode = 0, speed = 2.4, phase = 0, gain = 7, wave = 0.5, white = 0.5, tint = null }) {
  const geo = new THREE.PlaneGeometry(w, h);
  const t = tint ? new THREE.Color(tint) : new THREE.Color(1, 1, 1);
  const a = [], b = [], c = [];
  for (let i = 0; i < 4; i++) { a.push(count, w / count / h, mode, speed); b.push(phase, gain, wave, white); c.push(t.r, t.g, t.b, 1); }
  geo.setAttribute('aLedA', new THREE.Float32BufferAttribute(a, 4));
  geo.setAttribute('aLedB', new THREE.Float32BufferAttribute(b, 4));
  geo.setAttribute('aLedTint', new THREE.Float32BufferAttribute(c, 4));
  return new THREE.Mesh(geo, ledMaterial);
}
