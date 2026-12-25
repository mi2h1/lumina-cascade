// メダルの投入レーンの見た目（左右 2 本、ハの字）。進行（首の角度、溝の中のメダルの位置）は lanes.js が物理の時間で決め、ここは届いた値を映すだけ。
// ひとつながりの機構：手前のガラスの面に立つ黒い樹脂の軸（円筒）を支点に、
//   席側（ガラスの外）… メッキの半円の受け皿（メダルは並べない）と、それを支える黒い腕、握り
//   内側 … 奥へ伸びる縦の溝（薄いステンレスの板 2 枚。手前は背が高く、坂を下った所で段が付いて低くなる。板には長穴があり、転がるメダルが見える。上の縁は折り返し）
// が付いていて、受け皿を左右に振ると、同じ軸で溝の先も振れる。メダルは立ったまま、受け皿 → 軸 → 坂 → 低い溝 → 先端、と縁で転がる。
import * as THREE from 'three';
import { L, lanePoint, laneFloor } from './layout.js';
import { buildCoinGeometry } from './coins.js';
import { mergeStatic } from './merge.js';

const A = L.LANE;
const PLATE_GAP = 0.26; // 板の内のりの半分（メダルの厚み 0.18cm ＋ あそび）
const S_TALL = A.RAMP[1] + 0.8; // ここまでが、手前の背の高い板。ここで段が付いて、低い板になる
const TROUGH = [1.5, 7.0]; // 受け皿の、軸からの距離（始まりと終わり）

// 板 1 枚ぶんの形（横から見た形。x = 支点からの距離、y = 高さ）。長穴つき
function plateGeometry(lite) {
  const top = (s) => laneFloor(s) + (s < S_TALL ? 3.0 : 1.75), bot = (s) => laneFloor(s) - 0.32;
  const sh = new THREE.Shape(), s0 = 1.05, s1 = A.LEN + 0.15, n = lite ? 16 : 40;
  sh.moveTo(s0, bot(s0));
  for (let i = 1; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; sh.lineTo(s, bot(s)); }
  sh.lineTo(s1, top(s1) - 0.5); sh.lineTo(s1 - 0.5, top(s1)); // 先端は、角を落とす
  sh.lineTo(S_TALL + 0.9, top(S_TALL + 0.9)); sh.lineTo(S_TALL, top(S_TALL - 0.01)); // 段
  for (let i = n; i >= 0; i--) { const s = s0 + ((S_TALL - s0) * i) / n; sh.lineTo(s, top(s)); }
  sh.closePath();
  if (!lite) {
    // 長穴：低い板に並べて、転がるメダルが見えるようにする。手前の高い板にも、坂に沿って 2 つ
    const slot = (sa, sb, h0, h1) => {
      const p = new THREE.Path(), r = (h1 - h0) / 2, m = 5;
      const pt = (s, h) => [s, laneFloor(s) + h];
      p.moveTo(...pt(sa + r, h0)); for (let i = 1; i <= m; i++) { const s = sa + r + ((sb - sa - 2 * r) * i) / m; p.lineTo(...pt(s, h0)); }
      p.absarc(sb - r, laneFloor(sb - r) + h0 + r, r, -Math.PI / 2, Math.PI / 2, false);
      for (let i = m - 1; i >= 0; i--) { const s = sa + r + ((sb - sa - 2 * r) * i) / m; p.lineTo(...pt(s, h1)); }
      p.absarc(sa + r, laneFloor(sa + r) + h0 + r, r, Math.PI / 2, Math.PI * 1.5, false);
      sh.holes.push(p);
    };
    for (let s = S_TALL + 1.5; s + 2.6 < A.LEN - 0.6; s += 3.5) slot(s, s + 2.6, 0.55, 1.2);
    slot(3.2, 5.6, 1.2, 2.0); slot(6.6, 9.0, 1.2, 2.0);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 6 });
  g.rotateY(Math.PI / 2); // 形の x → 奥（-z）、厚み → x
  return g;
}
// 溝の底（板のあいだの細い帯）
function floorGeometry(lite) {
  const sh = new THREE.Shape(), s0 = 1.05, s1 = A.LEN + 0.1, n = lite ? 16 : 40;
  sh.moveTo(s0, laneFloor(s0));
  for (let i = 1; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; sh.lineTo(s, laneFloor(s)); }
  for (let i = n; i >= 0; i--) { const s = s0 + ((s1 - s0) * i) / n; sh.lineTo(s, laneFloor(s) - 0.07); }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2 * PLATE_GAP, bevelEnabled: false });
  g.rotateY(Math.PI / 2); g.translate(-PLATE_GAP, 0, 0);
  return g;
}

