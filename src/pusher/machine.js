// 六角形の筐体ぜんたい：中央の塔と看板、オーブの筒、隣の席（見た目だけ）、奥の席（外枠だけ）。
import * as THREE from 'three';
import { L, trayFrontZ } from './layout.js';
import { ledStrip, themeColor, ledTime, THEME_SPEED } from './leds.js';
import { buildStation, buildShell, buildFrontGlass, glassMaterial } from './cabinet.js';
import { buildCoinGeometry } from './coins.js';
import { orbGeometryLite, orbMaterial, TubeOrbs } from './orbs.js';
import * as TX from './textures.js';
import { mergeStatic } from './merge.js';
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
  const SIGN_A = 22, SY0 = 29.3, SY1 = 36.1, sw = 2 * SIGN_A * Math.tan(Math.PI / 6);
  hex(SIGN_A - 0.15, SY0 - 0.9, SY1 + 0.9, black);
  // 看板の下の、塔の足もと（将来のボール抽選の場所。いまは暗い台だけ）
  hex(26, -10, 8, black);
  const art = TX.signArt(renderer);
  const signMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.85, roughness: 0.1 });
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Group(); f.rotation.y = (i * Math.PI) / 3; g.add(f);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.5, SY1 - SY0), signMat);
    face.position.set(0, (SY0 + SY1) / 2, SIGN_A); f.add(face);
    // 上下のメッキの枠と、流れる LED
    for (const [y, h] of [[SY0 - 0.2, 0.4], [SY1 + 0.2, 0.4]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sw, h, 0.7), chrome); b.position.set(0, y, SIGN_A + 0.1); f.add(b); }
    for (const [y, ph] of [[SY0 - 0.85, 0], [SY1 + 0.85, 1.6]]) { const l = ledStrip({ w: sw - 0.6, h: 0.8, count: 26, speed: 2.8, phase: ph + i, gain: 5, wave: 0.55, white: 0.35 }); l.position.set(0, y, SIGN_A + 0.02); f.add(l); }
    // 角の柱（看板どうしの合わせ目）
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, SY1 - SY0 + 2.6, 12), chrome);
    post.position.set(sw / 2, (SY0 + SY1) / 2, SIGN_A); f.add(post);
    // てっぺんの灯り（庇の穴から上へ抜ける）
    const lant = ledStrip({ w: 2 * 13 * Math.tan(Math.PI / 6) - 0.3, h: 5.4, count: 9, speed: 1.4, phase: i * 1.05, gain: 3.6, wave: 0.9, white: 0.2 });
    lant.position.set(0, SY1 + 4.2, 13); f.add(lant);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2 * 13 * Math.tan(Math.PI / 6) + 0.4, 0.5, 0.8), chrome);
    cap.position.set(0, SY1 + 1.35, 13.1); f.add(cap);
    // 看板の下面の白い灯り（液晶の枠の上を照らして見える）
    const under = ledStrip({ w: sw - 2, h: 1.0, count: 20, mode: 2, gain: 3.5 });
    under.rotation.x = Math.PI / 2; under.position.set(0, SY0 - 0.92, SIGN_A - 1.2); f.add(under);
  }
  hex(12.9, SY1 + 0.9, L.WALL_TOP + 5, black);
  return mergeStatic(g);
}

