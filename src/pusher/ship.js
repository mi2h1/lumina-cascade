// 宝船の船団の見た目。3 つに分かれている：
//   1. 部品（場所に依らない）：buildTreasureShip（宝船）、buildCargoBoat（荷舟・底板・積んだメダル・灯り）。原点は船の中心・荷舟の底の高さ、へさきが -x。
//   2. FleetView：部品を走路に沿って動かす。走路は layout.js の shipRoute()（道のり → 位置と向き）を外から渡す。場所が変わっても、ここと部品は直さない。
//   3. buildShipRing：いまの走路（塔をひとまわりする 2 本の丸棒のレールと、それを受ける腕）。走路を変えるときは、ここを作り替える。
// 進行（どこにいて、いつ止まり、何枚落とすか）は fleet.js が物理の時間で決め、ここは届いた位置と知らせ（{ type: 'ship', phase }）に合わせて動かすだけ。
// 役物の作り：宝船は朱と黒の塗りに金メッキの飾り、荷舟は木目の板に黒い金物と真鍮の札。どちらも 4 つの車輪でレールに載る。
// 荷舟の底は観音開きの 2 枚の板（蝶番は舟の長い辺）で、開くと下へ垂れ、メダルはそのあいだを落ちる。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { L, shipRoute } from './layout.js';
import { buildCoinGeometry } from './coins.js';
import { mergeStatic } from './merge.js';
import { rng } from './lettering.js';
import * as TX from './textures.js';

const WHEEL_R = 0.17;
const [ZB, ZF] = L.SHIP_GAUGE; // 車輪の位置（船の中心線から）
const WHEEL_Y = -0.09; // 車輪の中心の高さ（荷舟の底から）。レールの丸棒は、その下 WHEEL_R + 丸棒の半径の所を通す
const HOLD_HALF = 1.26; // 荷舟の内のりの半幅（メダルの直径 2.5cm が通る）
const FLAP_OPEN = 1.52; // 底板が開いたときの角度（ほぼ真下）

// 使い回す素材と絵
let shared = null;
function mats(renderer) {
  if (shared) return shared;
  const wood = TX.shipWoodArt(renderer);
  const hull = TX.shipHullArt(renderer); hull.wrapS = hull.wrapT = THREE.ClampToEdgeWrapping;
  shared = {
    // 朱塗り・黒塗り：下地の色の上に、厚い透明の塗膜
    shu: new THREE.MeshPhysicalMaterial({ color: 0xb3220f, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.07 }),
    hull: new THREE.MeshPhysicalMaterial({ map: hull, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.07 }),
    kuro: new THREE.MeshPhysicalMaterial({ color: 0x0b0908, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }),
    // 金メッキの樹脂（飾り）と、真鍮の金物（少し鈍い）
    gold: new THREE.MeshStandardMaterial({ color: 0xf0bd52, metalness: 1, roughness: 0.26, envMapIntensity: 1.5 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb9984f, metalness: 1, roughness: 0.4 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x1b1b1e, metalness: 0.85, roughness: 0.48 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xd6d8dc, metalness: 1, roughness: 0.2 }),
    wood: new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x2a170a, roughness: 0.7 }),
    rope: new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 0.9 }),
    ai: new THREE.MeshStandardMaterial({ color: 0x14254b, roughness: 0.75, side: THREE.DoubleSide }),
    sailArt: TX.shipSailArt(renderer),
    plates: [0, 1, 2].map((n) => new THREE.MeshStandardMaterial({ map: TX.shipNumberPlate(renderer, n), metalness: 0.55, roughness: 0.42 })),
  };
  return shared;
}

const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; };
const boxM = (w, h, d, mat, x, y, z, cast) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
// 軸が z 向き（rot = 'z'）か x 向き（'x'）の円柱
const cylM = (r, len, mat, x, y, z, rot = 'y', seg = 12, cast = true) => {
  const m = mesh(new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z, cast);
  if (rot === 'z') m.rotation.x = Math.PI / 2; else if (rot === 'x') m.rotation.z = Math.PI / 2;
  return m;
};

// 台車：車軸 1 本と、レールに載る 2 つの車輪（外側につば）
function addAxle(g, x, M, lite) {
  g.add(cylM(0.05, ZF - ZB + 0.3, M.iron, x, WHEEL_Y, (ZF + ZB) / 2, 'z', 6, false));
  for (const [z, s] of [[ZB, -1], [ZF, 1]]) {
    g.add(cylM(WHEEL_R, 0.15, M.steel, x, WHEEL_Y, z, 'z', lite ? 8 : 16));
    g.add(cylM(WHEEL_R + 0.05, 0.035, M.steel, x, WHEEL_Y, z + s * 0.09, 'z', lite ? 8 : 16, false));
    if (!lite) g.add(cylM(0.07, 0.05, M.iron, x, WHEEL_Y, z + s * 0.115, 'z', 8, false));
  }
}

