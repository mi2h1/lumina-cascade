// メダルプッシャーの見本：組み立てと、毎フレームの進行。
import * as THREE from 'three';
import { L } from './layout.js';
import { ODDS } from './odds.js';
import { HeightOcclusion, OCC_LAYER } from './occlusion.js';
import { Coins, buildCoinGeometry } from './coins.js';
import { buildStation, buildFrontGlass, buildRoom, glassMaterial } from './cabinet.js';
import { buildTower, buildTube, buildNeighbor, buildFarShells, NEIGHBOR_LAYER } from './machine.js';
import { SlotScreen } from './slotscreen.js';
import { orbGeometry, orbMaterial, orbTime, ORB_COLORS, TubeOrbs } from './orbs.js';
import { ledTime, ledFever, ledReach } from './leds.js';
import { createPost } from './post.js';
import { PusherAudio } from './audio.js';

const COIN_LAYER = 1; // メダルとオーブとガラス（映り込みの撮影には写さない）
const params = new URLSearchParams(location.search);

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const DPR_CAP = +(params.get('dpr') || 1.75);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
// 確認用：?size=1920x1080 で描画の大きさを固定できる
const fixedSize = (params.get('size') || '').split('x').map(Number);
const viewSize = () => (fixedSize.length === 2 && fixedSize[0] > 0 ? fixedSize : [window.innerWidth, window.innerHeight]);
renderer.setSize(...viewSize(), false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010102);
const camera = new THREE.PerspectiveCamera(40, viewSize()[0] / viewSize()[1], 2, 1500);
camera.layers.enable(COIN_LAYER);
camera.layers.enable(NEIGHBOR_LAYER);

// ---- 店内（映り込み用）と、その静止した環境マップ ----
const room = buildRoom(renderer);
scene.add(room);
const roomCubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
{
  const cc = new THREE.CubeCamera(5, 1500, roomCubeRT);
  cc.position.set(0, 60, 60);
  cc.update(renderer, scene);
}
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = pmrem.fromCubemap(roomCubeRT.texture);
scene.environment = envRT.texture;
// 台の中から周りを撮る環境マップ（ぼかしてメダルの映り込みに、そのままガラスの映り込みに使う）
const envCubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });

// ---- ガラスの素材 ----
const frontGlassMat = glassMaterial(roomCubeRT.texture, { gain: 0.8, lod: 4.5 });
const sideGlassMat = glassMaterial(envCubeRT.texture, { gain: 0.36, lod: 0, smear: 0.8, tint: 1 });
const lcdGlassMat = glassMaterial(roomCubeRT.texture, { gain: 0.5, lod: 3.5, smear: 0.5 });

// ---- 液晶の映像 ----
const screen = new SlotScreen(renderer, { width: 1024, height: 512 });
const sideScreens = [new SlotScreen(renderer, { width: 512, height: 256, attract: true, seed: 3 }), new SlotScreen(renderer, { width: 512, height: 256, attract: true, seed: 8 })];

// ---- 自分の席 ----
const occlusion = new HeightOcclusion(renderer);
const cab = buildStation(renderer, occlusion, { screenTexture: screen.texture, sideGlassMat, lcdGlassMat });
scene.add(cab.root);
for (const g of [...cab.sideGlass, cab.lcd.glass]) g.layers.set(COIN_LAYER);
const glass = buildFrontGlass(frontGlassMat);
glass.layers.set(COIN_LAYER);
scene.add(glass);

const coins = new Coins(renderer, occlusion);
coins.mesh.layers.set(COIN_LAYER);
coins.mesh.layers.enable(OCC_LAYER);
scene.add(coins.mesh);

