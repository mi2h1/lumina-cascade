// 印刷パネルや金属の表面など、台に貼る絵を canvas で描く。図柄はすべてこの見本のための独自のもの。
import * as THREE from 'three';

export const TITLE = 'LUMINA CASCADE';
export const TITLE_JP = 'ルミナ・カスケード';
const FONT = '"Arial Black", "Segoe UI Black", Impact, "Yu Gothic UI", "Meiryo", sans-serif';
const FONT_JP = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, renderer, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function sparkle(ctx, x, y, r, color = '#fff', alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, color); gr.addColorStop(0.25, color); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.12 : r, a = (i * Math.PI) / 4;
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function stars(ctx, w, h, n, rnd, maxR = 3) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = 0.6 + rnd() * rnd() * maxR;
    ctx.fillStyle = `rgba(${200 + rnd() * 55},${220 + rnd() * 35},255,${0.3 + rnd() * 0.7})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
}

// 流れ落ちる光の帯
function cascade(ctx, w, h, rnd, cx, topY, spread, count, hue = [120, 220, 255]) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count - 0.5;
    const x0 = cx + t * spread * 0.12, x1 = cx + t * spread, wob = (rnd() - 0.5) * spread * 0.25;
    const gr = ctx.createLinearGradient(0, topY, 0, h);
    const a = 0.05 + rnd() * 0.16;
    gr.addColorStop(0, `rgba(255,255,255,${a * 1.6})`);
    gr.addColorStop(0.35, `rgba(${hue[0]},${hue[1]},${hue[2]},${a})`);
    gr.addColorStop(1, `rgba(${hue[0] * 0.3},${hue[1] * 0.4},${hue[2]},0)`);
    ctx.strokeStyle = gr;
    ctx.lineWidth = 2 + rnd() * rnd() * 26;
    ctx.beginPath();
    ctx.moveTo(x0, topY);
    ctx.bezierCurveTo(x0 + wob * 0.2, topY + (h - topY) * 0.35, x1 - wob, topY + (h - topY) * 0.6, x1, h * 1.02);
    ctx.stroke();
  }
  ctx.restore();
}

function decoFrame(ctx, x, y, w, h, color, lw = 4) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  const c = Math.min(w, h) * 0.06;
  const path = (inset) => {
    const X = x + inset, Y = y + inset, W = w - inset * 2, H = h - inset * 2, cc = c - inset * 0.4;
    ctx.beginPath();
    ctx.moveTo(X + cc, Y); ctx.lineTo(X + W - cc, Y); ctx.lineTo(X + W, Y + cc); ctx.lineTo(X + W, Y + H - cc);
    ctx.lineTo(X + W - cc, Y + H); ctx.lineTo(X + cc, Y + H); ctx.lineTo(X, Y + H - cc); ctx.lineTo(X, Y + cc); ctx.closePath();
    ctx.stroke();
  };
  path(0); ctx.lineWidth = lw * 0.4; path(lw * 2.4);
  ctx.restore();
}

function goldGradient(ctx, y0, y1) {
  const gr = ctx.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, '#fff6c8'); gr.addColorStop(0.42, '#ffd45a'); gr.addColorStop(0.5, '#b8741a');
  gr.addColorStop(0.58, '#ffcf52'); gr.addColorStop(1, '#fff0a8');
  return gr;
}

// 裏から照らしたときの明るさのむら（端が少し暗く、光源の位置が少し明るい）
function backlight(ctx, w, h, lamps = 5, strength = 0.35) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const gr = ctx.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, `rgba(${255 * (1 - strength)},${255 * (1 - strength)},${255 * (1 - strength)},1)`);
  gr.addColorStop(0.5, '#fff');
  gr.addColorStop(1, `rgba(${255 * (1 - strength * 0.7)},${255 * (1 - strength * 0.7)},${255 * (1 - strength * 0.7)},1)`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < lamps; i++) {
    const x = ((i + 0.5) / lamps) * w;
    const g2 = ctx.createRadialGradient(x, h * 0.5, 0, x, h * 0.5, w / lamps * 0.8);
    g2.addColorStop(0, 'rgba(255,255,255,0.07)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

// 細い線で編んだ円い飾り（紙幣や証書にあるような、線の重なりの模様）
function rosette(ctx, cx, cy, R, { petals = 12, rings = 7, color = 'rgba(255,214,120,0.5)', lw = 1, wave = 0.16 } = {}) {
  ctx.save();
  ctx.translate(cx, cy); ctx.strokeStyle = color; ctx.lineWidth = lw;
  for (let k = 0; k < rings; k++) {
    const ph = (k / rings) * Math.PI * 2 / petals, amp = wave + wave * 0.3 * Math.sin(k * 1.7);
    ctx.beginPath();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI * 2, r = R * (1 - amp + amp * Math.cos(a * petals + ph * petals)) * (0.55 + 0.45 * (k + 1) / rings);
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// 六角形の細かい網目（筐体の形にそろえた地紋）
function hexMesh(ctx, W, H, size, color, lw = 1) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw;
  const w = size * Math.sqrt(3), h = size * 1.5;
  ctx.beginPath();
  for (let row = -1; row < H / h + 1; row++) for (let col = -1; col < W / w + 1; col++) {
    const cx = col * w + (row % 2 ? w / 2 : 0), cy = row * h;
    for (let i = 0; i < 3; i++) {
      const a0 = Math.PI / 6 + (i * Math.PI) / 3, a1 = a0 + Math.PI / 3;
      ctx.moveTo(cx + Math.cos(a0) * size, cy + Math.sin(a0) * size); ctx.lineTo(cx + Math.cos(a1) * size, cy + Math.sin(a1) * size);
    }
  }
  ctx.stroke(); ctx.restore();
}

// 網点（印刷のグラデーション）。下へ行くほど点が大きい
function halftone(ctx, x0, y0, w, h, step, color, grow = 1) {
  ctx.save(); ctx.fillStyle = color;
  for (let y = 0, r = 0; y < h; y += step, r++) for (let x = (r % 2) * step / 2; x < w; x += step) {
    const k = grow > 0 ? y / h : 1 - y / h;
    ctx.beginPath(); ctx.arc(x0 + x, y0 + y, step * 0.46 * k, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// 矢羽根の列（メダルの流れる向き）
function chevrons(ctx, x, y, n, dy, w, color, lw) {
  ctx.save(); ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'; ctx.lineWidth = lw;
  for (let k = 0; k < n; k++) {
    ctx.strokeStyle = color(k);
    ctx.beginPath(); ctx.moveTo(x - w, y - k * dy - w * 0.8); ctx.lineTo(x, y - k * dy); ctx.lineTo(x + w, y - k * dy - w * 0.8); ctx.stroke();
  }
  ctx.restore();
}

// 上段（押し板）の天面：下から照らされた乳白の板に印刷。チェッカーの門へ向かう 2 本の道が描いてある
// gates = 門の中心（0〜1、左から）、gateW = 門の幅（0〜1）
export function trayTopArt(renderer, gates = [0.29, 0.71], gateW = 0.09) {
  const W = 2048, H = 1706, [c, ctx] = canvas(W, H), rnd = rng(5);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b2488'); bg.addColorStop(0.55, '#1f5fd8'); bg.addColorStop(0.86, '#5fb4f4'); bg.addColorStop(1, '#bfeaff');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  hexMesh(ctx, W, H, 26, 'rgba(255,255,255,0.13)', 2);
  halftone(ctx, 0, H * 0.55, W, H * 0.45, 22, 'rgba(255,255,255,0.14)');
  // 中央の円い飾り
  rosette(ctx, W / 2, H * 0.80, 250, { petals: 16, rings: 9, color: 'rgba(255,255,255,0.42)', lw: 2 });
  rosette(ctx, W / 2, H * 0.80, 120, { petals: 8, rings: 5, color: 'rgba(255,224,140,0.7)', lw: 2 });
  ctx.fillStyle = 'rgba(8,26,110,0.9)'; ctx.beginPath(); ctx.arc(W / 2, H * 0.80, 62, 0, 7); ctx.fill();
  sparkle(ctx, W / 2, H * 0.80, 86, '#fff', 0.95);
  // 門へ向かう道
  for (const g of gates) {
    const x = g * W, w = gateW * W;
    const lane = ctx.createLinearGradient(0, H * 0.5, 0, H);
    lane.addColorStop(0, 'rgba(255,196,60,0)'); lane.addColorStop(0.5, 'rgba(255,190,50,0.55)'); lane.addColorStop(1, 'rgba(255,236,170,0.95)');
    ctx.fillStyle = lane;
    ctx.beginPath(); ctx.moveTo(x - w * 1.5, H * 0.5); ctx.lineTo(x + w * 1.5, H * 0.5); ctx.lineTo(x + w * 0.56, H); ctx.lineTo(x - w * 0.56, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a3c00'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - w * 1.5, H * 0.5); ctx.lineTo(x - w * 0.56, H); ctx.moveTo(x + w * 1.5, H * 0.5); ctx.lineTo(x + w * 0.56, H); ctx.stroke();
    chevrons(ctx, x, H - 150, 5, 120, w * 0.42, (k) => `rgba(110,40,0,${0.95 - k * 0.15})`, 26);
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 46px ${FONT}`; ctx.fillStyle = '#5a2400'; ctx.fillText('CHECKER', x, H - 64);
    ctx.font = `700 30px ${FONT_JP}`; ctx.fillStyle = 'rgba(90,36,0,0.9)'; ctx.fillText('ここを通るとスロット始動', x, H * 0.565);
    ctx.restore();
  }
  // 道の外側：手前へ向かう矢羽根
  for (const u of [0.07, 0.5 - 0.0, 0.93]) if (u !== 0.5) chevrons(ctx, u * W, H - 120, 6, 130, 60, (k) => `rgba(255,255,255,${0.8 - k * 0.12})`, 18);
  stars(ctx, W, H, 160, rnd, 4);
  // 縁の飾り罫と、細かい注記
  ctx.strokeStyle = '#ffd46a'; ctx.lineWidth = 12; ctx.strokeRect(20, 20, W - 40, H - 40);
  ctx.lineWidth = 3; ctx.strokeRect(44, 44, W - 88, H - 88);
  ctx.save(); ctx.font = `700 24px ${FONT_JP}`; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) { ctx.textAlign = i % 2 ? 'right' : 'left'; ctx.fillText(i < 2 ? 'LUMINA CASCADE  ─  上段テーブル' : 'メダルは押し板の動きで前へ送られます', i % 2 ? W - 70 : 70, H * (i < 2 ? 0.60 : 0.635)); }
  ctx.restore();
  backlight(ctx, W, H, 4, 0.25);
  return toTexture(c, renderer);
}

