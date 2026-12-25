// 液晶の中の映像：3 本のリール、保留ランプ、オーブの数、リーチと当たりの演出。
// 1 枚のシェーダーで小さな描画先（レンダーターゲット）に描き、それを台の液晶パネルに貼る。
import * as THREE from 'three';
import { ODDS, STRIPS, SYMBOLS } from './odds.js';
import { stripTexture, symbolCanvas } from './symbols.js';

const K = STRIPS[0].length;
const FONT_JP = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';
const FONT_EN = '"Arial Black", "Segoe UI Black", Impact, sans-serif';

const frag = /* glsl */ `
  uniform sampler2D tStrip, tHud, tBanner;
  uniform float uTime, uK, uReach, uWin, uFlash, uTier, uHold, uHoldFlash, uTube, uTubeFull, uBanner, uBannerScale;
  uniform vec3 uOff, uVel, uHot;
  varying vec2 vUv;

  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sdRR(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }

  // 背景：藍色の奥行きの中を、光の筋が流れ落ちる
  vec3 background(vec2 p) {
    vec3 c = mix(vec3(0.010, 0.018, 0.070), vec3(0.070, 0.022, 0.130), smoothstep(0.0, 1.0, p.y));
    // 奥の明かり（リールの後ろ）
    vec2 d = p - vec2(1.0, 0.6);
    c += vec3(0.10, 0.16, 0.55) * exp(-dot(d * vec2(0.9, 1.7), d * vec2(0.9, 1.7)) * 1.6) * 0.9;
    for (int l = 0; l < 3; l++) {
      float fl = float(l), sc = 26.0 + fl * 19.0;
      float colId = floor(p.x * sc), h = hash(vec2(colId, fl * 7.3 + 1.0));
      float sp = 0.10 + h * 0.26 + fl * 0.05;
      float f = fract(p.y * (0.55 + 0.4 * h) + uTime * sp + h * 13.0);
      float lx = abs(fract(p.x * sc) - 0.5) * (2.4 + 5.0 * h);
      float w = smoothstep(1.0, 0.0, lx);
      float on = step(0.5, h);
      vec3 tint = mix(vec3(0.25, 0.65, 1.0), vec3(0.75, 0.35, 1.0), hash(vec2(colId, 9.0 + fl)));
      c += tint * on * w * w * (pow(1.0 - f, 5.0) * 0.55 + smoothstep(0.03, 0.0, f) * 0.6) * (0.5 + 0.25 * fl);
    }
    // 下の水面のような照り返し
    float fl2 = smoothstep(0.26, 0.0, p.y);
    c += vec3(0.05, 0.14, 0.40) * fl2 * (0.6 + 0.4 * sin(p.x * 40.0 + sin(p.y * 90.0 + uTime * 1.3) * 2.0));
    // ぼけた光の粒
    for (int k = 0; k < 2; k++) {
      vec2 g = p * (5.0 + float(k) * 4.0) + vec2(0.0, uTime * (0.05 + 0.04 * float(k)));
      vec2 id = floor(g), q = fract(g) - 0.5;
      float r = hash(id + float(k) * 31.0);
      vec2 o = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.6;
      float s = smoothstep(0.16 + 0.1 * r, 0.02, length(q - o)) * step(0.62, r);
      c += mix(vec3(0.3, 0.6, 1.0), vec3(1.0, 0.5, 0.9), hash(id + 1.7)) * s * 0.16 * (0.6 + 0.4 * sin(uTime * (1.0 + r * 2.0) + r * 20.0));
    }
    return c;
  }

  void main() {
    vec2 p = vec2(vUv.x * 2.0, vUv.y);
    vec3 col = background(p);
    vec2 cc = p - vec2(1.0, 0.57);
    float ang = atan(cc.y, cc.x), rad = length(cc);

    // リーチ：まわりが沈み、中央から桃色の波が広がる
    col *= 1.0 - 0.6 * uReach;
    float pulse = 0.5 + 0.5 * sin(uTime * 9.0);
    col += vec3(1.0, 0.10, 0.45) * uReach * (0.10 + 0.22 * pulse) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(rad * 26.0 - uTime * 11.0), 3.0)) * smoothstep(1.3, 0.2, rad);
    col += vec3(1.0, 0.25, 0.1) * uReach * smoothstep(0.55, 1.15, rad) * (0.25 + 0.2 * pulse);

    // 当たり：金色の光条が回り、光の粒がはじける
    if (uWin > 0.001) {
      float rays = pow(0.5 + 0.5 * sin(ang * 12.0 + uTime * 1.7), 3.0) + 0.6 * pow(0.5 + 0.5 * sin(ang * 7.0 - uTime * 1.1), 4.0);
      vec3 wc = uTier > 2.5 ? mix(vec3(1.0, 0.8, 0.3), hue(ang / 6.2832 + uTime * 0.25), 0.55) : uTier > 1.5 ? vec3(1.0, 0.74, 0.22) : vec3(0.45, 0.80, 1.0);
      col = mix(col, col * 0.5 + wc * 0.16, uWin);
      col += wc * rays * uWin * (0.42 + 0.3 * uTier) * smoothstep(1.6, 0.1, rad);
      vec2 g = p * 13.0; vec2 id = floor(g), q = fract(g) - 0.5;
      float r = hash(id), tw = fract(r * 7.0 + uTime * (0.7 + r));
      float st = step(0.55, r) * smoothstep(0.5, 0.0, tw) * smoothstep(0.0, 0.08, tw);
      float cross = max(smoothstep(0.035, 0.0, abs(q.x)) * smoothstep(0.42, 0.0, abs(q.y)), smoothstep(0.035, 0.0, abs(q.y)) * smoothstep(0.42, 0.0, abs(q.x)));
      col += (wc * 0.6 + 0.6) * (cross + smoothstep(0.12, 0.0, length(q))) * st * uWin * 1.4;
    }

    // ---- リール ----
    for (int i = 0; i < 3; i++) {
      vec2 c = vec2(1.0 + (float(i) - 1.0) * 0.47, 0.57), hs = vec2(0.205, 0.315);
      vec2 q = p - c;
      float d = sdRR(q, hs, 0.036);
      float off = i == 0 ? uOff.x : i == 1 ? uOff.y : uOff.z;
      float vel = i == 0 ? uVel.x : i == 1 ? uVel.y : uVel.z;
      float hot = i == 0 ? uHot.x : i == 1 ? uHot.y : uHot.z;
      // 枠が背景に落とす影と、当たりのときの後光
      col *= 1.0 - 0.6 * smoothstep(0.075, -0.01, sdRR(q - vec2(0.010, -0.022), hs + 0.016, 0.05));
      col += vec3(1.0, 0.72, 0.25) * hot * exp(-max(d, 0.0) * 22.0) * (0.35 + 0.25 * sin(uTime * 16.0));
      if (d < 0.0) {
        // 円筒に巻いた帯：上下の端へ向かって図柄がつまり、暗くなる
        float ly = q.y / hs.y;
        float a = asin(clamp(ly * 0.95, -1.0, 1.0));
        float sy = a / 1.2532;
        float lx = clamp(q.x / hs.x * 0.5 + 0.5, 0.004, 0.996);
        vec3 acc = vec3(0.0);
        float jit = hash(gl_FragCoord.xy + float(i) * 17.0) - 0.5;
        for (int s = 0; s < 12; s++) {
          float o = ((float(s) + 0.5 + jit) / 12.0 - 0.5) * vel * 0.016; // 回っているあいだは、流れてぼける
          acc += texture2D(tStrip, vec2((float(i) + lx) / 3.0, (off + sy * 0.86 + o + 0.5) / uK)).rgb;
        }
        vec3 rc = acc / 12.0;
        float cy = cos(a);
        rc *= mix(0.10, 1.0, pow(cy, 1.25));
        rc += vec3(0.85, 0.92, 1.0) * pow(max(0.0, 1.0 - abs(ly - 0.5) * 3.4), 3.0) * 0.07; // 上寄りの、照明の映り
        rc *= mix(0.35, 1.0, smoothstep(0.0, -0.03, d)); // 枠のきわの影
        rc *= 0.86 + hot * 0.30 * (0.5 + 0.5 * sin(uTime * 14.0));
        col = rc;
      }
      // 金の枠（面取りした縁）
      float fr = smoothstep(-0.012, -0.008, d) * smoothstep(0.026, 0.022, d);
      if (fr > 0.0) {
        float t = clamp((d + 0.010) / 0.034, 0.0, 1.0);
        float bev = sin(t * 3.14159);
        float lightn = 0.5 + 0.5 * sin(q.y / hs.y * 2.3 + q.x * 3.0 + t * 2.6 + 0.6);
        vec3 fc = mix(vec3(0.20, 0.10, 0.02), vec3(1.0, 0.80, 0.36), lightn * (0.35 + 0.65 * bev));
        fc += vec3(1.0, 0.95, 0.8) * pow(bev * lightn, 9.0) * 0.7;
        fc *= 1.0 + hot * (0.9 + 0.7 * sin(uTime * 18.0));
        col = mix(col, fc, fr);
      }
    }
    // 当たりの線を指す矢じり（左右）
    for (int s = 0; s < 2; s++) {
      float sx = s == 0 ? -1.0 : 1.0;
      vec2 q = vec2((p.x - (1.0 + sx * 0.715)) * sx, p.y - 0.57);
      float tri = max(abs(q.y) * 0.9 + q.x * 0.9 - 0.022, -q.x - 0.03);
      float any = max(uHot.x, max(uHot.y, uHot.z));
      col = mix(col, mix(vec3(0.85, 0.62, 0.20), vec3(1.0, 0.95, 0.7), 0.5 + 0.5 * sin(uTime * 14.0) * any), smoothstep(0.004, 0.0, tri));
    }

    // 文字や枠などの、あまり変わらない表示
    vec4 hud = texture2D(tHud, vUv);
    col = mix(col, hud.rgb, hud.a);

    // 保留ランプ（4 個）
    for (int j = 0; j < 4; j++) {
      vec2 q = p - vec2(1.0 + (float(j) - 1.5) * 0.118, 0.098);
      float r = length(q);
      float on = step(float(j) + 0.5, uHold);
      float newest = on * step(uHold, float(j) + 1.5) * uHoldFlash;
      vec3 gem = mix(vec3(0.05, 0.03, 0.02), vec3(1.0, 0.62, 0.12) * (1.0 + newest * 1.5), on);
      gem += vec3(1.0, 0.95, 0.8) * on * smoothstep(0.022, 0.0, length(q - vec2(-0.008, 0.010))) * 0.9;
      gem *= 1.0 - 0.5 * smoothstep(0.012, 0.034, r) * (1.0 - on * 0.5);
      col = mix(col, gem, smoothstep(0.034, 0.031, r));
      col += vec3(1.0, 0.55, 0.1) * on * exp(-max(r - 0.03, 0.0) * 40.0) * (0.35 + newest);
    }
    // オーブの数（左の柱。下から 5 個）
    for (int k = 0; k < 5; k++) {
      vec2 q = p - vec2(0.148, 0.262 + float(k) * 0.112);
      float r = length(q);
      float on = max(step(float(k) + 0.5, uTube), uTubeFull);
      vec3 full = hue(uTime * 0.9 + float(k) * 0.13) * 0.6 + 0.6;
      vec3 core = mix(vec3(0.10, 0.45, 1.0), vec3(0.8, 0.95, 1.0), smoothstep(0.03, 0.0, length(q - vec2(-0.004, 0.006))));
      core = mix(core, full, uTubeFull * (0.5 + 0.5 * sin(uTime * 20.0 - float(k))));
      vec3 orb = mix(vec3(0.015, 0.02, 0.05), core * (0.55 + 0.45 * (1.0 - r / 0.042)), on);
      orb += vec3(1.0) * on * smoothstep(0.013, 0.0, length(q - vec2(-0.014, 0.016))) * 0.8;
      col = mix(col, orb, smoothstep(0.042, 0.039, r));
      col += vec3(0.15, 0.5, 1.0) * on * exp(-max(r - 0.04, 0.0) * 34.0) * 0.5;
    }

    // 中央の帯（リーチ、当たりの枚数）
    if (uBanner > 0.001) {
      vec2 bq = (p - vec2(1.0, 0.205)) / (vec2(0.80, 0.20) * uBannerScale);
      if (abs(bq.x) < 1.0 && abs(bq.y) < 1.0) {
        vec4 b = texture2D(tBanner, bq * 0.5 + 0.5);
        col = mix(col, b.rgb * (1.0 + 0.25 * sin(uTime * 12.0)), b.a * uBanner);
      }
    }
    col += vec3(1.0, 0.96, 0.9) * uFlash;
    gl_FragColor = vec4(col, 1.0);
  }`;