// 操作部の受け皿に出てきたメダル（飾り。動かない）
{
  const mat = new THREE.MeshStandardMaterial({ map: coins.tex.color, normalMap: coins.tex.normal, roughnessMap: coins.tex.orm, metalnessMap: coins.tex.orm, roughness: 1, metalness: 1 });
  const n = 17, mesh = new THREE.InstancedMesh(buildCoinGeometry(28), mat, n);
  let seed = 77; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  const placed = [];
  for (let i = 0; i < n; i++) {
    // 右寄りに寄せて置き、重なった所は 1 枚ぶん上へ、少し傾けて載せる
    const x = 1.5 + (rnd() - 0.35) * 11, z = L.SILL_Z + 11 + (rnd() - 0.5) * 5.6;
    let level = 0;
    for (const o of placed) if (Math.hypot(o.x - x, o.z - z) < 2.3) level = Math.max(level, o.level + 1);
    placed.push({ x, z, level });
    e.set((level ? (rnd() - 0.5) * 0.22 : 0) + (rnd() < 0.5 ? Math.PI : 0), rnd() * 6.28, level ? (rnd() - 0.5) * 0.22 : 0);
    mesh.setMatrixAt(i, m.compose(p.set(x, 0.8 + 0.08 + 0.09 + level * 0.2, z), q.setFromEuler(e), one));
    const v = 0.72 + rnd() * 0.25; mesh.setColorAt(i, col.setRGB(v, v * 0.985, v * 0.95));
  }
  scene.add(mesh);
}

// ---- 六角形の残り：塔、奥の席の外枠、両隣の席（見た目だけ）----
scene.add(buildTower(renderer));
scene.add(buildFarShells(renderer));
const neighbors = [-1, 1].map((dir, i) => {
  const n = buildNeighbor(renderer, occlusion, dir, { screenTexture: sideScreens[i].texture, sideGlassMat, lcdGlassMat, frontGlassMat, envCube: envCubeRT.texture, coinTex: coins.tex, pileIndex: i });
  scene.add(n.pivot);
  return n;
});

// ---- オーブの筒（自分の右隣に立つ）----
const tube = buildTube(envCubeRT.texture, COIN_LAYER);
scene.add(tube.group);
const tubeOrbs = new TubeOrbs(tube.group, ODDS.TUBE_SIZE, COIN_LAYER);