// ---- 宝船 ----
// 胴の形（船の中心が原点。x = 進む向き（へさきが -x）、y = 荷舟の底の高さから上、z = 手前）
const HULL_HALF = L.SHIP_LEN / 2, HULL_W = 1.3;
const sheerY = (x) => { const u = x / HULL_HALF; return 0.8 + (u < 0 ? 1.0 * Math.pow(-u, 2.4) : 0.5 * Math.pow(u, 2.2)); }; // 舷（上の縁）の高さ
const keelY = (x) => { const u = x / HULL_HALF; return -0.35 + (u < 0 ? 1.6 * Math.pow(Math.max(0, (-u - 0.5) / 0.5), 2) : 1.2 * Math.pow(Math.max(0, (u - 0.72) / 0.28), 2)); };
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const taper = (x) => (x < -0.9 ? 1 - 0.8 * smooth((-0.9 - x) / (HULL_HALF - 0.9)) : x > 1.5 ? 1 - 0.32 * smooth((x - 1.5) / (HULL_HALF - 1.5)) : 1); // 上から見た幅の絞り

// 胴の面：船の長さに沿って断面（舷 → 船底 → 舷の丸い形）を並べて張る。素材の組は 0 = 外板（朱と墨の塗り分け）、1 = 甲板と船尾の板（黒塗り）
function hullGeometry(lite) {
  const n = lite ? 12 : 30, m = lite ? 8 : 14;
  const pos = [], uv = [], idx = [];
  const sect = (x) => ({ w: HULL_W * taper(x), ys: sheerY(x), yk: keelY(x) });
  for (let i = 0; i <= n; i++) {
    const x = -HULL_HALF + (2 * HULL_HALF * i) / n, c = sect(x);
    for (let j = 0; j <= m; j++) {
      const a = -Math.PI / 2 + (Math.PI * j) / m, sn = Math.sin(a), cs = Math.cos(a);
      const y = c.yk + (c.ys - c.yk) * (1 - Math.pow(cs, 1.7));
      pos.push(x, y, c.w * Math.sign(sn) * Math.pow(Math.abs(sn), 0.6));
      uv.push(i / n, (y + 0.35) / 2.2);
    }
  }
  const row = m + 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = i * row + j; idx.push(p, p + row, p + 1, p + 1, p + row, p + row + 1); }
  const shellCount = idx.length;
  // 甲板（舷のすぐ下に張る）と、船首・船尾をふさぐ板
  const d0 = pos.length / 3;
  for (let i = 0; i <= n; i++) { const x = -HULL_HALF + (2 * HULL_HALF * i) / n, c = sect(x); for (const s of [-1, 1]) { pos.push(x, c.ys - 0.07, s * (c.w - 0.02)); uv.push(i / n, 0.9); } }
  for (let i = 0; i < n; i++) { const p = d0 + i * 2; idx.push(p, p + 1, p + 2, p + 2, p + 1, p + 3); }
  for (const [i, flip] of [[0, false], [n, true]]) {
    const x = -HULL_HALF + (2 * HULL_HALF * i) / n, c = sect(x), c0 = pos.length / 3;
    pos.push(x, (c.ys + c.yk) / 2, 0); uv.push(0.5, 0.9);
    for (let j = 0; j <= m; j++) { const q = (i * row + j) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); uv.push(0.5, 0.9); }
    for (let j = 0; j < m; j++) { if (flip) idx.push(c0, c0 + 2 + j, c0 + 1 + j); else idx.push(c0, c0 + 1 + j, c0 + 2 + j); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.addGroup(0, shellCount, 0); geo.addGroup(shellCount, idx.length - shellCount, 1);
  geo.computeVertexNormals();
  return geo;
}