// 変わらない表示（題字、凡例、保留とオーブの見出し）
let sharedHud = null;
function hudTexture() {
  if (sharedHud) return sharedHud;
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const goldV = (y0, y1) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#fff0b0'); g.addColorStop(0.5, '#e0a83a'); g.addColorStop(1, '#8a5a12'); return g; };
  const panel = (x, y, w, h) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 12);
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(10,14,48,0.82)'); g.addColorStop(1, 'rgba(4,6,22,0.88)');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = goldV(y, y + h); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(x + 5, y + 5, w - 10, h - 10, 8); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,220,140,0.35)'; ctx.stroke();
  };
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // 題字（上）
  ctx.font = `italic 900 30px ${FONT_EN}`;
  ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(20,6,50,0.9)'; ctx.strokeText('LUMINA CASCADE', W / 2, 26);
  ctx.fillStyle = goldV(10, 42); ctx.fillText('LUMINA CASCADE', W / 2, 26);
  for (const s of [-1, 1]) {
    const g = ctx.createLinearGradient(W / 2 + s * 180, 0, W / 2 + s * 400, 0); g.addColorStop(0, 'rgba(255,214,120,0.9)'); g.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = g; ctx.fillRect(Math.min(W / 2 + s * 180, W / 2 + s * 400), 24, 220, 2);
    ctx.fillRect(Math.min(W / 2 + s * 190, W / 2 + s * 340), 30, 150, 1);
  }
  // 左：オーブの柱
  panel(30, 78, 92, 356);
  ctx.font = `700 19px ${FONT_JP}`; ctx.fillStyle = '#cfe6ff'; ctx.fillText('オーブ', 76, 100);
  ctx.font = `700 13px ${FONT_JP}`; ctx.fillStyle = '#ffd98a'; ctx.fillText(`${ODDS.TUBE_SIZE}個で払い出し`, 76, 418);
  for (let k = 0; k < 5; k++) {
    const y = H - (0.262 + k * 0.112) * H;
    ctx.beginPath(); ctx.arc(0.148 * 512, y, 25, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = goldV(y - 25, y + 25); ctx.stroke();
  }
  // 右：配当の凡例
  panel(902, 78, 92, 356);
  ctx.font = `700 17px ${FONT_JP}`; ctx.fillStyle = '#cfe6ff'; ctx.fillText('3つそろい', 948, 100);
  ODDS.WINS.forEach((w, i) => {
    const y = 138 + i * 49;
    ctx.drawImage(symbolCanvas(w.symbol, 96, false), 908, y - 21, 42, 42);
    ctx.textAlign = 'right';
    ctx.font = `900 21px ${FONT_EN}`; ctx.fillStyle = w.tier === 3 ? '#ffd24a' : w.tier === 2 ? '#bfe8ff' : '#f2f2f2';
    ctx.fillText(String(w.pay), 978, y - (w.orb > 0 ? 6 : 0));
    ctx.font = `700 11px ${FONT_JP}`; ctx.fillStyle = '#9fb4d8'; ctx.fillText('枚', 990, y - (w.orb > 0 ? 4 : -2));
    if (w.orb > 0) { ctx.font = `700 10px ${FONT_JP}`; ctx.fillStyle = '#7fd0ff'; ctx.fillText(w.orb >= 1 ? '＋オーブ' : '＋オーブ(半々)', 990, y + 13); }
    ctx.textAlign = 'center';
  });
  // 下：保留
  ctx.beginPath(); ctx.roundRect(322, 428, 380, 68, 34);
  const bg = ctx.createLinearGradient(0, 428, 0, 496); bg.addColorStop(0, 'rgba(10,14,48,0.85)'); bg.addColorStop(1, 'rgba(4,6,22,0.9)');
  ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = goldV(428, 496); ctx.stroke();
  ctx.font = `700 20px ${FONT_JP}`; ctx.fillStyle = '#ffd98a'; ctx.fillText('保留', 372, 463);
  ctx.font = `700 12px ${FONT_JP}`; ctx.fillStyle = '#9fb4d8'; ctx.fillText('最大4', 668, 463);
  for (let j = 0; j < 4; j++) {
    const x = (1.0 + (j - 1.5) * 0.118) * 512, y = H - 0.098 * H;
    ctx.beginPath(); ctx.arc(x, y, 19.5, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = goldV(y - 20, y + 20); ctx.stroke();
  }
  ctx.font = `700 13px ${FONT_JP}`; ctx.fillStyle = 'rgba(207,230,255,0.8)';
  ctx.fillText('チェッカー通過でスタート', 214, 463);
  ctx.fillText('メダルは手前に落とすと獲得', 810, 463);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (sharedHud = t);
}

// 止まるまでの残り時間から「残りの距離」を返す形で動きを作る（止まる位置と時刻を先に決めるため）
class Reel {
  constructor(pos) { this.pos = pos; this.prev = pos; this.vel = 0; this.spinning = false; this.since = 9; }

  // target：止まる図柄の番号、T：止まるまでの秒数、slow：ゆっくり送る秒数（リーチ。0 なら無し）
  start(target, T, slow = 0) {
    const VMIN = 12, vc = 2.3, Dc = 0.6, D = 0.24, tr = 0.35;
    const rem = (tau, V) => {
      if (slow <= 0) return tau <= D ? (V * tau * tau) / (2 * D) : (V * D) / 2 + V * (tau - D);
      const a = Math.min(tau, slow);
      let r = a <= Dc ? (vc * a * a) / (2 * Dc) : (vc * Dc) / 2 + vc * (a - Dc);
      if (tau > slow) {
        const x = tau - slow;
        r += x < tr ? vc * x + ((V - vc) * x * x) / (2 * tr) : vc * tr + ((V - vc) * tr) / 2 + V * (x - tr);
      }
      return r;
    };
    const A = rem(T, 0), B = rem(T, 1) - A;
    let dist = ((target - this.pos) % K + K) % K;
    while ((dist - A) / B < VMIN) dist += K;
    this.V = (dist - A) / B; this.F = this.pos + dist; this.T = T; this.t = 0; this.rem = rem; this.spinning = true;
  }

  update(dt) {
    this.prev = this.pos;
    if (this.spinning) {
      this.t += dt;
      if (this.t >= this.T) { this.spinning = false; this.since = this.t - this.T; this.pos = this.F; this.base = ((Math.round(this.F) % K) + K) % K; }
      else this.pos = this.F - this.rem(this.T - this.t, this.V);
    } else {
      this.since += dt;
      // 止まった直後の、小さな行きすぎと戻り
      if (this.base !== undefined) this.pos = this.base + 0.055 * Math.exp(-this.since * 13) * Math.sin(this.since * 30);
    }
    this.vel = dt > 0 ? Math.min(40, Math.abs(this.pos - this.prev) / dt) : 0;
    if (!this.spinning && this.since > 0.05) this.vel = 0;
  }
}

let sharedStrip = null;

export class SlotScreen {
  // attract = true：隣の席用。自分で適当に回り続ける（抽選はしない、見た目だけ）
  constructor(renderer, { width = 1024, height = 512, attract = false, seed = 1 } = {}) {
    this.renderer = renderer;
    this.attract = attract;
    let s = seed * 7919;
    this.rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    this.rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.texture = this.rt.texture;
    if (!sharedStrip) sharedStrip = stripTexture(renderer);
    const bc = (this.bannerCanvas = document.createElement('canvas')); bc.width = 1024; bc.height = 256;
    this.bannerTex = new THREE.CanvasTexture(bc); this.bannerTex.colorSpace = THREE.SRGBColorSpace;
    this.reels = [0, 1, 2].map((i) => new Reel(Math.floor(this.rnd() * K)));
    for (const r of this.reels) r.base = r.pos;
    const u = (this.u = {
      tStrip: { value: sharedStrip }, tHud: { value: hudTexture() }, tBanner: { value: this.bannerTex },
      uTime: { value: seed * 3.7 }, uK: { value: K }, uReach: { value: 0 }, uWin: { value: 0 }, uFlash: { value: 0 }, uTier: { value: 1 },
      uHold: { value: 0 }, uHoldFlash: { value: 0 }, uTube: { value: 0 }, uTubeFull: { value: 0 }, uBanner: { value: 0 }, uBannerScale: { value: 1 },
      uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uHot: { value: new THREE.Vector3() },
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: u, fragmentShader: frag, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.camera = new THREE.Camera();
    this.state = { reach: 0, win: 0, winDur: 1, banner: 0, bannerT: 9, hot: [0, 0, 0], tubeFull: 0 };
    this.nextAttract = 1 + this.rnd() * 4;
    this.glow = new THREE.Color(0.12, 0.2, 0.6); // 画面がまわりを照らす色（おおよそ）
  }

  _banner(text, style = 'win', sub = '') {
    const c = this.bannerCanvas, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    // 帯の地（両端へ向かって消える）
    const g = ctx.createLinearGradient(0, 0, W, 0);
    const base = style === 'reach' ? '90,0,40' : style === 'big' ? '70,30,0' : '6,10,50';
    g.addColorStop(0, `rgba(${base},0)`); g.addColorStop(0.18, `rgba(${base},0.86)`); g.addColorStop(0.82, `rgba(${base},0.86)`); g.addColorStop(1, `rgba(${base},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 44, W, H - 88);
    const line = ctx.createLinearGradient(0, 0, W, 0);
    line.addColorStop(0, 'rgba(255,220,130,0)'); line.addColorStop(0.3, 'rgba(255,230,150,1)'); line.addColorStop(0.7, 'rgba(255,230,150,1)'); line.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = line; ctx.fillRect(0, 44, W, 4); ctx.fillRect(0, H - 48, W, 4);
    ctx.save();
    ctx.translate(W / 2, H / 2 + 2); ctx.transform(1, 0, -0.16, 1, 0, 0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const size = sub ? 104 : 118;
    ctx.font = `900 ${size}px ${FONT_JP}`;
    const full = sub ? text + '  ' + sub : text;
    let w = ctx.measureText(full).width;
    if (w > W * 0.8) { ctx.font = `900 ${Math.floor(size * W * 0.8 / w)}px ${FONT_JP}`; w = ctx.measureText(full).width; }
    ctx.lineWidth = 22; ctx.strokeStyle = style === 'reach' ? '#3a0018' : '#1c0a02'; ctx.strokeText(full, 0, 0);
    ctx.lineWidth = 9; ctx.strokeStyle = '#fff'; ctx.strokeText(full, 0, 0);
    const tg = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    if (style === 'reach') { tg.addColorStop(0, '#fff0f6'); tg.addColorStop(0.45, '#ff5aa0'); tg.addColorStop(0.55, '#d4005c'); tg.addColorStop(1, '#ffc2dc'); }
    else if (style === 'small') { tg.addColorStop(0, '#f4fdff'); tg.addColorStop(0.45, '#58c8ff'); tg.addColorStop(0.55, '#1a74e0'); tg.addColorStop(1, '#c8f0ff'); }
    else { tg.addColorStop(0, '#fff8d0'); tg.addColorStop(0.42, '#ffd040'); tg.addColorStop(0.52, '#c07a10'); tg.addColorStop(0.62, '#ffc838'); tg.addColorStop(1, '#fff2b0'); }
    ctx.fillStyle = tg; ctx.fillText(full, 0, 0);
    ctx.restore();
    this.bannerTex.needsUpdate = true;
    this.state.banner = 1; this.state.bannerT = 0;
  }

  // ---- 進行からの知らせ ----
  spin(ev) {
    const t = ev.times;
    this.reels[0].start(ev.stops[0], t[0]);
    this.reels[2].start(ev.stops[2], t[2]);
    this.reels[1].start(ev.stops[1], t[1], ev.reach ? t[1] - t[2] - 0.15 : 0);
    this.state.hot = [0, 0, 0]; this.state.win = 0; this.state.banner = 0; this.state.reach = 0;
    this.spinInfo = ev;
  }
  reach() { this.state.reach = 1; this.state.hot = [0.55, 0, 0.55]; this._banner('リーチ！', 'reach'); }
  win(ev) {
    const st = this.state;
    st.reach = 0; st.win = 1; st.winDur = ODDS.TIME.celebrate[ev.tier]; st.hot = [1, 1, 1];
    this.u.uTier.value = ev.tier; this.u.uFlash.value = ev.tier >= 2 ? 1 : 0.55;
    const label = ev.tier === 3 ? '大当たり' : ev.tier === 2 ? '中当たり' : '当たり';
    this._banner(label, ev.tier === 3 ? 'big' : ev.tier === 2 ? 'mid' : 'small', `+${ev.pay}枚` + (ev.orb ? ' ＋オーブ' : ''));
  }
  lose() { this.state.reach = 0; this.state.hot = [0, 0, 0]; this.state.banner = 0; }
  idle() { this.state.hot = [0, 0, 0]; this.state.banner = 0; this.state.win = 0; }
  setHold(n, flash = false) { this.u.uHold.value = n; if (flash) this.u.uHoldFlash.value = 1; }
  setTube(n) { this.u.uTube.value = n; }
  tubeFull(ev) { this.state.tubeFull = ev.duration; this._banner('オーブボーナス', 'mid', `+${ev.coins}枚`); this.u.uFlash.value = 0.7; this.state.tubeBanner = ev.duration; }

  // 隣の席：それらしく回り続ける
  _attract(dt) {
    this.nextAttract -= dt;
    if (this.nextAttract > 0 || this.reels.some((r) => r.spinning)) return;
    const rnd = this.rnd, T = ODDS.TIME;
    if (this.pendingEnd) { this.pendingEnd = false; this.idle(); this.nextAttract = 0.6 + rnd() * 5; this.setHold(Math.floor(rnd() * 3)); return; }
    const u = rnd(), sym = Math.floor(rnd() * SYMBOLS.length);
    const find = (r, s) => STRIPS[r].indexOf(s);
    let stops, reach = false, tier = 0;
    if (u < 0.16) { reach = true; tier = sym <= 1 ? 2 : 1; stops = [find(0, sym), find(1, sym), find(2, sym)]; }
    else if (u < 0.3) { reach = true; stops = [find(0, sym), (find(1, sym) + 1) % K, find(2, sym)]; }
    else { stops = [Math.floor(rnd() * K), Math.floor(rnd() * K), 0]; do { stops[2] = Math.floor(rnd() * K); } while (STRIPS[2][stops[2]] === STRIPS[0][stops[0]]); }
    const t1 = reach ? T.stop2 + T.reach[tier] : T.stop3;
    this.spin({ stops, times: [T.stop1, t1, T.stop2], reach, tier });
    this.attractPlan = { reach, tier, t: 0, mark: 0, t1, pay: tier ? ODDS.WINS.find((w) => SYMBOLS.indexOf(w.symbol) === sym).pay : 0 };
  }

  render(dt) {
    const u = this.u, st = this.state;
    if (this.attract) {
      this._attract(dt);
      const p = this.attractPlan;
      if (p) {
        p.t += dt;
        if (p.mark === 0 && p.t >= ODDS.TIME.stop2) { p.mark = 1; if (p.reach) this.reach(); }
        if (p.mark === 1 && p.t >= p.t1) {
          p.mark = 2; this.attractPlan = null;
          if (p.tier) { this.win({ tier: p.tier, pay: p.pay, orb: false }); this.nextAttract = ODDS.TIME.celebrate[p.tier]; this.pendingEnd = true; }
          else { this.lose(); this.nextAttract = 0.5 + this.rnd() * 6; }
        }
      }
    }
    u.uTime.value += dt;
    this.reels.forEach((r, i) => { r.update(dt); u.uOff.value.setComponent(i, ((r.pos % K) + K) % K); u.uVel.value.setComponent(i, r.vel); });
    const k = 1 - Math.exp(-dt * 8);
    u.uReach.value += (st.reach - u.uReach.value) * k;
    if (st.win > 0) { st.win = Math.max(0, st.win - dt / st.winDur); }
    u.uWin.value += ((st.win > 0 ? Math.min(1, st.win * 4) : 0) - u.uWin.value) * k;
    u.uFlash.value *= Math.exp(-dt * 7);
    u.uHoldFlash.value *= Math.exp(-dt * 4);
    if (st.tubeFull > 0) st.tubeFull -= dt;
    u.uTubeFull.value += ((st.tubeFull > 0 ? 1 : 0) - u.uTubeFull.value) * k;
    if (st.tubeBanner > 0) { st.tubeBanner -= dt; if (st.tubeBanner <= 0 && st.win <= 0) st.banner = 0; }
    for (let i = 0; i < 3; i++) u.uHot.value.setComponent(i, u.uHot.value.getComponent(i) + (st.hot[i] - u.uHot.value.getComponent(i)) * k);
    st.bannerT += dt;
    u.uBanner.value += (st.banner - u.uBanner.value) * (1 - Math.exp(-dt * 14));
    // 出てくるときに、いちど大きくなってから落ち着く
    u.uBannerScale.value = 1 + 0.35 * Math.exp(-st.bannerT * 9) * Math.cos(st.bannerT * 16);
    // まわりを照らす色（当たりは金、リーチは桃、ふだんは青）
    this.glow.setRGB(0.10 + 0.9 * u.uWin.value + 0.8 * u.uReach.value + u.uFlash.value, 0.2 + 0.55 * u.uWin.value + u.uFlash.value, 0.6 - 0.3 * u.uWin.value + u.uFlash.value);

    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.camera);
    r.setRenderTarget(prev);
  }
}

// 液晶パネルの素材：自分で光り、斜めから見ると暗くなり、近くで見ると画素の格子がうっすら見える
export function lcdMaterial(texture, { width = 1024, height = 512, gain = 1.15 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: texture }, uRes: { value: new THREE.Vector2(width, height) }, uGain: { value: gain } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uRes; uniform float uGain; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb;
        // 画素の格子（遠いと見えない）
        vec2 px = vUv * uRes;
        float fw = max(fwidth(px.x), fwidth(px.y));
        vec2 g = abs(fract(px) - 0.5);
        float grid = 1.0 - 0.16 * smoothstep(0.34, 0.5, max(g.x, g.y)) * smoothstep(0.55, 0.2, fw);
        // バックライトのむら（四隅がわずかに暗い）と、黒浮き
        vec2 d = vUv - 0.5;
        float edge = 1.0 - 0.22 * smoothstep(0.25, 0.75, length(d * vec2(1.0, 1.25)));
        float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float view = mix(0.35, 1.0, pow(ndv, 0.75)); // 斜めから見ると暗い
        c = (c * grid + vec3(0.006, 0.007, 0.010)) * edge * view * uGain;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