// ---- 照明：庇の白い LED バー（奥が主、手前が補助）----
const key = new THREE.SpotLight(0xfff4e6, 1500, 100, 0.56, 0.55, 2);
key.position.set(0, L.WALL_TOP - 0.6, -7);
key.target.position.set(0, 0, 1.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 16; key.shadow.camera.far = 70;
key.shadow.bias = -0.00025; key.shadow.normalBias = 0.012; key.shadow.radius = 2.5;
const fill = new THREE.SpotLight(0xe6f0ff, 380, 100, 0.6, 0.6, 2);
fill.position.set(0, L.WALL_TOP - 0.6, 8);
fill.target.position.set(0, 0, -3);
fill.castShadow = true;
fill.shadow.mapSize.set(1024, 1024);
fill.shadow.camera.near = 16; fill.shadow.camera.far = 70;
fill.shadow.bias = -0.0004; fill.shadow.normalBias = 0.015; fill.shadow.radius = 3;
scene.add(key, key.target, fill, fill.target);
// 液晶の明かり：画面の色で、上段のメダルをうっすら照らす
const lcdLight = new THREE.SpotLight(0x3355ff, 90, 60, 1.0, 0.8, 2);
lcdLight.position.set(0, L.LCD_Y, L.BACK_Z + 1.5);
lcdLight.target.position.set(0, 0, 2);
scene.add(lcdLight, lcdLight.target);

// ---- フィールドのオーブ ----
const BALL_POOL = ODDS.ORBS_ON_FIELD_MAX + 1, BALL_LIGHTS = 4;
const balls = Array.from({ length: BALL_POOL }, () => {
  const mesh = new THREE.Mesh(orbGeometry, orbMaterial(0));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.layers.set(COIN_LAYER); mesh.layers.enable(OCC_LAYER);
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
});
const ballLights = Array.from({ length: BALL_LIGHTS }, () => { const l = new THREE.PointLight(0xffffff, 0, 13, 2); scene.add(l); return l; });

// ---- 映り込み：台の中から周りを撮り、ぼかして環境マップにする（LED の流れも映る）----
const envCam = new THREE.CubeCamera(1, 1500, envCubeRT);
envCam.position.set(0, 7, 0);
scene.add(envCam);
function updateEnvironment() {
  const auto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  // 店内は、最初に撮っておいた絵を背景として使う（毎回描き直さない）
  const bg = scene.background;
  room.visible = false; scene.background = roomCubeRT.texture;
  envCam.update(renderer, scene);
  room.visible = true; scene.background = bg;
  envRT = pmrem.fromCubemap(envCubeRT.texture, envRT);
  scene.environment = envRT.texture;
  renderer.shadowMap.autoUpdate = auto;
}

// 腰板の鏡：本番の視点のときだけ描き直す。互いを映し合わない（描く回数を増やさない）。隣の席とガラスは映さない
const hideInMirror = [glass, ...cab.sideGlass, cab.lcd.glass];
cab.mirrors.forEach((m, i) => {
  const other = cab.mirrors[1 - i], orig = m.onBeforeRender;
  m.layers.set(COIN_LAYER); // 映り込みの撮影には写さない（下のステンレス板が写る）
  m.onBeforeRender = function (r, s, cam) {
    if (cam !== camera) return;
    this.getReflectionCamera(cam).layers.disable(NEIGHBOR_LAYER);
    other.visible = false; for (const g of hideInMirror) g.visible = false;
    const bg = scene.background;
    room.visible = false; scene.background = roomCubeRT.texture;
    orig.call(this, r, s, cam);
    room.visible = true; scene.background = bg;
    other.visible = true; for (const g of hideInMirror) g.visible = true;
  };
});

const post = createPost(renderer, scene, camera);

// ---- 重い環境のための段階的な軽量化（60fps を保てないときだけ、1段ずつ下げる。?q=0〜3 で固定）----
// 0：すべて。1：解像度を下げ、隣の席の液晶とメダルの動きを間引く。2：腰板の鏡をやめ、隣の席のメダルを止めて明かりも消す。
// 3：被写界深度をやめ、隣の席のメダルを半分にし、映り込みの更新を減らす
const noSide = params.has('noside'); // 確認用：隣の席を消す（重さの比較）
const quality = { level: 0, envEvery: 2, sideScreenEvery: 2, sideCoinEvery: 1, slowFor: 0, fixed: params.has('q') };
function setQuality(level) {
  quality.level = level;
  const dpr = Math.min(window.devicePixelRatio || 1, [DPR_CAP, 1.25, 1, 0.85][level]);
  if (dpr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(dpr);
    post.composer.setPixelRatio(dpr);
  }
  for (const m of cab.mirrors) m.visible = level < 2;
  post.dof.enabled = level < 3;
  quality.envEvery = level < 3 ? 2 : 4;
  quality.sideScreenEvery = [2, 4, 8, 12][level];
  quality.sideCoinEvery = [1, 2, 0, 0][level]; // 0 = 動かさない
  for (const n of neighbors) {
    n.light.intensity = level < 2 && !noSide ? 900 : 0;
    n.coins.mesh.material.envMapIntensity = level < 2 ? 1.15 : 1.9; // 明かりを消したぶん、映り込みで見せる
    n.coins.mesh.count = level < 3 ? n.coins.pile.coins.length : Math.floor(n.coins.pile.coins.length / 2);
  }
}
if (noSide) for (const n of neighbors) { n.pivot.visible = false; n.light.intensity = 0; }
if (quality.fixed) setQuality(Math.max(0, Math.min(3, +params.get('q') || 0)));
function watchFrameRate(dt) {
  if (quality.fixed || loopMode !== 'raf' || quality.level >= 3 || frame < 120 || document.hidden) return;
  // 48fps を下回る状態が 2 秒続いたら 1 段下げる
  // 極端に間が空いたフレーム（画面が裏に回って止められている等）は、重さのせいではないので数えない
  if (dt > 0.125) return;
  quality.slowFor = dt > 1 / 48 ? quality.slowFor + dt : Math.max(0, quality.slowFor - dt * 2);
  if (quality.slowFor > 2) { quality.slowFor = 0; setQuality(quality.level + 1); }
}

// ---- 視点：席の少し後ろから。フィールドが主役で、奥に液晶と塔の看板、両端に隣の席が入る ----
// zoom = 0 が引き、1 が寄り（メダルの質感を見る）。縦長の画面では、フィールドの幅が収まるところまで離れる
const view = { yaw: 0, pitch: 0, zoom: 0, tYaw: 0, tPitch: 0, tZoom: 0, swayX: 0, swayY: 0, tSwayX: 0, tSwayY: 0 };
const VIEW = {
  far: { t: new THREE.Vector3(0, 11.2, -6), pitch: 0.30, dist: 63, fov: 42 },
  near: { t: new THREE.Vector3(0, 1.2, 2.2), pitch: 0.66, dist: 37, fov: 40 },
  tall: { t: new THREE.Vector3(0, 11, -4), pitch: 0.41, dist: 96, fov: 46 }, // 縦長のときの引き
};
const tmpT = new THREE.Vector3(), focusP = new THREE.Vector3();
const lerp = (a, b, k) => a + (b - a) * k;
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 7);
  view.yaw += (view.tYaw - view.yaw) * k; view.pitch += (view.tPitch - view.pitch) * k; view.zoom += (view.tZoom - view.zoom) * k;
  view.swayX += (view.tSwayX - view.swayX) * k * 0.5; view.swayY += (view.tSwayY - view.swayY) * k * 0.5;
  const aspect = camera.aspect, z = view.zoom;
  // 縦長の度合い（0 = 横長、1 = スマホの縦持ち）
  const tall = Math.max(0, Math.min(1, (1.25 - aspect) / 0.7));
  const F = VIEW.far, N = VIEW.near, T = VIEW.tall;
  const fov = lerp(lerp(F.fov, T.fov, tall), N.fov + tall * 6, z);
  if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // フィールドの幅（＋少し）が画面に収まる距離
  const fit = (20.5 / Math.tan((fov * Math.PI) / 360)) / aspect;
  const farDist = Math.max(lerp(F.dist, T.dist, tall), fit + 6);
  const nearDist = Math.max(N.dist, fit * 0.62);
  const dist = lerp(farDist, nearDist, z);
  const p = lerp(lerp(F.pitch, T.pitch, tall), N.pitch + tall * 0.12, z) + view.pitch, y = view.yaw;
  tmpT.copy(F.t).lerp(T.t, tall).lerp(N.t, z);
  tmpT.x += view.swayX * 0.4;
  camera.position.set(tmpT.x + Math.sin(y) * Math.cos(p) * dist + view.swayX * 1.6, tmpT.y + Math.sin(p) * dist + view.swayY * 1.2, tmpT.z + Math.cos(y) * Math.cos(p) * dist);
  camera.lookAt(tmpT);
  // ピントはフィールドの手前寄りに合わせる
  focusP.set(tmpT.x * 0.5, 1.0, 3.5);
  post.dof.focus = camera.position.distanceTo(focusP);
  post.dof.strength = lerp(0.55, 1, z);
}

