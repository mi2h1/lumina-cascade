// LED の列：点の並び、乳白カバー越しのにじみ、流れる点灯。
import * as THREE from 'three';

export const ledTime = { value: 0 };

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

// w × h（cm）の帯に count 個の LED。mode: 0 = 流れる色、1 = 白（照明）、2 = またたき
export function ledStrip({ w, h, count, mode = 0, speed = 2.4, phase = 0, gain = 7, wave = 0.5, white = 0.5, tint = null }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: ledTime,
      uCount: { value: count },
      uAspect: { value: w / count / h },
      uMode: { value: mode },
      uSpeed: { value: speed },
      uPhase: { value: phase },
      uGain: { value: gain },
      uWave: { value: wave },
      uWhite: { value: white },
      uTint: { value: tint ? new THREE.Color(tint) : new THREE.Color(1, 1, 1) },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uCount, uAspect, uMode, uSpeed, uPhase, uGain, uWave, uWhite;
      uniform vec3 uTint;
      varying vec2 vUv;
      ${themeGLSL}
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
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
          col = themeColor(uTime * ${0.028.toFixed(3)} + id * 0.006 + uPhase * 0.05);
          col = mix(col, vec3(1.0), pow(wv, 10.0) * uWhite);
        } else if (uMode < 1.5) {
          on = 1.0; col = vec3(1.0, 0.97, 0.92);
        } else {
          float tw = hash(id + floor(uTime * 3.0 + hash(id) * 7.0));
          on = 0.1 + step(0.7, tw) * (0.6 + 0.4 * tw);
          col = mix(themeColor(uTime * ${0.028.toFixed(3)} + 0.3 + hash(id) * 0.2), vec3(1.0), 0.35);
        }
        col *= uTint;
        vec3 e = col * on * uGain * (core + halo * 0.22 + fill * 0.06);
        // 消えているときの見た目：乳白カバーの奥に、粒がうっすら見える
        vec3 cover = vec3(0.035, 0.036, 0.04) + vec3(0.05) * core;
        gl_FragColor = vec4(e + cover, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return mesh;
}
