// メダルプッシャーの見本：組み立てと、毎フレームの進行。
import * as THREE from 'three';
import { L, orbRailPath, shipRoute } from './layout.js';
import { ODDS } from './odds.js';
import { SUPPLY_START } from './sim.js';
import { HeightOcclusion, OCC_LAYER } from './occlusion.js';
import { Coins, buildCoinGeometry } from './coins.js';
import { buildStation, buildFrontGlass, buildRoom, glassMaterial } from './cabinet.js';
import { buildTower, buildNeighbor, buildFarShells, NEIGHBOR_LAYER } from './machine.js';
import { SlotScreen, lcdMaterial } from './slotscreen.js';
import { orbGeometry, orbMaterial, orbTime, ORB_COLORS, SupplyOrbs } from './orbs.js';
import { buildCroon, CV } from './croonview.js';
import { buildTowerBase, buildSubMonitor } from './towerview.js';
import { TOWER } from './tower.js';
import { ledTime, ledFever, ledReach, ledPay, ledDark, ledYoi } from './leds.js';
import { YOI_SHOW } from './yoiart.js';
import { createPost } from './post.js';
import { PusherAudio } from './audio.js';
import { loadFonts } from './lettering.js';
import { step, finish, setSerial, waiting, marks } from './loading.js';
import { FleetView } from './ship.js';
import { LaneCoins } from './lane.js';
import { buildCenter, buildFallsGate, CenterOverlay, CENTER_SHOW, ZV } from './centerview.js';
import { CENTER_DISH } from './croon.js';
import { sjpWord, coinsSprite, plusSprite, missPlate, prewarmCenterArt } from './centerart.js';

// 描き文字に使う書体を先に読む（絵はすべて、このあと canvas に描く）
waiting.mainRead();
await loadFonts();
await step('read', 0);

const ENV_LAYER = 4; // 映り込みの撮影にだけ写すもの（天井の灯りの強い面。目には、控えめな面を別に見せる）
const COIN_LAYER = 1; // メダルとオーブとガラス（映り込みの撮影には写さない）
const params = new URLSearchParams(location.search);
if (+params.get('seat') >= 1 && +params.get('seat') <= L.SEATS) L.SEAT_NO = Math.floor(+params.get('seat')); // 確認用：?seat=2 で、荷舟の補充の樋がある席に座る

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const DPR_CAP = +(params.get('dpr') || 1.75);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
// 確認用：?size=1920x1080 で描画の大きさを固定できる
const fixedSize = (params.get('size') || '').split('x').map(Number);
const viewSize = () => (fixedSize.length === 2 && fixedSize[0] > 0 ? fixedSize : [window.innerWidth, window.innerHeight]);
const parallel = renderer.extensions.has('KHR_parallel_shader_compile'); // シェーダーを並列で作れるか
setSerial(!parallel);
renderer.debug.checkShaderErrors = params.has('shadercheck'); // シェーダーの間違いを調べる処理は、読み込みを 1 秒ほど遅くする。シェーダーを直したときは ?shadercheck で確かめる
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
await step('room', 0.06);
scene.environment = envRT.texture;
// 台の中から周りを撮る環境マップ（ぼかしてメダルの映り込みに、そのままガラスの映り込みに使う）
const envCubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });

// ---- ガラスの素材 ----
const frontGlassMat = glassMaterial(roomCubeRT.texture, { gain: 0.8, lod: 4.5 });
const sideGlassMat = glassMaterial(envCubeRT.texture, { gain: 0.36, lod: 0, smear: 0.8, tint: 1 });
// 液晶の保護板。上へ向けて倒してあるので、天井の明かりを拾いやすい。映り込みは弱く・ぼかして、絵柄が読めるようにする
const lcdGlassMat = glassMaterial(roomCubeRT.texture, { gain: 0.2, lod: 5.0, smear: 0.5 });

// ---- 液晶の映像 ----
const screen = new SlotScreen(renderer, { width: 1024, height: 512 });
const sideScreens = [new SlotScreen(renderer, { width: 512, height: 256, attract: true, seed: 3 }), new SlotScreen(renderer, { width: 512, height: 256, attract: true, seed: 8 })];
await step('screens', 0.07);

// ---- 自分の席 ----
const occlusion = new HeightOcclusion(renderer);
// メダル
const coins = new Coins(renderer, occlusion);
coins.mesh.layers.set(COIN_LAYER);
coins.mesh.layers.enable(OCC_LAYER);
scene.add(coins.mesh);
await step('coins', 0.11);

const cab = buildStation(renderer, occlusion, { screenTexture: screen.texture, sideGlassMat, lcdGlassMat, seatNo: L.SEAT_NO, lightLayers: { env: ENV_LAYER, view: COIN_LAYER } });
scene.add(cab.root);
for (const g of [...cab.sideGlass, cab.lcd.glass]) g.layers.set(COIN_LAYER);
const glass = buildFrontGlass(frontGlassMat);
glass.layers.set(COIN_LAYER);
scene.add(glass);
await step('station', 0.14);



// ---- 宝船の船団（液晶の上の高さを、塔に沿って巡る。動きは、物理からの知らせに合わせる）----
// 走路は layout.js の shipRoute()（塔をひとまわりする）。位置は、物理から毎回届く
const fleet = new FleetView(renderer, { coinTex: coins.tex, route: shipRoute() });
// 船団は、メダルと同じ層に置く（映り込みの撮影には写さない。描く回数を増やさないため）
fleet.group.traverse((ob) => { if (ob.isMesh) ob.layers.set(COIN_LAYER); });
scene.add(fleet.group);
scene.add(fleet.glow, fleet.light); // 灯りは船団と別に置く。鏡で船団を隠すときに灯りの数が変わると、鏡のためだけに全部のシェーダーを作り直すことになる

// ---- 投入レーンの上を滑っているメダル ----
const laneCoins = new LaneCoins(coins.tex);
laneCoins.mesh.layers.set(COIN_LAYER);
scene.add(laneCoins.mesh);
await step('fleet', 0.16);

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
await step('tower', 0.17);
const neighbors = [-1, 1].map((dir, i) => {
  const n = buildNeighbor(renderer, occlusion, dir, { screenTexture: sideScreens[i].texture, sideGlassMat, lcdGlassMat, frontGlassMat, envCube: envCubeRT.texture, coinTex: coins.tex, pileIndex: i });
  scene.add(n.pivot);
  return n;
});

// ---- 小クルーンの皿と、オーブの筒（自分の右隣の、三角の台）----
await step('neighbors', 0.19);
const croon = buildCroon(renderer, { envCube: envCubeRT.texture, layer: COIN_LAYER });
scene.add(croon.group);
await step('croon', 0.2);

// ---- メダルタワーの足もと（床の口と溝、台座）と、大塔のあいだだけ手前にせり出す小さい液晶 ----
const towerBase = buildTowerBase(renderer, { occ: (m, a) => occlusion.install(m, a) });
scene.add(towerBase.group);
const subMonitor = buildSubMonitor(lcdMaterial(screen.texture, { width: 1024, height: 512, gain: 1.25 }));
scene.add(subMonitor.group);
await step('towerbase', 0.22);

// ---- 中央の巨大クルーン（塔のてっぺん。席からは庇に隠れているので、中央のカメラで映すあいだだけ描く）と、塔の胴の水門（大滝）----
const center = buildCenter(renderer, { envCube: envCubeRT.texture, layer: COIN_LAYER });
scene.add(center.group, center.light);
const fallsGate = buildFallsGate(renderer, { layer: COIN_LAYER });
scene.add(fallsGate.group);
const overlay = new CenterOverlay(renderer); // 中央のカメラの画面に重ねる、暗転と結果の字
await step('center', 0.23);