// ---- 状態 ----
const game = { credit: 100, win: 0, inserted: 0, lost: 0, hold: 0, tube: 0, orbsWon: 0, lastWin: null };
cab.displays.credit.set(game.credit);
cab.displays.win.set(game.win);
const audio = new PusherAudio();
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let ready = false, busy = false, pendingDt = 0, latest = null;
const stats = { fps: 0, frameMs: 0, physMs: 0, coins: 0, frames: 0, minFps: 999, worst: 0 };
let prevTrayZ = L.TRAY_MID, simTime = 0;
const later = []; // 少し待ってから起こすこと（{ t, fn }）。画面の時計で数える
const after = (sec, fn) => later.push({ t: sec, fn });

// スロットと筒の出来事を、画面と音に反映する
function onGameEvent(ev) {
  switch (ev.type) {
    case 'checker': {
      const g = cab.gates[ev.gate]; if (g) g.flash = 1;
      screen.setHold(ev.hold, !ev.full);
      audio.checker(g ? g.x : 0, ev.full);
      break;
    }
    case 'spin': screen.setHold(ev.hold); screen.spin(ev); audio.spinStart(ev.times); break;
    case 'stop': audio.reelStop(ev.reel); break;
    case 'reach': screen.reach(); audio.reach(ev.tier, screen.spinInfo ? screen.spinInfo.times[1] - screen.spinInfo.times[2] : 3); break;
    case 'win': screen.win(ev); audio.win(ev.tier); game.lastWin = ev; break;
    case 'lose': screen.lose(); if (ev.reach) audio.reachMiss(); break;
    case 'idle': screen.idle(); screen.setHold(ev.hold); break;
    case 'tube':
      if (ev.reset) { tubeOrbs.drain(); tube.setFull(false); screen.setTube(ev.count); audio.tubeDrain(); }
      // 落としたオーブは、台の中を通って少しあとに筒へ入ってくる
      else after(0.9, () => { tubeOrbs.add(ev.color); if (!tubeOrbs.busy) screen.setTube(tubeOrbs.items.length); });
      break;
    case 'tubeFull': after(ODDS.TIME.tubeDelay, () => { tubeOrbs.full(); tube.setFull(true); screen.setTube(ODDS.TUBE_SIZE); screen.tubeFull({ coins: ev.coins, duration: ev.duration - ODDS.TIME.tubeDelay }); audio.tubeFull(); }); break;
  }
}
tubeOrbs.onLand = (i) => audio.orbLand(i);

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'ready') { ready = true; return; }
  if (m.type === 'probe') { window.__pusher.lastProbe = m.data; return; }
  if (m.type !== 'state') return;
  busy = false;
  latest = m;
  simTime = m.time;
  stats.physMs += (m.ms - stats.physMs) * 0.05;
  for (const ev of m.events) {
    if (ev.type === 'coin') {
      if (ev.win) { game.win++; game.credit++; audio.payout(ev.x); } else { game.lost++; audio.lost(ev.x); }
    } else if (ev.type === 'ball') {
      if (ev.win) { game.orbsWon++; audio.orbWon(ev.x); } else audio.lost(ev.x);
    } else if (ev.type === 'payout') audio.insert(ev.x, 0.55);
    else if (ev.type === 'orbIn') audio.orbIn(ev.x);
  }
  for (const ev of m.game) onGameEvent(ev);
  game.hold = m.hold; game.tube = m.tube;
  for (const im of m.impacts) audio.impact(im.x, im.s, im.ball);
  cab.displays.credit.set(game.credit);
  cab.displays.win.set(game.win);
};

