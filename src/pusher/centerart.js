// 中央クルーンと大滝の絵：皿を真上から見た絵、大提灯の紙、表示器の面、水門の板、液晶に重ねる札と字。
// どれも canvas に描く（平たい色と、はっきりした縁）。立体は centerview.js、液晶は slotscreen.js が使う。
import { CENTER_DISH } from './croon.js';
import { INK, STYLES, F_DISPLAY, F_MINCHO, F_NUM, F_BRUSH, F_WIDE, F_FUDE, makeCanvas, drawLettering, letteringSprite, payGlyphs, wear } from './lettering.js';

const C = CENTER_DISH, TAU = Math.PI * 2;
const cache = new Map();
const part = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

// ---- 皿の面に映す絵（真上から。穴は透けている）。holes = centerStart の holes（{ kind, coins } が 8 つ。皿をまわる順）----
// SJP のマスは朱の地に金の光条で、いちばん目立つ。あたり（300・200）は藍に生成りの大きな数字。はずれは沈んだ色に小さな字。
// 字の頭を皿の中心へ向ける（皿の外から見て、手前に来たマスが正しく読める）。1 辺 S px に、皿の内のり（半径 C.R）がちょうど収まる。
// 中身は挑戦ごとに並べ直されるので、同じ canvas に描き直す（絵をためこまない）
export function drawCenterDish(ctx, holes, S = 1024) {
  {
    const k = S / (2 * C.R), n = holes.length, da = TAU / n, R = C.R * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2); ctx.lineJoin = 'round';
    const sector = (a, r0 = 0, r1 = R) => { ctx.beginPath(); ctx.arc(0, 0, r1, a - da / 2, a + da / 2); ctx.arc(0, 0, r0, a + da / 2, a - da / 2, true); ctx.closePath(); };
    for (let i = 0; i < n; i++) {
      const a = i * da, p = holes[i], hx = Math.cos(a) * C.HOLE_AT * k, hy = Math.sin(a) * C.HOLE_AT * k;
      ctx.save(); sector(a); ctx.clip();
      if (p.kind === 'sjp') {
        ctx.fillStyle = INK.shu; ctx.fillRect(-S, -S, 2 * S, 2 * S);
        // 穴から外へ広がる、金の光条
        ctx.fillStyle = INK.kin;
        for (let j = 0; j < 18; j++) { const b = (j * TAU) / 18 + 0.09; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(b - 0.075) * R, hy + Math.sin(b - 0.075) * R); ctx.lineTo(hx + Math.cos(b + 0.075) * R, hy + Math.sin(b + 0.075) * R); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = INK.shuDeep; ctx.beginPath(); ctx.arc(hx, hy, (C.HOLE_R + 1.5) * k, 0, 7); ctx.fill();
        ctx.strokeStyle = INK.kinLight; ctx.lineWidth = 0.34 * k; ctx.beginPath(); ctx.arc(hx, hy, (C.HOLE_R + 0.95) * k, 0, 7); ctx.stroke();
        // 字を載せる帯（外側）
        sector(a, 14.5 * k, R); ctx.fillStyle = INK.shuDeep; ctx.fill();
      } else {
        ctx.fillStyle = p.kind === 'coin' ? (p.coins >= 300 ? '#1d3f7c' : '#16305e') : '#080f1f'; ctx.fillRect(-S, -S, 2 * S, 2 * S);
        const line = p.kind === 'coin' ? 'rgba(239,227,200,' : 'rgba(120,140,180,';
        for (const [r, al, lw] of [[C.HOLE_R + 0.8, 0.75, 0.16], [C.HOLE_R + 1.6, 0.36, 0.11], [C.HOLE_R + 2.4, 0.18, 0.08]]) { ctx.strokeStyle = line + al + ')'; ctx.lineWidth = lw * k; ctx.beginPath(); ctx.arc(hx, hy, r * k, 0, 7); ctx.stroke(); }
      }
      ctx.restore();
      // 字：穴の外側
      ctx.save(); ctx.rotate(a - Math.PI / 2); ctx.translate(0, 16.05 * k); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      if (p.kind === 'sjp') {
        ctx.font = `400 ${2.75 * k}px ${F_DISPLAY}`; ctx.lineWidth = 0.5 * k; ctx.strokeStyle = INK.sumi; ctx.strokeText('SJP', 0, 0.1 * k);
        ctx.fillStyle = INK.kinLight; ctx.fillText('SJP', 0, 0.1 * k);
      } else {
        const big = p.kind === 'coin', fs = (big ? 3.0 : 2.0) * k, us = (big ? 1.35 : 1.05) * k, text = String(p.coins);
        ctx.font = `400 ${fs}px ${F_NUM}`; const tw = ctx.measureText(text).width, x0 = -us * 0.5;
        ctx.lineWidth = (big ? 0.34 : 0.2) * k; ctx.strokeStyle = 'rgba(6,5,4,0.9)'; ctx.fillStyle = big ? INK.kinari : 'rgba(170,182,205,0.85)';
        ctx.strokeText(text, x0, 0.1 * k); ctx.fillText(text, x0, 0.1 * k);
        ctx.font = `400 ${us}px ${F_MINCHO}`; ctx.strokeText('枚', x0 + tw / 2 + us * 0.62, (big ? 0.62 : 0.3) * k); ctx.fillText('枚', x0 + tw / 2 + us * 0.62, (big ? 0.62 : 0.3) * k);
      }
      ctx.restore();
    }
    // マスの境。SJP のマスは、金の太い縁で囲む
    ctx.strokeStyle = 'rgba(239,227,200,0.55)'; ctx.lineWidth = 0.1 * k;
    for (let i = 0; i < n; i++) { const a = (i + 0.5) * da; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 4.6 * k, Math.sin(a) * 4.6 * k); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke(); }
    ctx.strokeStyle = INK.kinLight; ctx.lineWidth = 0.3 * k;
    for (let i = 0; i < n; i++) if (holes[i].kind === 'sjp') { sector(i * da, 4.7 * k, R - 0.5 * k); ctx.stroke(); }
    // 外の縁と、まんなかの山
    ctx.strokeStyle = '#07101f'; ctx.lineWidth = 0.7 * k; ctx.beginPath(); ctx.arc(0, 0, R - 0.3 * k, 0, 7); ctx.stroke();
    ctx.fillStyle = '#0a0705'; ctx.beginPath(); ctx.arc(0, 0, 4.75 * k, 0, 7); ctx.fill();
    ctx.fillStyle = INK.kin; ctx.beginPath(); ctx.arc(0, 0, 4.45 * k, 0, 7); ctx.fill();
    ctx.strokeStyle = INK.sumi; ctx.lineWidth = 0.12 * k; ctx.beginPath(); ctx.arc(0, 0, 3.85 * k, 0, 7); ctx.stroke();
    ctx.fillStyle = INK.sumi; ctx.font = `400 ${3.3 * k}px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('灯', 0, 0.12 * k);
    // 穴：抜いておく
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) { const a = i * da; ctx.beginPath(); ctx.arc(Math.cos(a) * C.HOLE_AT * k, Math.sin(a) * C.HOLE_AT * k, C.HOLE_R * k, 0, 7); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
  }
}

// ---- 大提灯の紙（ぐるりを 1 枚に。横 = まわり、縦 = 高さ）。朱の紙に、ひごの筋と、墨の「灯滝祭」が 3 面 ----
export function lanternCanvas(W = 1536, H = 512) {
  return part('lantern', () => {
    const [c, ctx] = makeCanvas(W, H);
    ctx.fillStyle = '#c4200f'; ctx.fillRect(0, 0, W, H);
    // 紙の継ぎ目（縦）：ごく薄く
    ctx.fillStyle = 'rgba(90,8,2,0.16)'; for (let i = 0; i < 24; i++) ctx.fillRect(Math.round((i + 0.5) * W / 24), 0, 2, H);
    // 字：太い墨の字を縦に。口輪に近い上下は、朱のまま
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ctx.strokeStyle = '#120a08'; ctx.font = `400 134px ${F_FUDE}`; ctx.lineWidth = 4.5; ctx.lineJoin = 'round'; // 提灯の字は、筆の楷書を太らせて入れる
    for (let s = 0; s < 3; s++) [...'灯滝祭'].forEach((ch, i) => { const x = (s + 0.5) * W / 3, y = H / 2 + (i - 1) * 132 + 4; ctx.fillText(ch, x, y); ctx.strokeText(ch, x, y); });
    // ひごの筋（横）：下に影、上に照り
    const ribs = 30;
    for (let i = 1; i < ribs; i++) { const y = Math.round((i * H) / ribs); ctx.fillStyle = 'rgba(60,4,0,0.5)'; ctx.fillRect(0, y, W, 2.5); ctx.fillStyle = 'rgba(255,170,130,0.22)'; ctx.fillRect(0, y - 1.5, W, 1.5); }
    return c;
  });
}

// ---- SJP の表示の面：裏から光る印刷。朱の地に金の青海波、両脇に提灯の列。まんなかは 7 セグメントの黒い窓（数字は、上に別の板で重ねる）----
export const SJP_FACE = { w: 32, h: 6.0, win: [0, 0, 11.4, 4.9, 3.9] }; // 絵の大きさ（cm。面の台形より広い）と、数字の板（中心 x・y、幅、高さ、数字の高さ）
export function sjpFaceCanvas() {
  return part('sjpface', () => {
    const W = 2048, H = 384, [c, ctx] = makeCanvas(W, H), k = W / SJP_FACE.w, [, , ww, wh, dh] = SJP_FACE.win, cx = W / 2, cy = H / 2;
    // 地：朱。窓のうしろの灯りで、まんなか寄りが明るく透ける
    ctx.fillStyle = '#8e1a0b'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(0, 0, 3 * k, 0, 0, 13.5 * k); g.addColorStop(0, '#f0531f'); g.addColorStop(0.5, '#c42d12'); g.addColorStop(1, 'rgba(110,16,6,0)');
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.62); ctx.fillStyle = g; ctx.fillRect(-W, -H * 2, 2 * W, 4 * H); ctx.restore();
    // 青海波：下から重なる金の波。上へいくほど薄く消える
    const r = 1.5 * k, rows = 6;
    for (let j = rows; j >= 0; j--) for (let i = -12; i <= 12; i++) {
      const x = cx + (i + (j % 2) * 0.5) * 2 * r, y = H + r * 0.35 - j * r * 0.5, al = Math.max(0, 1 - j / 5.2);
      if (al <= 0) continue;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
      ctx.globalAlpha = al; ctx.fillStyle = j % 2 ? '#a32210' : '#b92b13'; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      for (const [q, lw] of [[0.95, 0.1], [0.68, 0.065], [0.42, 0.065], [0.17, 0.065]]) { ctx.strokeStyle = q > 0.9 ? '#ffcf5e' : '#e29a34'; ctx.lineWidth = lw * k; ctx.beginPath(); ctx.arc(x, y, r * q, 0, 7); ctx.stroke(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // 両端は暗く沈める（面ぜんたいが同じ明るさだと、シールに見える）
    const v = ctx.createLinearGradient(0, 0, W, 0); for (const [q, a] of [[0, 0.8], [0.09, 0.62], [0.27, 0], [0.73, 0], [0.91, 0.62], [1, 0.8]]) v.addColorStop(q, `rgba(38,4,2,${a})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    // 提灯の列：縁から窓へ、ゆるく垂れる紐に 3 つずつ
    for (const s of [-1, 1]) {
      const X = (u) => cx + s * (6.3 + 7.0 * u) * k, Y = (u) => (0.42 + 1.5 * u * (1 - u)) * k;
      ctx.strokeStyle = '#2a0a05'; ctx.lineWidth = 0.07 * k; ctx.beginPath(); for (let i = 0; i <= 20; i++) ctx[i ? 'lineTo' : 'moveTo'](X(i / 20), Y(i / 20)); ctx.stroke();
      [0.2, 0.5, 0.8].forEach((u, i) => {
        const x = X(u), y = Y(u) + 0.72 * k, a = 0.5 * k, b = 0.6 * k;
        const lg = ctx.createRadialGradient(x, y + b * 0.2, 0, x, y, b * 1.9); lg.addColorStop(0, 'rgba(255,190,90,0.75)'); lg.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = lg; ctx.fillRect(x - 2 * b, y - 2 * b, 4 * b, 4 * b);
        ctx.fillStyle = (() => { const q = ctx.createRadialGradient(x, y + b * 0.25, 0, x, y, b * 1.05); q.addColorStop(0, '#fffbe6'); q.addColorStop(0.55, i === 1 ? '#ffc04f' : '#ffe39a'); q.addColorStop(1, i === 1 ? '#e2701c' : '#f0a040'); return q; })(); ctx.beginPath(); ctx.ellipse(x, y, a, b, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(120,40,8,0.55)'; ctx.lineWidth = 0.035 * k; for (const q of [-0.5, -0.17, 0.17, 0.5]) { const hw = a * Math.sqrt(1 - q * q); ctx.beginPath(); ctx.moveTo(x - hw, y + q * b); ctx.lineTo(x + hw, y + q * b); ctx.stroke(); }
        ctx.fillStyle = '#1a0805'; ctx.fillRect(x - a * 0.5, y - b * 1.08, a, b * 0.2); ctx.fillRect(x - a * 0.5, y + b * 0.88, a, b * 0.2);
      });
    }
    // 字：数字の下端にそろえる。金の面に墨の縁
    const st = { ...STYLES.kin, mid: '#1a0704', mid2: null, outer: null }, base = cy + (dh / 2) * k;
    drawLettering(ctx, cx - 8.75 * k, base - 0.62 * k, 1.6 * k, 'SJP', { style: st, outline: 1.25, shadow: [0.03, 0.05], track: 0.03 });
    drawLettering(ctx, cx + 7.75 * k, base - 0.68 * k, 1.65 * k, [{ ch: '枚', font: F_MINCHO }], { style: st, outline: 1.25, shadow: [0.03, 0.05] });
    // 数字の窓
    ctx.fillStyle = '#000'; ctx.fillRect(cx - (ww / 2) * k, cy - (wh / 2) * k, ww * k, wh * k);
    return c;
  });
}

