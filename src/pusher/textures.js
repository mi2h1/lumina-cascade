// 印刷パネルや金属の表面など、台に貼る絵を canvas で描く。絵柄はすべてこの見本のための独自のもの。
// 世界観は「灯滝祭」：山あいの滝に灯籠を流す夜祭り。色は 墨・生成り・朱・藍・金 に絞り、版画のように平たく刷る。
import * as THREE from 'three';
import { CHECKER_W, CHECKER_PATH } from './art/checkerword.js';
import { INK, F_DISPLAY, F_MINCHO, F_WIDE, F_PLAIN, drawLettering, drawLogo, wear, rng } from './lettering.js';

export const TITLE_JP = '灯滝祭';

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

// 青海波（水面の柄）。滝つぼや川など、水のある所にだけ使う
function seigaiha(ctx, x0, y0, w, h, r, color, lw = 2) {
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  for (let row = 0, y = y0 + h + r; y > y0 - r; y -= r * 0.5, row++) {
    for (let x = x0 - r + (row % 2 ? r : 0); x < x0 + w + r; x += r * 2) {
      for (const k of [1, 0.68, 0.36]) { ctx.beginPath(); ctx.arc(x, y, r * k, Math.PI, 0); ctx.stroke(); }
    }
  }
  ctx.restore();
}

// 川に流す灯籠（朱の枠に、生成りの明かり）
function toro(ctx, x, y, s, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = INK.sumi; ctx.fillRect(-15, -19, 30, 38);
  ctx.fillStyle = INK.kinari; ctx.fillRect(-11, -15, 22, 28);
  ctx.fillStyle = INK.shu; ctx.fillRect(-11, -15, 22, 6); ctx.fillRect(-11, 7, 22, 6);
  ctx.fillStyle = INK.sumi; ctx.fillRect(-19, 17, 38, 5);
  ctx.restore();
}

// 提灯（朱）。看板や側板の飾りに使う
function chochin(ctx, x, y, s, lit = true) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.ellipse(0, 0, 25, 28, 0, 0, 7); ctx.fill();
  ctx.fillStyle = lit ? INK.shu : INK.shuDeep; ctx.beginPath(); ctx.ellipse(1, -1, 21, 24, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = INK.shuDeep; ctx.lineWidth = 1.6;
  for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.ellipse(1, k * 8 - 12, 30, 14, 0, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); }
  ctx.fillStyle = INK.sumi; ctx.fillRect(-12, -32, 24, 7); ctx.fillRect(-12, 25, 24, 7);
  ctx.restore();
}

// 裏から照らしたときの明るさのむら（端が少し暗く、光源の位置が少し明るい）
function backlight(ctx, w, h, lamps = 5, strength = 0.35) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const v = (k) => Math.round(255 * (1 - strength * k));
  const gr = ctx.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, `rgb(${v(1)},${v(1)},${v(1)})`); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, `rgb(${v(0.7)},${v(0.7)},${v(0.7)})`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < lamps; i++) {
    const x = ((i + 0.5) / lamps) * w;
    const g2 = ctx.createRadialGradient(x, h * 0.5, 0, x, h * 0.5, (w / lamps) * 0.8);
    g2.addColorStop(0, 'rgba(255,240,220,0.07)'); g2.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

// 朱の丸い判に、縦書きの「灯滝」
function seal(ctx, cx, cy, r, worn = 0) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = r * 0.05; ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.stroke();
  drawLettering(ctx, 0, r * 0.02, r * 0.62, [{ ch: '灯' }, { ch: '滝' }], { style: 'plainKinari', font: F_MINCHO, vertical: true, track: 0.0, sheen: 0 });
  ctx.restore();
  if (worn) wear(ctx, cx - r, cy - r, r * 2, r * 2, worn, 31);
}