// ---- オーブの供給の筒（左の奥）の中の玉 ----
const supply = new SupplyOrbs(scene, SUPPLY_START, { layer: COIN_LAYER });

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
const lcdLight = new THREE.SpotLight(0x1a2442, 90, 60, 1.0, 0.8, 2);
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
envCam.layers.enable(ENV_LAYER);
scene.add(envCam);
// 6 つの向きを、1 回に 1 面ずつ順に撮る（まとめて撮ると、そのフレームだけ重くなる）。ぼかした環境マップは、3 面撮るごとに作り直す。
// all = 全部の面をまとめて撮る（はじめの数フレームだけ）
let envFace = 0;
function updateEnvironment(all) {
  const auto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  // 店内は、最初に撮っておいた絵を背景として使う（毎回描き直さない）
  const bg = scene.background;
  room.visible = false; scene.background = roomCubeRT.texture;
  if (all) envCam.update(renderer, scene);
  else {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(envCubeRT, envFace);
    renderer.render(scene, envCam.children[envFace]);
    renderer.setRenderTarget(target);
    envFace = (envFace + 1) % 6;
  }
  room.visible = true; scene.background = bg;
  if (all || envFace % 3 === 0) {
    envRT = pmrem.fromCubemap(envCubeRT.texture, envRT);
    scene.environment = envRT.texture;
  }
  renderer.shadowMap.autoUpdate = auto;
}