// 下段テーブルの印刷（光らない。つやのある塗装）
export function tableArt(renderer, notchU = 0.9, notchV = 0.5) {
  const W = 2048, H = 2048, [c, ctx] = canvas(W, H), rnd = rng(8);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#050818'); bg.addColorStop(0.6, '#0a1540'); bg.addColorStop(1, '#0e2260');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  hexMesh(ctx, W, H, 30, 'rgba(120,160,255,0.2)', 2);
  // 中央の大きな紋（線の重なり）
  rosette(ctx, W / 2, H * 0.52, 520, { petals: 18, rings: 11, color: 'rgba(110,170,255,0.34)', lw: 2 });
  rosette(ctx, W / 2, H * 0.52, 300, { petals: 12, rings: 8, color: 'rgba(255,208,110,0.6)', lw: 2.4 });
  ctx.save(); ctx.translate(W / 2, H * 0.52);
  for (let k = 0; k < 2; k++) {
    ctx.strokeStyle = k ? 'rgba(255,220,140,0.9)' : '#b98522'; ctx.lineWidth = k ? 3 : 12;
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 170, Math.sin(a) * 170); } ctx.closePath(); ctx.stroke();
  }
  ctx.fillStyle = '#081038'; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 150, Math.sin(a) * 150); } ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `italic 900 58px ${FONT}`; ctx.fillStyle = goldGradient(ctx, -64, -6); ctx.fillText('LUMINA', 0, -34);
  ctx.fillStyle = goldGradient(ctx, 6, 64); ctx.fillText('CASCADE', 0, 34);
  ctx.restore();
  sparkle(ctx, W / 2 - 190, H * 0.52 - 150, 70, '#fff', 0.9); sparkle(ctx, W / 2 + 210, H * 0.52 + 130, 50, '#fff', 0.8);
  // 手前（下）へ：獲得の帯
  const gy = H * 0.9;
  halftone(ctx, W * 0.14, gy - 300, W * 0.72, 300, 20, 'rgba(230,180,70,0.32)');
  const band = ctx.createLinearGradient(0, gy, 0, gy + H * 0.07);
  band.addColorStop(0, '#f0c85a'); band.addColorStop(0.5, '#c8922a'); band.addColorStop(1, '#e8bc50');
  ctx.fillStyle = band; ctx.fillRect(W * 0.15, gy, W * 0.70, H * 0.07);
  ctx.strokeStyle = '#3a1a00'; ctx.lineWidth = 4; ctx.strokeRect(W * 0.15 + 10, gy + 10, W * 0.70 - 20, H * 0.07 - 20);
  ctx.fillStyle = '#3a1a00'; ctx.font = `900 ${H * 0.042}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('▼  G E T  ▼  獲 得  ▼  G E T  ▼', W / 2, gy + H * 0.037);
  for (let col = 0; col < 5; col++) chevrons(ctx, W * (0.2 + col * 0.15), gy - 70, 4, 170, 90, (k) => `rgba(224,180,80,${0.85 - k * 0.2})`, 22);
  // 両脇：ハズレの落ち口を囲む斜線（切り欠きの縁に沿う L 字）
  const nu = notchU, y0 = H * (1 - notchV), bw = 0.06;
  for (const s of [0, 1]) {
    ctx.save();
    ctx.beginPath();
    if (s) { ctx.rect(W * (nu - bw), y0, W * bw, H - y0); ctx.rect(W * (nu - bw), y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    else { ctx.rect(W * (1 - nu), y0, W * bw, H - y0); ctx.rect(0, y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    ctx.clip();
    ctx.fillStyle = '#b01824'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#e4e4e4'; ctx.lineWidth = 26;
    for (let i = -10; i < 40; i++) { ctx.beginPath(); ctx.moveTo(-80, H * 0.3 + i * 84); ctx.lineTo(W + 80, H * 0.3 + i * 84 - W * 0.9); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.font = `900 40px ${FONT_JP}`; ctx.fillStyle = '#ffd0d0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.translate(s ? W * (nu - bw - 0.035) : W * (1 - nu + bw + 0.035), y0 + (H - y0) * 0.5); ctx.rotate(s ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillText('ハズレ  ▶▶  OUT', 0, 0); ctx.restore();
  }
  stars(ctx, W, H * 0.85, 220, rnd, 4);
  // 細かい注記（印刷の情報量）
  ctx.save(); ctx.font = `700 24px ${FONT_JP}`; ctx.fillStyle = 'rgba(190,210,255,0.6)'; ctx.textBaseline = 'middle';
  ctx.textAlign = 'left'; ctx.fillText('手前の縁から落ちたメダルが獲得になります', W * 0.16, gy - 330);
  ctx.textAlign = 'right'; ctx.fillText('両脇の落ち口はハズレ', W * 0.84, gy - 330);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,208,110,0.8)'; ctx.lineWidth = 5; ctx.strokeRect(W * 0.012, H * 0.012, W * 0.976, H * 0.976);
  // 擦れ（メダルが通った跡）
  ctx.globalAlpha = 0.07; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 1600; i++) { const x = rnd() * W, y = rnd() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 40, y + 40 + rnd() * 180); ctx.stroke(); }
  ctx.globalAlpha = 1;
  return toTexture(c, renderer);
}

// 席と席のあいだの三角の台（オーブの筒が立つ）。u = 横、v = 奥行き。筒の位置から光が広がる絵
export function deckArt(renderer, tubeU = 0.6, tubeV = 0.35) {
  const W = 1024, H = 1536, [c, ctx] = canvas(W, H), rnd = rng(41);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#05071a'); bg.addColorStop(1, '#0c1446');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  hexMesh(ctx, W, H, 22, 'rgba(120,160,255,0.16)', 1.5);
  const cx = tubeU * W, cy = (1 - tubeV) * H;
  ctx.save(); ctx.translate(cx, cy); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 36; i++) {
    const a0 = (i / 36) * Math.PI * 2, a1 = a0 + Math.PI / 36 * (0.5 + rnd() * 0.5);
    const g = ctx.createRadialGradient(0, 0, 60, 0, 0, 900);
    g.addColorStop(0, 'rgba(90,170,255,0.30)'); g.addColorStop(0.6, 'rgba(120,80,255,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1000, a0, a1); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  rosette(ctx, cx, cy, 345, { petals: 24, rings: 6, color: 'rgba(255,214,120,0.6)', lw: 2, wave: 0.045 });
  for (const [r, lw, col] of [[150, 9, '#c8962e'], [168, 2, 'rgba(255,230,160,0.9)'], [232, 2, 'rgba(255,214,120,0.7)'], [288, 2, 'rgba(255,214,120,0.7)'], [360, 3, 'rgba(255,214,120,0.7)']]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke(); }
  // 輪に沿った文字
  ctx.save(); ctx.translate(cx, cy); ctx.font = `900 30px ${FONT_JP}`; ctx.fillStyle = '#ffe2a0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const text = '★ オーブ 5個で払い出し ★ ORB STOCK ';
  // 文字の頭を輪の中心へ向ける（輪の外から見て、手前側の文字が正しく読める）
  [...text + text + text].forEach((ch, i, arr) => { ctx.save(); ctx.rotate(-(i / arr.length) * Math.PI * 2); ctx.fillText(ch, 0, 260); ctx.restore(); });
  ctx.restore();
  stars(ctx, W, H, 200, rnd, 3.5);
  for (let i = 0; i < 12; i++) sparkle(ctx, rnd() * W, rnd() * H, 12 + rnd() * 30, '#fff', 0.4 + rnd() * 0.5);
  return toTexture(c, renderer);
}

// 中央の塔の看板（裏から照らした印刷）。横長
export function signArt(renderer) {
  const W = 2048, H = 560, [c, ctx] = canvas(W, H), rnd = rng(11);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#03030c'); bg.addColorStop(0.5, '#120a4a'); bg.addColorStop(1, '#0a3ca8');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, H * 0.2); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 48; i++) {
    const a0 = (i / 48) * Math.PI * 2, a1 = a0 + Math.PI / 48 * (0.6 + rnd() * 0.6);
    const gr = ctx.createRadialGradient(0, 0, 40, 0, 0, W * 0.7);
    gr.addColorStop(0, 'rgba(255,220,150,0.26)'); gr.addColorStop(0.5, 'rgba(160,80,255,0.08)'); gr.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, W, a0, a1); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  hexMesh(ctx, W, H, 20, 'rgba(160,190,255,0.12)', 1.5);
  rosette(ctx, W * 0.09, H / 2, 150, { petals: 12, rings: 7, color: 'rgba(255,214,120,0.6)', lw: 2 });
  rosette(ctx, W * 0.91, H / 2, 150, { petals: 12, rings: 7, color: 'rgba(255,214,120,0.6)', lw: 2 });
  stars(ctx, W, H, 360, rnd, 3.2);
  cascade(ctx, W, H, rnd, W / 2, -H * 0.2, W * 1.3, 60);
  cascade(ctx, W, H, rnd, W / 2, -H * 0.2, W * 0.8, 26, [255, 120, 220]);
  for (let i = 0; i < 22; i++) sparkle(ctx, rnd() * W, rnd() * H, 10 + rnd() * 30, '#fff', 0.5 + rnd() * 0.5);
  const ty = H * 0.56;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `italic 900 ${H * 0.36}px ${FONT}`;
  ctx.shadowColor = 'rgba(255,120,40,0.9)'; ctx.shadowBlur = 50; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2a0a4a'; ctx.lineWidth = 40; ctx.strokeText(TITLE, W / 2, ty);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 18; ctx.strokeText(TITLE, W / 2, ty);
  ctx.strokeStyle = '#4a1a08'; ctx.lineWidth = 9; ctx.strokeText(TITLE, W / 2, ty);
  ctx.fillStyle = goldGradient(ctx, ty - H * 0.17, ty + H * 0.17); ctx.fillText(TITLE, W / 2, ty);
  ctx.font = `700 ${H * 0.1}px ${FONT_JP}`;
  ctx.fillStyle = '#eaf6ff'; ctx.shadowColor = 'rgba(80,180,255,0.9)'; ctx.shadowBlur = 18;
  ctx.fillText(TITLE_JP.split('').join(' '), W / 2, H * 0.17);
  ctx.restore();
  sparkle(ctx, W * 0.2, ty - H * 0.2, 80, '#fff', 0.95); sparkle(ctx, W * 0.82, ty + H * 0.16, 52, '#fff', 0.9);
  decoFrame(ctx, 20, 20, W - 40, H - 40, '#ffcf66', 8);
  backlight(ctx, W, H, 6, 0.3);
  return toTexture(c, renderer);
}

// スピーカーの網（打ち抜きの金属板）。粗さと色に使う
export function grilleTexture(renderer) {
  const W = 128, H = 128, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#3c3e44'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#020203';
  for (let y = 0, r = 0; y < H; y += 8, r++) for (let x = (r % 2) * 8; x < W; x += 16) { ctx.beginPath(); ctx.arc(x + 4, y + 4, 2.9, 0, 7); ctx.fill(); }
  const t = toTexture(c, renderer);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 金属のヘアライン（粗さ用）。dir = 'x' なら横すじ
export function brushedTexture(renderer, dir = 'x', seed = 3) {
  const W = 512, H = 512, [c, ctx] = canvas(W, H), rnd = rng(seed);
  ctx.fillStyle = 'rgb(255,110,255)'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 5200; i++) {
    const v = 60 + rnd() * 120, a = 0.12 + rnd() * 0.3, len = 30 + rnd() * 240, t = 0.5 + rnd() * 1.2;
    ctx.fillStyle = `rgba(255,${v},255,${a})`;
    if (dir === 'x') ctx.fillRect(rnd() * W - len / 2, rnd() * H, len, t);
    else ctx.fillRect(rnd() * W, rnd() * H - len / 2, t, len);
  }
  const t = toTexture(c, renderer, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 落ち口の底で光る板
export function glowPanel(renderer, colorA, colorB, label) {
  const W = 1024, H = 128, [c, ctx] = canvas(W, H);
  const gr = ctx.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, colorA); gr.addColorStop(1, colorB);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  if (label) {
    ctx.font = `900 ${H * 0.62}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(20,10,0,0.85)';
    const n = 4;
    for (let i = 0; i < n; i++) ctx.fillText(label, ((i + 0.5) / n) * W, H * 0.54);
  }
  return toTexture(c, renderer);
}