// 上段（押し板）の天面：下から照らした乳白の板に印刷。奥から 2 本の水の流れが、チェッカーの門へ下りてくる
// gates = 門の中心（0〜1、左から）、gateW = 門の幅（0〜1）。絵の上が奥、下が手前
export function trayTopArt(renderer, gates = [0.29, 0.71], gateW = 0.09, bay = 0.13) {
  const W = 2048, H = 1706, [c, ctx] = canvas(W, H), rnd = rng(5);
  ctx.fillStyle = '#e9dcbb'; ctx.fillRect(0, 0, W, H);
  // 紙のちり
  for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(120,96,60,${0.05 + rnd() * 0.1})`; ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, 1 + rnd() * 2); }
  gates.forEach((g) => {
    const x = g * W, w = gateW * W, lean = (g > 0.5 ? 1 : -1) * W * 0.03;
    const stream = (k) => {
      // k = 流れの幅の倍率。奥で広く、門の手前で門の幅まで絞られる
      ctx.beginPath();
      ctx.moveTo(x + lean - w * 2.0 * k, 0);
      ctx.bezierCurveTo(x + lean - w * 2.0 * k, H * 0.45, x - w * 0.62 * k, H * 0.55, x - w * 0.56 * k, H);
      ctx.lineTo(x + w * 0.56 * k, H);
      ctx.bezierCurveTo(x + w * 0.62 * k, H * 0.55, x + lean + w * 2.0 * k, H * 0.45, x + lean + w * 2.0 * k, 0);
      ctx.closePath();
    };
    stream(1.12); ctx.fillStyle = INK.sumi; ctx.fill();
    stream(1); ctx.fillStyle = INK.ai; ctx.fill();
    // 流れの筋
    ctx.save(); stream(1); ctx.clip();
    ctx.strokeStyle = 'rgba(233,220,187,0.55)'; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const u = rnd() * 2 - 1, y0 = rnd() * H * 0.9, len = 120 + rnd() * 260, t = y0 / H, half = w * (2.0 - 1.44 * Math.min(1, t * 1.6));
      ctx.lineWidth = 4 + rnd() * 5;
      ctx.beginPath(); ctx.moveTo(x + lean * (1 - t) + u * half * 0.85, y0); ctx.lineTo(x + lean * (1 - Math.min(1, t + 0.15)) + u * half * 0.75, y0 + len); ctx.stroke();
    }
    ctx.restore();
    // 門の手前：朱の札に「始動」
    ctx.fillStyle = INK.sumi; ctx.fillRect(x - w * 0.6, H - 258, w * 1.2, 150);
    ctx.fillStyle = INK.shu; ctx.fillRect(x - w * 0.6 + 8, H - 250, w * 1.2 - 16, 134);
    ctx.font = `400 96px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK.kinari; ctx.fillText('始動', x, H - 180);
    checkerWord(ctx, x, H - 58, 184, INK.kinari);
    // 流れに浮かぶ灯籠
    for (let i = 0; i < 3; i++) { const t = 0.12 + i * 0.2 + rnd() * 0.08; toro(ctx, x + lean * (1 - t) + (rnd() - 0.5) * w * 1.4, H * t, 1.5 + rnd() * 0.5, (rnd() - 0.5) * 0.5); }
  });
  // 真ん中：判と題字（手前寄り）。ここは押し板の縁でメダルに擦られるので、少しかすれている
  seal(ctx, W / 2, H * 0.655, 138, 0.5);
  // 前の縁の中央：メダルタワーの出る半円のへこみ（半径 bay。絵の下の辺の中央が中心）。へこみを囲む墨と朱の輪、その上に朱の札と、日の出のような刻み
  {
    const cx = W / 2, cy = H, R0 = bay * W;
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(cx, cy, R0 * 1.24, 0, 7); ctx.fill();
    ctx.strokeStyle = INK.shu; ctx.lineWidth = R0 * 0.07; ctx.beginPath(); ctx.arc(cx, cy, R0 * 1.185, 0, 7); ctx.stroke();
    const a0 = -Math.PI / 2 - 0.62, a1 = -Math.PI / 2 + 0.62, r0 = R0 * 1.29, r1 = R0 * 1.52;
    const band = (g) => { ctx.beginPath(); ctx.arc(cx, cy, r1 + g, a0 - g / r1, a1 + g / r1); ctx.arc(cx, cy, r0 - g, a1 + g / r0, a0 - g / r0, true); ctx.closePath(); };
    band(7); ctx.fillStyle = INK.sumi; ctx.fill();
    band(0); ctx.fillStyle = INK.shu; ctx.fill();
    ctx.strokeStyle = 'rgba(239,227,200,0.85)'; ctx.lineWidth = 2.5; band(-7); ctx.stroke();
    // 札の字（弧に沿って）
    const text = 'MEDAL TOWER', rt = (r0 + r1) / 2 - 1, fs = R0 * 0.135;
    ctx.font = `400 ${fs}px ${F_DISPLAY}`; ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ws = [...text].map((ch) => ctx.measureText(ch).width + fs * 0.16), tot = ws.reduce((a, b) => a + b, 0);
    let ang = -Math.PI / 2 - tot / rt / 2;
    [...text].forEach((ch, i) => { const a = ang + ws[i] / rt / 2; ctx.save(); ctx.translate(cx + Math.cos(a) * rt, cy + Math.sin(a) * rt); ctx.rotate(a + Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore(); ang += ws[i] / rt; });
    // 札の外の刻み（長短）と、札の両端の小さな菱
    ctx.strokeStyle = INK.sumi; ctx.lineCap = 'butt';
    for (let i = -10; i <= 10; i++) { const a = -Math.PI / 2 + i * 0.062, long = i % 5 === 0; ctx.lineWidth = long ? 7 : 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R0 * 1.60, cy + Math.sin(a) * R0 * 1.60); ctx.lineTo(cx + Math.cos(a) * R0 * (long ? 1.74 : 1.67), cy + Math.sin(a) * R0 * (long ? 1.74 : 1.67)); ctx.stroke(); }
    for (const s of [-1, 1]) { const a = -Math.PI / 2 + s * 0.74, x = cx + Math.cos(a) * rt, y = cy + Math.sin(a) * rt; ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 4); ctx.fillStyle = INK.sumi; ctx.fillRect(-13, -13, 26, 26); ctx.fillStyle = INK.shu; ctx.fillRect(-8, -8, 16, 16); ctx.restore(); }
  }
  // 奥の縁：朱の帯
  ctx.fillStyle = INK.shu; ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = INK.sumi; ctx.fillRect(0, 46, W, 8);
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 8; ctx.strokeRect(22, 22, W - 44, H - 44);
  backlight(ctx, W, H, 4, 0.25);
  return toTexture(c, renderer);
}