// ---- 操作 ----
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
const dropPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -L.TRAY_TOP);
let lastInsert = 0;
function insertAt(clientX, clientY) {
  const now = performance.now();
  if (!ready || now - lastInsert < 95) return;
  if (game.credit <= 0) game.credit = 100; // 見本なので、無くなったら補充する
  lastInsert = now;
  const rect = el.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const x = ray.ray.intersectPlane(dropPlane, hit) ? hit.x : ndc.x * 16;
  game.credit--; game.inserted++;
  cab.displays.credit.set(game.credit);
  worker.postMessage({ type: 'insert', x });
  audio.insert(x);
}
const pointers = new Map();
let drag = null, pinch = 0;
const el = renderer.domElement;
const hint = document.getElementById('hint');
// 見回す：始めた位置からの動きを、向きに変える
const startLook = (x, y) => ({ x, y, moved: 0, yaw: view.tYaw, pitch: view.tPitch });
function look(from, x, y) {
  view.tYaw = Math.max(-0.3, Math.min(0.3, from.yaw - (x - from.x) * 0.0022));
  view.tPitch = Math.max(-0.2, Math.min(0.24, from.pitch + (y - from.y) * 0.0022));
}

// マウス：左ボタンはメダルを入れるだけ（視点は動かさない）、右ドラッグで見回す
let mouseLook = null;
el.addEventListener('mousedown', (e) => {
  audio.start();
  if (e.button === 0) { insertAt(e.clientX, e.clientY); hint.classList.remove('show'); }
  else if (e.button === 2) { mouseLook = startLook(e.clientX, e.clientY); hint.classList.remove('show'); }
});
window.addEventListener('mousemove', (e) => {
  if (mouseLook && !(e.buttons & 2)) mouseLook = null; // 画面の外でボタンを離したとき
  if (mouseLook) look(mouseLook, e.clientX, e.clientY);
});
window.addEventListener('mouseup', (e) => { if (e.button === 2) mouseLook = null; });
window.addEventListener('blur', () => { mouseLook = null; });
el.addEventListener('contextmenu', (e) => e.preventDefault());

