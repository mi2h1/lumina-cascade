// メダルの射出口の見た目（左右の壁に 1 つずつ）。進行（どちらから、いつ出すか）は ejectors.js が物理の時間で決め、ここは形と灯りだけ。寸法は layout.js の L.EJECT。
// 作り：壁（腰の見切りの上）に留めた当て板から、メッキの箱が台の中へ 2.7cm 出る。屋根は中央へ向けて下がる。
//   内側の面 … 横長の口（真鍮の縁金具）。口の下に、乳白の樹脂の受け板が舌のように出ていて、払い出しのあいだ、口の奥の明かりで光る
//   手前の面 … 矢印の札（行灯のように裏から灯る印刷の板。真鍮の枠）。矢は台の中央を指す。払い出しのあいだ灯り、1 枚出るたびに、その側だけ小さくまたたく
import * as THREE from 'three';
import { L } from './layout.js';
import * as TX from './textures.js';

const E = L.EJECT;
export const EJECT_SIGN = { W: 4.1, H: 2.0, X: 15.75, Y: 10.05, Z: E.BOX_Z[1] + 0.16 }; // 札の幅・高さと、中心（x は反転前）。箱の手前の面のすぐ前に、まっすぐ立つ

// 筐体に 2 つの射出口を付ける。返すもの：[{ side, flash, set(k) }]（k = 灯りの強さ。0 = ふだん、1 = 払い出し中。1 枚ごとのまたたきは、その上に足す）
export function buildEjectors(root, S, { lite, screw, renderer }) {
  const { chrome, anodized, dark } = S;
  const plated = (S.ejectPlated ||= new THREE.MeshStandardMaterial({ color: 0xd9dce0, metalness: 1, roughness: 0.3 })); // 梨地のメッキ（箱）
  const brass = (S.ejectBrass ||= new THREE.MeshStandardMaterial({ color: 0xc8a24e, metalness: 1, roughness: 0.26 })); // 真鍮（縁金具、枠）
  const steel = (S.ejectSteel ||= S.steel(0.45, 0.45)); // ヘアライン（箱の胴）
  const art = (S.ejectArt ||= [1, -1].map((d) => TX.ejectSignArt(renderer, d))); // [右向き（左の箱）, 左向き（右の箱）]
  const [y0, y1] = E.BOX_Y, [z0, z1] = E.BOX_Z, zc = (z0 + z1) / 2, W = L.WALL_X;
  return [-1, 1].map((side, k) => {
    const g = new THREE.Group(); root.add(g);
    const mk = (geo, mat, x, y, z, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(side * x, y, z); m.castShadow = cast && !lite; m.receiveShadow = !lite; g.add(m); return m; };
    const box = (w, h, d, mat, x, y, z, cast) => mk(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
    // 壁の当て板（黒アルマイト）。腰の見切りの上に載り、ガラスの内側に沿って立つ
    box(0.12, E.ROOF_Y - y0 + 0.6, z1 - z0 + 0.7, anodized, W - 0.06, (E.ROOF_Y + y0) / 2, zc);
    // 箱：横から見て五角形（屋根が中央へ下がる）。前後に押し出す。角は小さく面を取る。ヘアラインのステンレス
    const bev = lite ? 0 : 0.05, slope = (E.ROOF_Y - y1) / (W - E.X);
    {
      const sh = new THREE.Shape();
      sh.moveTo(side * (W - 0.1), y0 + bev); sh.lineTo(side * (E.X + bev), y0 + bev); sh.lineTo(side * (E.X + bev), y1 - bev); sh.lineTo(side * (W - 0.1), E.ROOF_Y - bev); sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0 - 2 * bev, bevelEnabled: !lite, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 }); geo.translate(0, 0, z0 + bev);
      const m = new THREE.Mesh(geo, lite ? plated : steel); m.castShadow = !lite; m.receiveShadow = !lite; g.add(m);
    }
    // 屋根：点検のふた（一段高いメッキの板を、ネジ 2 本で留める）。屋根の内側の縁に、真鍮の細い見切り
    const roofAt = (x) => y1 + (x - E.X) * slope, tilt = side * Math.atan(slope);
    if (!lite) { const lid = box(1.7, 0.05, z1 - z0 - 1.0, plated, E.X + 1.45, roofAt(E.X + 1.45) + 0.03, zc); lid.rotation.z = tilt; }
    box(0.16, 0.16, z1 - z0 + 0.1, brass, E.X + 0.02, y1 + 0.02, zc);
    // 内側の面：黒アルマイトの口金の板。そこに横長の口があき、真鍮の縁金具（上下左右の 4 本）が付く
    const mw = E.MOUTH_W, mh = E.MOUTH_H, xf = E.X - 0.02, face = side < 0 ? Math.PI / 2 : -Math.PI / 2; // 内側の面は、台の中央を向く
    box(0.06, y1 - y0 - 0.5, z1 - z0 - 0.3, anodized, E.X - 0.02, (y0 + y1) / 2 - 0.02, zc);
    { const m = mk(new THREE.PlaneGeometry(mw, mh), dark, xf - 0.04, E.Y, E.Z); m.rotation.y = face; }
    for (const dy of [-1, 1]) box(0.16, 0.13, mw + 0.42, brass, xf - 0.02, E.Y + dy * (mh / 2 + 0.065), E.Z);
    for (const dz of [-1, 1]) box(0.16, mh, 0.13, brass, xf - 0.02, E.Y, E.Z + dz * (mw / 2 + 0.145));
    if (screw) for (const dz of [-1, 1]) screw(side * (E.X - 0.05), y1 - 0.55, zc + dz * ((z1 - z0) / 2 - 0.5), -side, 0, 0);
    // 口の下の受け板（舌）の両脇を、真鍮の小さな耳で受ける
    for (const dz of [-1, 1]) box(0.62, 0.2, 0.1, brass, E.X - 0.3, E.Y - mh / 2 - 0.12, E.Z + dz * (mw / 2 + 0.05)).rotation.z = side * 0.16;
    // 手前の面の下：黒アルマイトの化粧板
    box(W - E.X - 0.4, 0.46, 0.06, anodized, (E.X + W) / 2 - 0.02, y0 + 0.34, z1 + 0.03);
    // 光るもの：口の奥の明かり、口の下の乳白の受け板（舌）、矢印の札
    const glow = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const tongue = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const sign = lite ? (S['ejectSignLite' + k] ||= new THREE.MeshStandardMaterial({ map: art[k], emissive: 0xffffff, emissiveMap: art[k], emissiveIntensity: 0.12, roughness: 0.5, color: 0x9a968c }))
      : new THREE.MeshStandardMaterial({ color: 0x9a968c, map: art[k], emissive: 0xffffff, emissiveMap: art[k], emissiveIntensity: 0.06, roughness: 0.42 });
    if (!lite) {
      const m = mk(new THREE.PlaneGeometry(mw - 0.1, mh - 0.1), glow, xf - 0.008, E.Y, E.Z); m.rotation.y = face; m.userData.noMerge = true; m.receiveShadow = false;
      const t = box(0.62, 0.1, mw, tongue, E.X - 0.3, E.Y - mh / 2 - 0.1, E.Z); t.rotation.z = side * 0.16; t.userData.noMerge = true; t.receiveShadow = false;
    } else { const t = box(0.62, 0.07, mw, brass, E.X - 0.3, E.Y - mh / 2 - 0.1, E.Z); t.rotation.z = side * 0.16; }
    // 矢印の札：真鍮の枠に入れて、箱の手前の面のすぐ前に立てる。裏は黒い箱（明かりが入っている）
    const G = EJECT_SIGN;
    box(G.W + 0.24, G.H + 0.24, 0.14, brass, G.X, G.Y, G.Z - 0.02, true);
    box(G.W + 0.02, G.H + 0.02, 0.3, anodized, G.X, G.Y, G.Z - 0.2);
    { const m = mk(new THREE.PlaneGeometry(G.W, G.H), sign, G.X, G.Y, G.Z + 0.056); m.userData.noMerge = true; }
    if (screw) {
      for (const dx of [-1, 1]) screw(side * (G.X + dx * (G.W / 2 + 0.01)), G.Y + G.H / 2 + 0.01, G.Z + 0.05, 0, 0, 1);
      for (const dz of [-1, 1]) screw(side * (E.X + 1.45), roofAt(E.X + 1.45) + 0.055, zc + dz * ((z1 - z0) / 2 - 0.95), -side * Math.sin(Math.atan(slope)), Math.cos(Math.atan(slope)), 0); // ふたを留めるネジ
    }
    const st = {
      side, flash: 0,
      // k = 払い出し中の灯り（0〜1）、dim = 暗転（0〜1）。flash は、1 枚出た瞬間に 1 にして、外で減らす
      set(pay, dim = 0) {
        const f = st.flash, a = (pay * 0.85 + f * 0.9) * (1 - 0.9 * dim);
        glow.color.setRGB(0.05 + a * 3.2, 0.03 + a * 1.9, 0.01 + a * 0.5);
        tongue.color.setRGB(0.07 + a * 2.2, 0.06 + a * 1.5, 0.045 + a * 0.55);
        if (!lite) sign.emissiveIntensity = (0.06 + pay * 0.95 + f * 0.75) * (1 - 0.9 * dim);
      },
    };
    st.set(0);
    return st;
  });
}