// 下段テーブルの印刷（光らない。つやのある塗装）。滝つぼの水面。絵の下が手前
export function tableArt(renderer, notchU = 0.9, notchV = 0.5) {
  const W = 2048, H = 2048, [c, ctx] = canvas(W, H), rnd = rng(8);
  ctx.fillStyle = '#12244a'; ctx.fillRect(0, 0, W, H);
  seigaiha(ctx, 0, 0, W, H * 0.9, 74, 'rgba(210,222,240,0.17)', 3);
  // 真ん中の判と、まわりの題字
  const cy = H * 0.55;
  ctx.fillStyle = '#12244a'; ctx.beginPath(); ctx.arc(W / 2, cy, 330, 0, 7); ctx.fill();
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(W / 2, cy, 330, 0, 7); ctx.stroke();
  seal(ctx, W / 2, cy, 190);
  // 題字は輪に沿わせず、判の上下に水平に置く
  ctx.save(); ctx.translate(W / 2, cy); ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 46px ${F_DISPLAY}`; ctx.fillText('LUMINA CASCADE', 0, -252);
  ctx.font = `400 42px ${F_MINCHO}`; ctx.fillText('滝の里の夜祭り', 0, 256);
  ctx.restore();
  // 流れる灯籠（左奥から右手前へ、ばらばらに）
  for (const [u, v, s, r] of [[0.14, 0.2, 2.2, -0.2], [0.31, 0.33, 1.8, 0.15], [0.77, 0.26, 2.0, 0.1], [0.86, 0.47, 1.7, -0.25], [0.2, 0.7, 1.9, 0.3]]) toro(ctx, u * W, v * H, s, r);
  // 手前：獲得の帯
  const gy = H * 0.905;
  ctx.fillStyle = INK.sumi; ctx.fillRect(W * 0.14, gy - 10, W * 0.72, H * 0.075 + 20);
  ctx.fillStyle = INK.kinari; ctx.fillRect(W * 0.145, gy, W * 0.71, H * 0.075);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 ${H * 0.05}px ${F_DISPLAY}`; ctx.fillStyle = INK.shu;
  ctx.save(); ctx.translate(W / 2, gy + H * 0.04); ctx.scale(0.86, 1); ctx.fillText('▼   獲 得   ▼   GET   ▼', 0, 0); ctx.restore();
  wear(ctx, W * 0.14, gy - 10, W * 0.72, H * 0.1, 0.8, 3); // 縁はメダルが落ちる所なので、刷りが欠けている
  // 両脇：ハズレの落ち口を囲む朱と生成りの斜め縞（切り欠きの縁に沿う L 字）
  const nu = notchU, y0 = H * (1 - notchV), bw = 0.06;
  for (const s of [0, 1]) {
    ctx.save();
    ctx.beginPath();
    if (s) { ctx.rect(W * (nu - bw), y0, W * bw, H - y0); ctx.rect(W * (nu - bw), y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    else { ctx.rect(W * (1 - nu), y0, W * bw, H - y0); ctx.rect(0, y0 - H * 0.1, W * (1 - nu + bw), H * 0.1); }
    ctx.clip();
    ctx.fillStyle = INK.shu; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = INK.kinari; ctx.lineWidth = 30;
    for (let i = -10; i < 40; i++) { ctx.beginPath(); ctx.moveTo(-80, H * 0.3 + i * 96); ctx.lineTo(W + 80, H * 0.3 + i * 96 - W * 0.9); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.translate(s ? W * (nu - bw - 0.04) : W * (1 - nu + bw + 0.04), y0 + (H - y0) * 0.5); ctx.rotate(s ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillStyle = INK.sumi; ctx.fillRect(-170, -34, 340, 68);
    ctx.font = `400 46px ${F_DISPLAY}`; ctx.fillStyle = INK.kinari; ctx.fillText('ハズレ ▶ OUT', 0, 2); ctx.restore();
  }
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 5; ctx.strokeRect(W * 0.012, H * 0.012, W * 0.976, H * 0.976);
  // 擦れ：メダルが落ちてくる押し板の下、手前の縁、オーブが落ちる所（左）に集まる
  ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 1.5;
  const scuff = (n, cx, cyy, rx, ry, a) => { ctx.globalAlpha = a; for (let i = 0; i < n; i++) { const x = cx + (rnd() + rnd() - 1) * rx, y = cyy + (rnd() + rnd() - 1) * ry; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 36, y + 30 + rnd() * 150); ctx.stroke(); } };
  scuff(900, W / 2, H * 0.36, W * 0.5, H * 0.1, 0.09);
  scuff(700, W / 2, H * 0.9, W * 0.42, H * 0.08, 0.1);
  scuff(260, W * 0.25, H * 0.61, W * 0.06, H * 0.06, 0.14);
  scuff(500, W / 2, H * 0.6, W * 0.5, H * 0.3, 0.05);
  ctx.globalAlpha = 1;
  return toTexture(c, renderer);
}

// 席と席のあいだの三角の台（オーブの筒が立つ）。筒のまわりに水の輪が広がる
export function deckArt(renderer, tubeU = 0.6, tubeV = 0.35) {
  const W = 1024, H = 1536, [c, ctx] = canvas(W, H), rnd = rng(41);
  ctx.fillStyle = '#0f1e3d'; ctx.fillRect(0, 0, W, H);
  const cx = tubeU * W, cy = (1 - tubeV) * H;
  // 水の輪（間隔は外へ行くほど広い。ところどころ切れている）
  ctx.lineCap = 'round';
  for (let k = 0, r = 268; r < 1500; k++, r += 46 + k * 15) {
    ctx.strokeStyle = `rgba(214,224,238,${Math.max(0.1, 0.5 - k * 0.04)})`; ctx.lineWidth = Math.max(2, 7 - k * 0.6);
    let a = rnd() * 6;
    for (let s = 0; s < 5; s++) { const len = 0.5 + rnd() * 1.1; ctx.beginPath(); ctx.arc(cx, cy, r, a, a + len); ctx.stroke(); a += len + 0.12 + rnd() * 0.3; }
  }
  // 小クルーンの皿の足もとを囲む朱の輪（皿の胴は半径 10.75cm ≒ 177px）と、その奥の筒の足もとの輪
  ctx.strokeStyle = INK.shu; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, 189, 0, 7); ctx.stroke();
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 200, 0, 7); ctx.stroke();
  { const tx = cx - 0.5 * 14 * 16.5, ty = cy - 0.866 * 14 * 16.5; ctx.fillStyle = '#0f1e3d'; ctx.beginPath(); ctx.arc(tx, ty, 82, 0, 7); ctx.fill(); ctx.strokeStyle = INK.shu; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(tx, ty, 72, 0, 7); ctx.stroke(); ctx.strokeStyle = INK.kinari; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(tx, ty, 80, 0, 7); ctx.stroke(); }
  // 輪に沿った文字（文字の頭を輪の中心へ向ける。輪の外から見て、手前側の文字が正しく読める）
  ctx.save(); ctx.translate(cx, cy); ctx.font = `400 34px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const text = 'オーブ 五つで クルーン ・ ORB CROON ・ ';
  [...text + text].forEach((ch, i, arr) => { ctx.save(); ctx.rotate(-(i / arr.length) * Math.PI * 2); ctx.fillText(ch, 0, 236); ctx.restore(); });
  ctx.restore();
  for (const [u, v, s, r] of [[0.2, 0.25, 1.7, 0.2], [0.84, 0.86, 1.5, -0.3], [0.3, 0.9, 1.3, 0.1]]) toro(ctx, u * W, v * H, s, r);
  return toTexture(c, renderer);
}

// 中央の塔の看板（裏から照らした印刷）。横長。左に滝、下に川、中央に題字、右に判
export function signArt(renderer) {
  const W = 2048, H = 560, [c, ctx] = canvas(W, H), rnd = rng(11);
  ctx.fillStyle = '#132750'; ctx.fillRect(0, 0, W, H);
  // 滝（左）：岩のあいだを、白い水の束が落ちる
  ctx.fillStyle = INK.aiDeep; ctx.fillRect(0, 0, 70, H); ctx.fillRect(372, 0, 46, H * 0.8);
  for (let i = 0; i < 46; i++) {
    const x = 78 + rnd() * 288, w = 3 + rnd() * rnd() * 22, y0 = rnd() * H * 0.5, len = H * (0.25 + rnd() * 0.6);
    ctx.fillStyle = `rgba(226,232,236,${0.25 + rnd() * 0.6})`; ctx.fillRect(x, y0, w, len);
  }
  // 川（下）
  ctx.fillStyle = '#0e1c3c'; ctx.fillRect(0, H * 0.8, W, H * 0.2);
  seigaiha(ctx, 0, H * 0.8, W, H * 0.2, 36, 'rgba(210,222,240,0.3)', 2.5);
  ctx.fillStyle = 'rgba(226,232,236,0.85)'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(110 + i * 34 + rnd() * 20, H * 0.8 + rnd() * 16, 30 + rnd() * 26, 16 + rnd() * 12, 0, 0, 7); ctx.fill(); }
  for (const [x, s, r] of [[560, 1.5, -0.1], [820, 1.2, 0.12], [1190, 1.6, 0.05], [1510, 1.25, -0.15], [1890, 1.5, 0.1]]) toro(ctx, x, H * 0.88 + rnd() * 18, s, r);
  // 題字と判。題字の提灯の紐は、上の罫から下がる
  // 裏から照らすと金が白く飛ぶので、題字だけ濃いめに刷る
  ctx.save(); ctx.filter = 'brightness(0.8) saturate(1.5)'; drawLogo(ctx, W * 0.5, 28 + 243, 1320); ctx.restore();
  seal(ctx, 1856, H * 0.4, 108);
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 6; ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.lineWidth = 2; ctx.strokeRect(28, 28, W - 56, H - 56);
  backlight(ctx, W, H, 6, 0.3);
  return toTexture(c, renderer);
}

// 液晶の左右の化粧板（印刷）：藍の地に金の罫、縦書きの祭りの名、提灯。下はスピーカーの打ち抜き
export function sidePanelArt(renderer) {
  const W = 256, H = 1536, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#14254b'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK.kin; ctx.lineWidth = 7; ctx.strokeRect(22, 22, W - 44, H - 44);
  ctx.lineWidth = 2.5; ctx.strokeRect(38, 38, W - 76, H - 76);
  // 角の切り込み飾り
  ctx.fillStyle = INK.kin; for (const [x, y] of [[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]]) { ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill(); }
  chochin(ctx, W / 2, 190, 2.5);
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(W / 2, 46); ctx.lineTo(W / 2, 112); ctx.stroke();
  drawLettering(ctx, W / 2, 610, 118, [{ ch: '灯' }, { ch: '滝' }, { ch: '祭' }], { style: 'plainKinari', font: F_MINCHO, vertical: true, track: 0.1, sheen: 0 });
  // 流れ落ちる水の筋
  ctx.fillStyle = 'rgba(226,232,236,0.5)'; for (const [x, y, h] of [[70, 880, 120], [92, 930, 60], [176, 860, 150], [156, 960, 50]]) ctx.fillRect(x, y, 7, h);
  // スピーカー：角の丸い窓に、打ち抜きの穴
  ctx.fillStyle = '#060608'; ctx.beginPath(); ctx.roundRect(52, 1080, W - 104, 380, 22); ctx.fill();
  ctx.strokeStyle = INK.kin; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#2b2d33';
  for (let y = 1100, r = 0; y < 1446; y += 13, r++) for (let x = 70 + (r % 2) * 6.5; x < W - 64; x += 13) { ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 7); ctx.fill(); }
  return toTexture(c, renderer);
}

// 押し板の前面：ヘアラインの金属板に、朱で刷った矢印（門へ寄せる向き）。gates = 門の中心（0〜1）
export function trayFrontArt(renderer, gates = [0.29, 0.71], gateW = 0.09) {
  const W = 2048, H = 112, [c, ctx] = canvas(W, H), rnd = rng(19);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#b9bcc2'); g.addColorStop(0.5, '#8c9097'); g.addColorStop(1, '#6f7379');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '20,20,24'},${0.05 + rnd() * 0.12})`; ctx.fillRect(rnd() * W, rnd() * H, 20 + rnd() * 160, 1); }
  // 段差の溝（上下）
  ctx.fillStyle = 'rgba(10,10,12,0.75)'; ctx.fillRect(0, 12, W, 4); ctx.fillRect(0, H - 16, W, 4);
  // 左右それぞれの、2 つの窓のあいだ：両側の窓を指す朱の矢羽根
  ctx.fillStyle = INK.shuDeep;
  const chev = (x, dir, s) => { ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x + dir * 18 * s, 30); ctx.lineTo(x + dir * 40 * s, H / 2); ctx.lineTo(x + dir * 18 * s, H - 30); ctx.lineTo(x, H - 30); ctx.lineTo(x + dir * 22 * s, H / 2); ctx.closePath(); ctx.fill(); };
  for (let i = 0; i + 1 < gates.length; i += 2) for (const dir of [-1, 1]) chev(((gates[i] + gates[i + 1]) / 2) * W + dir * 12, dir, 1);
  // 下の縁の擦れ（テーブルのメダルを押す所）
  ctx.strokeStyle = 'rgba(240,240,244,0.5)'; ctx.lineWidth = 1;
  for (let i = 0; i < 500; i++) { const x = rnd() * W, y = H - 2 - rnd() * rnd() * 34; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 50, y + (rnd() - 0.5) * 4); ctx.stroke(); }
  return toTexture(c, renderer);
}

