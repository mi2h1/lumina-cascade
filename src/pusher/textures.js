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

// 奥の大きな電飾パネル（台の名前入り）
export function backPanelArt(renderer) {
  const W = 2048, H = 1280, [c, ctx] = canvas(W, H), rnd = rng(11);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#03030c'); bg.addColorStop(0.45, '#0d0a3c'); bg.addColorStop(0.8, '#08207c'); bg.addColorStop(1, '#0a3ca8');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // 放射
  ctx.save(); ctx.translate(W / 2, H * 0.3); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * Math.PI * 2, a1 = a0 + Math.PI / 40 * (0.6 + rnd() * 0.6);
    const gr = ctx.createRadialGradient(0, 0, 40, 0, 0, W * 0.8);
    gr.addColorStop(0, 'rgba(255,220,150,0.22)'); gr.addColorStop(0.5, 'rgba(160,80,255,0.07)'); gr.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, W, a0, a1); ctx.closePath(); ctx.fill();
  }
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, H * 0.5);
  halo.addColorStop(0, 'rgba(255,250,230,0.6)'); halo.addColorStop(0.12, 'rgba(255,200,120,0.3)'); halo.addColorStop(0.45, 'rgba(230,60,170,0.1)'); halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo; ctx.fillRect(-W, -H, W * 2, H * 2);
  ctx.restore();
  stars(ctx, W, H * 0.7, 520, rnd, 3.2);
  for (let i = 0; i < 26; i++) sparkle(ctx, rnd() * W, rnd() * H * 0.62, 10 + rnd() * 34, '#fff', 0.5 + rnd() * 0.5);
  cascade(ctx, W, H, rnd, W / 2, H * 0.3, W * 1.25, 70);
  cascade(ctx, W, H, rnd, W / 2, H * 0.3, W * 0.8, 30, [255, 120, 220]);
  // 水しぶき
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 500; i++) {
    const x = rnd() * W, y = H - rnd() * rnd() * H * 0.34, r = 1 + rnd() * 5;
    ctx.fillStyle = `rgba(200,240,255,${0.1 + rnd() * 0.5})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.restore();
  // 題字
  const ty = H * 0.775;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `italic 900 ${H * 0.158}px ${FONT}`;
  ctx.shadowColor = 'rgba(255,120,40,0.9)'; ctx.shadowBlur = 50;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2a0a4a'; ctx.lineWidth = 34; ctx.strokeText(TITLE, W / 2, ty);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 16; ctx.strokeText(TITLE, W / 2, ty);
  ctx.strokeStyle = '#4a1a08'; ctx.lineWidth = 8; ctx.strokeText(TITLE, W / 2, ty);
  ctx.fillStyle = goldGradient(ctx, ty - H * 0.075, ty + H * 0.075); ctx.fillText(TITLE, W / 2, ty);
  // 片仮名の副題
  ctx.font = `700 ${H * 0.05}px ${FONT_JP}`;
  ctx.fillStyle = '#eaf6ff'; ctx.shadowColor = 'rgba(80,180,255,0.9)'; ctx.shadowBlur = 18;
  ctx.fillText(TITLE_JP.split('').join(' '), W / 2, ty - H * 0.135);
  ctx.restore();
  sparkle(ctx, W * 0.145, ty - H * 0.07, 70, '#fff', 0.95);
  sparkle(ctx, W * 0.87, ty + H * 0.055, 46, '#fff', 0.9);
  decoFrame(ctx, 26, 26, W - 52, H - 52, '#ffcf66', 7);
  backlight(ctx, W, H, 6, 0.3);
  return toTexture(c, renderer);
}

// 側壁の電飾パネル
export function sidePanelArt(renderer, mirror = false) {
  const W = 1280, H = 1024, [c, ctx] = canvas(W, H), rnd = rng(mirror ? 31 : 29);
  if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  const bg = ctx.createLinearGradient(0, 0, W * 0.3, H);
  bg.addColorStop(0, '#040414'); bg.addColorStop(0.5, '#120a4a'); bg.addColorStop(1, '#0a2c98');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // 扇形のくり返し模様
  ctx.save(); ctx.globalAlpha = 0.5;
  const cell = 128;
  for (let row = 0; row < H / (cell / 2) + 2; row++) {
    for (let col = -1; col < W / cell + 1; col++) {
      const x = col * cell + (row % 2 ? cell / 2 : 0), y = H - row * (cell / 2) + cell / 2;
      for (let k = 1; k <= 3; k++) {
        ctx.strokeStyle = `rgba(${120 + k * 30},${150 + k * 25},255,${0.16 + k * 0.05})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x, y, (cell / 2) * (k / 3), Math.PI, Math.PI * 2); ctx.stroke();
      }
    }
  }
  ctx.restore();
  cascade(ctx, W, H, rnd, W * 0.82, -H * 0.1, W * 1.9, 36, [140, 200, 255]);
  cascade(ctx, W, H, rnd, W * 0.82, -H * 0.1, W * 1.2, 18, [255, 110, 210]);
  stars(ctx, W, H, 260, rnd, 3);
  for (let i = 0; i < 16; i++) sparkle(ctx, rnd() * W, rnd() * H, 12 + rnd() * 36, '#fff', 0.5 + rnd() * 0.5);
  // 大きなひし形の飾り
  ctx.save(); ctx.translate(W * 0.36, H * 0.5);
  for (let k = 0; k < 3; k++) {
    const s = 250 - k * 56;
    ctx.strokeStyle = k === 0 ? '#ffd46a' : `rgba(255,220,140,${0.7 - k * 0.2})`; ctx.lineWidth = k === 0 ? 7 : 3;
    ctx.beginPath(); ctx.moveTo(0, -s * 1.25); ctx.lineTo(s, 0); ctx.lineTo(0, s * 1.25); ctx.lineTo(-s, 0); ctx.closePath(); ctx.stroke();
  }
  const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, 190);
  gl.addColorStop(0, 'rgba(255,255,255,0.95)'); gl.addColorStop(0.2, 'rgba(255,214,130,0.55)'); gl.addColorStop(1, 'rgba(255,120,200,0)');
  ctx.fillStyle = gl; ctx.globalCompositeOperation = 'lighter'; ctx.fillRect(-260, -300, 520, 600);
  ctx.restore();
  sparkle(ctx, W * 0.36, H * 0.5, 150, '#fff', 1);
  decoFrame(ctx, 20, 20, W - 40, H - 40, '#ffcf66', 6);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  backlight(ctx, W, H, 4, 0.3);
  return toTexture(c, renderer);
}

