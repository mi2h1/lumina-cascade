// 六角形の筐体ぜんたい：中央の塔と看板、オーブの筒、隣の席（見た目だけ）、奥の席（外枠だけ）。
import * as THREE from 'three';
import { L, trayFrontZ } from './layout.js';
import { ledStrip, themeColor, ledTime, THEME_SPEED } from './leds.js';
import { buildStation, buildShell, buildFrontGlass, glassMaterial } from './cabinet.js';
import { buildCoinGeometry } from './coins.js';
import { orbGeometryLite, orbMaterial, SupplyOrbs } from './orbs.js';
import { buildCroon } from './croonview.js';
import { buildTowerBase } from './towerview.js';
import * as TX from './textures.js';
import { mergeStatic, mergeFlat } from './merge.js';
import { buildShipRing } from './ship.js';
import piles from './neighbor-state.json';

export const NEIGHBOR_LAYER = 3; // 隣の席（映り込みの撮影や鏡には写さない）
const COS30 = Math.cos(Math.PI / 6);

// i 番目の席の置き場所（0 = 自分、+1 = 右隣、-1 = 左隣）。塔の中心まわりに 60 度ずつ回す
export function seatGroup(i) {
  const pivot = new THREE.Group();
  pivot.position.set(0, 0, L.CENTER_Z);
  pivot.rotation.y = (i * Math.PI) / 3;
  const inner = new THREE.Group();
  inner.position.z = -L.CENTER_Z;
  pivot.add(inner);
  return { pivot, inner };
}

// 中央の塔：六角形の柱、各席を向いた看板、てっぺんの灯り
export function buildTower(renderer) {
  const g = new THREE.Group();
  g.position.set(0, 0, L.CENTER_Z);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.08 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const hex = (apothem, y0, y1, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(apothem / COS30, apothem / COS30, y1 - y0, 6), mat);
    m.rotation.y = Math.PI / 6; m.position.y = (y0 + y1) / 2; g.add(m); return m;
  };
  // 芯の柱と、看板の裏の箱
  hex(10, -10, L.WALL_TOP + 6, black);
  // 看板は、宝船の走路の上（走路は、液晶の上の高さを塔に沿ってひとまわりする）
  const SIGN_A = 22, SY0 = 35.2, SY1 = 42.0, sw = 2 * SIGN_A * Math.tan(Math.PI / 6);
  hex(SIGN_A - 0.15, SY0 - 0.9, SY1 + 0.9, black);
  // 看板の下の、塔の足もと（将来のボール抽選の場所。いまは暗い台だけ）
  hex(26, -10, 8, black);
  const art = TX.signArt(renderer);
  const signMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.85, roughness: 0.1 });
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Group(); f.rotation.y = (i * Math.PI) / 3; g.add(f);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.5, SY1 - SY0), signMat);
    face.position.set(0, (SY0 + SY1) / 2, SIGN_A); f.add(face);
    // 上下のメッキの枠と、看板を縁取る電球の列（粒の見える電飾は、台の中でここだけ）
    for (const [y, h] of [[SY0 - 0.2, 0.4], [SY1 + 0.2, 0.4]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sw, h, 0.7), chrome); b.position.set(0, y, SIGN_A + 0.1); f.add(b); }
    for (const [y, ph] of [[SY0 - 0.85, 0], [SY1 + 0.85, 1.6]]) { const l = ledStrip({ w: sw - 0.6, h: 0.8, count: 26, kind: 'bulb', speed: 1.6, phase: ph + i, gain: 4.2, idle: 0.22 }); l.position.set(0, y, SIGN_A + 0.02); f.add(l); }
    // 角の柱（看板どうしの合わせ目）
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, SY1 - SY0 + 2.6, 12), chrome);
    post.position.set(sw / 2, (SY0 + SY1) / 2, SIGN_A); f.add(post);
    // てっぺんの灯り（庇の穴から上へ抜ける）
    const lant = ledStrip({ w: 2 * 13 * Math.tan(Math.PI / 6) - 0.3, h: 5.4, count: 5, kind: 'bar', speed: 2, phase: i * 1.05, gain: 2.6, idle: 0.45 });
    lant.position.set(0, SY1 + 4.2, 13); f.add(lant);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2 * 13 * Math.tan(Math.PI / 6) + 0.4, 0.5, 0.8), chrome);
    cap.position.set(0, SY1 + 1.35, 13.1); f.add(cap);
    // 看板の下面の白い灯り（液晶の枠の上を照らして見える）
    const under = ledStrip({ w: sw - 2, h: 0.6, kind: 'tube', gain: 3, idle: 0.5, tint: '#fff0dc' });
    under.rotation.x = Math.PI / 2; under.position.set(0, SY0 - 0.92, SIGN_A - 1.2); f.add(under);
  }
  hex(12.9, SY1 + 0.9, L.WALL_TOP + 7, black);
  // 塔の胴（宝船の走路の内側）：黒い艶の六角の胴。上下にメッキの輪、上の縁に細い管の灯り。走路のレールを受ける腕は、ここから出る
  const DRUM_A = 25.4, DY0 = L.LCD_TOP_Y + 0.9, DY1 = SY0 - 0.9, dw = 2 * DRUM_A * Math.tan(Math.PI / 6);
  hex(DRUM_A, DY0, DY1, black);
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Group(); f.rotation.y = (i * Math.PI) / 3; g.add(f);
    for (const y of [DY0 + 0.15, DY1 - 0.15]) { const b = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.3, 0.3, 0.3), chrome); b.position.set(0, y, DRUM_A + 0.05); f.add(b); }
    const l = ledStrip({ w: dw - 1, h: 0.3, kind: 'tube', phase: i * 0.9, gain: 2.6, idle: 0.4, role: [1, 0, 0] });
    l.position.set(0, DY1 - 0.6, DRUM_A + 0.03); f.add(l);
  }
  g.position.set(0, 0, 0); // レールは台の座標で作るので、塔の位置を戻してから足す
  for (const ch of g.children) ch.position.z += L.CENTER_Z;
  g.add(buildShipRing(renderer, { drumA: DRUM_A }));
  return mergeStatic(g);
}