// ---- 水門の板（朱塗りに、金の細い縁と、まんなかの「大滝」）。横 24cm × 縦 1.8cm ----
export function gateCanvas() {
  return part('gate', () => {
    const W = 1536, H = 116, [c, ctx] = makeCanvas(W, H);
    ctx.fillStyle = '#a82a17'; ctx.fillRect(0, 0, W, H);
    // 板目：ごく薄い横の筋
    ctx.fillStyle = 'rgba(60,8,2,0.25)'; for (const y of [22, 41, 67, 88]) ctx.fillRect(0, y, W, 1.5);
    ctx.strokeStyle = INK.kin; ctx.lineWidth = 4; ctx.strokeRect(9, 9, W - 18, H - 18);
    // 青海波を、両脇に少しだけ
    ctx.strokeStyle = 'rgba(217,166,60,0.55)'; ctx.lineWidth = 2;
    for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) { const x = W / 2 + sx * (250 + i * 54 + j * 27), y = 46 + j * 27; for (const r of [26, 17, 8]) { ctx.beginPath(); ctx.arc(x, y + 26, r, Math.PI, TAU); ctx.stroke(); } }
    ctx.fillStyle = '#a82a17'; ctx.fillRect(W / 2 - 150, 14, 300, H - 28);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `400 70px ${F_MINCHO}`;
    ctx.fillStyle = INK.sumi; ctx.fillText('大', W / 2 - 60 + 2.5, H / 2 + 7); ctx.fillText('滝', W / 2 + 60 + 2.5, H / 2 + 7);
    ctx.fillStyle = INK.kinLight; ctx.fillText('大', W / 2 - 60, H / 2 + 4); ctx.fillText('滝', W / 2 + 60, H / 2 + 4);
    return c;
  });
}

