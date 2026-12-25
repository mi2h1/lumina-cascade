// 宵祭り（スロットの AT）の絵の部品：右の札、描き文字、灯籠、天井の短冊。
// どれも canvas に描く（平たい色と、はっきりした縁。ぼかさない）。動かすのは slotscreen.js。
import { INK, F_MINCHO, F_NUM, F_BRUSH, drawLettering, letteringSprite, makeCanvas, wear } from './lettering.js';

const cache = new Map();
const part = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

// 漢数字（第三夜 など）。100 からは、ふつうの数字
export function KANJI(n) {
  const d = '〇一二三四五六七八九';
  if (n <= 0 || n >= 100) return String(n);
  if (n < 10) return d[n];
  return (n >= 20 ? d[Math.floor(n / 10)] : '') + '十' + (n % 10 ? d[n % 10] : '');
}

// ---- 演出の時刻（秒）。絵（slotscreen.js）と音（audio.js）が、同じものを使う ----
export const YOI_SHOW = {
  LAMPS: 7, // 幕の絵の提灯の数
  introLamp: (i) => 0.5 + i * 0.13, // はじまり：i 番目の提灯が灯る
  introSlam: [1.6, 1.86, 2.08], // 「宵」「祭」「り」
  introLift: 4.3, // 幕が上がる
  judgeOut: [0.55, 0.9, 1.25, 1.6, 1.95, 2.25], // 続くか：提灯が消えていく（最後の 1 つは、結果が出るまで揺れる）
  keepLift: 1.3, // 続いた：結果から、幕が上がるまで
  endLift: 4.35, // おわり：幕が上がる
};

// ---- 右の札（配当の札と同じ場所・同じ大きさ。液晶の絵の px）----
export const PANEL = { x: 921, y: 248, w: 190, h: 356, bw: 170, bh: 336 };
const SLOT = (i) => [-56 + 28 * (i % 5), -PANEL.bh / 2 + (i < 5 ? 261 : 302)];
export const lanternSlot = (i) => { const [x, y] = SLOT(i); return [PANEL.x + x, PANEL.y + y]; };
export const LEFT_AT = [PANEL.x - 4, PANEL.y - PANEL.bh / 2 + 120]; // 残りの回転数のある所（上乗せが吸い込まれる先）

// 角灯籠（川に流す紙の灯籠）。幅 18・高さ 26 を s 倍で描く
export function drawToro(ctx, x, y, s, lit, edge = false) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (edge) { ctx.fillStyle = INK.sumi; ctx.fillRect(-10.6, -13.6, 21.2, 27.2); }
  ctx.fillStyle = lit ? '#ee7f22' : '#0d1730'; ctx.fillRect(-8, -10, 16, 20);
  if (lit) {
    ctx.fillStyle = '#ffd88a'; ctx.beginPath(); ctx.ellipse(0, 2.5, 4.4, 6.6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.ellipse(0, 4.5, 2, 3.2, 0, 0, 7); ctx.fill();
  } else { ctx.strokeStyle = '#34518a'; ctx.lineWidth = 1; ctx.strokeRect(-7.5, -9.5, 15, 19); }
  ctx.fillStyle = lit ? '#2a1408' : '#263a66';
  ctx.fillRect(-9.5, -12.5, 19, 3); ctx.fillRect(-9.5, 9.5, 19, 3); // 上と下の枠
  ctx.restore();
}

const spaced = (ctx, text, cx, y, gap) => { const ch = [...text], w = ch.map((c) => ctx.measureText(c).width), total = w.reduce((a, b) => a + b, 0) + gap * (ch.length - 1); let x = cx - total / 2; ch.forEach((c, i) => { ctx.fillText(c, x + w[i] / 2, y); x += w[i] + gap; }); };