// 上段（押し板）の天面：下から照らされた乳白の板に印刷
export function trayTopArt(renderer) {
  const W = 1024, H = 853, [c, ctx] = canvas(W, H), rnd = rng(5);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f2f9a'); bg.addColorStop(0.55, '#2d6fe0'); bg.addColorStop(1, '#9fe0ff');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // 細かい点の網
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let y = 0; y < H; y += 14) for (let x = (y / 14) % 2 ? 7 : 0; x < W; x += 14) { ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); }
  // 手前へ向かう矢羽根
  for (let col = 0; col < 5; col++) {
    const x = W * (0.1 + col * 0.2);
    for (let k = 0; k < 6; k++) {
      const y = H - 70 - k * 120, a = 0.9 - k * 0.12;
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 16; ctx.lineJoin = 'miter';
      ctx.beginPath(); ctx.moveTo(x - 56, y - 44); ctx.lineTo(x, y); ctx.lineTo(x + 56, y - 44); ctx.stroke();
    }
  }
  stars(ctx, W, H, 60, rnd, 3);
  ctx.strokeStyle = '#ffd46a'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, W - 28, H - 28);
  backlight(ctx, W, H, 4, 0.25);
  return toTexture(c, renderer);
}

// 下段テーブルの印刷（光らない。つやのある塗装）
export function tableArt(renderer, notchU = 0.9, notchV = 0.5) {
  const W = 1024, H = 1024, [c, ctx] = canvas(W, H), rnd = rng(8);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#060a1c'); bg.addColorStop(1, '#0a1230');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // ひし形の格子
  ctx.strokeStyle = 'rgba(120,160,255,0.2)'; ctx.lineWidth = 2;
  for (let i = -20; i < 40; i++) {
    ctx.beginPath(); ctx.moveTo(i * 60, 0); ctx.lineTo(i * 60 + H * 0.6, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i * 60, 0); ctx.lineTo(i * 60 - H * 0.6, H); ctx.stroke();
  }
  // 手前（下）へ：獲得の帯
  const gy = H * 0.9;
  ctx.fillStyle = '#c99a2e'; ctx.fillRect(W * 0.17, gy, W * 0.66, H * 0.07);
  ctx.fillStyle = '#3a1a00'; ctx.font = `900 ${H * 0.05}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('▼  G E T  ▼  獲 得  ▼  G E T  ▼', W / 2, gy + H * 0.037);
  // 矢羽根
  for (let col = 0; col < 4; col++) {
    const x = W * (0.2 + col * 0.2);
    for (let k = 0; k < 4; k++) {
      const y = gy - 60 - k * 110;
      ctx.strokeStyle = `rgba(214,170,70,${0.8 - k * 0.18})`; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(x - 60, y - 46); ctx.lineTo(x, y); ctx.lineTo(x + 60, y - 46); ctx.stroke();
    }
  }
  // 両脇：ハズレの落ち口を囲む斜線（切り欠きの縁に沿う L 字）
  const nu = notchU, y0 = H * (1 - notchV), bw = 0.06;
  for (const s of [0, 1]) {
    ctx.save();
    ctx.beginPath();
    if (s) { ctx.rect(W * (nu - bw), y0, W * bw, H - y0); ctx.rect(W * (nu - bw), y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    else { ctx.rect(W * (1 - nu), y0, W * bw, H - y0); ctx.rect(0, y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    ctx.clip();
    ctx.fillStyle = '#b01824'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 13;
    for (let i = -10; i < 40; i++) { ctx.beginPath(); ctx.moveTo(-40, H * 0.3 + i * 42); ctx.lineTo(W + 40, H * 0.3 + i * 42 - W * 0.9); ctx.stroke(); }
    ctx.restore();
  }
  stars(ctx, W, H * 0.85, 90, rnd, 2.6);
  // 擦れ（メダルが通った跡）
  ctx.globalAlpha = 0.06; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
  for (let i = 0; i < 700; i++) { const x = rnd() * W, y = rnd() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 20, y + 20 + rnd() * 90); ctx.stroke(); }
  ctx.globalAlpha = 1;
  return toTexture(c, renderer);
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