// 指・ペン：タップでメダルを入れる、なぞって見回す、2 本指で寄る
el.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  e.preventDefault(); // あとから届く代わりのマウス操作を止める（二重に入るのを防ぐ）
  audio.start();
  el.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = startLook(e.clientX, e.clientY);
  else if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; }
});
el.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    view.tZoom = Math.max(0, Math.min(1, view.tZoom + (d - pinch) / 300)); pinch = d;
  } else if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 7) look(drag, e.clientX, e.clientY);
  }
});
const endPointer = (e) => {
  if (!pointers.has(e.pointerId)) return;
  if (drag && pointers.size === 1 && drag.moved <= 7 && e.type === 'pointerup') insertAt(e.clientX, e.clientY);
  pointers.delete(e.pointerId);
  if (pointers.size === 0) drag = null;
  hint.classList.remove('show');
};
el.addEventListener('pointerup', endPointer);
el.addEventListener('pointercancel', endPointer);
el.addEventListener('wheel', (e) => { e.preventDefault(); view.tZoom = Math.max(0, Math.min(1, view.tZoom - e.deltaY * 0.0012)); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { audio.start(); insertAt(window.innerWidth * (0.38 + Math.random() * 0.24), window.innerHeight * 0.55); e.preventDefault(); }
});
const soundBtn = document.getElementById('sound');
soundBtn.addEventListener('click', () => { audio.start(); audio.setMuted(!audio.muted); soundBtn.textContent = audio.muted ? '音：切' : '音：入'; });
window.addEventListener('resize', () => {
  const [w, h] = viewSize();
  renderer.setSize(w, h, false);
  post.composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});

