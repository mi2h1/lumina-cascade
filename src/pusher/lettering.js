// 描き文字：同梱の書体（OFL）を下地に、1 文字ずつ大きさ・傾き・幅・位置を変え、袋文字の縁・ずらした影・面のテカリを重ねて描く。
// 世界観の色（墨・生成り・朱・藍・金）も、ここで決める。液晶の演出、筐体の印刷、図柄が同じ色を使う。
import displayUrl from './fonts/lc-display.woff2?url';
import minchoUrl from './fonts/lc-mincho.woff2?url';
import numUrl from './fonts/lc-num.woff2?url';
import brushUrl from './fonts/lc-brush.woff2?url';
import wideUrl from './fonts/lc-wide.woff2?url';
import fudeUrl from './fonts/lc-fude.woff2?url';
import logoUrl from './art/logo.svg?url';
import logoSmallUrl from './art/logo-small.svg?url';

// 極太の見出し用（Dela Gothic One）と、筆の入りのある明朝（しっぽり明朝 B1）。読めなかったときは、PC の書体で代わりにする
export const F_DISPLAY = '"LC Display", "Arial Black", "Yu Gothic UI", "Meiryo", sans-serif';
export const F_MINCHO = '"LC Mincho", "Yu Mincho", "Hiragino Mincho ProN", serif';
export const F_NUM = '"LC Num", "LC Display", serif'; // 枚数：太い所と細い所の差が大きい飾り数字（Abril Fatface）
export const F_BRUSH = '"LC Brush", "LC Display", sans-serif'; // 勢いのある見せ場のかな（Reggae One）
export const F_WIDE = '"LC Wide", "LC Display", sans-serif'; // 機械の表示らしい横長の英数字（Michroma）
export const F_FUDE = '"LC Fude", "LC Mincho", "Yu Mincho", serif'; // 提灯に入れる筆の楷書（Yuji Boku。入っているのは「灯滝祭大」だけ）
export const F_PLAIN = '"Yu Gothic UI", "Meiryo", "Hiragino Sans", sans-serif'; // 注意書きなど、わざと素っ気ない所

export const INK = {
  sumi: '#17130f', // 墨
  kinari: '#efe3c8', // 生成り（紙）
  paper: '#f3ead4',
  shu: '#d23a20', // 朱
  shuDeep: '#9a2413',
  shuLight: '#ee6a40',
  ai: '#1b3158', // 藍
  aiDeep: '#0e1a33',
  aiLight: '#3f6ea8',
  kin: '#d9a63c', // 金（当たりのときだけ使う）
  kinLight: '#f7e3a0',
  kinDeep: '#a56a17',
};

export async function loadFonts() {
  if (typeof FontFace === 'undefined') return;
  const faces = [new FontFace('LC Display', `url(${displayUrl})`), new FontFace('LC Mincho', `url(${minchoUrl})`),
    new FontFace('LC Num', `url(${numUrl})`), new FontFace('LC Brush', `url(${brushUrl})`), new FontFace('LC Wide', `url(${wideUrl})`), new FontFace('LC Fude', `url(${fudeUrl})`)];
  await Promise.all([...faces.map((f) => f.load().then((l) => document.fonts.add(l)).catch(() => {})), loadLogo('full', logoUrl), loadLogo('small', logoSmallUrl)]);
}

// 題字の絵（tools/logo.py で組む）。small は、縁と提灯の桟を減らした、小さい表示用
const logos = {};
async function loadLogo(key, url) {
  const img = new Image();
  img.src = url;
  await img.decode().then(() => { logos[key] = img; }).catch(() => {});
}
// 題字を、(cx, cy) を中心に、幅 w で描く。読めなかったときは、書体で 2 行に書く
export function drawLogo(ctx, cx, cy, w, small = false) {
  const img = logos[small ? 'small' : 'full'];
  if (img) { const h = (w * img.naturalHeight) / img.naturalWidth; ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h); return; }
  ctx.save(); ctx.font = `400 ${w * 0.17}px ${F_DISPLAY}`; ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('LUMINA', cx, cy - w * 0.09); ctx.fillText('CASCADE', cx, cy + w * 0.09); ctx.restore();
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })]; // CPU 側に置く：毎フレーム描き直してテクスチャに送る絵があり、GPU 側に置くと、送るたびに読み戻しで止まる
}