// 腰板の鏡：本番の視点のときだけ、左右を 1 フレームおきに描き直す（描かない回は、前の絵と、そのときの写す位置をそのまま使う）。互いを映し合わない（描く回数を増やさない）。隣の席とガラスは映さない
const hideInMirror = [glass, ...cab.sideGlass, cab.lcd.glass, fleet.group]; // 船団は腰板より高い所を走るので、鏡には映さない
cab.mirrors.forEach((m, i) => {
  const other = cab.mirrors[1 - i], orig = m.onBeforeRender;
  m.layers.set(COIN_LAYER); // 映り込みの撮影には写さない（下のステンレス板が写る）
  m.onBeforeRender = function (r, s, cam) {
    if (cam !== camera || (quality.mirrorTurns && (frame + i) % 2)) return;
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
await step('post', 0.25);

// ---- 重い環境のための段階的な軽量化（60fps を保てないときだけ、1段ずつ下げる。?q=0〜3 で固定）----
// 0：すべて。1：解像度を下げ、隣の席の液晶とメダルの動きを間引く。2：腰板の鏡をやめ、隣の席のメダルを止めて明かりも消す。
// 3：被写界深度をやめ、隣の席のメダルを半分にし、映り込みの更新を減らす
const noSide = params.has('noside'); // 確認用：隣の席を消す（重さの比較）
const quality = { level: 0, envEvery: 1, mirrorTurns: true, sideScreenEvery: 2, sideCoinEvery: 1, slowFor: 0, fixed: params.has('q') };
function setQuality(level) {
  quality.level = level;
  const dpr = Math.min(window.devicePixelRatio || 1, [DPR_CAP, 1.25, 1, 0.85][level]);
  if (dpr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(dpr);
    post.composer.setPixelRatio(dpr);
  }
  for (const m of cab.mirrors) m.visible = level < 2;
  post.dof.enabled = level < 3;
  quality.envEvery = level < 3 ? 1 : 2; // 映り込みを、何フレームごとに 1 面撮るか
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
// 座っている人の首の動き：頭の位置は動かさず、向き（yaw = 右が正、pitch = 上が正）だけを変える
// zoom = 0 が引き、1 が寄り（メダルの質感を見る）。縦長の画面では、フィールドの幅が収まるところまで離れる
const view = { yaw: 0, pitch: 0, zoom: 0, tYaw: 0, tPitch: 0, tZoom: 0, swayX: 0, swayY: 0, tSwayX: 0, tSwayY: 0 };
const VIEW = {
  // 台の奥行きを手前へ 3cm 広げたぶん、見る所を少し手前へ寄せ、わずかに引いてある（手前の縁と獲得口、投入の受け皿の入り方を、広げる前と同じにする）
  far: { t: new THREE.Vector3(0, 11.2, -4.6), pitch: 0.305, dist: 65.5, fov: 42 },
  near: { t: new THREE.Vector3(0, 1.2, 3.6), pitch: 0.66, dist: 38, fov: 40 },
  tall: { t: new THREE.Vector3(0, 11, -2.6), pitch: 0.41, dist: 99, fov: 46 }, // 縦長のときの引き
};
const LOOK = { yaw: 0.34, up: 0.27, down: 0.24 }; // 首を振れる範囲（ラジアン）。上は、船と塔の看板がちょうど見えるところまで
const tmpT = new THREE.Vector3(), focusP = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), shipP = new THREE.Vector3(0, L.SHIP_Y, L.BACK_Z);
const lerp = (a, b, k) => a + (b - a) * k;
// ---- 小クルーンの抽選のあいだの、首の向き ----
// 皿（中心と外周、回る玉の高さ）が、画面の端から余白 GLANCE_MARGIN をあけて収まるように、いちばん小さい首振り（横と縦）を求める。
// 塔を建てる抽選では、塔も一緒に収める（皿と塔のあいだを行き来しない）。首の動きの範囲で足りないぶんだけ、わずかに引く。
// 自分で見回しているあいだ（ホイールを押している、指でなぞっている、向きを変えたままにしている）は割り込まず、静かに元へ戻る
const glance = { yaw: 0, pitch: 0, dolly: 0, tYaw: 0, tPitch: 0, tDolly: 0, on: false, box: null };
const GLANCE_MARGIN = 0.1, GLANCE_DOLLY_MAX = 16, GLANCE_YAW_MAX = 0.2; // 余白（画面の半分を 1 として）、引ける距離の上限（cm）、横へ向ける上限（これより先は引いて収め、盤面と液晶を画面に残す）
const glanceCam = new THREE.PerspectiveCamera(), gv = new THREE.Vector3();
const DISH_R = CV.DRUM_R + 0.8, DISH_Y = CV.RIM_Y;
const DISH_PTS = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.71, 0, 0.71], [-0.71, 0, 0.71], [0.71, 0, -0.71], [-0.71, 0, -0.71]].map(([x, , z]) => [L.CROON_X + x * DISH_R, DISH_Y, L.CROON_Z + z * DISH_R]).concat([[L.CROON_X, CV.WALL_TOP + 1.2, L.CROON_Z - 9], [L.CROON_X, L.DECK_Y, L.CROON_Z + DISH_R]]);
function solveGlance(t, p, dist, fov, aspect) {
  const cs = live.croon && live.croon.state, tw = live.tower, tower = !!live.croon && live.croon.table !== 'base';
  const busy = cs === 'wait' || cs === 'roll' || cs === 'show' || (tower && cs === 'grow');
  const free = !mouseLook && !drag && Math.abs(view.tYaw) < 0.02 && Math.abs(view.tPitch) < 0.02;
  glance.on = busy && free;
  if (!glance.on) { glance.tYaw = glance.tPitch = glance.tDolly = 0; return; }
  const pts = DISH_PTS.slice();
  if (tower) { const h = tw ? tw.h : 0, z = tw && tw.state !== 'idle' ? tw.z : TOWER.Z; pts.push([-4.6, 0, z], [4.6, 0, z], [0, h + 1, z], [0, 0, z + 4.6]); }
  const c = glanceCam, hv = (fov * Math.PI) / 360, hh = Math.atan(Math.tan(hv) * aspect), lim = 1 - GLANCE_MARGIN;
  c.fov = fov; c.aspect = aspect; c.near = 2; c.far = 1500; c.updateProjectionMatrix();
  for (let it = 0; it < 4; it++) {
    const d = dist + glance.tDolly;
    c.position.set(t.x, t.y + Math.sin(p) * d, t.z + Math.cos(p) * d); c.lookAt(t);
    c.rotateOnWorldAxis(UP, -glance.tYaw); c.rotateX(glance.tPitch); c.updateMatrixWorld(true);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const q of pts) { gv.set(q[0], q[1], q[2]).project(c); x0 = Math.min(x0, gv.x); x1 = Math.max(x1, gv.x); y0 = Math.min(y0, gv.y); y1 = Math.max(y1, gv.y); }
    glance.box = [x0, x1, y0, y1];
    // 横：右にはみ出すぶんだけ右へ向く。左（塔）もはみ出すなら、まんなかに置いて、足りないぶんを引く。余っていれば、戻す
    const oR = x1 - lim, oL = -lim - x0;
    if (oR > 0 && oL > 0) { glance.tYaw += (oR - oL) * 0.4 * hh; glance.tDolly += (oR + oL) * d * 0.3; }
    else { glance.tYaw += (oR > 0 ? oR : oL > 0 ? -oL : glance.tYaw > 0 ? Math.max(oR, -glance.tYaw / hh) : Math.min(-oL, -glance.tYaw / hh)) * 0.8 * hh; if (oR < 0 && oL < 0) glance.tDolly -= Math.min(glance.tDolly, Math.min(-oR, -oL) * d * 0.3); }
    // 縦：上か下にはみ出すぶんだけ（首を上げると、ものは下へ動く）
    const oT = y1 - lim, oB = -lim - y0;
    if (oT > 0 && oB > 0) glance.tDolly += (oT + oB) * d * 0.3;
    else glance.tPitch += (oT > 0 ? oT : oB > 0 ? -oB : glance.tPitch > 0 ? Math.max(oT, -glance.tPitch / hv) : Math.min(-oB, -glance.tPitch / hv)) * 0.8 * hv;
    // 首の動きの範囲。足りないぶんは、引いて補う
    const yMax = GLANCE_YAW_MAX, y = Math.max(-yMax, Math.min(yMax, glance.tYaw));
    if (y !== glance.tYaw) { glance.tDolly += Math.abs(glance.tYaw - y) / hh * d * 0.5; glance.tYaw = y; }
    glance.tPitch = Math.max(-LOOK.down, Math.min(LOOK.up, glance.tPitch));
    glance.tDolly = Math.max(0, Math.min(GLANCE_DOLLY_MAX, glance.tDolly));
  }
}
// ---- 中央クルーンのカメラ ----
// 抽選のあいだ、画面を一瞬暗く落として、塔のてっぺんを斜め上から見るカメラへ切り替える（席の液晶に、中継の絵が出るような見せ方）。
// 皿・囲いの上の縁（回る玉の高さ）・手前の SJP の表示器・提灯の下のほうが、余白 CENTER_MARGIN をあけて収まる位置を、画面の比率から求める（fitCamera）。
// 席の目（seatCam）は、そのあいだも席の視点のまま持っておき、投入の狙い（fieldX）はそこから測る
const seatCam = new THREE.PerspectiveCamera();
const CENTER_FOV = 36, CENTER_EL = 0.74, CENTER_MARGIN = 0.09;
const cc = { on: false, target: false, fade: 0, startIn: -1, idleT: 0, t: 0, tr: -1, kind: null, hole: -1, snap: true, fov: CENTER_FOV, pos: new THREE.Vector3(), look: new THREE.Vector3(), gPos: new THREE.Vector3(), gLook: new THREE.Vector3() };
function centerPoints(lantern) {
  const pts = [], cz = L.CENTER_Z, R = ZV.DRUM_R + 1.3, TAU = Math.PI * 2;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; pts.push([Math.cos(a) * R, ZV.RIM_Y - 1.5, cz + Math.sin(a) * R], [Math.cos(a) * CENTER_DISH.R, ZV.WALL_TOP + 0.6, cz + Math.sin(a) * CENTER_DISH.R]); }
  // 手前の斜面の下の角
  const yb = ZV.SKIRT.y1 - 0.5, zb = cz + ZV.SKIRT.a1;
  pts.push([-15, yb, zb], [15, yb, zb]);
  // 提灯：ふだんは下のほうだけ。SJP では、胴の大半まで
  const ly = ZV.LANT_Y + (lantern ? 1.5 + ZV.LANT_H * 0.72 : 4.2), lr = lantern ? ZV.LANT_R1 * 0.8 : 10;
  pts.push([-lr, ly, cz], [lr, ly, cz], [0, ly, cz + lr], [0, ZV.LANT_Y, cz]);
  if (lantern) pts.push([-ZV.LANT_R1, ZV.LANT_Y + 1.5 + ZV.LANT_H * 0.5, cz], [ZV.LANT_R1, ZV.LANT_Y + 1.5 + ZV.LANT_H * 0.5, cz], [0, yb - 11, zb]); // 下に、字（SJP と枚数）を出す場所をあける
  return pts;
}
const CENTER_PTS = [centerPoints(false), centerPoints(true)];
const fd = new THREE.Vector3(), fr = new THREE.Vector3(), fu = new THREE.Vector3();
// 点の集まりが、余白つきで画面に収まる、いちばん近いカメラの位置を求める。el = 見下ろす角度、az = 横へ回りこむ角度。結果は pos と look に入れる
function fitCamera(pts, el, az, fov, aspect, margin, pos, look) {
  fd.set(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)); fr.crossVectors(fd, UP).normalize(); fu.crossVectors(fr, fd);
  const tv = Math.tan((fov * Math.PI) / 360) * (1 - margin), th = Math.tan((fov * Math.PI) / 360) * aspect * (1 - margin);
  let wMin = 1e9, wSum = 0;
  for (const p of pts) { const w = p[0] * fd.x + p[1] * fd.y + p[2] * fd.z; wMin = Math.min(wMin, w); wSum += w; }
  // 奥行き cw の所に置いたとき、横と縦に収まる範囲があるか（あれば、そのまんなか）
  let cu = 0, cv = 0;
  const test = (cw) => {
    let a0 = -1e9, a1 = 1e9, b0 = -1e9, b1 = 1e9;
    for (const p of pts) {
      const k = p[0] * fd.x + p[1] * fd.y + p[2] * fd.z - cw, x = p[0] * fr.x + p[1] * fr.y + p[2] * fr.z, y = p[0] * fu.x + p[1] * fu.y + p[2] * fu.z;
      a0 = Math.max(a0, x - k * th); a1 = Math.min(a1, x + k * th); b0 = Math.max(b0, y - k * tv); b1 = Math.min(b1, y + k * tv);
    }
    if (a0 > a1 || b0 > b1) return false;
    cu = (a0 + a1) / 2; cv = (b0 + b1) / 2; return true;
  };
  let lo = wMin - 800, hi = wMin - 1;
  for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (test(mid)) lo = mid; else hi = mid; }
  test(lo);
  pos.set(0, 0, 0).addScaledVector(fr, cu).addScaledVector(fu, cv).addScaledVector(fd, lo);
  look.copy(pos).addScaledVector(fd, wSum / pts.length - lo);
}
function updateCenterCam(dt) {
  const st = live.center ? live.center.state : 'idle', aspect = camera.aspect;
  // 切り替え：前ふりが済んだら中央へ、終わったら席へ。進行が止まっているのに中央のままなら、席へ戻す（知らせを取りこぼしても、暗いまま・中央のままにならない）
  if (cc.startIn >= 0 && (cc.startIn -= dt) < 0) cc.target = st !== 'idle';
  cc.idleT = st === 'idle' ? cc.idleT + dt : 0;
  if (cc.idleT > 0.5 && cc.startIn < 0) cc.target = false;
  if (!cc.target && (st === 'roll' || st === 'show') && cc.startIn < 0 && cc.idleT === 0 && live.centerSeen) cc.target = true;
  if (cc.target !== cc.on) {
    cc.fade = Math.min(1, cc.fade + dt / CENTER_SHOW.cut);
    if (cc.fade >= 1) {
      cc.on = cc.target; cc.snap = true; cc.t = 0;
      if (cc.on) audio.centerMove(); else { center.end(); overlay.clear(); cc.tr = -1; cc.kind = null; }
    }
  } else cc.fade = Math.max(0, cc.fade - dt / 0.3);
  const show = cc.on || frame < 5; // はじめの数コマは、暗転の裏で中央を描いておく（素材の用意を済ませ、最初の切り替えで止まらないように）
  overlay.fade = frame < 6 ? 1 : cc.fade;
  if (!show) return false;
  cc.t += dt;
  // ふだんの構図（回っているあいだは、ごくゆっくり左右に揺れるだけ）。寄るときは、カメラは動かさず、向きと画角だけを変える（樋の丸棒の内側へ入らない）
  fitCamera(CENTER_PTS[0], CENTER_EL, cc.tr < 0 ? 0.05 * Math.sin(cc.t * 0.21) : 0, CENTER_FOV, aspect, CENTER_MARGIN, cc.gPos, cc.gLook);
  const zoom = (half) => Math.max(9, Math.min(CENTER_FOV, (Math.atan(half / (cc.gPos.distanceTo(cc.gLook) * Math.min(aspect, 1.5) * (1 - CENTER_MARGIN))) * 360) / Math.PI));
  let rate = 3.2, fov = CENTER_FOV;
  if (cc.tr >= 0) {
    cc.tr += dt;
    const S = CENTER_SHOW, hole = cc.tr < (cc.kind === 'sjp' ? S.ignite : cc.kind === 'coin' ? S.countCoin : 0.85);
    if (hole) { center.holeWorld(cc.hole, cc.gLook); fov = zoom(12.5); } // 入った穴へ寄る（穴は、皿と一緒に回っていく）
    else if (cc.kind === 'sjp') { fitCamera(CENTER_PTS[1], 0.42, 0.04 * Math.sin(cc.t * 0.3), CENTER_FOV, aspect, CENTER_MARGIN, cc.gPos, cc.gLook); rate = 2.2; } // 引いて、燃え上がる提灯まで収める
    else if (cc.kind === 'miss') { cc.gLook.set(0, 48.6, L.CENTER_Z + 23); fov = zoom(16); rate = 2.6; } // 手前の表示器へ（数字が回って増えるのを見せる）
  }
  const k = cc.snap ? 1 : 1 - Math.exp(-dt * rate);
  cc.pos.lerp(cc.gPos, k); cc.look.lerp(cc.gLook, k); cc.fov += (fov - cc.fov) * k; cc.snap = false;
  if (Math.abs(camera.fov - cc.fov) > 0.005) { camera.fov = cc.fov; camera.updateProjectionMatrix(); }
  camera.position.copy(cc.pos); camera.lookAt(cc.look);
  post.dof.focus = camera.position.distanceTo(cc.look); post.dof.strength = 0.5;
  return true;
}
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
  const p = lerp(lerp(F.pitch, T.pitch, tall), N.pitch + tall * 0.12, z);
  tmpT.copy(F.t).lerp(T.t, tall).lerp(N.t, z);
  tmpT.x += view.swayX * 0.4;
  camera.position.set(tmpT.x + view.swayX * 1.6, tmpT.y + Math.sin(p) * dist + view.swayY * 1.2, tmpT.z + Math.cos(p) * dist);
  camera.lookAt(tmpT);
  // 小クルーンの抽選のあいだは、皿ぜんたいと回る玉が、余白をもって画面に収まる向きへ、首をゆっくり向ける（向きは、そのときの画角と縦横比から求める。下の solveGlance）
  solveGlance(tmpT, p, dist, fov, aspect);
  const ka = 1 - Math.exp(-dt * 1.7);
  glance.yaw += (glance.tYaw - glance.yaw) * ka; glance.pitch += (glance.tPitch - glance.pitch) * ka; glance.dolly += (glance.tDolly - glance.dolly) * ka;
  if (glance.dolly > 1e-3) { camera.position.set(tmpT.x + view.swayX * 1.6, tmpT.y + Math.sin(p) * (dist + glance.dolly) + view.swayY * 1.2, tmpT.z + Math.cos(p) * (dist + glance.dolly)); camera.lookAt(tmpT); }
  camera.rotateOnWorldAxis(UP, -view.yaw - glance.yaw);
  camera.rotateX(view.pitch + glance.pitch);
  // ピントはフィールドの手前寄りに合わせる。見上げたときは、船のあたりへ移す
  focusP.set(tmpT.x * 0.5, 1.0, 3.5).lerp(shipP, Math.max(0, Math.min(1, view.pitch / 0.25)));
  post.dof.focus = camera.position.distanceTo(focusP);
  post.dof.strength = lerp(0.55, 1, z);
  // 席の目を写しておく（投入の狙いは、中央のカメラのあいだも、ここから測る）
  seatCam.position.copy(camera.position); seatCam.quaternion.copy(camera.quaternion);
  if (seatCam.fov !== camera.fov || seatCam.aspect !== aspect) { seatCam.fov = camera.fov; seatCam.aspect = aspect; seatCam.near = camera.near; seatCam.far = camera.far; seatCam.updateProjectionMatrix(); }
  seatCam.updateMatrixWorld();
  return updateCenterCam(dt);
}