// d = { set, left, total, lanterns, sure }
export function drawYoiPanel(ctx, d) {
  const { bw, bh } = PANEL, X = -bw / 2, Y = -bh / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, PANEL.w, PANEL.h);
  ctx.translate(PANEL.w / 2, PANEL.h / 2); ctx.rotate(-0.012);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(X + 5, Y + 6, bw, bh);
  ctx.fillStyle = INK.shu; ctx.fillRect(X, Y, bw, bh);
  // 見出し：第○夜。必ず続く夜は、帯が金になる
  ctx.fillStyle = d.sure ? INK.kin : INK.sumi; ctx.fillRect(X, Y, bw, 40);
  ctx.font = `400 26px ${F_MINCHO}`; ctx.fillStyle = d.sure ? INK.sumi : INK.kinLight; spaced(ctx, `第${KANJI(d.set)}夜`, 0, Y + 21, 7);
  wear(ctx, X, Y, bw, 40, 0.5, 9);
  ctx.lineWidth = 3; ctx.strokeStyle = INK.sumi; ctx.strokeRect(X, Y, bw, bh);
  ctx.beginPath(); ctx.moveTo(X, Y + 40); ctx.lineTo(X + bw, Y + 40); ctx.stroke();
  // 残りの回転数（いちばん大きく）：生成りの数字に、墨の版ずれ
  ctx.textAlign = 'left'; ctx.font = `400 17px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('残り', X + 12, Y + 61);
  const s = String(d.left), fs = s.length >= 3 ? 76 : 104;
  ctx.textAlign = 'center'; ctx.font = `400 ${fs}px ${F_NUM}`;
  ctx.fillStyle = INK.sumi; ctx.fillText(s, -1, Y + 129); ctx.fillStyle = d.left > 0 ? INK.kinari : '#e8a38c'; ctx.fillText(s, -4, Y + 125);
  ctx.textAlign = 'right'; ctx.font = `400 16px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('回転', bw / 2 - 10, Y + 173);
  if (d.sure) {
    // 続くことが決まっている印：金の丸い判
    ctx.save(); ctx.translate(bw / 2 - 25, Y + 63); ctx.rotate(0.14);
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(1.5, 2, 19.5, 0, 7); ctx.fill();
    ctx.fillStyle = INK.kin; ctx.beginPath(); ctx.arc(0, 0, 19.5, 0, 7); ctx.fill();
    ctx.strokeStyle = INK.sumi; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 16.5, 0, 7); ctx.stroke();
    ctx.textAlign = 'center'; ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('継', 0, -7); ctx.fillText('続', 0, 9);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(239,227,200,0.55)'; ctx.fillRect(X + 10, Y + 188, bw - 20, 1.5);
  // 獲得枚数
  ctx.textAlign = 'left'; ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('獲得', X + 12, Y + 212);
  ctx.textAlign = 'right'; ctx.font = `400 34px ${F_NUM}`; ctx.fillStyle = INK.sumi; ctx.fillText(String(d.total), bw / 2 - 28, Y + 211.5); ctx.fillStyle = INK.kinLight; ctx.fillText(String(d.total), bw / 2 - 29.5, Y + 210);
  ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('枚', bw / 2 - 10, Y + 215);
  // 灯籠 10 個（藍の夜の地に、灯ったものだけが明るい）
  ctx.fillStyle = '#16264a'; ctx.fillRect(X + 8, Y + 236, bw - 16, 92);
  ctx.lineWidth = 2; ctx.strokeStyle = INK.sumi; ctx.strokeRect(X + 8, Y + 236, bw - 16, 92);
  for (let i = 0; i < 10; i++) { const [x, y] = SLOT(i); drawToro(ctx, x, y, 1.15, i < d.lanterns); }
}