// 宝船を作る。返すもの：{ group, hull（台車の上で揺れる部分）, lamp, sail（明るさを変える素材）}
export function buildTreasureShip(renderer, { lite = false } = {}) {
  const M = mats(renderer);
  const group = new THREE.Group();
  group.userData.keepGroup = true;
  // 台車（レールに載る。揺れない）
  for (const x of [-1.55, 1.7]) addAxle(group, x, M, lite);
  group.add(boxM(3.6, 0.1, 0.3, M.iron, 0.08, WHEEL_Y + 0.02, 0, false));

  const hull = new THREE.Group();
  hull.userData.keepGroup = true;
  group.add(hull);
  // 胴：側面は朱と墨の塗り分け、甲板と船首・船尾の面は黒塗り
  const body = new THREE.Mesh(hullGeometry(lite), [M.hull, M.kuro]);
  body.castShadow = !lite; body.receiveShadow = true;
  hull.add(body);
  // 舷の金の縁（両側）と、へさきの飾り玉
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const x = -HULL_HALF + 0.06 + ((2 * HULL_HALF - 0.1) * i) / 14; pts.push(new THREE.Vector3(x, sheerY(x) + 0.01, s * HULL_W * taper(x))); }
    hull.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), lite ? 14 : 36, 0.065, lite ? 4 : 7, false), M.gold));
  }
  hull.add(mesh(new THREE.SphereGeometry(0.17, lite ? 8 : 16, lite ? 6 : 12), M.gold, -HULL_HALF + 0.04, sheerY(-HULL_HALF) + 0.12, 0));
  hull.add(boxM(0.08, 0.34, 1.5, M.gold, HULL_HALF + 0.02, sheerY(HULL_HALF) - 0.2, 0));
  // 帆柱と帆桁（真鍮）、てっぺんの金の玉
  const mx = -0.1, mz = -0.28, top = 2.42;
  hull.add(cylM(0.065, top - 0.7, M.brass, mx, (top + 0.7) / 2, mz, 'y', 8));
  hull.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), M.gold, mx, top + 0.05, mz));
  // 帆：乳白の板に刷った絵を、裏から灯す。少しふくらませ、席のほうへ向ける
  const sailMat = new THREE.MeshStandardMaterial({ map: M.sailArt, emissive: 0xffffff, emissiveMap: M.sailArt, emissiveIntensity: 0.3, roughness: 0.6, side: THREE.DoubleSide });
  const rig = new THREE.Group(); rig.position.set(mx, 0, mz + 0.1); rig.rotation.y = -0.3; hull.add(rig);
  const SW = 2.3, SH = 1.18, sg = new THREE.PlaneGeometry(SW, SH, lite ? 4 : 10, lite ? 2 : 5);
  { const p = sg.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / (SW / 2), v = p.getY(i) / (SH / 2); p.setZ(i, 0.2 * (1 - u * u) * (1 - 0.5 * v * v)); } sg.computeVertexNormals(); }
  const sail = mesh(sg, sailMat, 0, 1.7, 0); sail.userData.noMerge = true; rig.add(sail);
  rig.add(cylM(0.05, SW + 0.3, M.brass, 0, 1.7 + SH / 2 + 0.03, 0.02, 'x', 6));
  rig.add(cylM(0.035, SW + 0.1, M.brass, 0, 1.7 - SH / 2 - 0.02, 0.02, 'x', 6));
  // へさきの提灯（朱。中に灯り）：鉄の柱から下がる
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xc02810, emissive: new THREE.Color(1.0, 0.1, 0.02), emissiveIntensity: 0.3, roughness: 0.6 });
  const lx = -1.95, ly = sheerY(lx);
  hull.add(cylM(0.035, 1.0, M.iron, lx, ly + 0.45, 0.55, 'y', 6));
  hull.add(cylM(0.03, 0.42, M.iron, lx - 0.17, ly + 0.95, 0.55, 'x', 6));
  const lamp = mesh(new THREE.SphereGeometry(0.23, lite ? 8 : 14, lite ? 6 : 10), lampMat, lx - 0.34, ly + 0.58, 0.55); lamp.scale.y = 1.25; lamp.userData.noMerge = true; hull.add(lamp);
  for (const dy of [-0.3, 0.3]) hull.add(cylM(0.12, 0.06, M.kuro, lx - 0.34, ly + 0.58 + dy, 0.55, 'y', 10));
  // 提灯のひご（横の輪）
  if (!lite) for (const [dy, r] of [[-0.17, 0.19], [-0.06, 0.228], [0.06, 0.228], [0.17, 0.19]]) { const t = mesh(new THREE.TorusGeometry(r, 0.012, 4, 16), M.woodDark, lx - 0.34, ly + 0.58 + dy, 0.55, false); t.rotation.x = Math.PI / 2; hull.add(t); }
  // 積み荷：前に千両箱（黒塗りに金の帯）、後ろに金の米俵を三つ
  const bx = -1.0, by = sheerY(bx);
  hull.add(mesh(lite ? new THREE.BoxGeometry(0.8, 0.5, 1.0) : new RoundedBoxGeometry(0.8, 0.5, 1.0, 2, 0.06), M.kuro, bx, by + 0.22, 0.1));
  for (const dz of [-0.28, 0.28]) hull.add(boxM(0.84, 0.54, 0.09, M.gold, bx, by + 0.22, 0.1 + dz));
  hull.add(boxM(0.16, 0.2, 0.05, M.gold, bx, by + 0.3, 0.62));
  const ty = sheerY(1.5);
  for (const [x, y] of [[1.02, 0.27], [1.62, 0.27], [1.32, 0.76]]) {
    hull.add(cylM(0.29, 0.95, M.gold, x, ty + y, 0.05, 'z', lite ? 8 : 16));
    if (!lite) for (const dz of [-0.3, 0.3]) hull.add(cylM(0.3, 0.06, M.shu, x, ty + y, 0.05 + dz, 'z', 16, false));
  }
  // 艫の小さな灯り
  const stern = mesh(new THREE.SphereGeometry(0.11, 8, 6), lampMat, 2.55, sheerY(2.55) + 0.32, -0.5); stern.userData.noMerge = true; hull.add(stern);
  hull.add(cylM(0.025, 0.3, M.iron, 2.55, sheerY(2.55) + 0.12, -0.5, 'y', 5));
  // 船底：金の竜骨（へさきの立ち上がりから艫まで）と、艫の舵。下や横から見ても、船の形になっている
  { const pts = []; for (let i = 0; i <= 12; i++) { const x = -HULL_HALF + 0.25 + ((2 * HULL_HALF - 0.4) * i) / 12; pts.push(new THREE.Vector3(x, keelY(x) - 0.02, 0)); }
    hull.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), lite ? 12 : 30, 0.055, lite ? 4 : 6, false), M.gold)); }
  hull.add(boxM(0.5, 0.95, 0.07, M.kuro, HULL_HALF - 0.42, 0.42, 0)); hull.add(boxM(0.07, 1.3, 0.1, M.gold, HULL_HALF - 0.18, 0.6, 0));
  // 艫の連結のかぎ（荷舟の引き棒が掛かる）
  group.add(boxM(0.3, 0.12, 0.2, M.iron, HULL_HALF + 0.05, 0.3, 0, false));
  mergeStatic(hull);
  mergeStatic(group);
  return { group, hull, lampMat, sailMat };
}