// ---- 状態 ----
// 描画の準備（シェーダー）を、描きはじめる前に並列で作っておく。最初の描画でまとめて作ると、数秒のあいだ画面が固まる
{
  const programs = renderer.info.programs;
  await step('wire', 0.26);
  const target = post.composer.renderTarget1; // 描く先によってシェーダーが変わるので、本番と同じ先を指しておく
  const compile = (what, cam) => { renderer.setRenderTarget(target); renderer.compile(what, cam); renderer.setRenderTarget(null); };
  // 素材ごとに 1 つずつ頼む。並列で作れないブラウザ（Firefox など）では 1 本ごとに待たされるので、合間に進み具合を見せる
  const jobs = new Map(); // 素材 → それを使う物（同じ素材でも、物の種類や形でシェーダーが変わることがある）
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (!jobs.has(m)) jobs.set(m, []); jobs.get(m).push(o); } });
  const gl = renderer.getContext();
  let since = performance.now(), asked = 0;
  for (const list of jobs.values()) {
    const had = programs.length;
    renderer.setRenderTarget(target);
    renderer.compile({ traverse: (f) => list.forEach(f), traverseVisible() {} }, camera, scene); // 灯りは scene から数える
    renderer.setRenderTarget(null);
    if (!parallel) for (const p of programs.slice(had)) gl.getProgramParameter(p.program, gl.LINK_STATUS); // 仕上がるまで待つ。頼みっぱなしにすると、あとでまとめて何秒も固まる
    asked++;
    if (performance.now() - since > 100) { await step(null, 0.26 + (parallel ? 0.04 : 0.32) * asked / jobs.size); since = performance.now(); }
  }
  await step('compile', 0.3);
  // 仕上げ（ぼかし・にじみなど）
  const quads = new THREE.Scene();
  const flat = new THREE.PlaneGeometry(2, 2), seen = new Set();
  flat.deleteAttribute('normal'); // 仕上げで使う板と同じ形にしておく（法線の有無でもシェーダーが変わる）
  const collect = (v, depth) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (v.isMaterial) quads.add(new THREE.Mesh(flat, v));
    else if (depth && (Array.isArray(v) || Object.getPrototypeOf(v) !== Object.prototype) && !v.isObject3D && !v.isTexture && !v.isRenderTarget && !v.isWebGLRenderer) for (const x of Object.values(v)) collect(x, depth - 1);
  };
  for (const pass of post.composer.passes) collect(pass, 2);
  compile(quads, camera);
  flat.dispose();
  for (const until = performance.now() + 20000; performance.now() < until;) {
    const n = programs.filter((p) => p.isReady()).length;
    if (n === programs.length) break;
    await step(null, 0.3 + 0.28 * n / programs.length);
    await new Promise((done) => setTimeout(done, 30));
  }
  await step('shaders', 0.58);
  // 絵を GPU へ送るのも、少しずつ済ませる
  const textures = new Set();
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u && u.value)]) if (v && v.isTexture && !v.isRenderTargetTexture && v.image) textures.add(v); });
  let at = performance.now(), sent = 0;
  for (const t of textures) {
    renderer.initTexture(t); sent++;
    if (performance.now() - at > 40) { await step(null, 0.58 + 0.08 * sent / textures.size); at = performance.now(); }
  }
  await step('textures', 0.66);
}

