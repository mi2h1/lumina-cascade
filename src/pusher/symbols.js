// スロットの図柄：この見本のための独自の絵を canvas に描く（絵文字や出来合いのアイコンは使わない）。
// 1 枚 = T×T ピクセル。リールの帯（3 本ぶん）を 1 枚のテクスチャにまとめる。
import * as THREE from 'three';
import { STRIPS, SYMBOLS } from './odds.js';

export const TILE = 256;
const FONT = '"Arial Black", "Segoe UI Black", Impact, sans-serif';

function path(ctx, pts, close = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
  if (close) ctx.closePath();
}

// 細い光の筋（ハイライト）
function glint(ctx, x, y, r, a = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.1 : r, an = (i * Math.PI) / 4; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(an) * rr, Math.sin(an) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, 7); ctx.fill();
  ctx.restore();
}

// 図柄の下の、紙に落ちるやわらかい影
function shadowed(ctx, draw, blur = 10, dy = 6, alpha = 0.45) {
  ctx.save();
  ctx.shadowColor = `rgba(20,10,40,${alpha})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy;
  draw();
  ctx.restore();
}

function gold(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#fff3b8'); g.addColorStop(0.25, '#ffd24a'); g.addColorStop(0.5, '#c9861a'); g.addColorStop(0.56, '#8f5a10'); g.addColorStop(0.75, '#e2a52e'); g.addColorStop(1, '#fff0a0');
  return g;
}

const draw = {
  // 大当たり：赤い「7」。金の縁と、斜めの光沢
  seven(ctx) {
    const p = [[-70, -92], [78, -92], [78, -58], [8, 96], [-44, 96], [22, -44], [-34, -44], [-40, -22], [-70, -22]];
    shadowed(ctx, () => { path(ctx, p); ctx.fillStyle = '#2a0610'; ctx.lineJoin = 'round'; ctx.lineWidth = 26; ctx.strokeStyle = '#2a0610'; ctx.stroke(); ctx.fill(); }, 14, 8, 0.5);
    ctx.lineJoin = 'round';
    path(ctx, p); ctx.lineWidth = 18; ctx.strokeStyle = gold(ctx, -100, 104); ctx.stroke();
    path(ctx, p); ctx.lineWidth = 7; ctx.strokeStyle = '#5a1208'; ctx.stroke();
    const g = ctx.createLinearGradient(0, -92, 0, 96);
    g.addColorStop(0, '#ff8a5c'); g.addColorStop(0.3, '#f0202e'); g.addColorStop(0.62, '#b00020'); g.addColorStop(1, '#5c0012');
    path(ctx, p); ctx.fillStyle = g; ctx.fill();
    // 面の中の光沢（上の帯と、斜めの筋）
    ctx.save(); path(ctx, p); ctx.clip();
    const s = ctx.createLinearGradient(0, -92, 0, -50);
    s.addColorStop(0, 'rgba(255,255,255,0.75)'); s.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = s; ctx.fillRect(-90, -92, 180, 22);
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(-0.42);
    const d = ctx.createLinearGradient(-20, 0, 34, 0);
    d.addColorStop(0, 'rgba(255,200,160,0)'); d.addColorStop(0.5, 'rgba(255,220,190,0.55)'); d.addColorStop(1, 'rgba(255,200,160,0)');
    ctx.fillStyle = d; ctx.fillRect(-20, -140, 54, 300);
    ctx.restore();
    glint(ctx, 60, -82, 30, 0.95); glint(ctx, -6, 70, 14, 0.7);
  },

  // 中当たり：六角形に切った宝石（光を分けるプリズム）
  prism(ctx) {
    const R = 92, hex = (r, rot = Math.PI / 6) => Array.from({ length: 6 }, (_, i) => [Math.cos(rot + (i * Math.PI) / 3) * r, Math.sin(rot + (i * Math.PI) / 3) * r]);
    const outer = hex(R), table = hex(R * 0.52);
    shadowed(ctx, () => { path(ctx, hex(R + 8)); ctx.fillStyle = '#1a1040'; ctx.fill(); }, 14, 8, 0.5);
    path(ctx, hex(R + 8)); ctx.fillStyle = gold(ctx, -R, R); ctx.fill();
    path(ctx, hex(R + 2)); ctx.fillStyle = '#140a36'; ctx.fill();
    // 外側の面（クラウン）：1 面ずつ色と明るさを変える
    const tones = ['#7df2ff', '#2b9cff', '#5a3df0', '#b04cff', '#ff6ad8', '#9ff5ff'];
    for (let i = 0; i < 6; i++) {
      const a = outer[i], b = outer[(i + 1) % 6], c = table[(i + 1) % 6], d = table[i];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const g = ctx.createLinearGradient(mx, my, (c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
      g.addColorStop(0, tones[i]); g.addColorStop(1, tones[(i + 2) % 6]);
      path(ctx, [a, b, c, d]); ctx.fillStyle = g; ctx.fill();
      // 面を二つに割る稜線
      path(ctx, [a, [mx * 0.98, my * 0.98], d]); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
      path(ctx, [b, [mx * 0.98, my * 0.98], c]); ctx.fillStyle = 'rgba(10,0,60,0.2)'; ctx.fill();
    }
    // 中央の面（テーブル）
    const tg = ctx.createLinearGradient(-40, -50, 40, 50);
    tg.addColorStop(0, '#e9fdff'); tg.addColorStop(0.35, '#6fd8ff'); tg.addColorStop(0.7, '#5a55f5'); tg.addColorStop(1, '#c58bff');
    path(ctx, table); ctx.fillStyle = tg; ctx.fill();
    ctx.save(); path(ctx, table); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { path(ctx, [[0, 0], table[i * 2], table[i * 2 + 1]]); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    path(ctx, table); ctx.stroke();
    for (let i = 0; i < 6; i++) { path(ctx, [outer[i], table[i]], false); ctx.stroke(); }
    glint(ctx, -30, -46, 44, 1); glint(ctx, 48, 30, 20, 0.8);
  },

  // オーブ：芯が光る青い玉。金の受け輪に載っている
  orb(ctx) {
    const R = 80;
    shadowed(ctx, () => { ctx.beginPath(); ctx.ellipse(0, 70, 78, 20, 0, 0, 7); ctx.fillStyle = '#3a2408'; ctx.fill(); }, 12, 6, 0.45);
    ctx.beginPath(); ctx.ellipse(0, 70, 78, 20, 0, 0, 7); ctx.fillStyle = gold(ctx, 50, 92); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 66, 60, 13, 0, 0, 7); ctx.fillStyle = '#3d2606'; ctx.fill();
    const halo = ctx.createRadialGradient(0, -8, R * 0.7, 0, -8, R * 1.35);
    halo.addColorStop(0, 'rgba(80,170,255,0.55)'); halo.addColorStop(1, 'rgba(80,170,255,0)');
    ctx.fillStyle = halo; ctx.fillRect(-128, -128, 256, 256);
    const g = ctx.createRadialGradient(-6, -12, 2, 0, -8, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.16, '#d6f4ff'); g.addColorStop(0.36, '#4cb8ff'); g.addColorStop(0.7, '#0c4fd8'); g.addColorStop(0.92, '#06206e'); g.addColorStop(1, '#7ac8ff');
    ctx.beginPath(); ctx.arc(0, -8, R, 0, 7); ctx.fillStyle = g; ctx.fill();
    // 芯から出る光条
    ctx.save(); ctx.beginPath(); ctx.arc(0, -8, R, 0, 7); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(-4, -11);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      const s = ctx.createLinearGradient(0, 0, R * (i % 2 ? 0.7 : 0.95), 0);
      s.addColorStop(0, 'rgba(255,255,255,0.5)'); s.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = s; ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(R, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // 殻の映り込み
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.ellipse(-28, -48, 30, 15, -0.6, 0, 7);
    const h = ctx.createLinearGradient(-50, -66, -10, -30); h.addColorStop(0, 'rgba(255,255,255,0.85)'); h.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = h; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, -8, R, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(200,235,255,0.8)'; ctx.stroke();
  },

  // 小当たり：金の鐘
  bell(ctx) {
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(0, -84);
      ctx.bezierCurveTo(46, -84, 54, -28, 60, 14);
      ctx.bezierCurveTo(64, 40, 80, 50, 92, 62);
      ctx.lineTo(-92, 62);
      ctx.bezierCurveTo(-80, 50, -64, 40, -60, 14);
      ctx.bezierCurveTo(-54, -28, -46, -84, 0, -84);
      ctx.closePath();
    };
    shadowed(ctx, () => { body(); ctx.fillStyle = '#3a2408'; ctx.lineWidth = 12; ctx.strokeStyle = '#3a2408'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 78, 20, 0, 7); ctx.fill(); }, 14, 8, 0.5);
    // 舌（下の玉）と、吊り輪
    const cg = ctx.createRadialGradient(-6, 72, 2, 0, 78, 20); cg.addColorStop(0, '#fff2b0'); cg.addColorStop(0.5, '#d9961e'); cg.addColorStop(1, '#6e3f08');
    ctx.beginPath(); ctx.arc(0, 78, 18, 0, 7); ctx.fillStyle = cg; ctx.fill();
    ctx.beginPath(); ctx.arc(0, -90, 13, 0, 7); ctx.lineWidth = 8; ctx.strokeStyle = '#a86c12'; ctx.stroke();
    const g = ctx.createLinearGradient(-92, 0, 92, 0);
    g.addColorStop(0, '#8a5208'); g.addColorStop(0.22, '#ffd65a'); g.addColorStop(0.38, '#fff6c8'); g.addColorStop(0.55, '#f0b430'); g.addColorStop(0.82, '#b9760f'); g.addColorStop(1, '#6e3f08');
    body(); ctx.fillStyle = g; ctx.fill();
    ctx.save(); body(); ctx.clip();
    // 裾の帯と、胴の細い線
    ctx.fillStyle = 'rgba(110,60,4,0.55)'; ctx.fillRect(-100, 40, 200, 8);
    ctx.fillStyle = 'rgba(255,246,200,0.6)'; ctx.fillRect(-100, 48, 200, 4);
    ctx.fillStyle = 'rgba(110,60,4,0.35)'; ctx.fillRect(-100, -30, 200, 4);
    ctx.fillStyle = 'rgba(110,60,4,0.35)'; ctx.fillRect(-100, -20, 200, 2);
    const s = ctx.createLinearGradient(0, -84, 0, 62); s.addColorStop(0, 'rgba(255,255,255,0.35)'); s.addColorStop(0.4, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(60,20,0,0.35)');
    ctx.fillStyle = s; ctx.fillRect(-100, -90, 200, 160);
    ctx.restore();
    body(); ctx.lineWidth = 4; ctx.strokeStyle = '#6e3f08'; ctx.lineJoin = 'round'; ctx.stroke();
    glint(ctx, -26, -40, 34, 0.95);
  },

  // 小当たり：黒い銘板に金の「BAR」
  bar(ctx) {
    const plate = (y, h, w) => {
      const r = h * 0.28;
      const rr = (x0, y0, ww, hh, rad) => { ctx.beginPath(); ctx.roundRect(x0, y0, ww, hh, rad); };
      shadowed(ctx, () => { rr(-w / 2, y - h / 2, w, h, r); ctx.fillStyle = '#1a1206'; ctx.fill(); }, 10, 6, 0.5);
      rr(-w / 2, y - h / 2, w, h, r); ctx.fillStyle = gold(ctx, y - h / 2, y + h / 2); ctx.fill();
      rr(-w / 2 + 6, y - h / 2 + 6, w - 12, h - 12, r * 0.7);
      const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      g.addColorStop(0, '#3a3d4a'); g.addColorStop(0.45, '#0c0d12'); g.addColorStop(0.5, '#000'); g.addColorStop(1, '#22242e');
      ctx.fillStyle = g; ctx.fill();
      rr(-w / 2 + 6, y - h / 2 + 6, w - 12, (h - 12) * 0.42, r * 0.7);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    };
    plate(-64, 34, 150); plate(64, 34, 150);
    plate(0, 84, 208);
    ctx.font = `900 66px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#5a3606'; ctx.strokeText('BAR', 0, 3);
    ctx.fillStyle = gold(ctx, -28, 30); ctx.fillText('BAR', 0, 3);
    // 小さい銘板には、細い刻み線
    ctx.strokeStyle = 'rgba(255,214,90,0.8)'; ctx.lineWidth = 2;
    for (const y of [-64, 64]) for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 16 - 4, y + 7); ctx.lineTo(i * 16 + 4, y - 7); ctx.stroke(); }
    glint(ctx, -84, -30, 22, 0.85);
  },

  // 小当たり：流れ落ちる光のしずく
  drop(ctx) {
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(0, -96);
      ctx.bezierCurveTo(14, -52, 66, -18, 66, 28);
      ctx.bezierCurveTo(66, 66, 36, 92, 0, 92);
      ctx.bezierCurveTo(-36, 92, -66, 66, -66, 28);
      ctx.bezierCurveTo(-66, -18, -14, -52, 0, -96);
      ctx.closePath();
    };
    shadowed(ctx, () => { body(); ctx.fillStyle = '#062838'; ctx.lineWidth = 12; ctx.strokeStyle = '#062838'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill(); }, 14, 8, 0.45);
    const g = ctx.createRadialGradient(-16, 10, 6, 0, 26, 92);
    g.addColorStop(0, '#f2ffff'); g.addColorStop(0.25, '#8ff0ff'); g.addColorStop(0.6, '#18b4d8'); g.addColorStop(0.9, '#0a5a9c'); g.addColorStop(1, '#083a78');
    body(); ctx.fillStyle = g; ctx.fill();
    ctx.save(); body(); ctx.clip();
    // 底にたまる明るい光（透けた水のふち）
    const c = ctx.createRadialGradient(10, 70, 4, 10, 60, 60); c.addColorStop(0, 'rgba(200,255,250,0.85)'); c.addColorStop(1, 'rgba(120,255,240,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = c; ctx.fillRect(-80, 0, 160, 100);
    ctx.restore();
    body(); ctx.lineWidth = 4; ctx.strokeStyle = '#eaffff'; ctx.lineJoin = 'round'; ctx.stroke();
    body(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#0a5a9c'; ctx.stroke();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.ellipse(-28, 6, 11, 30, 0.35, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    ctx.restore();
    glint(ctx, -30, -12, 20, 0.9);
  },
};