// 獲得口の上の案内（裏から灯す印刷）：墨の地に、生成りの札と朱の矢印
export function getGuideArt(renderer) {
  const W = 2048, H = 80, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#0b0907'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = INK.kinari; ctx.fillRect(W / 2 - 250, 8, 500, H - 16);
  ctx.font = `400 50px ${F_DISPLAY}`; ctx.fillStyle = INK.sumi;
  ctx.save(); ctx.translate(W / 2, H / 2 + 2); ctx.scale(0.9, 1); ctx.fillText('獲 得 口', 0, 0); ctx.restore();
  ctx.fillStyle = INK.shu;
  const tri = (x, w) => { ctx.beginPath(); ctx.moveTo(x - w, 16); ctx.lineTo(x + w, 16); ctx.lineTo(x, H - 14); ctx.closePath(); ctx.fill(); };
  for (const s of [-1, 1]) { let x = W / 2 + s * 330; for (let k = 0; k < 6; k++) { tri(x, 34 - k * 3); x += s * (104 + k * 22); } }
  ctx.font = `400 30px ${F_DISPLAY}`; ctx.fillStyle = INK.kinari;
  ctx.textAlign = 'left'; ctx.fillText('GET', 44, H / 2 + 2);
  ctx.textAlign = 'right'; ctx.fillText('GET', W - 44, H / 2 + 2);
  return toTexture(c, renderer);
}