const START_CREDIT = 500; // はじめの持ちメダル
const game = { credit: START_CREDIT, win: 0, inserted: 0, lost: 0, hold: 0, tube: 0, orbsWon: 0, lastWin: null };
cab.displays.credit.set(game.credit);
cab.displays.win.set(game.win);
const audio = new PusherAudio();
const worker = await waiting.worker; // ダウンロードと起動は、入口（boot.js）が台の組み立てと並べて進めている
let ready = false, busy = false, pendingDt = 0, latest = null;
const stats = { fps: 0, frameMs: 0, physMs: 0, coins: 0, frames: 0, minFps: 999, worst: 0 };
let prevTrayZ = L.TRAY_MID, simTime = 0;
const rail = orbRailPath();
const railPrev = new Map(); // レールの上の玉の、前のフレームの位置（転がる音の大きさを決める）
const fx = { pay: 0, get: 0, queue: 0, eject: 0, tower: 0, bay: 0 }; // 筐体の灯りの演出（荷舟の払い出し中、獲得の瞬間、射出口の払い出し中、塔が崩れた瞬間、塔の出ているあいだ）
const live = { croon: null, tower: null, layer: 0, wasBall: false, yoi: null, center: null, falls: null, wasCenterBall: false, centerSeen: false, centerKind: null, pour: 0, showCenter: false }; // 物理から届いた、小クルーンと塔のいまの状態と、宵祭り（AT）の様子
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
    case 'spin': screen.setHold(ev.hold); screen.spin(ev); audio.spinStart(ev.times, ev.yoi ? 0.5 : 1); break; // 宵祭りの速い回転は、お囃子の下で小さく
    case 'stop': audio.reelStop(ev.reel, screen.spinInfo && screen.spinInfo.yoi ? 0.6 : 1); break;
    case 'reach': screen.reach(); audio.reach(ev.tier, screen.spinInfo ? screen.spinInfo.times[1] - screen.spinInfo.times[2] : 3); break;
    // 宵祭りの小当たりは、短い音だけ（灯籠の当たりは、yoiLantern で鳴らす）
    case 'win': screen.win(ev); if (ev.yoi && ev.tier === 1) { if (!ev.lantern) audio.yoiWin(ev.pay); } else audio.win(ev.tier); game.lastWin = ev; break;
    case 'lose': screen.lose(); if (ev.reach) audio.reachMiss(); break;
    case 'idle': screen.idle(); screen.setHold(ev.hold); break;
    case 'tube':
      if (ev.reset) { croon.drain(); croon.setFull(false); screen.setTube(ev.count); audio.tubeDrain(); }
      // 落としたオーブは、台の中を通って少しあとに、筒の下から押し込まれる。5 個目が来たら、抽選の玉が出るのに間に合うよう、まだ届いていないぶんも急がせる（順番は変えない）
      else { tubeIn.push({ t: 0.9, color: ev.color }); if (ev.count >= ODDS.TUBE_SIZE) for (const q of tubeIn) q.t = Math.min(q.t, TUBE_IN); }
      break;
    case 'tubeFull': after(TUBE_IN + 0.34, () => { croon.setFull(true); screen.setTube(ODDS.TUBE_SIZE); audio.tubeFull(); }); break;
    // 小クルーン：玉が皿へ向かう（first = 筒の上の玉があふれて、樋を下る。2 投目からは、揚げ筒から出てくる）
    case 'croonStart': {
      const O = ODDS.CROON, dur = ev.first ? O.TIME.first : O.TIME.next, wait = ev.first ? TUBE_IN + 0.36 : 0;
      after(wait, () => { const need = croon.throwBall(ev.first, dur - wait, ev.color); croon.setTable(ev.table, ev.holes); screen.croonStart(ev); after(Math.max(0, dur - wait - need), () => audio.croonRun(Math.min(need, dur - wait), need > 1)); });
      break;
    }
    case 'croonResult': croon.result(ev.kind, ev.hole); screen.croonResult(ev); audio.croonResult(ev.kind, ev.coins); break;
    case 'croonTall': screen.croonTall(ev); audio.croonTall(); fx.tower = Math.max(fx.tower, 0.8); break;
    case 'croonEnd': croon.end(); screen.croonEnd(ev); break;
    // 宵祭り（AT）：はじまり、上乗せ、灯籠、続くか、おわり。絵と音の時刻は YOI_SHOW でそろえる。お囃子は tick で鳴らす・止める
    case 'yoiStart': screen.yoiStart(ev); audio.yoiStart(ev.from, Array.from({ length: YOI_SHOW.LAMPS }, (_, i) => YOI_SHOW.introLamp(i)), YOI_SHOW.introSlam); break;
    case 'yoiAdd': screen.yoiAdd(ev); audio.yoiAdd(ev.spins, ev.spins >= 10 ? 1.15 : 0.8); { const g = cab.gates[ev.gate]; if (g) g.flash = 1.6; } break;
    case 'yoiLantern': screen.yoiLantern(ev); audio.yoiLantern(ev.count); break;
    case 'yoiCenter': screen.yoiCenter(ev); audio.yoiCenter(); break;
    case 'yoiJudge': screen.yoiJudge(ev); audio.yoiJudge(YOI_SHOW.judgeOut, ev.reveal); break;
    case 'yoiResult': screen.yoiResult(ev); audio.yoiResult(ev.keep); if (ev.keep) fx.tower = Math.max(fx.tower, 0.6); break;
    case 'yoiEnd': screen.yoiEnd(ev); audio.yoiEnd(YOI_SHOW.endLift); break;
    // 中央クルーン：液晶の前ふりのあと、中央のカメラへ切り替える（updateCenterCam）。大玉は、提灯の口から出て、ev.duration 秒後に皿へ入る
    case 'centerStart': {
      // 灯籠から来たときは、灯籠がそろった絵（yoiCenter）を少し見せてから、前ふりに入る
      const lead = ev.from === 'yoi' ? CENTER_SHOW.yoiLead : 0;
      after(lead, () => { screen.centerStart(ev); audio.centerIntro(CENTER_SHOW.intro); });
      center.start(ev); overlay.clear();
      cc.startIn = lead + CENTER_SHOW.intro - CENTER_SHOW.cut; cc.tr = -1; cc.kind = null; live.centerSeen = true;
      const need = center.throwBall(ev.duration);
      after(Math.max(0, ev.duration - need), () => audio.centerRun(Math.min(need, ev.duration)));
      break;
    }
    case 'centerResult': {
      const S = CENTER_SHOW, was = center.state.sjp;
      center.result(ev); audio.centerResult(ev.kind, S);
      cc.tr = 0; cc.kind = ev.kind; cc.hole = ev.hole; live.centerKind = ev.kind;
      overlay.clear();
      if (ev.kind === 'sjp') { // 燃え上がった所で、「SJP」と枚数を叩きつける
        overlay.add(sjpWord(), -0.74, -0.78, 0.76, { kind: 'slam', t0: S.blaze, dur: 0.15 });
        overlay.add(coinsSprite(ev.coins, 150), 0.6, -0.8, 0.6, { kind: 'slam', t0: S.blaze + 0.5, dur: 0.15, rot: -0.03 });
      } else if (ev.kind === 'coin') overlay.add(coinsSprite(ev.coins, 150), 0, -0.56, 0.6, { kind: 'pop', t0: 0.4, dur: 0.16, rot: -0.03, life: S.countCoin - 0.3 }); // 数字が増えはじめる前に引っ込める（手前の表示器に重なるので）
      else {
        // 柱と柱のあいだに札、増えていく数字のすぐ下に「+250」（縦長の画面では表示が上へ寄るので、そのぶん上げる。cam.right = 画面の比率）
        overlay.add(missPlate(ev.coins), -0.36, 0.5, 0.3, { kind: 'pop', t0: 0.3, dur: 0.16 });
        if (ev.sjp > was) overlay.add(plusSprite(ev.sjp - was), 0, -0.9 + 0.3 * Math.min(1, Math.max(0, (1.6 - overlay.cam.right) / 0.63)), 0.44, { kind: 'pop', t0: S.countMiss, dur: 0.16 });
      }
      break;
    }
    case 'centerEnd': cc.startIn = -1; cc.target = false; screen.centerEnd(ev); break;
  }
}
const TUBE_IN = 0.3; // 5 個目のオーブが、筒の下から押し込まれるまで（秒）
const tubeIn = []; // 筒へ向かっているオーブ（{ t: 着くまでの秒数, color }）。落とした順に入る
croon.stack.onLand = (i) => audio.orbLand(i);