// 筐体に 2 本のレーンを付ける。
// 返すもの：[{ side, head（軸ごと回る部分。rotation.y で振る）}]
export function buildLanes(root, S, { lite, screw }) {
  const { chrome, anodized } = S;
  const steel = (S.laneSteel ||= new THREE.MeshStandardMaterial({ color: 0xdde2ea, metalness: 0.92, roughness: 0.34, envMapIntensity: 0.8, side: THREE.DoubleSide }));
  const resin = (S.laneResin ||= new THREE.MeshPhysicalMaterial({ color: 0x0b0b0d, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 })); // 黒い樹脂（軸、腕、握り）
  const troughMat = (S.laneTrough ||= new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 1, roughness: 0.1, side: THREE.DoubleSide }));
  const plateG = (S[lite ? 'lanePlateLite' : 'lanePlate'] ||= plateGeometry(lite)), floorG = (S[lite ? 'laneFloorLite' : 'laneFloorG'] ||= floorGeometry(lite));
  const mk = (parent, geo, mat, x, y, z, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast && !lite; m.receiveShadow = !lite; parent.add(m); return m; };
  const box = (parent, w, h, d, mat, x, y, z, cast) => mk(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
  const cyl = (parent, r0, r1, h, mat, x, y, z, seg = lite ? 14 : 28, cast) => mk(parent, new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, cast);
  const yTop = A.Y_IN + 3.0, yIn = A.Y_IN;
  return [-1, 1].map((side) => {
    const px = side * A.PIVOT_X, pz = A.PIVOT_Z;
    // 動かない部分：台（手前の枠）に付く、軸受けの座
    const base = new THREE.Group(); root.add(base);
    cyl(base, 1.75, 1.9, 0.3, chrome, px, 1.15, pz);
    cyl(base, 1.42, 1.42, 1.6, anodized, px, 2.1, pz);
    if (screw) for (const a of [0.8, 2.4, 4.0, 5.5]) screw(px + Math.cos(a) * 1.6, 1.3, pz + Math.sin(a) * 1.6, 0, 1, 0);
    // 軸ごと回る部分
    const head = new THREE.Group(); head.userData.keepGroup = true;
    head.position.set(px, 0, pz); root.add(head);
    // 軸：黒い樹脂の円筒。メダルの通る口（縦の細い窓）が、席側と奥側にあく。上にメッキの輪と、丸い蓋
    cyl(head, 1.2, 1.2, yTop - 2.6, resin, 0, (yTop + 2.6) / 2, 0, lite ? 16 : 32, true);
    cyl(head, 1.3, 1.3, 0.22, chrome, 0, yTop - 0.5, 0);
    cyl(head, 0.9, 1.22, 0.4, resin, 0, yTop + 0.2, 0);
    for (const sz of [-1, 1]) box(head, 0.5, 2.9, 0.06, anodized, 0, yIn + 1.35, sz * 1.19); // 口のまわりの金具
    // 内側の溝：2 枚の板と底。板どうしは、間隔を決める筒とねじで留める
    for (const sx of [-1, 1]) mk(head, plateG, steel, sx * (PLATE_GAP + 0.025) - 0.025, 0, 0, true);
    mk(head, floorG, steel, 0, 0, 0);
    const bolts = lite ? [4.5, 14, 22] : [2.3, 6.0, 9.2, 12.4, 15.9, 19.4, 22.9];
    for (const s of bolts) {
      const y = laneFloor(s) - 0.2;
      const b = cyl(head, 0.09, 0.09, 2 * PLATE_GAP + 0.2, anodized, 0, y, -s, 6); b.rotation.z = Math.PI / 2;
      if (!lite) for (const sx of [-1, 1]) { const hd = cyl(head, 0.13, 0.13, 0.05, chrome, sx * (PLATE_GAP + 0.09), y, -s, 8); hd.rotation.z = Math.PI / 2; }
    }
    // 上の縁の折り返し（低い板の上の縁に沿う、細い帯）と、段の所の当て金
    const sA = S_TALL + 0.9, sB = A.LEN - 0.4, hemLen = sB - sA, hemY = (laneFloor(sA) + laneFloor(sB)) / 2 + 1.75, hemTilt = Math.atan2(laneFloor(sA) - laneFloor(sB), hemLen);
    for (const sx of [-1, 1]) { const h = box(head, 0.14, 0.05, hemLen, steel, sx * (PLATE_GAP + 0.09), hemY, -(sA + sB) / 2); h.rotation.x = -hemTilt; }
    for (const sx of [-1, 1]) box(head, 0.05, 1.3, 0.7, anodized, sx * (PLATE_GAP + 0.07), laneFloor(S_TALL) + 2.2, -S_TALL - 0.2);
    // 席側：黒い腕と、メッキの半円の受け皿。先に、黒い握り
    const [t0, t1] = TROUGH, tr = L.COIN_R + 0.2;
    const tg = new THREE.CylinderGeometry(tr, tr, t1 - t0, lite ? 10 : 24, 1, true, Math.PI / 2, Math.PI); tg.rotateX(-Math.PI / 2);
    mk(head, tg, troughMat, 0, yIn + tr - 0.04, (t0 + t1) / 2, true);
    const lipG = new THREE.RingGeometry(0.0, tr, lite ? 10 : 24, 1, Math.PI, Math.PI); mk(head, lipG, troughMat, 0, yIn + tr - 0.04, t1); // 先の端をふさぐ半月の板
    box(head, 1.5, 0.55, t1 - 1.0, resin, 0, yIn - 0.42, (t1 + 1.0) / 2, true);
    for (const sx of [-1, 1]) box(head, 0.16, 1.3, t1 - t0 - 0.6, resin, sx * (tr + 0.1), yIn + 0.3, (t0 + t1) / 2);
    const grip = cyl(head, 0.36, 0.42, 2.0, resin, 0, yIn - 0.4, t1 + 0.75, 12, true); grip.rotation.x = Math.PI / 2 - 0.5;
    cyl(head, 0.5, 0.5, 0.3, chrome, 0, yIn - 0.4 + Math.sin(0.5) * 0.0, t1 + 0.05, 12).rotation.x = Math.PI / 2;
    mergeStatic(head);
    head.rotation.y = side * 0.3;
    return { side, head };
  });
}