// 席の番号の銘板（液晶の上。裏から灯す）
export function seatPlate(renderer, no) {
  const W = 512, H = 96, [c, ctx] = canvas(W, H);
  ctx.fillStyle = INK.shu; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 4; ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.textBaseline = 'middle'; ctx.fillStyle = INK.kinari;
  ctx.textAlign = 'left'; ctx.font = `400 26px ${F_WIDE}`; ctx.lineJoin = 'round'; ctx.strokeStyle = INK.kinari; ctx.lineWidth = 2; ctx.fillText('SEAT', 34, H / 2 + 2); ctx.strokeText('SEAT', 34, H / 2 + 2); // 細い書体なので、縁を足して太らせる
  ctx.textAlign = 'center'; ctx.font = `400 60px ${F_WIDE}`; ctx.lineWidth = 6; ctx.fillText(String(no), W / 2 - 8, H / 2 + 3); ctx.strokeText(String(no), W / 2 - 8, H / 2 + 3);
  ctx.textAlign = 'right'; ctx.font = `400 44px ${F_MINCHO}`; ctx.fillText('番席', W - 34, H / 2 + 2);
  return toTexture(c, renderer);
}

// 側壁の腰の化粧帯（印刷、光らない）：藍の地に金の罫と、小さな題字
export function waistArt(renderer) {
  const W = 2048, H = 64, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#14254b'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK.kin; ctx.fillRect(0, 7, W, 4); ctx.fillRect(0, H - 11, W, 4);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  for (const [u, t, f] of [[0.2, 'LUMINA CASCADE', F_DISPLAY], [0.62, '灯 滝 祭', F_MINCHO]]) { ctx.font = `400 26px ${f}`; ctx.fillStyle = INK.kinari; ctx.fillText(t, u * W, H / 2 + 1); }
  ctx.fillStyle = INK.shu; for (const u of [0.07, 0.41, 0.8, 0.95]) { ctx.save(); ctx.translate(u * W, H / 2); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore(); }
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
export function glowPanel(renderer, colorA, colorB) {
  const W = 1024, H = 128, [c, ctx] = canvas(W, H);
  const gr = ctx.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, colorA); gr.addColorStop(1, colorB);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  return toTexture(c, renderer);
}