// メダルタワーと、皿の上の玉の出来事（物理の側から届く）
function onTowerEvent(ev) {
  switch (ev.phase) {
    case 'open': audio.towerOpen(); break;
    case 'slide': audio.towerSlide(TOWER.SLIDE); break;
    case 'stand': audio.towerStand(); break;
    case 'fall': audio.towerFall(ev.n, 0); fx.tower = Math.max(fx.tower, Math.min(1, 0.55 + ev.n / 400)); fx.get = 1; towerBase.flash(1); screen.u.uFlash.value = Math.max(screen.u.uFlash.value, 0.3); break;
  }
}
function onCroonEvent(ev) {
  if (ev.phase === 'hit') audio.croonHit(ev.s, ev.wall, croon.state.ballX / 34);
  else if (ev.phase === 'drop') { croon.drop(ev.hole); audio.croonDrop(croon.state.ballX / 34); } // 液晶は、玉の行方を映さない。入った所は、結果（croonResult）で知らせる
}

// 中央クルーンの大玉が、皿や囲いに当たった・穴に落ちた
function onCenterEvent(ev) {
  if (ev.phase === 'hit') audio.centerHit(ev.s, ev.wall);
  else if (ev.phase === 'drop') { center.drop(ev.hole); audio.centerDrop(); }
}
// 大滝：水門が開いて波が落ち、盤面がさばけるのを待って、次の波。液晶には、残りの枚数を出す
function onFallsEvent(ev) {
  switch (ev.phase) {
    case 'start': screen.fallsStart({ coins: ev.coins, sjp: live.centerKind === 'sjp' }); live.centerKind = null; audio.fallsStart(); break;
    case 'wave': audio.gateOpen(); break;
    case 'coin': screen.splash(ev.x); audio.fallsCoin(ev.x); live.pour = 0.25; break;
    case 'rest': audio.gateClose(); break;
    case 'end': audio.fallsEnd(); break;
  }
}

// 宝船の出来事を、船の動きと音に反映する
function onShipEvent(ev) {
  const x = fleet.onEvent(ev);
  switch (ev.phase) {
    case 'call': audio.shipCall(x); break;
    case 'arrive': audio.shipStop(x); break;
    case 'open': audio.shipOpen(x); break;
    case 'coin': audio.shipCoin(x); screen.splash(ev.x); break;
    case 'empty': audio.shipClose(x, ev.last); break;
    case 'depart': audio.shipReturn(x); break;
  }
}

// SJP の枚数の保存（読めない・壊れているときは、無いものとして始める）
const SJP_KEY = 'lumina-cascade.sjp';
let sjpSaved = null;
function loadSjp() { try { const v = Number(localStorage.getItem(SJP_KEY)); return Number.isFinite(v) && v > 0 ? Math.floor(v) : null; } catch { return null; } }

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'ready') { if (ready) return; ready = true; worker.postMessage({ type: 'debug', seat: L.SEAT_NO }); sjpSaved = loadSjp(); if (sjpSaved) worker.postMessage({ type: 'debug', sjp: sjpSaved }); return; } // 前に遊んだときの SJP の枚数から続ける（範囲は、worker が抑える）
  if (m.type === 'probe') { window.__pusher.lastProbe = m.data; return; }
  if (m.type !== 'state') return;
  busy = false;
  latest = m;
  simTime = m.time;
  stats.physMs += (m.ms - stats.physMs) * 0.05;
  for (const ev of m.events) {
    if (ev.type === 'coin') {
      if (ev.win) { game.win++; game.credit++; audio.payout(ev.x); fx.get = 1; } else { game.lost++; audio.lost(ev.x); }
    } else if (ev.type === 'ball') {
      if (ev.win) { game.orbsWon++; audio.orbWon(ev.x); } else audio.lost(ev.x);
    } else if (ev.type === 'payout') { audio.insert(ev.x, 0.55); const e = cab.ejectors && cab.ejectors[ev.side < 0 ? 0 : 1]; if (e) e.flash = 1; } // 射出口の位置（左か右）から鳴らし、その側の口と札をまたたかせる
    else if (ev.type === 'ship') onShipEvent(ev);
    else if (ev.type === 'tower') onTowerEvent(ev);
    else if (ev.type === 'croon') onCroonEvent(ev);
    else if (ev.type === 'center') onCenterEvent(ev);
    else if (ev.type === 'falls') onFallsEvent(ev);
    else if (ev.type === 'lane') { if (ev.phase === 'in') audio.laneRun(ev.x); else audio.laneOut(ev.x); }
    else if (ev.type === 'orbLift') { supply.lift(ev.color); audio.orbLift(L.RAIL_X); }
    else if (ev.type === 'orbIn') { supply.release(); audio.orbIn(L.RAIL_X); }
  }
  for (const ev of m.game) onGameEvent(ev);
  // SJP の枚数を覚えておく（変わったときだけ）
  if (m.center && m.center.sjp !== sjpSaved) { sjpSaved = m.center.sjp; try { localStorage.setItem(SJP_KEY, String(sjpSaved)); } catch { /* 保存できない環境では、覚えない */ } }
  game.hold = m.hold; game.tube = m.tube; fx.queue = m.queue;
  // レールの上（高い所）で玉が外れ止めなどに当たったら、金属の軽い音。それ以外は、いつもの当たる音
  for (const im of m.impacts) { if (im.ball && im.y > rail.end.y - 2.2) audio.railHit(im.x, im.s); else audio.impact(im.x, im.s, im.ball); }
  cab.displays.credit.set(game.credit);
  cab.displays.win.set(game.win);
};
waiting.workerReady.then(() => worker.onmessage({ data: { type: 'ready' } })); // 起動の知らせは、ここへ来る前に届いていることがある

