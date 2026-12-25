// 小クルーンの絵：穴の中身の札と、皿を真上から見た絵。皿の印刷（croonview.js）と、液晶の絵（slotscreen.js）が同じものを使う。
import { CROON } from './croon.js';
import { ODDS } from './odds.js';
import { INK, F_DISPLAY, F_MINCHO, F_NUM, makeCanvas } from './lettering.js';

const C = CROON, TAU = Math.PI * 2;

// 穴の中身の札（皿の印刷と、液晶の絵が同じものを使う）。text = 大きい字、unit = 添える字、tone = 札の色
export function croonLabel(p) {
  if (p.kind === 'medal') return { text: String(p.coins), unit: '枚', tone: 'kinari' };
  if (p.kind === 'tower') return { text: 'タワー', unit: '', tone: 'shu' };
  if (p.kind === 'ship') return { text: String(p.coins), unit: '枚', top: '宝船', tone: 'ai' };
  if (p.kind === 'jp') return { text: 'JP', unit: '', tone: 'kin' };
  if (p.kind === 'end') return { text: '終', unit: '', tone: 'sumi' };
  if (p.kind === 'add') return { text: '+' + p.coins, unit: '', tone: 'kinari' };
  return { text: p.coins ? String(p.coins) : String(p.kind).toUpperCase().slice(0, 4), unit: p.coins ? '枚' : '', tone: 'kinari' }; // まだ絵のない種類は、枚数か名前をそのまま出す
}
const TONES = {
  kinari: { bg: INK.kinari, fg: INK.sumi, edge: INK.sumi },
  shu: { bg: INK.shu, fg: INK.kinari, edge: INK.sumi },
  ai: { bg: INK.aiLight, fg: INK.kinari, edge: INK.sumi },
  kin: { bg: INK.kin, fg: INK.sumi, edge: INK.sumi },
  sumi: { bg: INK.sumi, fg: INK.kinari, edge: INK.kinari },
};
// 札を 1 枚描く（中心が原点。w × h）
export function drawCroonTag(ctx, p, w, h) {
  const lb = croonLabel(p), t = TONES[lb.tone];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.12); ctx.fillStyle = t.bg; ctx.fill();
  ctx.lineWidth = h * 0.07; ctx.strokeStyle = t.edge; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = t.fg;
  const num = /^[+0-9]/.test(lb.text);
  let cy = 0;
  if (lb.top) { ctx.font = `400 ${h * 0.26}px ${F_MINCHO}`; ctx.fillText(lb.top, 0, -h * 0.29); cy = h * 0.13; }
  const fs = h * (lb.top ? 0.5 : num ? 0.66 : lb.text.length >= 3 ? 0.42 : 0.62);
  ctx.font = `400 ${fs}px ${num ? F_NUM : lb.text === 'JP' ? F_DISPLAY : F_MINCHO}`;
  const tw = ctx.measureText(lb.text).width, uw = lb.unit ? h * 0.3 : 0;
  const sx = Math.min(1, (w * 0.86) / (tw + uw));
  ctx.save(); ctx.translate(-uw / 2 * sx, cy + (num ? h * 0.03 : h * 0.02)); ctx.scale(sx, 1); ctx.fillText(lb.text, 0, 0); ctx.restore();
  if (lb.unit) { ctx.font = `400 ${h * 0.3}px ${F_MINCHO}`; ctx.fillText(lb.unit, (tw / 2) * sx + uw * 0.1, cy + h * 0.12); }
  ctx.restore();
}