// 「CHECKER」の太い筆の字。(cx, cy) を中心に、幅 w で描く
function checkerWord(ctx, cx, cy, w, color, stretch = 1.2) {
  const k = w / CHECKER_W, p = new Path2D(CHECKER_PATH);
  ctx.save(); ctx.translate(cx - w / 2, cy - 50 * k * stretch); ctx.scale(k, k * stretch);
  ctx.fillStyle = ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.fill(p); ctx.stroke(p);
  ctx.restore();
}

// チェッカーの窓：裏から灯した行灯。黒い木枠の和紙に、朱の帯と白抜きの字、落とす向きの矢印を刷る
export function checkerArt(renderer) {
  const [c, ctx] = canvas(600, 380); ctx.scale(2, 2);
  const g = ctx.createRadialGradient(150, 95, 0, 150, 95, 180);
  g.addColorStop(0, '#ffe9b4'); g.addColorStop(1, '#dc9238');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 300, 190);
  const red = '#b8240e';
  ctx.fillStyle = red; ctx.fillRect(0, 34, 300, 80);
  ctx.fillStyle = '#fff0cc'; for (const y of [39, 107]) ctx.fillRect(0, y, 300, 2.5);
  checkerWord(ctx, 150, 74, 256, '#fff6dc', 1.28);
  ctx.fillStyle = red;
  for (const x of [90, 150, 210]) { ctx.beginPath(); ctx.moveTo(x - 23, 126); ctx.lineTo(x + 23, 126); ctx.lineTo(x, 166); ctx.fill(); } // 山形だと、上から見たときに顔に見える
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 20; ctx.strokeRect(0, 0, 300, 190);
  return toTexture(c, renderer);
}

// 題字だけの印刷（地は透明）
export function logoTexture(renderer) {
  const [c, ctx] = canvas(1086, 400);
  ctx.filter = 'brightness(0.78) saturate(1.45)'; drawLogo(ctx, 543, 200, 1086); // そのままだと、縁が光って金が白く飛ぶ
  return toTexture(c, renderer);
}

// 小さな銘板や注意書きなどの印刷。border を渡すと、枠つきの札になる
export function labelTexture(renderer, text, { w = 512, h = 96, color = '#e8e8e8', bg = null, border = null, font = F_PLAIN, size = 0.5, weight = 700, sx = 1 } = {}) {
  const [c, ctx] = canvas(w, h);
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = h * 0.07; ctx.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16); }
  ctx.font = `${weight} ${h * size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.translate(w / 2, h * 0.53); ctx.scale(sx, 1); ctx.fillText(text, 0, 0);
  return toTexture(c, renderer);
}

// 店内の、ほかの台の画面や看板（映り込み用のぼんやりした光）。電球色と、冷たい白と、少しの朱
export function roomScreen(renderer, seed) {
  const W = 256, H = 256, [c, ctx] = canvas(W, H), rnd = rng(seed);
  const hues = [34, 205, 28, 12, 44, 190];
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const h = hues[(seed + i) % hues.length] + rnd() * 14;
    const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 120;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `hsla(${h},80%,60%,0.85)`); gr.addColorStop(1, `hsla(${h},80%,40%,0)`);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `hsla(${hues[i % hues.length] + rnd() * 20},85%,70%,0.9)`; ctx.fillRect(rnd() * W, rnd() * H, 4 + rnd() * 14, 3 + rnd() * 5); }
  return toTexture(c, renderer);
}

// 注意書きのシール（黄色地。ここは祭りの絵柄にせず、どの台にもある素っ気ない作りにする）
export function cautionSticker(renderer) {
  const W = 512, H = 160, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#f2c81e'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#141414'; ctx.lineWidth = 6; ctx.strokeRect(7, 7, W - 14, H - 14);
  ctx.fillStyle = '#141414'; ctx.beginPath(); ctx.moveTo(62, 34); ctx.lineTo(108, 118); ctx.lineTo(16, 118); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c81e'; ctx.font = `900 62px ${F_PLAIN}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 62, 88);
  ctx.fillStyle = '#141414'; ctx.textAlign = 'left';
  ctx.font = `900 44px ${F_PLAIN}`; ctx.fillText('注 意', 132, 52);
  ctx.font = `700 27px ${F_PLAIN}`; ctx.fillText('台を叩いたり揺らしたり', 132, 96);
  ctx.fillText('しないでください', 132, 130);
  return toTexture(c, renderer);
}