// 隣の席のメダルの山：焼いておいた並びを、そのまま置く。上段のメダルだけ、押し板の往復に合わせて前後に動かす（物理は回さない）
class NeighborCoins {
  constructor(coinTex, pile, timeOffset) {
    this.pile = pile;
    this.timeOffset = timeOffset;
    const n = pile.coins.length;
    const mat = new THREE.MeshStandardMaterial({ map: coinTex.color, normalMap: coinTex.normal, roughnessMap: coinTex.orm, metalnessMap: coinTex.orm, roughness: 1, metalness: 1, envMapIntensity: 1.15 });
    const mesh = (this.mesh = new THREE.InstancedMesh(buildCoinGeometry(18), mat, n));
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    this.riders = []; // 押し板に乗っているメダル
    let seed = n * 31 + 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    pile.coins.forEach((c, i) => {
      p.set(c[0], c[1], c[2]); q.set(c[3], c[4], c[5], c[6]);
      mesh.setMatrixAt(i, m.compose(p, q, one));
      if (c[1] > L.TRAY_TOP - 0.05 && c[2] < pile.trayZ + 0.4) this.riders.push(i);
      // 上に重なっている枚数ぶん、暗くする（すき間の影の代わり）
      let cover = 0;
      for (const d of pile.coins) { if (d[1] > c[1] + 0.08 && d[1] < c[1] + 1.2) { const dx = d[0] - c[0], dz = d[2] - c[2]; if (dx * dx + dz * dz < 2.2) cover++; } }
      const v = (0.74 + rnd() * 0.24) / (1 + cover * 0.55), w = (rnd() - 0.5) * 0.08;
      mesh.setColorAt(i, col.setRGB(v * (1 + w), v * 0.985, v * (0.95 - w)));
    });
    this.quats = pile.coins.map((c) => new THREE.Quaternion(c[3], c[4], c[5], c[6]));
    this._m = m; this._p = p; this._one = one;
    this.lastZ = null;
  }