// ---- 描き文字 ----
const TITLE = [{ ch: '宵', s: 1.16, rot: -0.06, sx: 0.96 }, { ch: '祭', s: 1.12, rot: 0.035, sx: 0.96 }, { ch: 'り', font: F_BRUSH, s: 0.8, rot: 0.08, sx: 0.95 }];
export const titleGlyph = (i) => part('title' + i, () => letteringSprite(172, [{ ...TITLE[i], rot: 0 }], { style: 'kin', rot: TITLE[i].rot, skew: -0.05 }));
// 「第三夜」
export const nightSprite = (set) => part('night' + set, () => letteringSprite(150, [{ ch: '第', s: 0.62, dy: 0.13, rot: -0.04 }, ...[...KANJI(set)].map((ch) => ({ ch, s: 1.2, rot: -0.03, font: /\d/.test(ch) ? F_NUM : undefined })), { ch: '夜', s: 1.0, rot: 0.04, k: 0.02 }], { style: 'kin', skew: -0.05, track: 0.02 }));
// 「+5回転」（上乗せ）
export const addSprite = (n) => part('add' + n, () => {
  const big = n >= 10, size = big ? 132 : 104;
  return letteringSprite(size, [{ ch: '+', font: F_NUM, s: 0.9, dy: -0.02 }, ...[...String(n)].map((ch, i) => ({ ch, font: F_NUM, s: 1.16, k: -0.02, rot: i % 2 ? 0.02 : -0.02 })), { ch: '回', s: 0.46, dy: 0.2, k: 0.04 }, { ch: '転', s: 0.46, dy: 0.2 }], { style: big ? 'kin' : 'shu', rot: -0.04, skew: -0.06 });
});
// 飛んでいく灯籠
export const toroSprite = () => part('toro', () => { const [c, ctx] = makeCanvas(96, 124); ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(16, 12, 74, 104); drawToro(ctx, 48, 60, 3.7, true, true); return c; });
// 天井から入ったときの判
export const ceilingSeal = () => part('ceil', () => {
  const [c, ctx] = makeCanvas(170, 170);
  ctx.translate(85, 85);
  ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.beginPath(); ctx.arc(4, 5, 72, 0, 7); ctx.fill();
  ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(0, 0, 72, 0, 7); ctx.fill();
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 61, 0, 7); ctx.stroke();
  drawLettering(ctx, 0, 2, 54, '天井', { style: 'plainKinari', font: F_MINCHO, vertical: true, track: 0.02, sheen: 0 });
  wear(ctx, -85, -85, 170, 170, 0.9, 21);
  return c;
});
// 灯籠が 10 個そろった：墨の帯に、灯籠の列と、まんなかの金の輪（中央への道）
export const centerSprite = () => part('center', () => {
  const [c, ctx] = makeCanvas(460, 124);
  ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(14, 22, 440, 92);
  ctx.fillStyle = INK.sumi; ctx.fillRect(8, 14, 440, 92);
  ctx.fillStyle = INK.kinari; ctx.fillRect(8, 20, 440, 3); ctx.fillRect(8, 97, 440, 3);
  // 外から中へ、だんだん小さくなる（奥へ続く道のように）
  for (let i = 0; i < 5; i++) { const s = 2.1 - i * 0.26, dx = 194 - i * (36 - i * 1.6); drawToro(ctx, 228 - dx, 60, s, true); drawToro(ctx, 228 + dx, 60, s, true); }
  ctx.fillStyle = INK.kin; ctx.beginPath(); ctx.arc(228, 60, 24, 0, 7); ctx.fill();
  ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(228, 60, 17.5, 0, 7); ctx.fill();
  ctx.fillStyle = INK.kinLight; ctx.beginPath(); ctx.arc(228, 60, 8, 0, 7); ctx.fill();
  return c;
});
// おわり：「合計」の字と、「第三夜 了」の帯
export const endLabel = () => part('endlabel', () => letteringSprite(58, '合計', { style: 'plainKinari', font: F_MINCHO, track: 0.12, sheen: 0 }));
export const endNote = (sets) => part('endnote' + sets, () => {
  const text = `第${KANJI(sets)}夜`, size = 34, [, m] = makeCanvas(8, 8); m.font = `400 ${size}px ${F_MINCHO}`;
  const w = Math.ceil(m.measureText(text + '了').width + size * 2.6), h = 66, [c, ctx] = makeCanvas(w + 12, h + 12);
  ctx.fillStyle = INK.kinari; ctx.fillRect(4, 4, w, 2.5); ctx.fillRect(4, h + 1.5, w, 2.5);
  ctx.font = `400 ${size}px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 4 + size * 0.5, 6 + h / 2);
  const tw = m.measureText(text).width, cx = 4 + size * 0.5 + tw + size * 1.05;
  ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(cx, 5 + h / 2, size * 0.66, 0, 7); ctx.fill();
  ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.font = `400 ${size * 0.86}px ${F_MINCHO}`; ctx.fillText('了', cx, 6.5 + h / 2);
  return c;
});

// ---- 天井が近いときの短冊（ふだんの画面の左、滝の前に下がる）----
export const NOTE = { x: 46, y: 128, w: 56, h: 216 };
export function drawCeilNote(ctx, n) {
  const w = 44, h = 196;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, NOTE.w, NOTE.h);
  ctx.translate(NOTE.w / 2, 0); ctx.rotate(0.012);
  ctx.fillStyle = INK.kinari; ctx.fillRect(-0.8, 0, 1.6, 14); // 吊り糸
  ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(-w / 2 + 4, 17, w, h);
  ctx.fillStyle = INK.kinari; ctx.fillRect(-w / 2, 12, w, h);
  ctx.lineWidth = 2.5; ctx.strokeStyle = INK.sumi; ctx.strokeRect(-w / 2, 12, w, h);
  ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(0, 21, 2.6, 0, 7); ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 19px ${F_MINCHO}`; [...'天井まで'].forEach((ch, i) => ctx.fillText(ch, 0, 42 + i * 20.5));
  ctx.fillStyle = 'rgba(23,19,15,0.3)'; ctx.fillRect(-13, 116, 26, 1.5);
  ctx.fillStyle = INK.sumi; ctx.font = `400 14px ${F_MINCHO}`; ctx.fillText('あと', 0, 129);
  const s = String(n); ctx.font = `400 ${s.length > 1 ? 27 : 32}px ${F_NUM}`; ctx.fillStyle = INK.shu; ctx.fillText(s, 0, 157);
  ctx.font = `400 17px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('回', 0, 188);
}