// ================= 液晶（slotscreen.js）で使う部品 =================
// 数字の並び（0〜9 を横に。白い字。色はシェーダーで付ける）。枚数が変わっても、絵を送り直さずに済む
export const DIGIT = { w: 64, h: 96 };
export function digitAtlas() {
  return part('digits', () => {
    const [c, ctx] = makeCanvas(DIGIT.w * 10, DIGIT.h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = `400 ${DIGIT.h * 0.98}px ${F_NUM}`;
    for (let d = 0; d < 10; d++) ctx.fillText(String(d), DIGIT.w * (d + 0.5), DIGIT.h * 0.54);
    return c;
  });
}
// ふだんの画面の、SJP の枚数の小さな札（左上、保留の札の下）。数字は、シェーダーが num の所に描く
export const SJP_TAG = { x: 18, y: 70, w: 104, h: 44, num: [83, 26, 12.5, 18] }; // 札の左上と大きさ。num = 数字の右端 x・中心 y・1 字の幅と高さ（札の中の px）
export function sjpTagCanvas() {
  return part('sjptag', () => {
    const s = 2, T = SJP_TAG, [c, ctx] = makeCanvas(T.w * s, T.h * s);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(4, 5, T.w - 5, T.h - 6);
    ctx.fillStyle = INK.sumi; ctx.fillRect(1, 1, T.w - 5, T.h - 6);
    ctx.strokeStyle = INK.kin; ctx.lineWidth = 1.2; ctx.strokeRect(3.5, 3.5, T.w - 10, T.h - 11);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = `400 10px ${F_DISPLAY}`; ctx.fillStyle = INK.kin; ctx.fillText('SJP', 8, 12);
    ctx.font = `400 10px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText("枚", 84.5, 30);
    return c;
  });
}
// 大滝のあいだ、左の滝の前に下がる木札（残りの枚数。回転中も読める）。天井の短冊と同じ場所
export const FALLS_TAG = { x: 12, y: 124, w: 112, h: 150, num: [96, 96, 21, 31] };
export function fallsTagCanvas() {
  return part('fallstag', () => {
    const s = 2, T = FALLS_TAG, [c, ctx] = makeCanvas(T.w * s, T.h * s), w = 100, h = 126;
    ctx.scale(s, s); ctx.translate(T.w / 2, 0); ctx.rotate(-0.012);
    ctx.fillStyle = INK.kinari; ctx.fillRect(-30.8, 0, 1.6, 14); ctx.fillRect(29.2, 0, 1.6, 14); // 吊り糸
    ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(-w / 2 + 4, 17, w, h);
    ctx.fillStyle = INK.kinari; ctx.fillRect(-w / 2, 12, w, h);
    ctx.fillStyle = INK.shu; ctx.fillRect(-w / 2, 12, w, 34);
    ctx.lineWidth = 2.5; ctx.strokeStyle = INK.sumi; ctx.strokeRect(-w / 2, 12, w, h); ctx.beginPath(); ctx.moveTo(-w / 2, 46); ctx.lineTo(w / 2, 46); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `400 24px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('大', -17, 30); ctx.fillText('滝', 17, 30);
    wear(ctx, -w / 2, 12, w, 34, 0.5, 31);
    ctx.textAlign = 'left'; ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('残り', -w / 2 + 9, 62);
    ctx.textAlign = 'right'; ctx.font = `400 17px ${F_MINCHO}`; ctx.fillText('枚', w / 2 - 7, 124);
    return c;
  });
}
// 大滝のあいだ、リールの下に出す帯（残りの枚数を大きく。描き文字が出ているあいだは引っ込む）
export const FALLS_BAR = { x: 150, y: 420, w: 660, h: 88, num: [560, 47, 50, 74] };
export function fallsBarCanvas() {
  return part('fallsbar', () => {
    const s = 2, T = FALLS_BAR, [c, ctx] = makeCanvas(T.w * s, T.h * s);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(654, 10); ctx.lineTo(638, 86); ctx.lineTo(8, 86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(650, 3); ctx.lineTo(634, 79); ctx.lineTo(2, 80); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.kinari; ctx.beginPath(); ctx.moveTo(8, 12); ctx.lineTo(648, 7); ctx.lineTo(647, 10); ctx.lineTo(8, 15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, 73); ctx.lineTo(636, 72); ctx.lineTo(635, 75); ctx.lineTo(4, 76); ctx.closePath(); ctx.fill();
    drawLettering(ctx, 118, 44, 54, [{ ch: '大', s: 1.1, rot: -0.05 }, { ch: '滝', s: 1.0, rot: 0.04 }], { style: 'kin', outline: 0.8, skew: -0.05, track: 0.04 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `400 22px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('残り', 250, 56);
    ctx.font = `400 30px ${F_MINCHO}`; ctx.fillText('枚', 592, 58);
    return c;
  });
}

// ---- 描き文字 ----
// 前ふり：「中央クルーン」を 1 字ずつ（金の面に朱の縁）
const CENTER_WORD = [{ ch: '中', s: 1.14, rot: -0.06, sx: 0.96 }, { ch: '央', s: 1.14, rot: 0.04, sx: 0.96 }, { ch: 'ク', font: F_BRUSH, s: 0.92, rot: -0.04, sx: 0.94 }, { ch: 'ル', font: F_BRUSH, s: 0.92, rot: 0.05, sx: 0.94 }, { ch: 'ー', bar: true, len: 0.8, s: 0.92, rot: -0.06 }, { ch: 'ン', font: F_BRUSH, s: 0.92, rot: 0.04, sx: 0.94 }];
export const CENTER_WORD_N = CENTER_WORD.length;
export const centerGlyph = (i, size = 128) => part('cw' + i + size, () => letteringSprite(size, [{ ...CENTER_WORD[i], rot: 0 }], { style: 'kin', rot: CENTER_WORD[i].rot, skew: -0.06 }));
// 「SJP チャレンジ」（朱の面に生成りの縁）
export const challengeSprite = (size = 62) => part('challenge' + size, () => letteringSprite(size, [{ ch: 'S', s: 1.2 }, { ch: 'J', s: 1.2 }, { ch: 'P', s: 1.2 }, { ch: 'チ', font: F_BRUSH, k: 0.22 }, { ch: 'ャ', font: F_BRUSH, k: -0.03 }, { ch: 'レ', font: F_BRUSH }, { ch: 'ン', font: F_BRUSH }, { ch: 'ジ', font: F_BRUSH }], { style: 'shu', skew: -0.1, rot: -0.025, track: 0.01 }));
// 前ふりの地：墨の幕（上下に生成りと金の細い帯）
export const centerCurtain = () => part('curtain', () => {
  const [c, ctx] = makeCanvas(1024, 330);
  ctx.fillStyle = '#0b0907'; ctx.fillRect(0, 12, 1024, 306);
  ctx.fillStyle = INK.kinari; ctx.fillRect(0, 12, 1024, 4); ctx.fillRect(0, 314, 1024, 4);
  ctx.fillStyle = INK.kin; ctx.fillRect(0, 22, 1024, 2); ctx.fillRect(0, 306, 1024, 2);
  return c;
});
// 大滝のはじまり：「大滝」（金）
const FALLS_WORD = [{ ch: '大', s: 1.16, rot: -0.07, sx: 0.96 }, { ch: '滝', s: 1.1, rot: 0.04, sx: 0.96 }];
export const fallsGlyph = (i, size = 150) => part('fw' + i + size, () => letteringSprite(size, [{ ...FALLS_WORD[i], rot: 0 }], { style: 'kin', rot: FALLS_WORD[i].rot, skew: -0.06 }));
// 「SJP」の大きな字（金）。中央のカメラの画面と、大滝のはじまりで使う
export const sjpWord = (size = 190) => part('sjpword' + size, () => letteringSprite(size, [{ ch: 'S', rot: -0.05 }, { ch: 'J', rot: 0.02, k: -0.01 }, { ch: 'P', rot: 0.05, k: -0.01 }], { style: 'kin', skew: -0.06, track: 0.02 }));
// 金の枚数
export const coinsSprite = (n, size = 120) => part(`coins${n}_${size}`, () => letteringSprite(size, payGlyphs(n), { style: 'kin', outline: 0.9 }));
// 「+250」（SJP が増えた）
export const plusSprite = (n, size = 84) => part(`plus${n}_${size}`, () => letteringSprite(size, [{ ch: 'S', font: F_DISPLAY, s: 0.5, dy: 0.1 }, { ch: 'J', font: F_DISPLAY, s: 0.5, dy: 0.1 }, { ch: 'P', font: F_DISPLAY, s: 0.5, dy: 0.1 }, { ch: '+', font: F_NUM, s: 0.9, k: 0.14 }, ...[...String(n)].map((ch) => ({ ch, font: F_NUM, s: 1.1, k: -0.02 }))], { style: { ...STYLES.shu, edge: null, mid: '#120a08', outer: null }, outline: 0.8, skew: -0.06 }));
// 中央のカメラの画面に出す、はずれの枚数の札：台の表示とそろえた、黒漆に細い金の縁。字は生成り
export const missPlate = (n) => part('missplate' + n, () => {
  const w = 236, h = 92, [c, ctx] = makeCanvas((w + 12) * 2, (h + 12) * 2);
  ctx.scale(2, 2); ctx.translate(4, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.roundRect(4, 5, w, h, 5); ctx.fill();
  ctx.fillStyle = '#0d0a08'; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 5); ctx.fill();
  ctx.fillStyle = '#17110d'; ctx.beginPath(); ctx.moveTo(5, 5); ctx.lineTo(w * 0.62, 5); ctx.lineTo(w * 0.4, h - 5); ctx.lineTo(5, h - 5); ctx.closePath(); ctx.fill(); // 漆の照り
  ctx.strokeStyle = INK.kin; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(5, 5, w - 10, h - 10, 2.5); ctx.stroke();
  ctx.fillStyle = INK.kinari; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const num = String(n), fn = `400 66px ${F_NUM}`, fu = `400 27px ${F_MINCHO}`;
  ctx.font = fn; const tw = ctx.measureText(num).width, x = (w - tw - 7 - 27) / 2; ctx.fillText(num, x, h / 2 + 23);
  ctx.font = fu; ctx.fillText('枚', x + tw + 7, h / 2 + 21);
  return c;
});
// はずれの枚数の木札（液晶用。生成りに墨）
export const missTag = (n) => part('miss' + n, () => {
  const w = 210, [c, ctx] = makeCanvas(w + 20, 110);
  ctx.translate(10, 10);
  ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.beginPath(); ctx.roundRect(5, 6, w, 84, 6); ctx.fill();
  ctx.fillStyle = INK.kinari; ctx.beginPath(); ctx.roundRect(0, 0, w, 84, 6); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = INK.sumi; ctx.stroke();
  ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(16, 42, 5, 0, 7); ctx.fill();
  drawLettering(ctx, 112, 44, 60, payGlyphs(n), { style: 'sumi', sheen: 0 });
  return c;
});

// よく使う描き文字を、先に描いておく（はじめて出すときに、描くぶんだけ画面が引っかかるのを避ける）。暇なときに、少しずつ呼ぶ
export function prewarmCenterArt() {
  const jobs = [() => centerCurtain(), () => challengeSprite(), () => sjpWord(), () => sjpWord(128), () => fallsGlyph(0, 128), () => fallsGlyph(1, 128)];
  for (let i = 0; i < CENTER_WORD_N; i++) jobs.push(() => centerGlyph(i));
  let k = 0;
  const step = () => { if (k < jobs.length) { jobs[k++](); setTimeout(step, 60); } };
  setTimeout(step, 2500);
}