// 決まった乱数
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 面の塗りと縁の組み合わせ
export const STYLES = {
  // 朱の面に生成りの太い縁（リーチ）
  shu: { fill: INK.shu, light: INK.shuLight, shade: INK.shuDeep, edge: '#5e1208', mid: INK.kinari, outer: INK.sumi, shadow: INK.sumi },
  // 金の面に朱の縁（当たり）
  kin: { fill: INK.kin, light: INK.kinLight, shade: '#c48a24', edge: '#5a3206', mid: INK.shu, mid2: INK.kinari, outer: INK.sumi, shadow: INK.sumi },
  // 生成りの面に朱の縁（題字）
  kinari: { fill: INK.kinari, light: '#fffaf0', shade: '#d9c79c', edge: INK.sumi, mid: INK.shu, outer: INK.sumi, shadow: INK.sumi },
  // 墨いっしょく（札の数字）
  sumi: { fill: INK.sumi, light: INK.sumi, shade: INK.sumi, edge: null, mid: null, outer: null, shadow: null },
  // 生成りいっしょく（朱の地に載せる字）
  plainKinari: { fill: INK.kinari, light: INK.kinari, shade: INK.kinari, edge: null, mid: null, outer: null, shadow: null },
};

// 1 文字ずつの指定：{ ch, s（大きさの倍率）, rot, sx（横の伸縮）, sy, skew, dx, dy（em 単位のずらし）, k（前の字との間の調整, em）, bold（太らせる量, em）, font }
// bar: true を付けると、書体の字形ではなく、筆で引いたような先細りの棒を描く（長音）
function layout(ctx, glyphs, size, o) {
  const items = [];
  let pen = 0;
  for (const g of glyphs) {
    const s = (g.s ?? 1) * size, sx = g.sx ?? 1;
    ctx.font = `${o.weight || 400} ${s}px ${g.font || o.font || F_DISPLAY}`;
    const adv = g.bar ? s * (g.len ?? 0.9) : ctx.measureText(g.ch).width * sx;
    pen += (g.k ?? 0) * size;
    const it = { g, s, adv, a: pen + adv / 2 };
    pen += adv + (o.track ?? 0) * size;
    items.push(it);
  }
  const total = pen - (o.track ?? 0) * size;
  for (const it of items) {
    const along = it.a - total / 2;
    it.x = (o.vertical ? 0 : along) + (it.g.dx ?? 0) * size;
    it.y = (o.vertical ? along : 0) + (it.g.dy ?? 0) * size;
  }
  return { items, total };
}

// 筆で引いた長音の棒（左が太く、右へ向かって細くなり、少し反る）
function barPath(ctx, s, len) {
  const w = s * len, h = s * 0.2;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h * 0.25);
  ctx.quadraticCurveTo(-w * 0.1, -h * 0.95, w / 2, -h * 0.62);
  ctx.lineTo(w / 2 - h * 0.18, h * 0.2);
  ctx.quadraticCurveTo(-w * 0.05, h * 0.1, -w / 2 + h * 0.3, h * 0.78);
  ctx.closePath();
}

function eachGlyph(ctx, lay, o, fn) {
  for (const it of lay.items) {
    const g = it.g;
    ctx.save();
    ctx.translate(it.x, it.y);
    if (g.rot) ctx.rotate(g.rot);
    if (g.skew) ctx.transform(1, 0, g.skew, 1, 0, 0);
    const sx = g.bar ? 1 : (g.sx ?? 1), sy = g.sy ?? 1;
    ctx.scale(sx, sy);
    ctx.font = `${o.weight || 400} ${it.s}px ${g.font || o.font || F_DISPLAY}`;
    fn(it, g, (sx + sy) / 2);
    ctx.restore();
  }
}