// リールの紙（真珠色）。上下の端はうっすら区切り線
function paper(ctx, T) {
  const g = ctx.createLinearGradient(0, 0, T, 0);
  g.addColorStop(0, '#d9d6d0'); g.addColorStop(0.12, '#f3f1ec'); g.addColorStop(0.5, '#fbfaf6'); g.addColorStop(0.88, '#f1eee8'); g.addColorStop(1, '#d6d2cb');
  ctx.fillStyle = g; ctx.fillRect(0, 0, T, T);
  // 細い地紋
  ctx.strokeStyle = 'rgba(120,110,160,0.07)'; ctx.lineWidth = 1;
  for (let i = -T; i < T * 2; i += 9) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + T * 0.5, T); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - T * 0.5, T); ctx.stroke(); }
  ctx.fillStyle = 'rgba(90,80,120,0.16)'; ctx.fillRect(0, 0, T, 1.5); ctx.fillRect(0, T - 1.5, T, 1.5);
}

// 図柄 1 枚を canvas に描いて返す（凡例などの小さな絵にも使う）
export function symbolCanvas(name, T = TILE, withPaper = true) {
  const c = document.createElement('canvas'); c.width = c.height = T;
  const ctx = c.getContext('2d');
  if (withPaper) paper(ctx, T);
  ctx.translate(T / 2, T / 2); ctx.scale(T / 256 * 0.98, T / 256 * 0.98);
  draw[name](ctx);
  return c;
}

// 3 本のリールの帯をまとめたテクスチャ。列 = リール、行 = 帯の並び（下から上へ 0, 1, 2…）
export function stripTexture(renderer) {
  const K = STRIPS[0].length;
  const c = document.createElement('canvas'); c.width = TILE * 3; c.height = TILE * K;
  const ctx = c.getContext('2d');
  const tiles = SYMBOLS.map((n) => symbolCanvas(n));
  for (let r = 0; r < 3; r++) for (let k = 0; k < K; k++) ctx.drawImage(tiles[STRIPS[r][k]], r * TILE, (K - 1 - k) * TILE);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return t;
}
