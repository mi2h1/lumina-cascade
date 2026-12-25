// メダル：形、刻印（法線マップ）、擦り傷と汚れ、1枚ごとの違い。図柄はこの見本のための独自のもの。
import * as THREE from 'three';
import { L } from './layout.js';
import { MAX_COINS } from './physics.js';
import { F_DISPLAY, F_MINCHO } from './lettering.js';

const S = 1024; // テクスチャの一辺
const FACE_R = 0.24; // 面の半径（UV）
const FA = [0.25, 0.75], FB = [0.75, 0.75]; // 表と裏の中心（UV）
const SIDE_V0 = 0.3, SIDE_V1 = 0.45; // 側面（ギザ）の帯
const REEDS = 132;

// 決まった乱数（毎回同じ模様にする）
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function arcText(ctx, text, cx, cy, r, centerAngle, fontPx, spacing = 1, inward = false) {
  // 円に沿って文字を置く。centerAngle は文字列の中心（上が -90°）
  ctx.save();
  ctx.font = `400 ${fontPx}px ${F_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const widths = [...text].map((ch) => ctx.measureText(ch).width * spacing);
  const total = widths.reduce((a, b) => a + b, 0);
  let ang = centerAngle - ((total / r) / 2) * (inward ? -1 : 1);
  [...text].forEach((ch, i) => {
    const w = widths[i];
    const a = ang + ((w / 2) / r) * (inward ? -1 : 1);
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + (inward ? -Math.PI / 2 : Math.PI / 2));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    ang += (w / r) * (inward ? -1 : 1);
  });
  ctx.restore();
}

const g = (v) => `rgb(${v},${v},${v})`;

// 小さな菱（字の区切り）
function lozenge(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.62, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.62, y); ctx.closePath(); ctx.fill(); }

// 表：まわりを照らす祭りの提灯
function drawFaceA(ctx, cx, cy, R) {
  ctx.fillStyle = g(118); ctx.beginPath(); ctx.arc(cx, cy, R * 1.04, 0, 7); ctx.fill();
  // 中央のくぼみと、提灯から広がる光
  ctx.fillStyle = g(96); ctx.beginPath(); ctx.arc(cx, cy, R * 0.52, 0, 7); ctx.fill();
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 0.5) / 40) * Math.PI * 2;
    ctx.fillStyle = g(120);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 0.5, a0, a1); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = g(190); ctx.lineWidth = R * 0.022;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.535, 0, 7); ctx.stroke();
  // 提灯：胴はひごの段ごとに高さを変え、丸くふくらんで見えるようにする
  const bw = R * 0.31, bh = R * 0.31;
  ctx.fillStyle = g(150); ctx.beginPath(); ctx.ellipse(cx, cy, bw * 1.1, bh * 1.08, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, bw, bh, 0, 0, 7); ctx.clip();
  const rows = 9;
  for (let k = 0; k < rows; k++) {
    const y = cy - bh + (k * 2 * bh) / rows, h = (2 * bh) / rows, mid = 1 - Math.abs((k + 0.5) / rows - 0.5) * 2;
    ctx.fillStyle = g(Math.round(182 + 34 * mid)); ctx.fillRect(cx - bw, y, bw * 2, h);
    ctx.fillStyle = g(158); ctx.fillRect(cx - bw, y + h * 0.8, bw * 2, h * 0.2);
  }
  ctx.restore();
  ctx.font = `400 ${R * 0.36}px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = R * 0.03; ctx.strokeStyle = g(128); ctx.strokeText('灯', cx, cy + R * 0.01);
  ctx.fillStyle = g(246); ctx.fillText('灯', cx, cy + R * 0.01);
  // 口輪、つる、房
  ctx.fillStyle = g(224);
  for (const s of [-1, 1]) ctx.fillRect(cx - R * 0.16, cy + s * bh * 1.06 - R * 0.032, R * 0.32, R * 0.064);
  ctx.strokeStyle = g(214); ctx.lineWidth = R * 0.028; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy - bh * 1.1, R * 0.1, Math.PI, 0); ctx.stroke();
  for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * R * 0.03, cy + bh * 1.14); ctx.lineTo(cx + i * R * 0.045, cy + R * 0.47); ctx.stroke(); }
  // 文字
  ctx.fillStyle = g(214);
  arcText(ctx, 'LUMINA CASCADE', cx, cy, R * 0.69, -Math.PI / 2, R * 0.158, 1.04);
  arcText(ctx, 'MEDAL', cx, cy, R * 0.695, Math.PI / 2, R * 0.152, 1.16, true);
  for (const s of [-1, 1]) lozenge(ctx, cx + s * R * 0.6, cy + R * 0.36, R * 0.07);
  // 玉縁と外周
  ctx.fillStyle = g(200);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R * 0.858, cy + Math.sin(a) * R * 0.858, R * 0.021, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = g(228); ctx.lineWidth = R * 0.105;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.955, 0, 7); ctx.stroke();
}