// ---- 荷舟 ----
// 進む向きに長い、浅い木の舟。上に透明なアクリルの箱（縁と角に細い真鍮の金具）が載り、中に積んだメダルが外から見える。
// M = 素材の組（boatMaterials で作る）、no = 番号（0〜2）、towLen = 引き棒の長さ、heapMat = メダルの素材。
// 返すもの：{ group, flaps: [手前, 奥]（pivot.rotation.x で開閉）, heap（箱の中のメダル。下から順に並べてあり、count で上から減らす）, lampMat（提灯。明るさを変える）, half（車軸の位置）}
export const HEAP_MAX = 35; // 箱の中に描くメダルの数の上限（1 艘に積める枚数）
export function buildCargoBoat(M, no, towLen, heapMat) {
  const group = new THREE.Group();
  group.userData.keepGroup = true;
  const H = 0.8, T = L.BOAT_LEN / 2, B = T - 0.3, W = L.BOAT_W / 2, TH = 0.14, BH = L.BOAT_BOX_H, half = T - 0.2;
  for (const x of [-half, half]) addAxle(group, x, M, false);
  // 側板（手前と奥）：台形の板。木目は横に 3 枚はぎ
  const s = new THREE.Shape(); s.moveTo(-B, 0); s.lineTo(B, 0); s.lineTo(T, H); s.lineTo(-T, H); s.closePath();
  const sg = new THREE.ExtrudeGeometry(s, { depth: TH, bevelEnabled: false });
  { const p = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + T) / 5, p.getY(i) / H * 0.66); }
  group.add(mesh(sg, M.wood, 0, 0, W - TH), mesh(sg, M.wood, 0, 0, -W));
  // 妻板（前と後ろ）：外へ倒れた板
  const rake = Math.atan2(T - B, H), len = Math.hypot(T - B, H);
  for (const sx of [-1, 1]) { const m = boxM(TH, len, 2 * W - 2 * TH, M.wood, sx * ((T + B) / 2 - TH / 2), H / 2, 0); m.rotation.z = -sx * rake; group.add(m); }
  // 舟の上の縁の朱塗りの笠木（この上に、箱が載る）
  for (const sz of [-1, 1]) group.add(boxM(2 * T + 0.12, 0.1, 0.24, M.shu, 0, H + 0.04, sz * (W - 0.07)));
  for (const sx of [-1, 1]) group.add(boxM(0.24, 0.1, 2 * W - 0.2, M.shu, sx * (T - 0.02), H + 0.04, 0));
  // 黒い帯金と、金の鋲。手前と奥の面のまんなかに、真鍮の番号札
  for (const sz of [-1, 1]) for (const x of [-(T - 1.0), T - 1.0]) {
    group.add(boxM(0.2, H - 0.06, 0.035, M.iron, x, H / 2, sz * (W + 0.012), false));
    group.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), M.gold, x, H / 2, sz * (W + 0.03), false));
  }
  for (const sz of [1, -1]) {
    const plate = mesh(new THREE.PlaneGeometry(0.72, 0.54), M.plates[no], 0, H / 2 - 0.02, sz * (W + 0.022), false); if (sz < 0) plate.rotation.y = Math.PI; group.add(plate);
    group.add(boxM(0.82, 0.64, 0.02, M.iron, 0, H / 2 - 0.02, sz * (W + 0.008), false));
  }
  // 透明な箱：アクリルの板 4 枚。角に真鍮のアングル、上の縁に真鍮の枠
  const bw = 2 * (T - 0.12), bd = 2 * (W - 0.1), by = (H + 0.09 + BH) / 2, bh = BH - H - 0.09;
  for (const sz of [-1, 1]) { const m = mesh(new THREE.PlaneGeometry(bw, bh), M.clear, 0, by, sz * bd / 2, false); m.renderOrder = 5; m.userData.noMerge = true; m.receiveShadow = false; group.add(m); }
  for (const sx of [-1, 1]) { const m = mesh(new THREE.PlaneGeometry(bd, bh), M.clear, sx * bw / 2, by, 0, false); m.rotation.y = Math.PI / 2; m.renderOrder = 5; m.userData.noMerge = true; m.receiveShadow = false; group.add(m); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) group.add(boxM(0.1, bh + 0.06, 0.1, M.brass, sx * bw / 2, by, sz * bd / 2, false));
  for (const sz of [-1, 1]) group.add(boxM(bw + 0.14, 0.09, 0.09, M.brass, 0, BH, sz * bd / 2, false));
  for (const sx of [-1, 1]) group.add(boxM(0.09, 0.09, bd + 0.14, M.brass, sx * bw / 2, BH, 0, false));
  // 蝶番の軸（舟の長い辺の内側、底の高さ）
  for (const sz of [-1, 1]) group.add(cylM(0.055, 2 * B - 0.1, M.iron, 0, -0.03, sz * HOLD_HALF, 'x', 8, false));
  // 引き棒（前の舟や宝船のかぎに掛かる）
  group.add(boxM(towLen + 0.25, 0.09, 0.14, M.iron, -T - towLen / 2 + 0.05, 0.3, 0, false));
  group.add(cylM(0.06, 0.24, M.gold, -T - towLen + 0.02, 0.3, 0, 'y', 8, false));
  // 底板：2 枚の真鍮の板。蝶番を軸に、下へ開く
  const flaps = [1, -1].map((sz) => {
    const pivot = new THREE.Group(); pivot.userData.keepGroup = true;
    pivot.position.set(0, -0.03, sz * HOLD_HALF);
    pivot.add(boxM(2 * B - 0.16, 0.06, HOLD_HALF - 0.03, M.brass, 0, 0, -sz * (HOLD_HALF - 0.03) / 2));
    for (const x of [-B * 0.7, 0, B * 0.7]) pivot.add(boxM(0.5, 0.075, 0.2, M.iron, x, 0, -sz * 0.1, false)); // 蝶番の羽根
    // 下の面：補強の桟と、合わせ目の掛け金（下から見える）
    for (const x of [-B * 0.45, B * 0.45]) pivot.add(boxM(0.14, 0.05, HOLD_HALF - 0.2, M.iron, x, -0.05, -sz * (HOLD_HALF - 0.03) / 2, false));
    pivot.add(boxM(0.5, 0.09, 0.16, M.steel, sz * 0.3, -0.05, -sz * (HOLD_HALF - 0.13), false));
    mergeStatic(pivot);
    group.add(pivot);
    return { pivot, sz };
  });
  // 箱の中のメダル：寝かせて 3 列に積んだ山（下から順）。積んだ枚数ぶんだけ描くので、枚数で山の高さが変わる
  const heap = new THREE.InstancedMesh(buildCoinGeometry(20), heapMat, HEAP_MAX);
  heap.castShadow = true; heap.receiveShadow = true; heap.frustumCulled = false; heap.count = 0;
  const rnd = rng(300 + no * 17), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  const cols = [-(bw / 2 - 1.42), 0, bw / 2 - 1.42], base = []; // base = 積んだときの並び（下から順）
  for (let i = 0; i < HEAP_MAX; i++) {
    const lvl = Math.floor(i / 3), loose = Math.min(1, lvl / 6); // 上の段ほど、ずれと傾きが大きい
    p.set(cols[(i + lvl) % 3] + (rnd() - 0.5) * (0.25 + 0.5 * loose), 0.14 + lvl * 0.2 + (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1);
    e.set((rnd() - 0.5) * (0.05 + 0.22 * loose) + (rnd() < 0.5 ? Math.PI : 0), rnd() * 6.28, (rnd() - 0.5) * (0.05 + 0.22 * loose));
    heap.setMatrixAt(i, m.compose(p, q.setFromEuler(e), one));
    base.push(m.clone());
    const v = 0.74 + rnd() * 0.24, w = (rnd() - 0.5) * 0.08; heap.setColorAt(i, col.setRGB(v * (1 + w), v * 0.985, v * (0.95 - w)));
  }
  group.add(heap);
  // 手前の角に下げた小さな提灯（朱）。荷を積んでいるあいだ灯る
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xc02810, emissive: new THREE.Color(1.0, 0.12, 0.02), emissiveIntensity: 0.05, roughness: 0.6 });
  const lx = T - 0.5, lz = W + 0.3;
  group.add(cylM(0.03, 0.42, M.iron, lx, BH - 0.12, W + 0.1, 'z', 6, false));
  const lamp = mesh(new THREE.SphereGeometry(0.2, 12, 9), lampMat, lx, BH - 0.48, lz); lamp.scale.y = 1.2; lamp.userData.noMerge = true; group.add(lamp);
  for (const dy of [-0.25, 0.25]) group.add(cylM(0.1, 0.05, M.iron, lx, BH - 0.48 + dy, lz, 'y', 8, false));
  mergeStatic(group);
  // 箱の中の山を描き直す：n 枚を積んだ形のうち、下から gone 枚が抜けたあとの残りを、抜けたぶんだけ沈めて置く（底から落ちて、山が下がっていく）
  const tmp = new THREE.Matrix4();
  const setHeap = (n, gone = 0) => {
    const left = Math.max(0, Math.min(HEAP_MAX, n) - gone), drop = (gone / 3) * 0.2;
    for (let k = 0; k < left; k++) { tmp.copy(base[gone + k]); tmp.elements[13] -= drop; heap.setMatrixAt(k, tmp); }
    heap.count = left; heap.instanceMatrix.needsUpdate = true;
  };
  return { group, flaps, heap, setHeap, lampMat, half };
}