// ---- 操作 ----
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
const dropPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -L.TRAY_TOP);
const lastInsert = [0, 0]; // 左右それぞれ、最後に入れた時刻
// 画面の点が指している、盤面の x
function fieldX(clientX, clientY) {
  const rect = el.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, seatCam); // 中央のカメラのあいだも、席の目から測る
  return ray.ray.intersectPlane(dropPlane, hit) ? hit.x : ndc.x * 16;
}
// 投入レーン：左右とも、カーソルの x を狙って一緒に振れる（届く範囲まで）。lane.x = いまの狙い
const lane = { x: 6, sent: null };
function aimAt(clientX, clientY) {
  const x = (lane.x = fieldX(clientX, clientY));
  if (ready && (lane.sent === null || Math.abs(lane.sent - x) > 0.08)) { lane.sent = x; for (const side of [-1, 1]) worker.postMessage({ type: 'aim', side, x }); }
}
// side（-1 左 / +1 右）のレーンへ 1 枚入れる。settle = 首が向ききってから蹴り出す（タップ用）
function insertCoin(side = lane.x < 0 ? -1 : 1, settle = false) {
  const now = performance.now(), k = side < 0 ? 0 : 1;
  if (!ready || now - lastInsert[k] < 95) return;
  if (game.credit <= 0) game.credit = START_CREDIT; // 見本なので、無くなったら補充する
  lastInsert[k] = now;
  game.credit--; game.inserted++;
  cab.displays.credit.set(game.credit);
  worker.postMessage({ type: 'insert', side, settle });
  audio.insert(side * L.LANE.PIVOT_X, 0.3); // 受け皿から軸へ押し込んだ音。溝を転がる音と、先端から出る音は、物理からの知らせで鳴らす
}
function insertAt(clientX, clientY, side, settle = false) { aimAt(clientX, clientY); insertCoin(side, settle); }
const pointers = new Map();
let drag = null, pinch = 0;
const el = renderer.domElement;
const hint = document.getElementById('hint');
// 見回す：始めた位置からの動きを、向きに変える
const startLook = (x, y) => ({ x, y, moved: 0, yaw: view.tYaw, pitch: view.tPitch });
function look(from, x, y) {
  view.tYaw = Math.max(-LOOK.yaw, Math.min(LOOK.yaw, from.yaw + (x - from.x) * 0.0018));
  view.tPitch = Math.max(-LOOK.down, Math.min(LOOK.up, from.pitch - (y - from.y) * 0.0018));
}