// 裏：岩のあいだを落ちる滝と、足もとの青海波
function drawFaceB(ctx, cx, cy, R) {
  ctx.fillStyle = g(118); ctx.beginPath(); ctx.arc(cx, cy, R * 1.04, 0, 7); ctx.fill();
  const rIn = R * 0.64;
  ctx.fillStyle = g(98); ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, 7); ctx.clip();
  // 両わきの岩
  for (const s of [-1, 1]) {
    ctx.fillStyle = g(142);
    ctx.beginPath(); ctx.moveTo(cx + s * R * 0.7, cy - R * 0.5); ctx.lineTo(cx + s * R * 0.24, cy - R * 0.4); ctx.lineTo(cx + s * R * 0.29, cy - R * 0.12); ctx.lineTo(cx + s * R * 0.23, cy + R * 0.08); ctx.lineTo(cx + s * R * 0.3, cy + R * 0.3); ctx.lineTo(cx + s * R * 0.7, cy + R * 0.3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = g(110); ctx.lineWidth = R * 0.018;
    for (const [x0, y0, x1, y1] of [[0.3, -0.36, 0.44, -0.1], [0.32, -0.06, 0.5, 0.12], [0.46, -0.34, 0.58, -0.02]]) { ctx.beginPath(); ctx.moveTo(cx + s * R * x0, cy + R * y0); ctx.lineTo(cx + s * R * x1, cy + R * y1); ctx.stroke(); }
  }
  // 滝：太さの違う 5 本の筋
  ctx.lineCap = 'round';
  [[-0.17, 0.05, 208], [-0.085, 0.062, 232], [0.005, 0.05, 214], [0.09, 0.062, 236], [0.172, 0.045, 206]].forEach(([x, w, v], i) => {
    ctx.strokeStyle = g(v); ctx.lineWidth = R * w;
    ctx.beginPath(); ctx.moveTo(cx + R * x * 0.86, cy - R * (0.44 + (i % 2) * 0.05)); ctx.quadraticCurveTo(cx + R * x * 0.95, cy - R * 0.2, cx + R * x * 1.1, cy + R * (0.16 + (i % 2) * 0.04)); ctx.stroke();
  });
  // 青海波
  for (let row = 0; row < 4; row++) for (let i = -5; i <= 5; i++) {
    const x = cx + (i + (row % 2) * 0.5) * R * 0.2, y = cy + R * (0.33 + row * 0.09);
    [[0.1, 206], [0.076, 112], [0.052, 214], [0.026, 120]].forEach(([r, v]) => { ctx.fillStyle = g(v); ctx.beginPath(); ctx.arc(x, y, R * r, 0, 7); ctx.fill(); });
  }
  ctx.restore();
  ctx.strokeStyle = g(196); ctx.lineWidth = R * 0.024; ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, 7); ctx.stroke();
  // 文字と外周
  ctx.fillStyle = g(208);
  arcText(ctx, 'FOR AMUSEMENT ONLY', cx, cy, R * 0.775, Math.PI / 2, R * 0.088, 1.12, true);
  for (const [dx, r] of [[0, 0.07], [-0.13, 0.045], [0.13, 0.045]]) lozenge(ctx, cx + R * dx, cy - R * 0.775, R * r);
  // 外周の刻み
  ctx.strokeStyle = g(196); ctx.lineWidth = R * 0.012;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.875, cy + Math.sin(a) * R * 0.875);
    ctx.lineTo(cx + Math.cos(a) * R * 0.905, cy + Math.sin(a) * R * 0.905); ctx.stroke();
  }
  ctx.strokeStyle = g(228); ctx.lineWidth = R * 0.105;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.955, 0, 7); ctx.stroke();
}