// ---- 走路（動かない部分）：塔をひとまわりする 2 本のメッキの丸棒と、塔の胴から出てそれを受ける腕。全席共通 ----
// drumA = 腕の根もとがある、塔の胴の面までの距離（塔の中心から）
export function buildShipRing(renderer, { drumA = 25.4 } = {}) {
  const M = mats(renderer), route = shipRoute();
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.9, roughness: 0.42 });
  const rr = L.SHIP_RAIL_R, ry = L.SHIP_Y + WHEEL_Y - WHEEL_R - rr;
  const off = (s, o, dy = 0) => { const p = route.at(s); return new THREE.Vector3(p.x + Math.sin(p.yaw) * o, ry + dy, p.z + Math.cos(p.yaw) * o); };
  // レール
  const N = 240;
  for (const o of L.SHIP_GAUGE) {
    const pts = []; for (let i = 0; i < N; i++) pts.push(off((route.loop * i) / N, o));
    const m = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), N, rr, 5, true), chrome, 0, 0, 0, false); g.add(m);
  }
  // 腕：胴からレールの外側まで出る黒アルマイトの角棒。丸棒を受ける座が付く。辺ごとに 6 本、角に 1 本
  const cell = route.loop / 6, [gi, go] = L.SHIP_GAUGE, armY = -rr - 0.21;
  const arm = (s, corner) => {
    const p = route.at(s);
    // 腕の根もと：辺では胴の面、角では胴の角まで
    const inner = (corner ? drumA / Math.cos(Math.PI / 6) - Math.hypot(p.x, p.z - L.CENTER_Z) : drumA - L.SHIP_A) - 0.2, len = go + 0.3 - inner;
    const a = off(s, (inner + go + 0.3) / 2, armY);
    const m = boxM(0.2, 0.42, len, dark, a.x, a.y, a.z, false); m.rotation.y = p.yaw; g.add(m);
    for (const o of L.SHIP_GAUGE) { const q = off(s, o, -rr - 0.07); const sd = boxM(0.44, 0.16, 0.36, dark, q.x, q.y, q.z, false); sd.rotation.y = p.yaw; g.add(sd); }
  };
  for (let k = 0; k < 6; k++) { for (const x of L.SHIP_STRUTS) arm(k * cell - x, false); arm(k * cell + cell / 2, true); }
  g.add(buildRefillChute(M, route));
  return mergeStatic(g);
}