// マウス：左ボタンは左のレーンから、右ボタンは右のレーンからメダルを入れる。中ボタン（ホイール）を押しながら動かすと見回す
let mouseLook = null;
el.addEventListener('mousedown', (e) => {
  audio.start();
  if (e.button === 0 || e.button === 2) { if (mouseLook) insertCoin(e.button === 0 ? -1 : 1); else insertAt(e.clientX, e.clientY, e.button === 0 ? -1 : 1); hint.classList.remove('show'); }
  else if (e.button === 1) { e.preventDefault(); /* 自動スクロールを止める */ mouseLook = startLook(e.clientX, e.clientY); hint.classList.remove('show'); }
});
window.addEventListener('mousemove', (e) => {
  if (mouseLook && !(e.buttons & 4)) mouseLook = null; // 画面の外でボタンを離したとき
  if (mouseLook) look(mouseLook, e.clientX, e.clientY);
  else if (e.target === el) aimAt(e.clientX, e.clientY); // 見回しているあいだは、レーンを動かさない
});
window.addEventListener('mouseup', (e) => { if (e.button === 1) mouseLook = null; });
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
  if (drag && pointers.size === 1 && drag.moved <= 7 && e.type === 'pointerup') insertAt(e.clientX, e.clientY, undefined, true); // タップ：その位置に近い側のレーンを、向けてから投入
  pointers.delete(e.pointerId);
  if (pointers.size === 0) drag = null;
  hint.classList.remove('show');
};
el.addEventListener('pointerup', endPointer);
el.addEventListener('pointercancel', endPointer);
el.addEventListener('wheel', (e) => { e.preventDefault(); view.tZoom = Math.max(0, Math.min(1, view.tZoom - e.deltaY * 0.0012)); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { audio.start(); insertCoin(); e.preventDefault(); } // 狙いに近い側のレーンから、いまの向きのまま投入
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

// 確認用：?lcd で、液晶の中の映像だけを画面いっぱいに出す（演出の絵を近くで確かめる）
let lcdView = null;
if (params.has('lcd')) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }));
  const sc = new THREE.Scene(); sc.add(m);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fitLcd = () => { const [w, h] = viewSize(); const k = (w / h) / 2; m.scale.set(Math.min(1, 1 / k), Math.min(1, k), 1); };
  fitLcd(); window.addEventListener('resize', fitLcd);
  lcdView = { scene: sc, camera: cam };
}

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
const SUB_H = 7.5; // 大塔がこの高さを超えると、奥の液晶の下の方に掛かりはじめる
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
    fleet.setPos(m.ship, dt);
    laneCoins.update(m.lanes);
    m.lanes.forEach((l, k) => { cab.lanes[k].head.rotation.y = cab.lanes[k].side * l[0]; });
    stats.coins = m.n;
    live.croon = m.croon; live.tower = m.tower; live.yoi = m.yoi || null; live.center = m.center || null; live.falls = m.falls || null;
    screen.yoiState(live.yoi);
    cab.tray.position.z = m.trayZ;
    audio.setTraySpeed((m.trayZ - prevTrayZ) / Math.max(dt, 1e-3) / 4.6);
    prevTrayZ = m.trayZ;
    // レールを転がっている玉の速さ → 転がる音
    let roll = 0, rollX = L.RAIL_X;
    for (const s of m.balls) {
      const id = s[8], on = s[1] > rail.end.y - 0.6;
      const p = railPrev.get(id);
      if (on && p) { const v = Math.hypot(s[0] - p[0], s[2] - p[1]) / Math.max(dt, 1e-3); if (v > roll) { roll = v; rollX = s[0]; } }
      if (on) railPrev.set(id, [s[0], s[2]]); else railPrev.delete(id);
    }
    audio.setRail(Math.min(1, roll / 55), rollX / 22);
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
    g.paper.color.setScalar(1.05 * p + g.flash * 1.8);
    g.eye.color.setRGB(1.6 + g.flash * 7, 0.1 + g.flash * 5, 0.05 + g.flash * 3);
  }
  // 落としたオーブが、筒に着く
  for (const q of tubeIn) q.t -= dt;
  while (tubeIn.length && tubeIn[0].t <= 0) { croon.push(tubeIn.shift().color); if (!croon.stack.busy) screen.setTube(Math.min(ODDS.TUBE_SIZE, croon.stack.items.length)); }
  // 小クルーン：皿と玉。皿に飛び込んだ瞬間の音と、転がる音（速さに合わせる）
  croon.update(dt, live.croon);
  {
    const ball = !!(live.croon && live.croon.ball);
    if (ball && !live.wasBall) audio.croonIn();
    live.wasBall = ball;
    audio.setCroon(ball ? Math.min(1, croon.state.speed / 95) : 0, croon.state.ballX / 34);
    screen.croonState(live.tower);
  }
  // メダルタワー：台座と芯。1 段せり上がるごとに、軽い音。大塔が液晶に掛かる高さのあいだ、手前の小さい液晶を出す
  towerBase.update(dt, live.tower);
  {
    const tw = live.tower, up = tw && (tw.state === 'build' || tw.state === 'ending');
    const layer = up ? Math.floor(tw.h / TOWER.PITCH) : 0;
    if (up && layer > live.layer) audio.towerTick(layer);
    live.layer = layer;
    const active = !!tw && tw.state !== 'idle';
    fx.bay += ((active ? 1 : 0) - fx.bay) * (1 - Math.exp(-dt * 4)); fx.tower *= Math.exp(-dt * 1.3);
    cab.bayLamp.color.setRGB(0.9, 0.42, 0.1).multiplyScalar((0.55 + 0.12 * Math.sin(ledTime.value * 1.7) + fx.bay * (2.2 + 0.9 * Math.sin(ledTime.value * 8)) + fx.tower * 3) * (1 - 0.9 * screen.dark));
    subMonitor.show(!!tw && tw.tall && active && tw.state !== 'retract' && tw.h > SUB_H);
    subMonitor.update(dt);
  }
  fleet.update(dt);
  audio.setShip(Math.min(1, Math.abs(fleet.speed) / 45), Math.max(-1, Math.min(1, fleet.worldX / 22)));
  supply.update(dt);
  neighbors.forEach((n, i) => {
    const every = quality.sideCoinEvery;
    n.update(simTime, dt, every > 0 && (frame + i) % every === 0);
  });
  live.showCenter = updateCamera(dt);
  // 中央クルーン：皿と大玉、提灯、表示器。皿に飛び込んだ瞬間の音と、転がる音（速さに合わせる）。腰板の鏡は、中央を映しているあいだは描かない
  center.update(dt, live.center, live.showCenter);
  {
    const ball = !!(live.center && live.center.ball);
    if (ball && !live.wasCenterBall) audio.centerIn();
    live.wasCenterBall = ball;
    audio.setCenterRoll(ball ? Math.min(1, center.state.speed / 150) : 0);
    for (const m of cab.mirrors) m.visible = quality.level < 2 && !live.showCenter;
    overlay.update(dt, camera.aspect);
  }
  // 大滝：水門と、落ちているあいだの轟き
  {
    const fs = live.falls ? live.falls.state : 'idle';
    fallsGate.update(dt, fs === 'open' || fs === 'pour', fs !== 'idle');
    live.pour = Math.max(0, live.pour - dt);
    audio.setFalls(live.pour > 0 ? 1 : 0);
    screen.centerState(center.state.sjp, live.falls);
  }
  const t1 = performance.now();
  // 液晶の映像（隣の席のぶんは、交互に間をあけて描く）
  screen.render(dt);
  sideScreens.forEach((s, i) => { s.acc = (s.acc || 0) + dt; if ((frame + i * 3) % quality.sideScreenEvery === 0) { s.render(s.acc); s.acc = 0; } });
  // 宵祭り：お囃子は、宵祭りが続いていて、液晶が幕の絵でないあいだだけ鳴らす（active が false になれば、ここで必ず止まる）。台の灯りは、あたたかい色で少し華やかに
  audio.setYoi(!!(live.yoi && live.yoi.active) && screen.yoiMusic);
  ledYoi.value = screen.yoiGlow;
  // 当たりとリーチのあいだは、台の LED も一緒に変わる
  ledFever.value = Math.max(screen.u.uWin.value * (screen.u.uTier.value >= 2 ? 1 : 0.2), screen.u.uTubeFull.value * 0.6, Math.min(1, fx.tower)); // 小当たりでは、台の灯りはほとんど動かさない。塔が崩れた瞬間と、大塔の始まりは、台ぜんたいが沸く
  ledReach.value = screen.u.uReach.value;
  // 荷舟のメダルが滝を落ちているあいだ、返しの台の灯りが流れる。大あたりの直前は、いちど全部が消える
  fx.pay += ((fleet.pouring || live.pour > 0 ? 1 : 0) - fx.pay) * (1 - Math.exp(-dt * 6)); ledPay.value = fx.pay;
  // 射出口：払い出しの順番待ちがあるあいだ、口と矢印の札が灯る。1 枚出るたびに、出た側だけ小さくまたたく
  fx.eject += ((fx.queue > 0 ? 1 : 0) - fx.eject) * (1 - Math.exp(-dt * 7));
  for (const e of cab.ejectors) { e.flash *= Math.exp(-dt * 11); e.set(fx.eject * (0.86 + 0.14 * Math.sin(ledTime.value * 9 + e.side)), screen.dark); }
  ledDark.value = Math.max(screen.dark, live.showCenter ? center.state.dark : 0); // SJP の直前も、台の灯りがいちど消える
  // 獲得口の案内は、メダルを獲得した瞬間だけ明るくなる
  fx.get *= Math.exp(-dt * 6);
  cab.guide.color.setScalar((0.5 + 2.6 * fx.get + 0.8 * ledFever.value) * (1 - 0.9 * screen.dark));
  lcdLight.color.copy(screen.glow); lcdLight.intensity = 60 + 260 * (screen.u.uWin.value * (screen.u.uTier.value >= 2 ? 1 : 0.3) + screen.u.uFlash.value * 2);
  cab.lcd.spill.color.copy(screen.glow).multiplyScalar(0.5);
  neighbors.forEach((n, i) => n.station.lcd.spill.color.copy(sideScreens[i].glow).multiplyScalar(0.5));
  occlusion.render(scene);
  if (frame < 4) updateEnvironment(true); else if (frame % quality.envEvery === 0) updateEnvironment(false);
  watchFrameRate(dt);
  post.finish.uniforms.uTime.value = ledTime.value;
  const t2 = performance.now();
  post.composer.render(dt);
  const t3 = performance.now();
  overlay.render();
  if (lcdView) { renderer.setRenderTarget(null); renderer.render(lcdView.scene, lcdView.camera); }
  if (stats.onFrame) stats.onFrame(); // 確認用（描いた直後の画面を取り出す）

  if (!shown && ready && frame > 5) {
    shown = true;
    finish();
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
// 最初の描画も、少しずつ済ませる
{
  const target = post.composer.renderTarget1;
  screen.render(0); sideScreens.forEach((v) => v.render(0)); await step('lcd', 0.69);
  occlusion.render(scene); await step('occ', 0.73);
  updateEnvironment(true); await step('env', 0.79);
  renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); await step('scene', 0.89);
  post.composer.render(0); await step('first', 0.93);
}
tick();
prewarmCenterArt();

// 確認用（コンソールから状態を見たり、視点を動かしたりできる）
// 中央クルーン：{ center: true } で抽選（['sjp']・['coin']・['miss'] で結果を決める。from: 'yoi' で灯籠から）、{ falls: 300 } で大滝だけ、{ sjp: 4750 } で SJP の枚数
// 例：__pusher.debug({ force: 'seven', hold: 1 }) で大当たりの演出、{ force: 'reach', hold: 1 } でリーチ外れ、{ tube: 5 } で筒をいっぱいにする、{ ship: 80 } で宝船を出す（35 で荷舟 1 艘、80 で 3 艘）
const debug = (o) => worker.postMessage({ type: 'debug', ...o });
window.__pusher = { marks, quality, setQuality, game, stats, view, VIEW, renderer, scene, camera, coins, post, key, fill, audio, worker, insertAt, cab, occlusion, balls, screen, sideScreens, neighbors, croon, towerBase, subMonitor, live, glance, DISH_PTS, center, fallsGate, overlay, cc, seatCam, supply, debug, lcdLight, fleet, lane, aimAt, insertCoin, laneCoins };