function boxBlur(src, w, h, r, passes = 2) {
  let a = src, b = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    // 横
    for (let y = 0; y < h; y++) {
      let acc = 0; const o = y * w;
      for (let x = -r; x <= r; x++) acc += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[o + x] = acc * inv;
        acc += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    // 縦
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc * inv;
        acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

function valueNoise(w, h, cell, rnd) {
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const gy = y / cell, y0 = gy | 0, fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < w; x++) {
      const gx = x / cell, x0 = gx | 0, fx = gx - x0, sx = fx * fx * (3 - 2 * fx);
      const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1], c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
      out[y * w + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

function buildTextures(renderer) {
  const rnd = mulberry(77123);
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = g(118); ctx.fillRect(0, 0, S, S);
  const Rpx = FACE_R * S;
  drawFaceA(ctx, FA[0] * S, (1 - FA[1]) * S, Rpx);
  drawFaceB(ctx, FB[0] * S, (1 - FB[1]) * S, Rpx);
  // 側面のギザ
  const sy0 = (1 - SIDE_V1) * S, sy1 = (1 - SIDE_V0) * S;
  for (let x = 0; x < S; x++) {
    const v = 128 + 90 * Math.sin((x / S) * REEDS * Math.PI * 2);
    ctx.fillStyle = g(Math.round(v)); ctx.fillRect(x, sy0 - 8, 1, sy1 - sy0 + 16);
  }
  const img = ctx.getImageData(0, 0, S, S).data;

  // 擦り傷（細い線）。高さにも粗さにも使う
  const sc = document.createElement('canvas'); sc.width = sc.height = S;
  const sx = sc.getContext('2d', { willReadFrequently: true });
  sx.fillStyle = g(128); sx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S, y = rnd() * S * 0.55, len = 6 + rnd() * rnd() * 150, a = rnd() * Math.PI * 2;
    const v = rnd() < 0.5 ? 255 : 0;
    sx.strokeStyle = `rgba(${v},${v},${v},${0.1 + rnd() * 0.4})`;
    sx.lineWidth = 0.6 + rnd() * 0.9;
    sx.beginPath(); sx.moveTo(x, y);
    sx.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (rnd() - 0.5) * 8, y + Math.sin(a) * len * 0.5 + (rnd() - 0.5) * 8, x + Math.cos(a) * len, y + Math.sin(a) * len);
    sx.stroke();
  }
  // 打ち傷（小さなへこみ）
  for (let i = 0; i < 260; i++) {
    const x = rnd() * S, y = rnd() * S * 0.52, r = 1 + rnd() * 2.6;
    sx.fillStyle = `rgba(0,0,0,${0.25 + rnd() * 0.4})`;
    sx.beginPath(); sx.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, 7); sx.fill();
  }
  const simg = sx.getImageData(0, 0, S, S).data;

  // 行を上下反転して（v = 0 が下）浮動小数へ
  const N = S * S;
  let H = new Float32Array(N), SC = new Float32Array(N);
  for (let y = 0; y < S; y++) {
    const src = (S - 1 - y) * S;
    for (let x = 0; x < S; x++) {
      H[y * S + x] = img[(src + x) * 4] / 255;
      SC[y * S + x] = simg[(src + x) * 4] / 255 - 0.5;
    }
  }
  H = boxBlur(H, S, S, 1, 3); // 縁をなだらかに（打刻の斜面）
  const wide = boxBlur(Float32Array.from(H), S, S, 7, 2);
  const blotch = valueNoise(S, S, 90, rnd), blotch2 = valueNoise(S, S, 23, rnd), fine = valueNoise(S, S, 3, rnd);

  const nrm = new Uint8Array(N * 4), orm = new Uint8Array(N * 4), col = new Uint8Array(N * 4);
  const sideLo = SIDE_V0 * S - 10, sideHi = SIDE_V1 * S + 10;
  for (let y = 0; y < S; y++) {
    const ym = Math.max(0, y - 1), yp = Math.min(S - 1, y + 1);
    const isSide = y > sideLo && y < sideHi;
    for (let x = 0; x < S; x++) {
      const i = y * S + x, xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const hh = (j) => H[j] + SC[j] * 0.004 + (fine[j] - 0.5) * 0.006;
      const strength = isSide ? 3.2 : 9.5;
      let dx = (hh(y * S + xp) - hh(y * S + xm)) * strength;
      let dy = (hh(yp * S + x) - hh(ym * S + x)) * strength;
      if (isSide) dy = 0;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      nrm[i * 4] = (-dx * inv * 0.5 + 0.5) * 255;
      nrm[i * 4 + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      nrm[i * 4 + 2] = (inv * 0.5 + 0.5) * 255;
      nrm[i * 4 + 3] = 255;

      const h = H[i];
      // くぼみ（まわりより低い所）に汚れがたまる
      let cav = Math.min(1, Math.max(0, (wide[i] - h) * 5.2));
      const raised = Math.min(1, Math.max(0, (h - 0.5) * 2.6));
      if (isSide) cav = Math.min(1, Math.max(0, (0.5 - h) * 1.7));
      const bl = blotch[i] * 0.65 + blotch2[i] * 0.35;
      const scr = Math.abs(SC[i]) * 2;
      let rough = 0.25 + (bl - 0.5) * 0.18 + (fine[i] - 0.5) * 0.1 + cav * 0.34 - raised * 0.11 + scr * 0.1;
      rough = Math.min(0.95, Math.max(0.12, rough));
      const ao = 1 - cav * 0.62;
      orm[i * 4] = ao * 255; orm[i * 4 + 1] = rough * 255; orm[i * 4 + 2] = 255; orm[i * 4 + 3] = 255;
      // 色：ほぼ白（素材の色は 1枚ごとにかける）。汚れは茶色っぽく沈む
      const tar = 1 - cav * 0.5 - Math.max(0, bl - 0.62) * 0.5;
      const wear = 1 + raised * 0.05;
      col[i * 4] = Math.min(255, 255 * tar * wear);
      col[i * 4 + 1] = Math.min(255, 255 * (tar - cav * 0.05) * wear);
      col[i * 4 + 2] = Math.min(255, 255 * (tar - cav * 0.13) * wear);
      col[i * 4 + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  };
  return { normal: mk(nrm, false), orm: mk(orm, false), color: mk(col, true) };
}

// 1枚ごとに違う傷と汚れのもと：細い擦り傷・打ち傷（法線）、ざらつき、くすみの斑。
// メダルごとに違う位置・向きで貼るので、同じ傷が並ばない。RG = 法線の傾き、B = ざらつき、A = くすみ
function buildDetailTexture(renderer) {
  const D = 512, rnd = mulberry(90210);
  const c = document.createElement('canvas'); c.width = c.height = D;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = g(128); ctx.fillRect(0, 0, D, D);
  // 擦り傷：同じ向きにまとまった束（メダルどうしが擦れた跡）と、ばらばらの細い線
  for (let b = 0; b < 26; b++) {
    const bx = rnd() * D, by = rnd() * D, ba = rnd() * Math.PI, n = 4 + Math.floor(rnd() * 14), spread = 6 + rnd() * 30;
    for (let i = 0; i < n; i++) {
      const a = ba + (rnd() - 0.5) * 0.18, len = 20 + rnd() * 150, ox = (rnd() - 0.5) * spread, oy = (rnd() - 0.5) * spread;
      const v = rnd() < 0.6 ? 0 : 255;
      ctx.strokeStyle = `rgba(${v},${v},${v},${0.15 + rnd() * 0.5})`; ctx.lineWidth = 0.5 + rnd() * 1.2;
      for (const [wx, wy] of [[0, 0], [D, 0], [-D, 0], [0, D], [0, -D]]) { ctx.beginPath(); ctx.moveTo(bx + ox + wx, by + oy + wy); ctx.lineTo(bx + ox + wx + Math.cos(a) * len, by + oy + wy + Math.sin(a) * len); ctx.stroke(); }
    }
  }
  for (let i = 0; i < 700; i++) {
    const x = rnd() * D, y = rnd() * D, len = 4 + rnd() * rnd() * 90, a = rnd() * Math.PI * 2, v = rnd() < 0.5 ? 255 : 0;
    ctx.strokeStyle = `rgba(${v},${v},${v},${0.08 + rnd() * 0.3})`; ctx.lineWidth = 0.5 + rnd() * 0.8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (rnd() - 0.5) * 6, y + Math.sin(a) * len * 0.5 + (rnd() - 0.5) * 6, x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
  // 打ち傷（小さなへこみ）
  for (let i = 0; i < 150; i++) {
    const x = rnd() * D, y = rnd() * D, r = 1 + rnd() * 3.4;
    ctx.fillStyle = `rgba(0,0,0,${0.25 + rnd() * 0.45})`;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.35 + rnd() * 0.65), rnd() * 3, 0, 7); ctx.fill();
  }
  const img = ctx.getImageData(0, 0, D, D).data;
  let H = new Float32Array(D * D);
  for (let i = 0; i < D * D; i++) H[i] = img[i * 4] / 255 - 0.5;
  const blot = valueNoise(D, D, 64, rnd), blot2 = valueNoise(D, D, 19, rnd), speck = valueNoise(D, D, 2, rnd);
  const out = new Uint8Array(D * D * 4);
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const i = y * D + x, xm = (x - 1 + D) % D, xp = (x + 1) % D, ym = (y - 1 + D) % D, yp = (y + 1) % D;
    const dx = (H[y * D + xp] - H[y * D + xm]) * 1.6, dy = (H[yp * D + x] - H[ym * D + x]) * 1.6;
    out[i * 4] = Math.max(0, Math.min(255, (-dx * 0.5 + 0.5) * 255));
    out[i * 4 + 1] = Math.max(0, Math.min(255, (dy * 0.5 + 0.5) * 255));
    out[i * 4 + 2] = Math.min(255, Math.abs(H[i]) * 2 * 255); // 傷の所はざらつく
    const b = blot[i] * 0.6 + blot2[i] * 0.4;
    out[i * 4 + 3] = Math.max(0, Math.min(255, ((b - 0.42) * 3.2 + (speck[i] - 0.5) * 0.5) * 255)); // くすみの斑
  }
  const t = new THREE.DataTexture(out, D, D, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}

export function buildCoinGeometry(N = 56) {
  const R = L.COIN_R, hh = L.COIN_H / 2, b = 0.04;
  const pos = [], nor = [], uv = [], idx = [];
  const k = FACE_R / R;
  const push = (x, y, z, nx, ny, nz, u, v) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v); return pos.length / 3 - 1; };
  for (const s of [1, -1]) {
    const fc = s > 0 ? FA : FB;
    const fuv = (x, z) => [fc[0] + x * k, s > 0 ? fc[1] - z * k : fc[1] + z * k];
    const c = push(0, s * hh, 0, 0, s, 0, ...fuv(0, 0));
    const ringIn = [], ringOut = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      ringIn.push(push(cx * (R - b), s * hh, cz * (R - b), 0, s, 0, ...fuv(cx * (R - b), cz * (R - b))));
      // 面取り：外側の頂点は法線を斜めにして、丸い縁に見せる
      const n = new THREE.Vector3(cx, s * 0.55, cz).normalize();
      ringOut.push(push(cx * R, s * (hh - b), cz * R, n.x, n.y, n.z, ...fuv(cx * R, cz * R)));
    }
    for (let i = 0; i < N; i++) {
      const tri = (a, bb, cc) => (s > 0 ? idx.push(a, cc, bb) : idx.push(a, bb, cc));
      tri(c, ringIn[i], ringIn[i + 1]);
      tri(ringIn[i], ringOut[i], ringOut[i + 1]);
      tri(ringIn[i], ringOut[i + 1], ringIn[i + 1]);
    }
  }
  // 側面
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), u = i / N;
    top.push(push(cx * R, hh - b, cz * R, cx, 0, cz, u, SIDE_V1));
    bot.push(push(cx * R, -hh + b, cz * R, cx, 0, cz, u, SIDE_V0));
  }
  for (let i = 0; i < N; i++) { idx.push(top[i], top[i + 1], bot[i]); idx.push(bot[i], top[i + 1], bot[i + 1]); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export class Coins {
  constructor(renderer, occlusion) {
    const tex = (this.tex = buildTextures(renderer));
    const geo = buildCoinGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex.color, normalMap: tex.normal, normalScale: new THREE.Vector2(1, 1),
      roughnessMap: tex.orm, metalnessMap: tex.orm, aoMap: tex.orm, aoMapIntensity: 1,
      roughness: 1, metalness: 1, envMapIntensity: 1.12,
    });
    // 1枚ごとの違い：粗さ、すり減り具合（刻印の浅さ・傷の深さ・くすみ）、傷の位置と向き
    const detail = buildDetailTexture(renderer);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uDetail = { value: detail };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aVar;\nvarying vec4 vVar;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVar = aVar;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vVar;\nuniform sampler2D uDetail;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          // 面の中心から見た位置を、メダルごとに回して・ずらして、傷のテクスチャを引く
          float coinFace = step(0.5, vMapUv.y);
          vec2 coinL = (vMapUv - vec2(vMapUv.x < 0.5 ? 0.25 : 0.75, 0.75)) / 0.24;
          float coinA = vVar.z * 6.2831853 + (vMapUv.x < 0.5 ? 0.0 : 2.1);
          mat2 coinR = mat2(cos(coinA), sin(coinA), -sin(coinA), cos(coinA));
          vec4 coinDet = texture2D(uDetail, coinR * coinL * 0.40 + vVar.zw * 9.0 + (vMapUv.x < 0.5 ? 0.0 : 0.37));
          float coinWear = vVar.y;
          // くすみ：すり減ったメダルほど、斑に茶色く沈む
          float coinDirt = coinDet.a * coinFace * smoothstep(0.15, 0.9, coinWear);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.40, 0.29), coinDirt * 0.8);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + vVar.x + coinFace * (coinDet.b * (0.25 + 0.5 * coinWear) + coinDirt * 0.3), 0.1, 1.0);`)
        .replace('#include <normal_fragment_maps>', `
          { vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
            // すり減ると刻印は浅くなり、傷は深くなる
            vec2 dn = (coinDet.rg * 2.0 - 1.0);
            dn = vec2(coinR[0][0] * dn.x + coinR[0][1] * dn.y, coinR[1][0] * dn.x + coinR[1][1] * dn.y);
            mapN.xy = mapN.xy * mix(1.05, 0.5, coinWear) + dn * coinFace * (0.25 + 1.0 * coinWear);
            mapN.xy *= normalScale;
            normal = normalize(tbn * mapN); }`);
    };
    mat.customProgramCacheKey = () => 'coin';
    occlusion.install(mat, 1);
    this.material = mat;

    const mesh = (this.mesh = new THREE.InstancedMesh(geo, mat, MAX_COINS));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    const rough = (this.rough = new THREE.InstancedBufferAttribute(new Float32Array(MAX_COINS * 4), 4));
    rough.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aVar', rough);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_COINS * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);

    // id ごとの見た目の表（色味・くすみ・粗さ）
    const T = 1024, rnd = mulberry(4242);
    this.table = new Float32Array(T * 8);
    const c = new THREE.Color();
    for (let i = 0; i < T; i++) {
      const kind = rnd();
      let r, gg, bb, ro, wear;
      if (kind < 0.07) { // 新しめで明るい
        const v = 0.95 + rnd() * 0.05; r = v; gg = v * 0.985; bb = v * 0.96; ro = -0.1 - rnd() * 0.05; wear = rnd() * 0.08;
      } else if (kind < 0.2) { // 黄ばんだもの
        const v = 0.74 + rnd() * 0.14; r = v; gg = v * (0.9 + rnd() * 0.04); bb = v * (0.7 + rnd() * 0.1); ro = 0.04 + rnd() * 0.12; wear = 0.45 + rnd() * 0.4;
      } else if (kind < 0.27) { // 黒ずんだもの
        const v = 0.48 + rnd() * 0.16; r = v; gg = v * 0.95; bb = v * 0.88; ro = 0.12 + rnd() * 0.16; wear = 0.7 + rnd() * 0.3;
      } else { // ふつう
        const v = 0.78 + rnd() * 0.17, w = (rnd() - 0.5) * 0.06; r = v * (1 + w); gg = v * (0.985 + w * 0.3); bb = v * (0.955 - w); ro = (rnd() - 0.5) * 0.16; wear = 0.12 + rnd() * rnd() * 0.75;
      }
      c.setRGB(r, gg, bb, THREE.SRGBColorSpace);
      this.table.set([c.r, c.g, c.b, ro, wear, rnd(), rnd(), 0], i * 8);
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
  }

  // 物理から届いた並び（id, 位置, 向き）を反映する
  update(buf, n) {
    const mesh = this.mesh, arr = mesh.instanceMatrix.array, col = mesh.instanceColor.array, ro = this.rough.array, tb = this.table;
    const m = this._m, q = this._q, p = this._p;
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      p.set(buf[o + 1], buf[o + 2], buf[o + 3]);
      q.set(buf[o + 4], buf[o + 5], buf[o + 6], buf[o + 7]);
      m.compose(p, q, this._s);
      m.toArray(arr, i * 16);
      const t = ((buf[o] * 2654435761) >>> 0) % 1024 * 8;
      col[i * 3] = tb[t]; col[i * 3 + 1] = tb[t + 1]; col[i * 3 + 2] = tb[t + 2];
      ro[i * 4] = tb[t + 3]; ro[i * 4 + 1] = tb[t + 4]; ro[i * 4 + 2] = tb[t + 5]; ro[i * 4 + 3] = tb[t + 6];
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    this.rough.needsUpdate = true;
  }
}