// 荷舟にメダルを補充する樋：塔の胴の上に載った黒塗りの枡から、木の樋が走路の上へ突き出す。1 つの席の、右寄りにだけある
const CHUTE = { W: 1.55, Z0: -4.7, Y0: 4.75, Z1: -0.75, Y1: 3.95 }; // 樋の半幅と、底の面の奥の端・口の端（荷舟の底と走路の中心から）
function buildRefillChute(M, route) {
  const g = new THREE.Group(), p = route.at(route.refillS), C = CHUTE;
  g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw;
  // 枡：黒塗りの箱に、朱の笠木と真鍮の帯
  const hw = C.W + 0.35, zb = -7.6, zf = C.Z0 + 0.35, y0 = 3.3, y1 = 5.5, zc = (zb + zf) / 2;
  g.add(boxM(2 * hw, y1 - y0, zf - zb, M.kuro, 0, (y0 + y1) / 2, zc));
  g.add(boxM(2 * hw + 0.3, 0.16, zf - zb + 0.3, M.shu, 0, y1 + 0.06, zc));
  for (const x of [-hw + 0.3, hw - 0.3]) g.add(boxM(0.2, y1 - y0, 0.05, M.brass, x, (y0 + y1) / 2, zf + 0.02, false));
  // 樋：底板と両側の板。口の近くと根もとを、黒い帯金で締める
  const len = Math.hypot(C.Z1 - C.Z0, C.Y0 - C.Y1), t = new THREE.Group();
  t.position.set(0, (C.Y0 + C.Y1) / 2, (C.Z0 + C.Z1) / 2); t.rotation.x = Math.atan2(C.Y0 - C.Y1, C.Z1 - C.Z0);
  t.add(boxM(2 * C.W, 0.12, len, M.wood, 0, -0.08, 0));
  for (const s of [-1, 1]) {
    t.add(boxM(0.13, 0.8, len, M.wood, s * (C.W + 0.02), 0.26, 0));
    t.add(boxM(0.2, 0.08, len + 0.04, M.shu, s * (C.W + 0.02), 0.69, 0, false));
    for (const z of [-len * 0.3, len / 2 - 0.3]) t.add(boxM(0.05, 0.84, 0.2, M.iron, s * (C.W + 0.1), 0.26, z, false));
  }
  for (const z of [-len * 0.3, len / 2 - 0.3]) t.add(boxM(2 * C.W + 0.25, 0.05, 0.2, M.iron, 0, -0.16, z, false));
  g.add(t);
  return g;
}

// 荷舟の素材の組。clip（切り取りの面の並び）を渡すと、その先を描かない（走路の一部を壁の陰に隠す配置にしたとき用。いまは使っていない）
export function boatMaterials(renderer, clip = null) {
  const M0 = mats(renderer), M = {};
  for (const k of ['shu', 'gold', 'brass', 'iron', 'steel', 'wood']) { M[k] = M0[k].clone(); if (clip) { M[k].clippingPlanes = clip; M[k].clipShadows = true; } }
  M.plates = M0.plates.map((p) => { const c = p.clone(); if (clip) c.clippingPlanes = clip; return c; });
  M.clear = new THREE.MeshPhysicalMaterial({ color: 0xd6e4ea, roughness: 0.04, transparent: true, opacity: 0.14, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 });
  return M;
}