// 小さな銘板や注意書きなどの印刷
export function labelTexture(renderer, text, { w = 512, h = 96, color = '#e8e8e8', bg = null, font = FONT_JP, size = 0.5, weight = 700 } = {}) {
  const [c, ctx] = canvas(w, h);
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
  ctx.font = `${weight} ${h * size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(text, w / 2, h * 0.53);
  return toTexture(c, renderer);
}

// 店内の、ほかの台の画面や看板（映り込み用のぼんやりした光）
export function roomScreen(renderer, seed) {
  const W = 256, H = 256, [c, ctx] = canvas(W, H), rnd = rng(seed);
  const hues = [200, 320, 40, 265, 150, 15];
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const h = hues[(seed + i) % hues.length] + rnd() * 30;
    const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 120;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `hsla(${h},95%,60%,0.9)`); gr.addColorStop(1, `hsla(${h},95%,40%,0)`);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `hsla(${rnd() * 360},90%,70%,0.9)`; ctx.fillRect(rnd() * W, rnd() * H, 4 + rnd() * 14, 3 + rnd() * 5); }
  return toTexture(c, renderer);
}

// 注意書きのシール（黄色地）
export function cautionSticker(renderer) {
  const W = 512, H = 160, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#f2c81e'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#141414'; ctx.lineWidth = 6; ctx.strokeRect(7, 7, W - 14, H - 14);
  // 三角の注意マーク
  ctx.fillStyle = '#141414'; ctx.beginPath(); ctx.moveTo(62, 34); ctx.lineTo(108, 118); ctx.lineTo(16 + 0, 118); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c81e'; ctx.font = `900 62px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 62, 88);
  ctx.fillStyle = '#141414'; ctx.textAlign = 'left';
  ctx.font = `900 44px ${FONT_JP}`; ctx.fillText('注 意', 132, 52);
  ctx.font = `700 27px ${FONT_JP}`; ctx.fillText('台を叩いたり揺らしたり', 132, 96);
  ctx.fillText('しないでください', 132, 130);
  return toTexture(c, renderer);
}