// 溝の中を転がっているメダル（自分の席だけ）。物理のメダルになる前の、見た目だけのメダル。立ったまま、進んだ距離のぶんだけ回る
export class LaneCoins {
  constructor(coinTex, max = 24) {
    const mat = new THREE.MeshStandardMaterial({ map: coinTex.color, normalMap: coinTex.normal, roughnessMap: coinTex.orm, metalnessMap: coinTex.orm, roughness: 1, metalness: 1, envMapIntensity: 1.12 });
    const mesh = (this.mesh = new THREE.InstancedMesh(buildCoinGeometry(28), mat, max));
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.max = max; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  // state = worker から届いた並び（レーンごとに [yaw, メダルの位置…]）
  update(state) {
    let n = 0;
    state.forEach((l, k) => {
      const side = k ? 1 : -1, yaw = l[0];
      for (let i = 1; i < l.length && n < this.max; i++) {
        const p = lanePoint(side, yaw, l[i]);
        this._p.set(p.x, p.y + L.COIN_R + 0.02, p.z);
        // 軸を、進む向きに直角な水平の向きへ倒し、そのまわりに、進んだ距離 ÷ 半径 だけ回す（縁で転がる）
        this._q.setFromEuler(this._e.set(l[i] / L.COIN_R, Math.atan2(p.dx, p.dz), Math.PI / 2));
        this.mesh.setMatrixAt(n++, this._m.compose(this._p, this._q, this._one));
      }
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