// ---- 動く船団 ----
const FALL_N = 20; // 補充のとき、同時に宙にあるメダルの数の上限
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
export class FleetView {
  // route   = 走路（layout.js の shipRoute()。道のり → 位置と向き）
  // coinTex = メダルの絵（coins.js）
  // lamp    = 落ちるメダルを照らす灯りの位置（落とし始める位置からの差 [x, y, z]）
  constructor(renderer, { coinTex, route = shipRoute(), lamp = [0, -8.5, 7.5] }) {
    const M = boatMaterials(renderer);
    const heapMat = new THREE.MeshStandardMaterial({ map: coinTex.color, normalMap: coinTex.normal, roughnessMap: coinTex.orm, metalnessMap: coinTex.orm, roughness: 1, metalness: 1, envMapIntensity: 1.15 });
    this.route = route; this.lamp = lamp;
    this.group = new THREE.Group();
    this.ship = buildTreasureShip(renderer);
    this.group.add(this.ship.group);
    this.boats = [0, 1, 2].map((i) => {
      const b = buildCargoBoat(M, i, i ? route.pitch - L.BOAT_LEN : route.tow - L.SHIP_LEN / 2 - L.BOAT_LEN / 2, heapMat);
      this.group.add(b.group);
      return { ...b, open: false, a: 0, va: 0, load: HEAP_MAX, left: HEAP_MAX, shown: HEAP_MAX, gone: 0, due: false, closeIn: -1, glow: 0 }; // left = 積み荷の枚数、load・gone = 底が開いたときの枚数と、そこから抜けた枚数、due = この配達で落とす舟
    });
    // 船団の灯り：船が自分で持っている電球色の明かり（走路のどこにいても、船と荷舟が見える）と、落ちるメダルを照らす灯り
    this.glow = new THREE.PointLight(0xffd9a8, 70, 24, 2);
    this.light = new THREE.PointLight(0xffdcae, 0, 18, 2);
    this.group.add(this.glow, this.light);
    // 補充：樋を滑って、荷舟の箱へ落ちるメダル（飾り。まとめて 1 回で描く）
    this.fall = new THREE.InstancedMesh(buildCoinGeometry(18), heapMat, FALL_N);
    this.fall.frustumCulled = false; this.fall.visible = false; this.fall.castShadow = false;
    this.fallCoins = Array.from({ length: FALL_N }, () => ({ t: -1, x: 0, vx: 0, a: 0, w: 0, boat: 0 }));
    { const p = route.at(route.refillS); this.fallBase = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z); }
    this.group.add(this.fall);
    this.filling = 0; this.fillBoat = 0; this.fillNext = 0;
    this.pos = 0; this.speed = 0; this.pour = 0; this.pourAt = route.drop(0); this.busy = 0; this.rush = 0; this.time = 0;
    this.light.position.set(this.pourAt.x + lamp[0], this.pourAt.y + lamp[1], this.pourAt.z + lamp[2]);
    this.setPos(0, 0);
  }

  // 物理から届いた位置（宝船の道のり）へ動かす
  setPos(pos, dt) {
    const R = this.route;
    this.speed = dt > 0 ? (pos - this.pos) / dt : 0;
    this.pos = pos;
    // 塔の向こう側（胴の陰）にいるあいだは、描かない
    const u = ((pos % R.loop) + R.loop) % R.loop, seen = u < R.loop * 0.53 || u > R.loop * 0.7; // 最後の荷舟が陰に入ってから消し、宝船が出てくる前に戻す
    this.ship.group.visible = seen; for (const b of this.boats) b.group.visible = seen;
    if (!seen) return;
    const put = (g, s, half) => { const p = R.pose(s, half); g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw; return p; };
    put(this.ship.group, pos, 1.6);
    this.boats.forEach((b, i) => put(b.group, this._boatS(i), b.half));
    // 明かりは、宝船と 1 艘目のあいだの、少し外側・少し上
    const c = R.at(pos - R.tow - R.pitch * 0.5);
    this.glow.position.set(c.x + Math.sin(c.yaw) * 4.5, c.y + 3.2, c.z + Math.cos(c.yaw) * 4.5);
  }

  // 物理からの知らせ。返すもの：音を鳴らす位置（x）
  onEvent(ev) {
    const S = this;
    switch (ev.phase) {
      case 'call': S.busy = 1; S.boats.forEach((b, i) => { b.due = ev.loads[i] > 0; b.open = false; b.closeIn = -1; }); break;
      case 'fill': { const b = S.boats[ev.boat]; if (b) { if (b.gone) { b.shown = b.left; b.gone = 0; } b.left = ev.stock; } S.filling = 0.35; S.fillBoat = ev.boat; break; }
      case 'arrive': S.nod = 1; break;
      case 'open': { const b = S.boats[ev.boat]; if (b) { b.load = b.left = b.shown = ev.stock; b.gone = 0; b.open = true; b.closeIn = -1; b.va -= 9; } return S._boatX(ev.boat); }
      case 'coin': { const b = S.boats[ev.boat]; if (b) { b.left = b.shown = ev.stock; b.gone = b.load - b.left; } S.pour = 1; S.pourAt = ev; return ev.x; }
      case 'empty': { const b = S.boats[ev.boat]; if (b) { b.due = false; b.closeIn = b.left ? 0.04 : 0.3; } return S._boatX(ev.boat); }
      case 'depart': S.busy = 0; break;
    }
    return S.worldX;
  }

  _boatS(i) { return this.pos - this.route.tow - i * this.route.pitch; } // i 番目の荷舟の道のり
  _boatX(i) { return this.route.at(this._boatS(i)).x; }
  get pouring() { return this.pour > 0.25; }
  get worldX() { return this.route.at(this.pos).x; }

  update(dt) {
    const S = this;
    S.time += dt;
    // 宝船は、台車の上で少しだけ揺れる（速いほど大きく）
    const rock = Math.min(1, 0.35 + Math.abs(S.speed) / 30);
    const hull = S.ship.hull;
    // 止まった瞬間、重い船体が前へのめって、ゆっくり戻る
    S.nod = (S.nod || 0) * Math.exp(-dt * 3.2);
    hull.rotation.z = (Math.sin(S.time * 5.1) * 0.014 + Math.sin(S.time * 2.3) * 0.01) * rock + 0.05 * S.nod * Math.cos((1 - S.nod) * 7);
    hull.rotation.x = Math.sin(S.time * 3.4 + 1) * 0.02 * rock;
    hull.position.y = 0.02 + Math.sin(S.time * 5.1 + 0.6) * 0.012 * rock;
    // 底板：ばねで開き、少しはねてから垂れる。空になって少しすると閉じる
    for (const b of S.boats) {
      if (b.closeIn >= 0) { b.closeIn -= dt; if (b.closeIn < 0) b.open = false; }
      const goal = b.open ? FLAP_OPEN : 0, k = b.open ? 260 : 150, c = b.open ? 13 : 20;
      if (goal !== b.a || b.va !== 0) {
        const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
        for (let i = 0; i < steps; i++) { b.va += ((goal - b.a) * k - b.va * c) * h; b.a += b.va * h; if (b.a > 1.58) { b.a = 1.58; b.va *= -0.35; } if (b.a < 0) { b.a = 0; b.va *= -0.25; } }
        if (!b.open && b.a < 1e-4 && Math.abs(b.va) < 1e-3) { b.a = 0; b.va = 0; }
        for (const f of b.flaps) f.pivot.rotation.x = -f.sz * b.a;
      }
      // 箱の中のメダル：積むときは下から順にたまり、落とすときは底から抜けて、残りの山が崩れながら下がっていく（枚数は、物理のメダルが出た数に合わせる）
      if (!b.open && b.shown < b.left) b.shown = Math.min(b.left, b.shown + dt * 70);
      const n = Math.ceil(b.shown), key = n + b.gone * 1000;
      if (b.heapKey !== key) { b.heapKey = key; if (b.gone) b.setHeap(b.load, b.gone); else b.setHeap(n, 0); }
      b.heap.position.set(b.open && b.left ? Math.sin(S.time * 61) * 0.05 : 0, 0, b.open && b.left ? Math.sin(S.time * 47) * 0.03 : 0);
      // これから落とす舟は、提灯が灯る
      b.glow += ((b.due ? 1 : 0) - b.glow) * (1 - Math.exp(-dt * 6));
      b.lampMat.emissiveIntensity = 0.04 + 0.5 * b.glow * (0.9 + 0.1 * Math.sin(S.time * 9 + b.load));
    }
    S._updateFall(dt);
    // 灯り：荷を運んでいるあいだは、宝船の提灯と帆が明るい。メダルが落ちているあいだ、落ちる所を電球色で照らす
    S.pour = Math.max(0, S.pour - dt * 3.5);
    S.rush += (S.busy - S.rush) * (1 - Math.exp(-dt * 4));
    const flick = 0.92 + 0.08 * Math.sin(S.time * 7.3) * Math.sin(S.time * 3.1);
    S.ship.lampMat.emissiveIntensity = (0.3 + 0.45 * S.rush) * flick;
    S.ship.sailMat.emissiveIntensity = 0.3 + 0.5 * S.rush;
    S.glow.intensity = 60 + 50 * S.rush;
    const lp = S.light.position, kk = 1 - Math.exp(-dt * 14);
    lp.x += (S.pourAt.x + S.lamp[0] - lp.x) * kk; lp.y = S.pourAt.y + S.lamp[1]; lp.z += (S.pourAt.z + S.lamp[2] - lp.z) * kk;
    S.light.intensity = 42 * S.pour;
  }

  // 補充のメダル：樋の底を滑り（SLIDE 秒）、口から放物線で箱の中の山の上へ落ちる
  _updateFall(dt) {
    const S = this, C = CHUTE, SLIDE = 0.42, G = 420;
    S.filling = Math.max(0, S.filling - dt); S.fillNext -= dt;
    let live = 0;
    for (let i = 0; i < FALL_N; i++) {
      const c = S.fallCoins[i];
      if (c.t < 0 && S.filling > 0 && S.fillNext <= 0) { c.t = 0; c.x = (Math.random() - 0.5) * 0.7; c.vx = (Math.random() - 0.5) * 14; c.a = Math.random() * 6.28; c.w = 5 + Math.random() * 9; c.boat = S.fillBoat; S.fillNext = 0.045; }
      let on = c.t >= 0;
      if (on) {
        c.t += dt;
        const u = Math.min(1, c.t / SLIDE), e = u * u * 0.7 + u * 0.3, f = Math.max(0, c.t - SLIDE);
        const slope = Math.atan2(C.Y0 - C.Y1, C.Z1 - C.Z0);
        const y = C.Y0 + (C.Y1 - C.Y0) * e + 0.12 - 5 * f - 0.5 * G * f * f, top = 0.2 + (S.boats[c.boat].shown / 3) * 0.2;
        if (y < top) { c.t = -1; on = false; } else {
          _p.set(c.x + c.vx * f, y, Math.min(0.1, C.Z0 + (C.Z1 - C.Z0) * e + 13 * f));
          _q.setFromEuler(_e.set(slope + c.w * f, c.a, 0)); S.fall.setMatrixAt(i, _m.compose(_p, _q, _one).premultiply(S.fallBase)); live++;
        }
      }
      if (!on) S.fall.setMatrixAt(i, _zero);
    }
    if (live || S.fall.visible) S.fall.instanceMatrix.needsUpdate = true;
    S.fall.visible = live > 0;
  }
}