// 皿の面に映す絵（真上から。穴は透けている）。皿の面ぜんたいが光る画面で、6 つの扇形のマスに、それぞれの穴の中身を絵と字で映す。
// 中身は holes（{ kind, coins } の並び。皿をまわる順）から描くので、抽選の種類や枚数が変わっても、そのまま描ける。
// table で色調を変える（base = 藍の水面、tower = 朱、tall = 墨に金）。1 辺 S px、皿の内のり（半径 C.R）がちょうど収まる。絵の下が手前（+z）
const THEMES = {
  base: { a: '#16305e', b: '#0d1f42', line: 'rgba(239,227,200,0.6)', rim: '#07101f', hub: INK.shu },
  tower: { a: '#8c2414', b: '#5c150b', line: 'rgba(247,227,160,0.7)', rim: '#1c0705', hub: INK.kin },
  tall: { a: '#2a2010', b: '#120d06', line: 'rgba(247,227,160,0.85)', rim: '#060402', hub: INK.kin },
};
// 中身の絵（中心が原点、u = 大きさ）
function icon(ctx, kind, u, tone) {
  ctx.save(); ctx.lineJoin = 'round';
  const coin = (x, y, r) => { ctx.fillStyle = INK.kinLight; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.42, 0, 0, 7); ctx.fill(); ctx.strokeStyle = INK.kinDeep; ctx.lineWidth = u * 0.05; ctx.stroke(); };
  if (kind === 'tower' || kind === 'add') { for (let i = 0; i < 4; i++) { ctx.fillStyle = INK.kinDeep; ctx.fillRect(-u * 0.42, u * 0.32 - i * u * 0.2, u * 0.84, u * 0.2); coin(0, u * 0.32 - i * u * 0.2, u * 0.42); } }
  else if (kind === 'medal') { coin(-u * 0.18, u * 0.16, u * 0.4); coin(u * 0.2, u * 0.02, u * 0.4); coin(-u * 0.04, -u * 0.16, u * 0.4); }
  else if (kind === 'ship') {
    ctx.fillStyle = INK.kinari; ctx.beginPath(); ctx.moveTo(-u * 0.04, -u * 0.5); ctx.quadraticCurveTo(u * 0.5, -u * 0.2, u * 0.34, u * 0.1); ctx.lineTo(-u * 0.04, u * 0.1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(u * 0.14, -u * 0.12, u * 0.09, 0, 7); ctx.fill();
    ctx.fillStyle = INK.kin; ctx.beginPath(); ctx.moveTo(-u * 0.56, u * 0.16); ctx.lineTo(u * 0.56, u * 0.16); ctx.quadraticCurveTo(u * 0.4, u * 0.46, u * 0.2, u * 0.46); ctx.lineTo(-u * 0.3, u * 0.46); ctx.closePath(); ctx.fill();
  } else if (kind === 'jp') { ctx.fillStyle = INK.kinLight; ctx.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? u * 0.24 : u * 0.5, a = (i * Math.PI) / 8; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(0, 0, u * 0.16, 0, 7); ctx.fill(); }
  else if (kind === 'end') { ctx.strokeStyle = tone; ctx.lineWidth = u * 0.09; ctx.beginPath(); ctx.arc(0, 0, u * 0.42, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u * 0.2, 0); ctx.lineTo(u * 0.2, 0); ctx.stroke(); }
  else { ctx.fillStyle = tone; ctx.beginPath(); ctx.moveTo(0, -u * 0.45); ctx.lineTo(u * 0.3, 0); ctx.lineTo(0, u * 0.45); ctx.lineTo(-u * 0.3, 0); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
// 行灯の紙：中の灯りが透ける和紙。火のある下寄りの中ほどが明るく、枠ぎわは赤茶に沈む。細い繊維を薄く漉き込む
let washi = null;
export function washiCanvas(W = 132, H = 156) {
  if (washi) return washi;
  const [c, ctx] = makeCanvas(W, H), g = ctx.createRadialGradient(W / 2, H * 0.58, 4, W / 2, H * 0.54, H * 0.66);
  g.addColorStop(0, '#ffcf86'); g.addColorStop(0.3, '#f9a94c'); g.addColorStop(0.68, '#c4601f'); g.addColorStop(1, '#6e260b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, y = rnd() * H, a = rnd() * TAU, l = 6 + rnd() * 16;
    ctx.strokeStyle = i % 3 ? 'rgba(255,232,190,0.13)' : 'rgba(90,30,8,0.15)'; ctx.lineWidth = 0.5 + rnd() * 0.7;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  return (washi = c);
}
const dishCache = new Map();
export function dishCanvas(table, holes = ODDS.CROON[table], S = 1024) {
  const key = table + S + JSON.stringify(holes);
  if (dishCache.has(key)) return dishCache.get(key);
  const [c, ctx] = makeCanvas(S, S), k = S / (2 * C.R), cx = S / 2, th = THEMES[table] || THEMES.base, n = holes.length, da = TAU / n;
  ctx.translate(cx, cx);
  for (let i = 0; i < n; i++) {
    const a = i * da, p = holes[i], lb = croonLabel(p);
    // マス：扇形。外へ向かって、少し明るくなる
    ctx.save(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, C.R * k, a - da / 2, a + da / 2); ctx.closePath(); ctx.clip();
    const g = ctx.createRadialGradient(0, 0, 2 * k, 0, 0, C.R * k); g.addColorStop(0, th.b); g.addColorStop(1, i % 2 ? th.a : th.b); if (i % 2 === 0) g.addColorStop(0.75, th.a);
    ctx.fillStyle = p.kind === 'end' ? '#06080d' : p.kind === 'jp' ? '#6a1408' : p.kind === 'tower' && table === 'base' ? '#7a1d10' : g; ctx.fillRect(-S, -S, 2 * S, 2 * S);
    // 穴のまわりの波紋
    const hx = Math.cos(a) * C.HOLE_AT * k, hy = Math.sin(a) * C.HOLE_AT * k;
    for (const [r, al, lw] of [[2.0, 0.8, 0.1], [2.36, 0.4, 0.07], [2.72, 0.2, 0.05]]) { ctx.strokeStyle = th.line.replace(/[\d.]+\)$/, al + ')'); ctx.lineWidth = lw * k; ctx.beginPath(); ctx.arc(hx, hy, r * k, 0, 7); ctx.stroke(); }
    ctx.restore();
    // 中身：穴の外側に、絵と大きな字（字の頭を皿の中心へ向ける。皿の外から見て、手前に来たマスが正しく読める）
    const num = /^[+0-9]/.test(lb.text), col = p.kind === 'end' ? INK.kinari : p.kind === 'jp' || table !== 'base' ? INK.kinLight : INK.kinari;
    const fs = (num ? 1.95 : lb.text.length >= 3 ? 1.15 : 1.75) * k, font = `400 ${fs}px ${num ? F_NUM : lb.text === 'JP' ? F_DISPLAY : F_MINCHO}`;
    ctx.font = font; const tw = ctx.measureText(lb.text).width, uw = lb.unit ? 0.75 * k : 0, iw = 1.5 * k, total = iw + tw + uw, sx = Math.min(1, (5.6 * k) / total);
    ctx.save(); ctx.rotate(a - Math.PI / 2); ctx.translate(0, 7.05 * k); ctx.scale(sx, 1); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = font; ctx.lineWidth = 0.24 * k; ctx.strokeStyle = 'rgba(6,5,4,0.9)'; ctx.fillStyle = col;
    const x0 = -total / 2 + iw + tw / 2 + 0.1 * k;
    ctx.strokeText(lb.text, x0, 0.06 * k); ctx.fillText(lb.text, x0, 0.06 * k);
    if (lb.unit) { ctx.font = `400 ${0.8 * k}px ${F_MINCHO}`; ctx.strokeText(lb.unit, x0 + tw / 2 + uw / 2, 0.42 * k); ctx.fillText(lb.unit, x0 + tw / 2 + uw / 2, 0.42 * k); }
    if (lb.top) { ctx.font = `400 ${0.62 * k}px ${F_MINCHO}`; ctx.lineWidth = 0.16 * k; ctx.strokeText(lb.top, x0, -1.12 * k); ctx.fillText(lb.top, x0, -1.12 * k); }
    ctx.restore();
  }
  // 絵は、字を描いたあとに上へ重ねる（マスの左寄り）
  for (let i = 0; i < n; i++) {
    const a = i * da, p = holes[i], lb = croonLabel(p), num = /^[+0-9]/.test(lb.text);
    ctx.save(); ctx.rotate(a - Math.PI / 2); ctx.translate(0, 7.05 * k);
    ctx.font = `400 ${(num ? 1.95 : lb.text.length >= 3 ? 1.15 : 1.75) * k}px ${num ? F_NUM : lb.text === 'JP' ? F_DISPLAY : F_MINCHO}`;
    const tw = ctx.measureText(lb.text).width, uw = lb.unit ? 0.75 * k : 0, iw = 1.5 * k, total = iw + tw + uw, sx = Math.min(1, (5.6 * k) / total);
    ctx.scale(sx, 1); ctx.translate(-total / 2 + iw / 2 - 0.1 * k, 0.05 * k);
    icon(ctx, p.kind, 1.35 * k, INK.kinari);
    ctx.restore();
  }
  // マスの境、外の縁、まんなかの山
  ctx.strokeStyle = th.line; ctx.lineWidth = 0.07 * k;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) * da; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 2.4 * k, Math.sin(a) * 2.4 * k); ctx.lineTo(Math.cos(a) * C.R * k, Math.sin(a) * C.R * k); ctx.stroke(); }
  ctx.strokeStyle = th.rim; ctx.lineWidth = 0.36 * k; ctx.beginPath(); ctx.arc(0, 0, (C.R - 0.18) * k, 0, 7); ctx.stroke();
  ctx.fillStyle = th.rim; ctx.beginPath(); ctx.arc(0, 0, 2.42 * k, 0, 7); ctx.fill();
  ctx.fillStyle = th.hub; ctx.beginPath(); ctx.arc(0, 0, 2.28 * k, 0, 7); ctx.fill();
  ctx.strokeStyle = table === 'base' ? INK.kinari : INK.sumi; ctx.lineWidth = 0.07 * k; ctx.beginPath(); ctx.arc(0, 0, 1.95 * k, 0, 7); ctx.stroke();
  ctx.fillStyle = table === 'base' ? INK.kinari : INK.sumi; ctx.font = `400 ${1.5 * k}px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(table === 'base' ? '灯' : '大', 0, 0.06 * k);
  // 穴：抜いておく
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) { const a = i * da; ctx.beginPath(); ctx.arc(Math.cos(a) * C.HOLE_AT * k, Math.sin(a) * C.HOLE_AT * k, C.HOLE_R * k, 0, 7); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
  dishCache.set(key, c);
  return c;
}