// ガラスの下の黒い帯に貼る、横長の注意ラベル（白地に黄色の帯）
export function noticeLabel(renderer) {
  const W = 1024, H = 150, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#f4f2ea'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f2c81e'; ctx.fillRect(0, 0, W, 44);
  ctx.strokeStyle = '#141414'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, W - 4, H - 4);
  ctx.fillStyle = '#141414'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.font = `900 32px ${F_PLAIN}`; ctx.fillText('⚠ 注 意', W / 2, 24);
  ctx.textAlign = 'left'; ctx.font = `700 23px ${F_PLAIN}`;
  ctx.fillText('ガラスにもたれたり、台を揺らしたりしないでください。', 22, 76);
  ctx.fillText('メダルが詰まったときは、係員をお呼びください。', 22, 116);
  return toTexture(c, renderer);
}

// ---- 宝船まわりの印刷 ----

// 宝船の帆：生成りの乳白の板に、朱の「宝」。裏から灯す。布の縫い目と、上下の藍の帯
export function shipSailArt(renderer) {
  const W = 512, H = 288, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#f1e6cb'; ctx.fillRect(0, 0, W, H);
  // 帆布の縫い目（縦に 5 枚はぎ）
  ctx.fillStyle = 'rgba(120,96,58,0.28)'; for (let i = 1; i < 5; i++) ctx.fillRect((W * i) / 5 - 1.5, 0, 3, H);
  ctx.fillStyle = INK.ai; ctx.fillRect(0, 0, W, 26); ctx.fillRect(0, H - 20, W, 20);
  ctx.fillStyle = INK.kin; ctx.fillRect(0, 26, W, 5); ctx.fillRect(0, H - 25, W, 5);
  // 朱の丸に、生成りの「宝」
  ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(W / 2, H / 2 + 4, 104, 0, 7); ctx.fill();
  ctx.strokeStyle = INK.shuDeep; ctx.lineWidth = 5; ctx.stroke();
  drawLettering(ctx, W / 2, H / 2 + 8, 150, [{ ch: '宝' }], { style: 'plainKinari', font: F_MINCHO, sheen: 0 });
  backlight(ctx, W, H, 2, 0.3);
  return toTexture(c, renderer);
}

// 宝船の胴の塗り分け：上は朱、喫水から下は墨。境に金の線、その上に金の青海波をひと並び
export function shipHullArt(renderer) {
  const W = 1024, H = 384, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#b3220f'; ctx.fillRect(0, 0, W, H);
  seigaiha(ctx, 0, H * 0.5, W, H * 0.22, 26, 'rgba(232,186,84,0.95)', 3);
  ctx.fillStyle = '#0d0b0a'; ctx.fillRect(0, H * 0.7, W, H * 0.3);
  ctx.fillStyle = INK.kin; ctx.fillRect(0, H * 0.7 - 5, W, 9);
  return toTexture(c, renderer);
}

// 荷舟の板：横に 3 枚はぎの白木（塗装した樹脂の成形品らしく、木目は浅い）
export function shipWoodArt(renderer) {
  const W = 512, H = 256, [c, ctx] = canvas(W, H), rnd = rng(71);
  for (let p = 0; p < 3; p++) {
    const y0 = (H * p) / 3, v = [0, -12, 7][p];
    ctx.fillStyle = `rgb(${196 + v},${150 + v},${92 + v * 0.7})`; ctx.fillRect(0, y0, W, H / 3 + 1);
    // 木目：ゆるく波打つ細い筋
    for (let i = 0; i < 22; i++) {
      const y = y0 + 4 + rnd() * (H / 3 - 8), a = 0.06 + rnd() * 0.13, ph = rnd() * 6, amp = 1 + rnd() * 3;
      ctx.strokeStyle = rnd() < 0.75 ? `rgba(110,66,24,${a})` : `rgba(255,232,190,${a})`; ctx.lineWidth = 0.8 + rnd() * 1.6;
      ctx.beginPath(); for (let x = 0; x <= W; x += 16) { const yy = y + Math.sin(x * 0.011 + ph) * amp; if (x) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); } ctx.stroke();
    }
    // はぎ目の細い溝
    if (p) { ctx.fillStyle = 'rgba(58,30,10,0.7)'; ctx.fillRect(0, y0 - 1, W, 2.2); ctx.fillStyle = 'rgba(255,236,200,0.3)'; ctx.fillRect(0, y0 + 1.2, W, 1.2); }
  }
  const t = toTexture(c, renderer);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 荷舟の番号札（真鍮の板に、墨の漢数字）