  // t = 物理の経過秒。押し板の位置を返す
  update(t, animate = true) {
    const z = trayFrontZ(t + this.timeOffset);
    if (!animate) return z;
    const shift = z - this.pile.trayZ; // いちばん前に出た位置からの後退量（0 以下）
    const back = L.BACK_Z + L.BACK_FACE + L.COIN_R + 0.1;
    const arr = this.mesh.instanceMatrix.array;
    for (const i of this.riders) {
      const c = this.pile.coins[i];
      // 奥の壁に当たるところまでは、押し板と一緒に下がる
      arr[i * 16 + 14] = Math.max(Math.min(c[2], back + (c[2] - back) * 0.25), c[2] + shift);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    return z;
  }
}

// 隣の席を 1 つ作る。dir = +1（右隣）/ -1（左隣）
export function buildNeighbor(renderer, occlusion, dir, { screenTexture, sideGlassMat, lcdGlassMat, frontGlassMat, envCube, coinTex, pileIndex }) {
  const { pivot, inner } = seatGroup(dir);
  const st = buildStation(renderer, occlusion, { lite: true, screenTexture, sideGlassMat, lcdGlassMat, seatNo: ((L.SEAT_NO - 1 + dir + L.SEATS) % L.SEATS) + 1 });
  inner.add(st.root);
  inner.add(buildFrontGlass(frontGlassMat));
  const pile = piles[pileIndex % piles.length];
  const coins = new NeighborCoins(coinTex, pile, dir * 1.27 + 0.6);
  inner.add(coins.mesh);
  for (const b of pile.balls) {
    const m = new THREE.Mesh(orbGeometryLite, orbMaterial(b[3]));
    m.position.set(b[0], b[1], b[2]); inner.add(m);
  }
  new SupplyOrbs(inner, dir < 0 ? [2, 0, 3, 1] : [1, 0, 2, 3], { lite: true }); // 供給の筒（飾り。動かない）
  // 小クルーンの皿と筒（飾り。動かない）。左隣のぶんは、自分の席の左の境に立つ
  inner.add(buildCroon(renderer, { lite: true, balls: dir < 0 ? [1, 3, 0] : [2] }).group);
  inner.add(buildTowerBase(renderer, { lite: true }).group);
  pivot.traverse((ob) => {
    if (!ob.isMesh) return;
    ob.layers.set(NEIGHBOR_LAYER);
    // 隣の席の LED は、自分の席の演出（当たり・リーチ）につられない
    const t = ob.geometry.attributes.aLedTint;
    if (t) { for (let i = 0; i < t.count; i++) t.setW(i, 0); t.needsUpdate = true; }
  });
  mergeFlat(pivot); // 無地の部品をまとめる（隣の席は、押し板のほかは動かない）
  // この席のフィールドを照らす明かり（影は落とさない）
  const light = new THREE.SpotLight(0xfff4e6, 900, 95, 0.6, 0.6, 2);
  light.position.set(0, L.WALL_TOP - 0.6, -2);
  light.target.position.set(0, 0, 1);
  inner.add(light, light.target);
  return {
    pivot, station: st, coins, light, dir,
    update(t, dt, animate) {
      st.tray.position.z = coins.update(t, animate);
    },
  };
}

// 奥の 3 席（外枠だけ）
export function buildFarShells(renderer) {
  const g = new THREE.Group();
  for (const i of [2, 3, 4]) { const { pivot, inner } = seatGroup(i); inner.add(buildShell(renderer)); g.add(pivot); }
  // 映り込みの撮影や鏡には写さない
  g.traverse((ob) => { if (ob.isMesh) ob.layers.set(NEIGHBOR_LAYER); });
  return g;
}