// 描き文字を ctx の (cx, cy) を中心に描く。size = 基準の字の高さ（px）
// o: { style, track（字間, em）, rot, skew（全体の傾き）, vertical（縦書き）, outline（縁の太さの倍率）, shadow: [dx, dy]（em）, sheen（面のテカリ 0〜1）, offset（版ずれ, px）, font, weight }
export function drawLettering(ctx, cx, cy, size, glyphs, o = {}) {
  if (typeof glyphs === 'string') glyphs = [...glyphs].map((ch) => ({ ch }));
  const st = typeof o.style === 'object' ? o.style : STYLES[o.style || 'shu'];
  const ow = (o.outline ?? 1) * size;
  ctx.save();
  ctx.translate(cx, cy);
  if (o.rot) ctx.rotate(o.rot);
  if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lay = layout(ctx, glyphs, size, o);
  const shape = (mode, width) => (it, g, sc) => {
    const bold = (g.bold ?? 0) * size;
    if (g.bar) {
      barPath(ctx, it.s, g.len ?? 0.9);
      if (mode === 'stroke') { ctx.lineWidth = width + bold; ctx.stroke(); } else { ctx.fill(); if (bold) { ctx.lineWidth = bold; ctx.stroke(); } }
    } else if (mode === 'stroke') { ctx.lineWidth = (width + bold) / sc; ctx.strokeText(g.ch, 0, 0); } else {
      ctx.fillText(g.ch, 0, 0);
      if (bold) { ctx.lineWidth = bold / sc; ctx.strokeText(g.ch, 0, 0); }
    }
  };
  // 影：袋文字の外形ごと、右下へずらして落とす（ぼかさない）
  const sh = o.shadow ?? [0.045, 0.06];
  if (st.shadow && (sh[0] || sh[1])) {
    ctx.save(); ctx.translate(sh[0] * size, sh[1] * size);
    ctx.strokeStyle = ctx.fillStyle = st.shadow;
    eachGlyph(ctx, lay, o, shape('stroke', ow * 0.2)); eachGlyph(ctx, lay, o, shape('fill'));
    ctx.restore();
  }
  // 縁：外から順に。字どうしの縁がつながって、ひとかたまりの外形になる
  const rings = [[st.outer, 0.2], [st.mid, 0.14], [st.mid2, 0.075], [st.edge, 0.035]];
  for (const [color, w] of rings) {
    if (!color) continue;
    ctx.strokeStyle = ctx.fillStyle = color;
    eachGlyph(ctx, lay, o, shape('stroke', ow * w));
    eachGlyph(ctx, lay, o, shape('fill'));
  }
  // 面：別の紙に描いてから重ねる（面の中だけに、テカリと陰を入れるため）
  const pad = size * 0.5, bw = Math.ceil((o.vertical ? size * 1.6 : lay.total + size * 1.6) + pad * 2), bh = Math.ceil((o.vertical ? lay.total : 0) + size * 2.2 + pad * 2);
  const [fc, f] = makeCanvas(Math.max(8, bw), Math.max(8, bh));
  f.translate(bw / 2, bh / 2);
  f.textAlign = 'center'; f.textBaseline = 'middle'; f.lineJoin = 'round';
  f.fillStyle = f.strokeStyle = st.fill;
  const fshape = (it, g, sc) => {
    const bold = (g.bold ?? 0) * size;
    if (g.bar) { barPath(f, it.s, g.len ?? 0.9); f.fill(); if (bold) { f.lineWidth = bold; f.stroke(); } return; }
    f.fillText(g.ch, 0, 0);
    if (bold) { f.lineWidth = bold / sc; f.strokeText(g.ch, 0, 0); }
  };
  eachGlyph(f, lay, o, fshape);
  const sheen = o.sheen ?? 1;
  if (sheen > 0 && st.light !== st.fill) {
    f.globalCompositeOperation = 'source-atop';
    // 字ごとに、上の面を明るく、下の端を暗く塗り分ける。境目は波打たせる（刷毛でテカリを入れたような、はっきりした境）
    for (const it of lay.items) {
      const g = it.g, w = it.adv * 1.5 + size * 0.3, h = it.s * (g.sy ?? 1), seed = g.ch.charCodeAt(0);
      f.save(); f.translate(it.x, it.y); if (g.rot) f.rotate(g.rot);
      f.fillStyle = st.shade; f.globalAlpha = sheen;
      f.beginPath(); f.moveTo(-w / 2, h * 0.6);
      for (let i = 0; i <= 8; i++) f.lineTo(-w / 2 + (w * i) / 8, h * (0.25 + 0.035 * Math.sin(i * 1.9 + seed)));
      f.lineTo(w / 2, h * 0.6); f.closePath(); f.fill();
      f.fillStyle = st.light;
      f.beginPath(); f.moveTo(-w / 2, -h * 0.6);
      for (let i = 0; i <= 8; i++) f.lineTo(-w / 2 + (w * i) / 8, -h * (0.16 + 0.05 * Math.sin(i * 1.3 + seed * 0.7)));
      f.lineTo(w / 2, -h * 0.6); f.closePath(); f.fill();
      // 白い筆の点（左上）
      f.fillStyle = '#fffdf4'; f.globalAlpha = sheen * 0.9;
      f.beginPath(); f.ellipse(-it.adv * 0.26, -h * 0.3, it.s * 0.07, it.s * 0.028, -0.5, 0, 7); f.fill();
      f.restore();
    }
  }
  const off = o.offset ?? 0;
  ctx.drawImage(fc, -bw / 2 + off, -bh / 2 - off);
  ctx.restore();
  return lay.total;
}