export function shipNumberPlate(renderer, n) {
  const W = 128, H = 96, [c, ctx] = canvas(W, H), rnd = rng(40 + n);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f0d488'); g.addColorStop(1, '#cfa650');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,244,210' : '60,40,10'},${0.05 + rnd() * 0.1})`; ctx.fillRect(rnd() * W, rnd() * H, 10 + rnd() * 50, 1); }
  ctx.strokeStyle = '#3a2808'; ctx.lineWidth = 3; ctx.strokeRect(6, 6, W - 12, H - 12);
  ctx.fillStyle = '#17130f'; ctx.font = `400 66px ${F_DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(['一', '二', '三'][n] || '一', W / 2, H / 2 + 3);
  return toTexture(c, renderer);
}

// 投入の受け皿の下の棚板に貼る、入れ方の説明（生成りの地に墨と朱。絵は、受け皿に立てたメダルと、左右の矢印）
export function laneGuideArt(renderer) {
  const W = 768, H = 528, [c, ctx] = canvas(W, H);
  ctx.fillStyle = INK.kinari; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 6; ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.fillStyle = INK.shu; ctx.fillRect(12, 12, W - 24, 84);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillStyle = INK.kinari; ctx.font = `400 52px ${F_DISPLAY}`; ctx.fillText('メダルの入れ方', W / 2, 57);
  const rows = [['一', 'メダルを立てて、受け皿に並べる'], ['二', '受け皿ごと左右に振って、狙う'], ['三', '指で奥へ、一枚ずつ押し込む']]; // 書体には使う字しか入っていない（足すときは tools/fonts.py）
  rows.forEach(([n, t], i) => {
    const y = 160 + i * 84;
    ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(74, y, 30, 0, 7); ctx.fill();
    ctx.fillStyle = INK.kinari; ctx.font = `400 38px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.fillText(n, 74, y + 2);
    ctx.fillStyle = INK.sumi; ctx.font = `400 36px ${F_MINCHO}`; ctx.textAlign = 'left'; ctx.fillText(t, 128, y + 2);
  });
  // 絵：受け皿（半円）に立てて並べたメダルと、左右へ振る矢印
  const gx = W / 2, gy = 452;
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(gx - 150, gy - 20); ctx.lineTo(gx + 150, gy - 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(gx - 150, gy - 20); ctx.quadraticCurveTo(gx, gy + 62, gx + 150, gy - 20); ctx.stroke();
  ctx.fillStyle = INK.ai; for (let i = 0; i < 6; i++) ctx.fillRect(gx - 62 + i * 22, gy - 62, 13, 62);
  ctx.fillStyle = INK.shu;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(gx + s * 300, gy - 22); ctx.lineTo(gx + s * 236, gy - 54); ctx.lineTo(gx + s * 236, gy + 10); ctx.closePath(); ctx.fill(); ctx.fillRect(gx + s * 236 - (s > 0 ? 50 : 0), gy - 32, 50, 20); }
  return toTexture(c, renderer);
}

// 射出口の矢印の札（行灯のように、裏から灯る）。生成りの地に、朱の太い矢印（墨の版ずれの影つき）。矢の向きは、台の中央（dir = +1 で右向き、-1 で左向き）。
// 尾の側に、藍の小さな札で「メダル」
export function ejectSignArt(renderer, dir = 1) {
  const W = 512, H = 256, [c, ctx] = canvas(W, H);
  ctx.fillStyle = INK.kinari; ctx.fillRect(0, 0, W, H);
  // 紙のむら（ごく薄く）
  const rnd = rng(31);
  for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(120,96,60,${0.02 + rnd() * 0.03})`; ctx.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 26, 1 + rnd() * 2); }
  // 二重の枠：外は墨の太い線、内は朱の細い線
  ctx.strokeStyle = INK.sumi; ctx.lineWidth = 10; ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.strokeStyle = INK.shu; ctx.lineWidth = 3; ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.save();
  if (dir < 0) { ctx.translate(W, 0); ctx.scale(-1, 1); } // 以下は右向きで描く
  // 矢印：尾に切れこみ（矢羽根）、先は大きな三角
  const arrow = () => {
    const y = H / 2, x0 = 150, x1 = 318, x2 = 468, h = 40, hh = 88;
    ctx.beginPath();
    ctx.moveTo(x0, y - h); ctx.lineTo(x1, y - h); ctx.lineTo(x1, y - hh); ctx.lineTo(x2, y); ctx.lineTo(x1, y + hh); ctx.lineTo(x1, y + h); ctx.lineTo(x0, y + h); ctx.lineTo(x0 + 34, y);
    ctx.closePath();
  };
  ctx.save(); ctx.translate(7, 8); arrow(); ctx.fillStyle = INK.sumi; ctx.fill(); ctx.restore();
  arrow(); ctx.fillStyle = INK.shu; ctx.fill();
  ctx.lineJoin = 'miter'; ctx.strokeStyle = INK.shuDeep; ctx.lineWidth = 3; ctx.stroke();
  // 矢の中の細い生成りの筋（彫りの線）
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(210, H / 2); ctx.lineTo(400, H / 2); ctx.stroke();
  ctx.restore();
  // 尾の側の藍の札（字は反転させない）
  const bx = dir > 0 ? 44 : W - 44 - 86;
  ctx.fillStyle = INK.ai; ctx.fillRect(bx, 48, 86, H - 96);
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 2; ctx.strokeRect(bx + 6, 54, 74, H - 108);
  ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `400 42px ${F_DISPLAY}`;
  ['メ', 'ダ', 'ル'].forEach((ch, i) => ctx.fillText(ch, bx + 43, 84 + i * 45));
  return toTexture(c, renderer);
}
