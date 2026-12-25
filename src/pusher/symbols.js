// スロットの図柄：滝の里の夜祭り「灯滝祭」の絵柄を、版画のような平たい塗りと太い墨の線で canvas に描く（絵文字や出来合いのアイコンは使わない）。
// 色は 墨・生成り・朱・藍・金 に絞る。1 枚 = T×T ピクセル。リールの帯（3 本ぶん）を 1 枚のテクスチャにまとめる。
import * as THREE from 'three';
import { STRIPS, SYMBOLS } from './odds.js';
import { INK, F_DISPLAY, F_FUDE, rng } from './lettering.js';

export const TILE = 256;
const LINE = 9; // 墨の線の太さ
const LEAF = '#4f7d3a', LEAF_DEEP = '#345a29'; // 葉の緑（チェリーだけに使う）

// 墨の外形 → 色の面 → 墨の細部、の順に描く。色の面は少しだけ右上へずらす（版ずれ）
function inked(ctx, shape, fill, { lw = LINE, shift = 1.5, shadow = true } = {}) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (shadow) { ctx.save(); ctx.translate(5, 7); shape(); ctx.fillStyle = 'rgba(23,19,15,0.22)'; ctx.fill(); ctx.restore(); }
  shape(); ctx.lineWidth = lw * 2; ctx.strokeStyle = INK.sumi; ctx.stroke(); ctx.fillStyle = INK.sumi; ctx.fill();
  ctx.save(); ctx.translate(shift, -shift); shape(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
// 形の中だけに描く
function inside(ctx, shape, draw) { ctx.save(); shape(); ctx.clip(); draw(); ctx.restore(); }
// はっきりした境のテカリ（三日月形）
function crescent(ctx, cx, cy, r, a0, a1, w, color = '#fff6dc') {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke(); ctx.restore();
}

const draw = {
  // 大あたり：朱の「7」。金の縁を一重まわした、看板の描き数字
  seven(ctx) {
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(-74, -90); ctx.lineTo(78, -90); ctx.lineTo(78, -50);
      ctx.bezierCurveTo(34, -8, 12, 40, 8, 94); ctx.lineTo(-52, 94);
      ctx.bezierCurveTo(-46, 36, -18, -8, 14, -40); ctx.lineTo(-32, -40); ctx.lineTo(-38, -16); ctx.lineTo(-74, -16);
      ctx.closePath();
    };
    ctx.rotate(-0.045);
    ctx.lineJoin = 'round';
    ctx.save(); ctx.translate(7, 9); shape(); ctx.lineWidth = 30; ctx.strokeStyle = 'rgba(23,19,15,0.25)'; ctx.stroke(); ctx.restore();
    shape(); ctx.lineWidth = 30; ctx.strokeStyle = INK.sumi; ctx.stroke();
    shape(); ctx.lineWidth = 19; ctx.strokeStyle = INK.kin; ctx.stroke();
    shape(); ctx.lineWidth = 7; ctx.strokeStyle = INK.sumi; ctx.stroke();
    shape(); ctx.fillStyle = INK.shu; ctx.fill();
    inside(ctx, shape, () => {
      // 上の横棒は明るく、足もとは濃く
      ctx.fillStyle = INK.shuLight; ctx.beginPath(); ctx.moveTo(-90, -100); ctx.lineTo(90, -100); ctx.lineTo(90, -70); ctx.quadraticCurveTo(0, -60, -90, -66); ctx.closePath(); ctx.fill();
      ctx.fillStyle = INK.shuDeep; ctx.beginPath(); ctx.moveTo(-70, 100); ctx.lineTo(40, 100); ctx.lineTo(30, 52); ctx.quadraticCurveTo(-10, 66, -60, 50); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.ellipse(-40, -78, 22, 4.5, -0.03, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-8, -79, 5, 4, 0, 0, 7); ctx.fill();
    });
  },

  // 提灯：朱の胴に墨の「灯」。黒い口輪と、下がり
  lantern(ctx) {
    const body = () => { ctx.beginPath(); ctx.ellipse(0, 2, 66, 70, 0, 0, 7); };
    // つる
    ctx.strokeStyle = INK.sumi; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -84, 24, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    // 下がり（房）
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 7, 84); ctx.lineTo(i * 10, 112); ctx.lineWidth = 5; ctx.strokeStyle = i ? INK.sumi : INK.shu; ctx.stroke(); }
    inked(ctx, body, INK.shu);
    inside(ctx, body, () => {
      // ひごの筋
      ctx.strokeStyle = INK.shuDeep; ctx.lineWidth = 3;
      for (let k = -4; k <= 4; k++) { const y = 2 + k * 15; ctx.beginPath(); ctx.ellipse(0, y - 34, 90, 40, 0, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke(); }
      ctx.fillStyle = INK.shuLight; ctx.beginPath(); ctx.ellipse(-40, -8, 12, 46, 0.12, 0, 7); ctx.fill();
      ctx.fillStyle = INK.shuDeep; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.ellipse(62, 10, 18, 64, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    });
    // 口輪
    for (const y of [-76, 64]) {
      const cap = () => { ctx.beginPath(); ctx.roundRect(-36, y, 72, 16, 5); };
      cap(); ctx.fillStyle = INK.sumi; ctx.fill();
      ctx.fillStyle = INK.kin; ctx.fillRect(-30, y + 5, 60, 3);
    }
    ctx.font = `400 90px ${F_FUDE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.fillStyle = ctx.strokeStyle = INK.sumi; ctx.fillText('灯', 2, 6); ctx.strokeText('灯', 2, 6);
  },

  // 玉（オーブ）：台を転がるのと同じ、少し透ける赤い玉。光は左上から入り、反対の右下に抜けて明るくたまる
  orb(ctx) {
    const body = () => { ctx.beginPath(); ctx.arc(0, 0, 84, 0, 7); };
    const blob = (x, y, rx, ry, a, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, a, 0, 7); ctx.fill(); };
    inked(ctx, body, INK.shuDeep);
    inside(ctx, body, () => {
      blob(3, 5, 74, 74, 0, '#c93a22');
      blob(10, 20, 58, 50, 0.5, '#e2583a');
      blob(20, 36, 32, 20, 0.55, '#f08a62');
      ctx.globalAlpha = 0.55; blob(-20, -36, 54, 34, -0.6, '#c93a22'); ctx.globalAlpha = 1;
    });
    // 左上の映り込みと、右下の縁の照り返し
    blob(-32, -42, 20, 11, -0.7, '#fffdf4'); blob(-54, -12, 5, 5, 0, '#fffdf4');
    ctx.strokeStyle = 'rgba(255,253,244,0.8)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 70, Math.PI * 0.12, Math.PI * 0.4); ctx.stroke();
  },

  // 鈴：金の丸い鈴に、紅白のひも
  bell(ctx) {
    const body = () => { ctx.beginPath(); ctx.arc(0, 26, 66, 0, 7); };
    // ひも（紅白のねじり）
    const rope = () => { ctx.beginPath(); ctx.roundRect(-13, -122, 26, 86, 6); };
    inked(ctx, rope, INK.paper, { lw: 6, shadow: false });
    inside(ctx, rope, () => { ctx.strokeStyle = INK.shu; ctx.lineWidth = 9; for (let y = -140; y < -20; y += 20) { ctx.beginPath(); ctx.moveTo(-20, y + 16); ctx.lineTo(20, y); ctx.stroke(); } });
    const top = () => { ctx.beginPath(); ctx.roundRect(-18, -50, 36, 20, 6); };
    inked(ctx, top, INK.kinDeep, { lw: 6, shadow: false });
    inked(ctx, body, INK.kin);
    inside(ctx, body, () => {
      ctx.fillStyle = INK.kinDeep; ctx.beginPath(); ctx.arc(16, 44, 66, 0, 7); ctx.arc(-6, 18, 68, 0, 7, true); ctx.fill('evenodd');
    });
    // 胴の帯と、口の切れ込み
    ctx.strokeStyle = INK.sumi; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(0, 6, 80, 30, 0, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 18, 80, 30, 0, Math.PI * 0.21, Math.PI * 0.79); ctx.stroke();
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, 62); ctx.lineTo(0, 90); ctx.stroke();
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(0, 60, 9, 0, 7); ctx.fill();
    crescent(ctx, 0, 26, 50, Math.PI * 1.1, Math.PI * 1.42, 11, INK.kinLight);
  },

  // うちわ：生成りの面に朱の「祭」、裾に藍の波
  fan(ctx) {
    ctx.rotate(0.1);
    const face = () => { ctx.beginPath(); ctx.ellipse(0, -22, 80, 72, 0, 0, 7); };
    const handle = () => { ctx.beginPath(); ctx.roundRect(-9, 40, 18, 82, 5); };
    inked(ctx, handle, '#c9a24a', { lw: 6 });
    ctx.fillStyle = INK.sumi; ctx.fillRect(-9, 86, 18, 4);
    inked(ctx, face, '#fbf5e6');
    inside(ctx, face, () => {
      // 裾の波（青海波を 2 段）
      ctx.fillStyle = INK.ai; ctx.fillRect(-90, 14, 180, 60);
      ctx.strokeStyle = '#fbf5e6'; ctx.lineWidth = 3;
      for (let row = 0; row < 3; row++) for (let i = -4; i <= 4; i++) {
        const cx = i * 30 + (row % 2 ? 15 : 0), cy = 34 + row * 14;
        for (const r of [14, 8]) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, 0); ctx.stroke(); }
      }
      // 骨
      ctx.strokeStyle = 'rgba(23,19,15,0.22)'; ctx.lineWidth = 1.6;
      for (let i = -7; i <= 7; i++) { ctx.beginPath(); ctx.moveTo(0, 50); ctx.lineTo(i * 26, -110); ctx.stroke(); }
    });
    ctx.font = `400 78px ${F_DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = '#fbf5e6'; ctx.strokeText('祭', 0, -36);
    ctx.fillStyle = INK.shu; ctx.fillText('祭', 0, -36);
  },

  // チェリー：軸でつながった 2 つの実と、葉が 1 枚
  cherry(ctx) {
    const stems = () => { ctx.beginPath(); ctx.moveTo(-42, 30); ctx.quadraticCurveTo(-26, -50, 34, -92); ctx.moveTo(46, 42); ctx.quadraticCurveTo(50, -30, 34, -92); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    stems(); ctx.lineWidth = 18; ctx.strokeStyle = INK.sumi; ctx.stroke();
    stems(); ctx.lineWidth = 6; ctx.strokeStyle = LEAF; ctx.stroke();
    const leaf = () => { ctx.beginPath(); ctx.moveTo(32, -90); ctx.quadraticCurveTo(-20, -124, -72, -84); ctx.quadraticCurveTo(-18, -54, 32, -90); ctx.closePath(); };
    inked(ctx, leaf, LEAF, { lw: 7 });
    inside(ctx, leaf, () => { ctx.fillStyle = LEAF_DEEP; ctx.beginPath(); ctx.moveTo(40, -90); ctx.quadraticCurveTo(-20, -90, -80, -84); ctx.lineTo(-60, -40); ctx.lineTo(40, -50); ctx.closePath(); ctx.fill(); });
    for (const [x, y] of [[-46, 48], [50, 60]]) {
      const fruit = () => { ctx.beginPath(); ctx.arc(x, y, 44, 0, 7); };
      inked(ctx, fruit, INK.shu);
      inside(ctx, fruit, () => { ctx.fillStyle = INK.shuDeep; ctx.beginPath(); ctx.arc(x, y, 47, 0, 7); ctx.arc(x - 8, y - 9, 42, 0, 7, true); ctx.fill('evenodd'); });
      crescent(ctx, x, y, 30, Math.PI * 1.08, Math.PI * 1.42, 7);
      ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.ellipse(x + 2, y - 40, 9, 4, 0, 0, 7); ctx.fill(); // 軸の付け根のくぼみ
    }
  },
};

// リールの紙（生成りの和紙）。繊維のちりを散らす
function paper(ctx, T) {
  ctx.fillStyle = INK.paper; ctx.fillRect(0, 0, T, T);
  const g = ctx.createLinearGradient(0, 0, T, 0);
  g.addColorStop(0, 'rgba(120,96,60,0.22)'); g.addColorStop(0.1, 'rgba(120,96,60,0)'); g.addColorStop(0.9, 'rgba(120,96,60,0)'); g.addColorStop(1, 'rgba(120,96,60,0.24)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, T, T);
  const rnd = rng(77);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * T, y = rnd() * T, l = 2 + rnd() * 7, a = rnd() * 3.14;
    ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '150,120,80' : '255,252,240'},${0.1 + rnd() * 0.22})`; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
}

// 図柄 1 枚を canvas に描いて返す（配当の札などの小さな絵にも使う）
export function symbolCanvas(name, T = TILE, withPaper = true) {
  const c = document.createElement('canvas'); c.width = c.height = T;
  const ctx = c.getContext('2d');
  if (withPaper) paper(ctx, T);
  ctx.translate(T / 2, T / 2); ctx.scale((T / 256) * 0.9, (T / 256) * 0.9);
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