// 描き文字を、ちょうど収まる大きさの絵にして返す（演出で動かす部品にする）
export function letteringSprite(size, glyphs, o = {}) {
  if (typeof glyphs === 'string') glyphs = [...glyphs].map((ch) => ({ ch }));
  const [, m] = makeCanvas(8, 8);
  const lay = layout(m, glyphs, size, o);
  const w = Math.ceil((o.vertical ? size * 1.6 : lay.total) + size * 1.3), h = Math.ceil((o.vertical ? lay.total : size * 1.5) + size * 1.1);
  const [c, ctx] = makeCanvas(w, h);
  drawLettering(ctx, w / 2, h / 2, size, glyphs, o);
  return c;
}

// 印刷のかすれ：絵の一部を細かく欠けさせる（amount = 欠けの量 0〜1）。意図した所にだけ使う
export function wear(ctx, x, y, w, h, amount, seed = 1) {
  const rnd = rng(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const n = Math.floor(w * h * 0.002 * amount);
  for (let i = 0; i < n; i++) {
    const px = x + rnd() * w, py = y + rnd() * h, r = 0.4 + rnd() * rnd() * 2.6;
    ctx.globalAlpha = 0.25 + rnd() * 0.6;
    ctx.beginPath(); ctx.ellipse(px, py, r * (1 + rnd() * 2), r, rnd() * 3, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// 見せ場の言葉。1 文字ずつ、手で決めた形
export const WORDS = {
  reach: [{ ch: 'リ', font: F_BRUSH, s: 1.05, rot: -0.1, sx: 0.9, dy: 0.01 }, { ch: 'ー', bar: true, len: 0.82, s: 1.0, rot: -0.07, dy: -0.03, k: -0.02 }, { ch: 'チ', font: F_BRUSH, s: 1.18, rot: 0.045, sx: 0.94, dy: 0.02, k: -0.02 }],
  big: [{ ch: '大', s: 1.2, rot: -0.075, sx: 0.96 }, { ch: 'あ', s: 1.04, rot: 0.04, sx: 0.94, font: F_BRUSH }, { ch: 'た', s: 1.0, rot: -0.05, sx: 0.92, font: F_BRUSH }, { ch: 'り', s: 0.98, rot: 0.08, sx: 0.95, font: F_BRUSH }],
  hit: [{ ch: 'あ', s: 0.8, sx: 0.86, rot: -0.05 }, { ch: 'た', s: 0.76, sx: 0.84, k: -0.02 }, { ch: 'り', s: 0.76, sx: 0.84, rot: 0.06, k: -0.05 }],
  full: [{ ch: '満', s: 1.0, sx: 0.9, rot: -0.04 }, { ch: 'タ', font: F_BRUSH, s: 0.95, sx: 0.92, dy: 0.03, k: -0.03 }, { ch: 'ン', font: F_BRUSH, s: 0.95, sx: 0.92, dy: 0.03, rot: 0.05, k: -0.05 }],
};

// 「80枚」のような枚数。数字は大きく詰めて、「枚」は小さく右下に添える
export function payGlyphs(n) {
  const ds = [...String(n)].map((ch, i) => ({ ch, font: F_NUM, s: 1.16, k: i ? -0.02 : 0, rot: i % 2 ? 0.02 : -0.02 }));
  return [...ds, { ch: '枚', s: 0.5, dy: 0.2, k: 0.02, sx: 0.95 }];
}