// ---- 毎フレーム ----
let lastTime = performance.now();
let frame = 0, shown = false, fpsAcc = 0, fpsN = 0;
// 確認用の回し方：?timer = タイマーで 60 回/秒（画面が裏でも進む）、?bench = 休まず回して 1 フレームの重さを測る
const loopMode = params.has('bench') ? 'bench' : params.has('timer') ? 'timer' : 'raf';
const benchChannel = new MessageChannel();
benchChannel.port1.onmessage = () => tick();
let nextTimer = performance.now();
function schedule() {
  if (loopMode === 'raf') requestAnimationFrame(tick);
  else if (loopMode === 'bench') benchChannel.port2.postMessage(0);
  else { nextTimer = Math.max(nextTimer + 1000 / 60, performance.now() - 50); setTimeout(tick, Math.max(0, nextTimer - performance.now())); }
}
const gateBase = new THREE.Color(2.4, 1.3, 0.25);
function tick() {
  schedule();
  const t0 = performance.now();
  const dt = loopMode === 'bench' ? 1 / 60 : Math.min((t0 - lastTime) / 1000, 0.1);
  lastTime = t0;
  frame++;
  audio.frame();

  // 物理へ時間を渡す（前の結果がまだなら、次にまとめて渡す）
  pendingDt = Math.min(pendingDt + dt, 1 / 20);
  if (ready && !busy) { busy = true; worker.postMessage({ type: 'tick', dt: pendingDt }); pendingDt = 0; }

  if (latest) {
    const m = latest;
    coins.update(m.buf, m.n);
    stats.coins = m.n;
    cab.tray.position.z = m.trayZ;
    audio.setTraySpeed((m.trayZ - prevTrayZ) / Math.max(dt, 1e-3) / 4.6);
    prevTrayZ = m.trayZ;
    for (let i = 0; i < balls.length; i++) {
      const mesh = balls[i], s = m.balls[i];
      mesh.visible = !!s;
      if (s) {
        mesh.position.set(s[0], s[1], s[2]); mesh.quaternion.set(s[3], s[4], s[5], s[6]);
        mesh.material = orbMaterial(s[7]);
      }
      if (i < BALL_LIGHTS) {
        const l = ballLights[i];
        if (s) { l.position.copy(mesh.position); l.color.copy(ORB_COLORS[s[7]]); l.intensity = 24; } else l.intensity = 0;
      }
    }
    latest = null;
  }
  for (let i = later.length - 1; i >= 0; i--) { later[i].t -= dt; if (later[i].t <= 0) { const f = later[i].fn; later.splice(i, 1); f(); } }

  ledTime.value += dt;
  orbTime.value += dt;
  // チェッカーの門：メダルが通ると白く光る
  for (const g of cab.gates) {
    g.flash *= Math.exp(-dt * 5);
    const p = 0.85 + 0.15 * Math.sin(ledTime.value * 5 + g.x);
    g.lamp.color.setRGB(gateBase.r * p + g.flash * 8, gateBase.g * p + g.flash * 7, gateBase.b * p + g.flash * 5);
  }
  tubeOrbs.update(dt);
  tube.update(dt);
  neighbors.forEach((n, i) => {
    const every = quality.sideCoinEvery;
    n.update(simTime, dt, every > 0 && (frame + i) % every === 0);
  });
  updateCamera(dt);
  const t1 = performance.now();
  // 液晶の映像（隣の席のぶんは、交互に間をあけて描く）
  screen.render(dt);
  sideScreens.forEach((s, i) => { s.acc = (s.acc || 0) + dt; if ((frame + i * 3) % quality.sideScreenEvery === 0) { s.render(s.acc); s.acc = 0; } });
  // 当たりとリーチのあいだは、台の LED も一緒に変わる
  ledFever.value = Math.max(screen.u.uWin.value * (screen.u.uTier.value >= 2 ? 1 : 0.55), screen.u.uTubeFull.value * 0.8);
  ledReach.value = screen.u.uReach.value;
  lcdLight.color.copy(screen.glow); lcdLight.intensity = 60 + 260 * (screen.u.uWin.value + screen.u.uFlash.value * 2);
  cab.lcd.spill.color.copy(screen.glow).multiplyScalar(0.5);
  neighbors.forEach((n, i) => n.station.lcd.spill.color.copy(sideScreens[i].glow).multiplyScalar(0.5));
  occlusion.render(scene);
  if (frame % quality.envEvery === 0 || frame < 4) updateEnvironment();
  watchFrameRate(dt);
  post.finish.uniforms.uTime.value = ledTime.value;
  const t2 = performance.now();
  post.composer.render(dt);
  const t3 = performance.now();
  if (stats.onFrame) stats.onFrame(); // 確認用（描いた直後の画面を取り出す）

  if (!shown && ready && frame > 5) {
    shown = true;
    document.getElementById('loading').style.opacity = 0;
    hint.classList.add('show');
    setTimeout(() => hint.classList.remove('show'), 9000);
  }
  // 計測（bench では GPU の処理が終わるまで待って、その時間も含める）
  if (loopMode === 'bench') renderer.getContext().finish();
  const ms = performance.now() - t0;
  stats.parts = [t1 - t0, t2 - t1, t3 - t2, t0 + ms - t3].map((v, i) => (stats.parts ? stats.parts[i] * 0.95 : 0) + v * 0.05);
  stats.frameMs += (ms - stats.frameMs) * 0.05;
  stats.worst = Math.max(stats.worst * 0.995, ms);
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 1) { stats.fps = fpsN / fpsAcc; stats.minFps = Math.min(stats.minFps, stats.fps); fpsAcc = 0; fpsN = 0; }
  stats.frames = frame;
}
tick();

// 確認用（コンソールから状態を見たり、視点を動かしたりできる）
// 例：__pusher.debug({ force: 'seven', hold: 1 }) で大当たりの演出、{ force: 'reach', hold: 1 } でリーチ外れ、{ tube: 5 } で筒をいっぱいにする
const debug = (o) => worker.postMessage({ type: 'debug', ...o });
window.__pusher = { quality, setQuality, game, stats, view, VIEW, renderer, scene, camera, coins, post, key, fill, audio, worker, insertAt, cab, occlusion, balls, screen, sideScreens, neighbors, tube, tubeOrbs, debug, lcdLight };
