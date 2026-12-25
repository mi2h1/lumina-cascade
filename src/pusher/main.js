// メダルプッシャーの見本：組み立てと、毎フレームの進行。
import * as THREE from 'three';
import { L } from './layout.js';
import { HeightOcclusion, OCC_LAYER } from './occlusion.js';
import { Coins } from './coins.js';
import { buildCabinet, buildGlass, buildRoom } from './cabinet.js';
import { ledTime } from './leds.js';
import { createPost } from './post.js';
import { PusherAudio } from './audio.js';

const COIN_LAYER = 1; // メダルと玉とガラス（映り込みの撮影には写さない）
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
const camera = new THREE.PerspectiveCamera(38, viewSize()[0] / viewSize()[1], 2, 1500);
camera.layers.enable(COIN_LAYER);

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

// ---- 台 ----
const occlusion = new HeightOcclusion(renderer);
const cab = buildCabinet(renderer, occlusion);
scene.add(cab.root);
const glass = buildGlass(roomCubeRT.texture);
glass.layers.set(COIN_LAYER);
scene.add(glass);

const coins = new Coins(renderer, occlusion);
coins.mesh.layers.set(COIN_LAYER);
coins.mesh.layers.enable(OCC_LAYER);
scene.add(coins.mesh);

// ---- 照明：庇の白い LED バー（奥が主、手前が補助）----
const key = new THREE.SpotLight(0xfff4e6, 800, 90, 0.66, 0.55, 2);
key.position.set(0, L.WALL_TOP - 0.6, -7);
key.target.position.set(0, 0, 1.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 12; key.shadow.camera.far = 60;
key.shadow.bias = -0.00025; key.shadow.normalBias = 0.012; key.shadow.radius = 2.5;
const fill = new THREE.SpotLight(0xe6f0ff, 300, 90, 0.7, 0.6, 2);
fill.position.set(0, L.WALL_TOP - 0.6, 8);
fill.target.position.set(0, 0, -3);
fill.castShadow = true;
fill.shadow.mapSize.set(1024, 1024);
fill.shadow.camera.near = 12; fill.shadow.camera.far = 60;
fill.shadow.bias = -0.0004; fill.shadow.normalBias = 0.015; fill.shadow.radius = 3;
scene.add(key, key.target, fill, fill.target);
// ---- 光る玉 ----
const BALL_COLORS = [new THREE.Color(0.05, 0.55, 1.0), new THREE.Color(1.0, 0.12, 0.55), new THREE.Color(1.0, 0.6, 0.08), new THREE.Color(0.15, 1.0, 0.45)];
const ballGeo = new THREE.SphereGeometry(L.BALL_R, 48, 32);
const ballTime = { value: 0 };
const balls = BALL_COLORS.map((c, i) => {
  // 透明な殻の中に、光る芯がある玉。殻には店内や LED が映り、縁は中の光でにじむ
  const mat = new THREE.MeshPhysicalMaterial({
    color: c.clone().multiplyScalar(0.06), emissive: c, emissiveIntensity: 1.0, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
    envMapIntensity: 1.6,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBallTime = ballTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBallTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float f = saturate(dot(normal, normalize(vViewPosition)));
          float b = sqrt(max(0.0, 1.0 - f * f));            // 中心からの見かけの距離（0 = 真ん中、1 = 縁）
          float pulse = 0.9 + 0.1 * sin(uBallTime * 2.4 + ${i.toFixed(1)} * 1.7);
          float core = smoothstep(0.66, 0.30, b);            // 屈折で少し大きく見える芯
          float hot = smoothstep(0.34, 0.0, b);              // 芯の中心は白く飛ぶ
          float haze = 0.16 + 0.30 * (1.0 - b);              // 殻の中に散る光
          float rim = pow(b, 6.0) * 0.55;                    // 縁は光の通る距離が長いので明るい
          totalEmissiveRadiance = totalEmissiveRadiance * (core * 2.6 + haze + rim) * pulse + vec3(1.0) * hot * 1.6 * pulse; }`);
  };
  mat.customProgramCacheKey = () => 'ball' + i;
  const mesh = new THREE.Mesh(ballGeo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.layers.set(COIN_LAYER); mesh.layers.enable(OCC_LAYER);
  mesh.visible = false;
  const light = new THREE.PointLight(c, 0, 13, 2);
  scene.add(mesh, light);
  return { mesh, light };
});

// ---- 映り込み：台の中から周りを撮り、ぼかして環境マップにする（LED の流れも映る）----
const envCubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
const envCam = new THREE.CubeCamera(1, 1500, envCubeRT);
envCam.position.set(0, 7, 0);
scene.add(envCam);
function updateEnvironment() {
  const auto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  envCam.update(renderer, scene);
  envRT = pmrem.fromCubemap(envCubeRT.texture, envRT);
  scene.environment = envRT.texture;
  renderer.shadowMap.autoUpdate = auto;
}

// 側壁の鏡：本番の視点のときだけ描き直す。互いを映し合わない（描く回数を増やさない）
cab.mirrors.forEach((m, i) => {
  const other = cab.mirrors[1 - i], orig = m.onBeforeRender;
  m.layers.set(COIN_LAYER); // 映り込みの撮影には写さない（下のステンレス板が写る）
  m.onBeforeRender = function (r, s, cam) {
    if (cam !== camera) return;
    other.visible = false; glass.visible = false;
    orig.call(this, r, s, cam);
    other.visible = true; glass.visible = true;
  };
});

const post = createPost(renderer, scene, camera);

// ---- 重い環境のための段階的な軽量化（60fps を保てないときだけ、1段ずつ下げる。?q=0〜3 で固定）----
const quality = { level: 0, envEvery: 2, slowFor: 0, fixed: params.has('q') };
function setQuality(level) {
  quality.level = level;
  const dpr = Math.min(window.devicePixelRatio || 1, [DPR_CAP, 1.25, 1, 0.85][level]);
  if (dpr !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(dpr);
    post.composer.setPixelRatio(dpr);
  }
  for (const m of cab.mirrors) m.visible = level < 2; // 2 以上：側壁の鏡をやめる（ふつうのステンレスになる）
  post.dof.enabled = level < 3; // 3：被写界深度もやめる
  quality.envEvery = level < 3 ? 2 : 4;
}
if (quality.fixed) setQuality(Math.max(0, Math.min(3, +params.get('q') || 0)));
function watchFrameRate(dt) {
  if (quality.fixed || loopMode !== 'raf' || quality.level >= 3 || frame < 120 || document.hidden) return;
  // 48fps を下回る状態が 2 秒続いたら 1 段下げる
  // 極端に間が空いたフレーム（画面が裏に回って止められている等）は、重さのせいではないので数えない
  if (dt > 0.125) return;
  quality.slowFor = dt > 1 / 48 ? quality.slowFor + dt : Math.max(0, quality.slowFor - dt * 2);
  if (quality.slowFor > 2) { quality.slowFor = 0; setQuality(quality.level + 1); }
}

// ---- 視点：席からのぞき込む。見回せる角度は少しだけ ----
const view = { yaw: 0, pitch: 0, zoom: 0, tYaw: 0, tPitch: 0, tZoom: 0, swayX: 0, swayY: 0, tSwayX: 0, tSwayY: 0 };
const BASE_T = new THREE.Vector3(0, 1.8, -1.2), NEAR_T = new THREE.Vector3(0, 0.8, 3.5);
const BASE_PITCH = 0.62, BASE_DIST = 47;
const tmpT = new THREE.Vector3(), focusP = new THREE.Vector3();
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 7);
  view.yaw += (view.tYaw - view.yaw) * k; view.pitch += (view.tPitch - view.pitch) * k; view.zoom += (view.tZoom - view.zoom) * k;
  view.swayX += (view.tSwayX - view.swayX) * k * 0.5; view.swayY += (view.tSwayY - view.swayY) * k * 0.5;
  const aspect = camera.aspect;
  // 縦長の画面では少し離れる
  const fit = aspect < 1.25 ? 1 + (1.25 - aspect) * 0.9 : 1;
  const z = view.zoom, dist = BASE_DIST * fit * (1 - z * 0.56);
  const p = BASE_PITCH + view.pitch + z * 0.08, y = view.yaw;
  tmpT.copy(BASE_T).lerp(NEAR_T, z);
  tmpT.x += Math.sin(y) * -6 * 0 + view.swayX * 0.4;
  camera.position.set(tmpT.x + Math.sin(y) * Math.cos(p) * dist + view.swayX * 1.6, tmpT.y + Math.sin(p) * dist + view.swayY * 1.2, tmpT.z + Math.cos(y) * Math.cos(p) * dist);
  camera.lookAt(tmpT);
  // ピントは見ている中心に合わせる
  focusP.set(tmpT.x, 0.5, tmpT.z + 5 * (1 - view.zoom));
  post.dof.focus = camera.position.distanceTo(focusP);
}

// ---- 状態 ----
const game = { credit: 100, win: 0, ballsDropped: 0, inserted: 0, lost: 0 };
cab.displays.credit.set(game.credit);
cab.displays.win.set(game.win);
const audio = new PusherAudio();
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let ready = false, busy = false, pendingDt = 0, latest = null;
const stats = { fps: 0, frameMs: 0, physMs: 0, coins: 0, frames: 0, minFps: 999, worst: 0 };
let prevTrayZ = L.TRAY_MID;

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'ready') { ready = true; return; }
  if (m.type === 'probe') { window.__pusher.lastProbe = m.data; return; }
  if (m.type !== 'state') return;
  busy = false;
  latest = m;
  stats.physMs += (m.ms - stats.physMs) * 0.05;
  for (const ev of m.events) {
    if (ev.type === 'coin') {
      if (ev.win) { game.win++; game.credit++; audio.payout(ev.x); } else { game.lost++; audio.lost(ev.x); }
    } else {
      game.ballsDropped++;
      audio.payout(ev.x);
      // 玉は少し待ってから、また上から入ってくる
      setTimeout(() => worker.postMessage({ type: 'ball', x: (Math.random() - 0.5) * 26, color: ev.color }), 4500);
    }
  }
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
el.addEventListener('pointerdown', (e) => {
  audio.start();
  el.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0, yaw: view.tYaw, pitch: view.tPitch, t: performance.now() };
  else if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; }
});
el.addEventListener('pointermove', (e) => {
  view.tSwayX = (e.clientX / window.innerWidth - 0.5) * 2; view.tSwayY = -(e.clientY / window.innerHeight - 0.5) * 2;
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    view.tZoom = Math.max(0, Math.min(1, view.tZoom + (d - pinch) / 300)); pinch = d;
  } else if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 7) {
      view.tYaw = Math.max(-0.2, Math.min(0.2, drag.yaw - dx * 0.0022));
      view.tPitch = Math.max(-0.16, Math.min(0.2, drag.pitch + dy * 0.0022));
    }
  }
});
const endPointer = (e) => {
  if (drag && pointers.size === 1 && drag.moved <= 7 && e.type === 'pointerup') insertAt(e.clientX, e.clientY);
  pointers.delete(e.pointerId);
  if (pointers.size === 0) drag = null;
  hint.classList.remove('show');
};
el.addEventListener('pointerup', endPointer);
el.addEventListener('pointercancel', endPointer);
el.addEventListener('wheel', (e) => { e.preventDefault(); view.tZoom = Math.max(0, Math.min(1, view.tZoom - e.deltaY * 0.0012)); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { audio.start(); insertAt(window.innerWidth * (0.3 + Math.random() * 0.4), window.innerHeight * 0.4); e.preventDefault(); }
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
      const b = balls[i], s = m.balls.find((x) => x[7] === i);
      b.mesh.visible = !!s;
      if (s) {
        b.mesh.position.set(s[0], s[1], s[2]); b.mesh.quaternion.set(s[3], s[4], s[5], s[6]);
        b.light.position.copy(b.mesh.position); b.light.intensity = 24;
      } else b.light.intensity = 0;
    }
    latest = null;
  }

  ledTime.value += dt;
  ballTime.value += dt;
  updateCamera(dt);
  const t1 = performance.now();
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
window.__pusher = { quality, setQuality, game, stats, view, renderer, scene, camera, coins, post, key, fill, audio, worker, insertAt, cab, occlusion, balls };