// オーブがたまる筒：ガラスの筒、メッキの台と笠、まわりの 3 本の支柱、足もとの光る輪
export function buildTube(envCube, layerGlass) {
  const g = new THREE.Group();
  g.position.set(L.TUBE_X, 0, L.TUBE_Z);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.07 });
  const y0 = L.DECK_Y, base = y0 + 1.5, top = L.TUBE_Y - L.BALL_R + 5 * (L.BALL_R * 2 + 0.04) + 1.4, R = L.TUBE_R + 0.2;
  const cyl = (r0, r1, h, y, mat = chrome, seg = 32) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat); m.position.y = y; g.add(m); return m; };
  cyl(3.5, 3.8, 0.6, y0 + 0.3);
  cyl(2.7, 3.3, 0.5, y0 + 0.85);
  cyl(R + 0.25, R + 0.3, 0.45, base - 0.2);
  cyl(R + 0.3, R + 0.25, 0.5, top + 0.25);
  cyl(1.2, R + 0.2, 1.0, top + 1.0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), chrome); knob.position.y = top + 1.9; g.add(knob);
  for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * Math.PI * 2) / 3; const rod = cyl(0.14, 0.14, top - base, (top + base) / 2, chrome, 8); rod.position.x = Math.cos(a) * (R + 0.42); rod.position.z = Math.sin(a) * (R + 0.42); }
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.42, 0.12, 8, 40), chrome); midRing.rotation.x = Math.PI / 2; midRing.position.y = (top + base) / 2; g.add(midRing);
  // 足もとの光る輪と、筒の底の明かり
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.8, 2.4) });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.17, 10, 48), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = y0 + 0.72; g.add(ring);
  const discMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.5, 1.2) });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R - 0.1, 32), discMat); disc.rotation.x = -Math.PI / 2; disc.position.y = base + 0.04; g.add(disc);
  // ガラスの筒
  const glassMat = glassMaterial(envCube, { gain: 0.9, lod: 0, smear: 0.5, tint: 1 });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(R, R, top - base, 40, 1, true), glassMat);
  mergeStatic(g);
  glass.position.y = (top + base) / 2; glass.renderOrder = 9; glass.layers.set(layerGlass); g.add(glass);
  const state = { glow: 0, target: 0 };
  const tmp = new THREE.Color();
  return {
    group: g, ring, glassMat, state,
    setFull(on) { state.target = on ? 1 : 0; },
    update(dt) {
      state.glow += (state.target - state.glow) * (1 - Math.exp(-dt * 8));
      const k = state.glow, blink = 0.6 + 0.4 * Math.sin(ledTime.value * 22);
      themeColor(ledTime.value * THEME_SPEED + 0.1, tmp);
      ringMat.color.setRGB(tmp.r * 2.2 + k * 4 * blink, tmp.g * 2.2 + k * 3.2 * blink, tmp.b * 2.2 + k * 1.5 * blink);
      discMat.color.setRGB(0.25 + k * 3 * blink, 0.5 + k * 2.4 * blink, 1.2 + k * 1.0 * blink);
      glassMat.uniforms.uGlow.value.setRGB(0.16 * k * blink, 0.12 * k * blink, 0.04 * k * blink);
    },
  };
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
    const back = L.BACK_Z + L.COIN_R + 0.1;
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
  const st = buildStation(renderer, occlusion, { lite: true, screenTexture, sideGlassMat, lcdGlassMat });
  inner.add(st.root);
  inner.add(buildFrontGlass(frontGlassMat));
  const pile = piles[pileIndex % piles.length];
  const coins = new NeighborCoins(coinTex, pile, dir * 1.27 + 0.6);
  inner.add(coins.mesh);
  for (const b of pile.balls) {
    const m = new THREE.Mesh(orbGeometryLite, orbMaterial(b[3]));
    m.position.set(b[0], b[1], b[2]); inner.add(m);
  }
  const tube = buildTube(envCube, NEIGHBOR_LAYER);
  inner.add(tube.group);
  const tubeOrbs = new TubeOrbs(tube.group, 5, NEIGHBOR_LAYER);
  for (let k = 0; k < (dir < 0 ? 3 : 1); k++) { tubeOrbs.add((k * 2 + (dir < 0 ? 1 : 0)) % 4); }
  for (let k = 0; k < 90; k++) tubeOrbs.update(1 / 60); // 落ち着かせておく
  pivot.traverse((ob) => {
    if (!ob.isMesh) return;
    ob.layers.set(NEIGHBOR_LAYER);
    // 隣の席の LED は、自分の席の演出（当たり・リーチ）につられない
    const t = ob.geometry.attributes.aLedTint;
    if (t) { for (let i = 0; i < t.count; i++) t.setW(i, 0); t.needsUpdate = true; }
  });
  // この席のフィールドを照らす明かり（影は落とさない）
  const light = new THREE.SpotLight(0xfff4e6, 900, 95, 0.6, 0.6, 2);
  light.position.set(0, L.WALL_TOP - 0.6, -2);
  light.target.position.set(0, 0, 1);
  inner.add(light, light.target);
  return {
    pivot, station: st, coins, tube, light, dir,
    update(t, dt, animate) {
      st.tray.position.z = coins.update(t, animate);
      tube.update(dt);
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
