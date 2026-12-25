// 1 席ぶんの筐体：テーブル、押し板、腰板、ガラスの仕切り、投入口、液晶の枠、庇、電飾、ネジ。
// 自分の席は細かく作り（映り込みの鏡・影・ネジあり）、隣の席は同じ形を軽く作る（lite）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { L } from './layout.js';
import { OCC_LAYER } from './occlusion.js';
import { ledStrip } from './leds.js';
import { SegmentDisplay } from './display.js';
import { lcdMaterial } from './slotscreen.js';
import * as TX from './textures.js';
import { mergeStatic } from './merge.js';

// 鏡面ステンレスの映り込み（少し暗く、わずかに青みがかる）
const MirrorShader = {
  name: 'MirrorShader',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUvM; varying vec2 vUv;
    void main() { vUvM = textureMatrix * vec4(position, 1.0); vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; varying vec4 vUvM; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      // 板のわずかな波打ち
      vec2 warp = vec2(sin(vUv.x * 37.0) * 0.0012, sin(vUv.x * 23.0 + vUv.y * 9.0) * 0.0015);
      vec3 c = texture2DProj(tDiffuse, vUvM + vec4(warp * vUvM.w, 0.0, 0.0)).rgb;
      // 細かな横すじ（磨き目）
      float streak = hash(vec2(floor(vUv.y * 900.0), 3.0)) * 0.06;
      gl_FragColor = vec4(c * vec3(0.74, 0.77, 0.82) * (1.0 - streak) + vec3(0.004), 1.0);
    }`,
};

// ガラス：向こうは素通しで、映り込みだけを足す。env = 映すキューブマップ
export function glassMaterial(env, { gain = 0.8, lod = 4.5, smear = 1, tint = 0.0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { env: { value: env }, uGain: { value: gain }, uLod: { value: lod }, uSmear: { value: smear }, uGlow: { value: new THREE.Color(0, 0, 0) }, uTint: { value: tint } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube env; uniform float uGain, uLod, uSmear, uTint; uniform vec3 uGlow; varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN);
        if (dot(N, V) < 0.0) N = -N;
        float ndv = max(dot(N, V), 0.0);
        float F = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, N);
        // ぼかして拾う（ガラス越しの映り込みは、くっきりしすぎると作り物に見える）
        vec3 c = min(textureCube(env, R, uLod).rgb, vec3(6.0)) * F * uGain;
        // 拭き跡とほこり（ごく薄く）
        float sm = noise(vUv * vec2(9.0, 3.0)) * noise(vUv * vec2(31.0, 47.0) + 3.0);
        c += vec3(0.010, 0.011, 0.013) * sm * uSmear;
        // 縁の厚み（斜めから見ると、わずかに緑がかって光る）と、筒が光るときの色
        c += vec3(0.03, 0.06, 0.05) * uTint * pow(1.0 - ndv, 3.0);
        c += uGlow * (0.25 + 0.75 * pow(1.0 - ndv, 2.0));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// 手前のガラスの面（下端は手前、上へ行くほど少し奥へ倒れる）。y から z を返す
const GLASS_Y0 = 1.2, GLASS_Z0 = L.SILL_Z - 1.6, GLASS_Z1 = L.SILL_Z - 4.6;
export const frontGlassZ = (y) => GLASS_Z0 + ((y - GLASS_Y0) / (L.WALL_TOP - GLASS_Y0)) * (GLASS_Z1 - GLASS_Z0);
const TAN30 = Math.tan(Math.PI / 6);
// 隣の席との境の線（塔の中心から 30 度）。z から x を返す
const seamX = (z) => (z - L.CENTER_Z) * TAN30;

// 使い回す絵と素材（自分の席と隣の席で共通）
let shared = null;
function getShared(renderer) {
  if (shared) return shared;
  const W = L.WALL_X;
  const brushX = TX.brushedTexture(renderer, 'x', 3);
  const steel = (rep = 1, ry = rep) => {
    const t = brushX.clone(); t.repeat.set(rep, ry); t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.62, roughnessMap: t });
  };
  const lit = (map, intensity = 1.2) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: intensity, roughness: 0.09, metalness: 0 });
  const gu = L.CHECKER_X.map((x) => (x + W) / (2 * W));
  shared = {
    steel, lit,
    chrome: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.06 }),
    blackGloss: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 }),
    blackMatte: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.82 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 }),
    anodized: new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.9, roughness: 0.42 }),
    tableArt: TX.tableArt(renderer, (L.NOTCH_X + W) / (2 * W), (L.FRONT_Z - L.NOTCH_Z) / 18),
    trayArt: TX.trayTopArt(renderer, gu, L.CHECKER_W / (2 * W)),
    deckArt: TX.deckArt(renderer),
    grille: TX.grilleTexture(renderer),
    winGlow: TX.glowPanel(renderer, '#ffb21e', '#ff7a00'),
    outGlow: TX.glowPanel(renderer, '#ff1a1a', '#a00000'),
    label: new Map(),
  };
  shared.labelTex = (text, opt) => { const k = text + JSON.stringify(opt || {}); if (!shared.label.has(k)) shared.label.set(k, TX.labelTexture(renderer, text, opt)); return shared.label.get(k); };
  return shared;
}

// o.lite：隣の席用（影・鏡・すき間の暗がり・ネジ・小さな文字を省く）
// o.screenTexture：液晶に映す絵、o.envCube：ガラスに映す台の中、o.roomCube：ガラスに映す店内
export function buildStation(renderer, occlusion, o = {}) {
  const lite = !!o.lite;
  const root = new THREE.Group();
  const W = L.WALL_X;
  const S = getShared(renderer);
  const occ = (mat, amount) => (lite ? mat : occlusion.install(mat, amount));
  const { chrome, blackGloss, blackMatte, rubber, dark, anodized, steel, lit } = S;
  const chromeOcc = lite ? chrome : occ(chrome.clone(), 0.9);
  const steelXOcc = occ(steel(2), 0.9);

  const add = (mesh, { cast = false, receive = true, occ: oc = false, parent = root } = {}) => {
    mesh.castShadow = cast && !lite; mesh.receiveShadow = receive && !lite;
    if (oc && !lite) mesh.layers.enable(OCC_LAYER);
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, mat, x, y, z, opt) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return add(m, opt);
  };
  const rbox = (w, h, d, r, mat, x, y, z, opt) => {
    const m = new THREE.Mesh(lite ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 3, r), mat);
    m.position.set(x, y, z);
    return add(m, opt);
  };
  const turn = (m, face) => {
    if (face === '+x') m.rotation.y = Math.PI / 2;
    if (face === '-x') m.rotation.y = -Math.PI / 2;
    if (face === '+y') m.rotation.x = -Math.PI / 2;
    if (face === '-y') m.rotation.x = Math.PI / 2;
    if (face === '-z') m.rotation.y = Math.PI;
  };
  // 向きを決めた板。face: '+x' '-x' '+y' '-y' '+z' '-z'（表の向き）
  const plane = (w, h, mat, x, y, z, face, opt) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    turn(m, face); m.position.set(x, y, z);
    return add(m, opt);
  };
  const place = (mesh, x, y, z, face, opt) => { turn(mesh, face); mesh.position.set(x, y, z); return add(mesh, opt); };
  const label = (text, opt, w, h, color, x, y, z, face = '+z') => {
    if (lite) return null;
    const m = plane(w, h, new THREE.MeshBasicMaterial({ map: S.labelTex(text, opt), transparent: true, color }), x, y, z, face, { receive: false });
    m.renderOrder = 2;
    return m;
  };

  // ネジは最後にまとめて作る
  const screws = [];
  const screw = (x, y, z, nx, ny, nz, parent = null) => { if (!lite) screws.push({ p: new THREE.Vector3(x, y, z), n: new THREE.Vector3(nx, ny, nz), parent }); };

  // ---- 下段テーブル ----
  {
    const TABLE_ART_LEN = 18; // 印刷を貼る奥行き（手前の縁から）
    const s = new THREE.Shape();
    const zb = L.BACK_Z - 0.5;
    s.moveTo(-W, zb); s.lineTo(W, zb); s.lineTo(W, L.NOTCH_Z); s.lineTo(L.NOTCH_X, L.NOTCH_Z); s.lineTo(L.NOTCH_X, L.FRONT_Z);
    s.lineTo(-L.NOTCH_X, L.FRONT_Z); s.lineTo(-L.NOTCH_X, L.NOTCH_Z); s.lineTo(-W, L.NOTCH_Z); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 10, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + W) / (2 * W), (L.FRONT_Z - pos.getZ(i)) / TABLE_ART_LEN);
    const top = occ(new THREE.MeshPhysicalMaterial({ map: S.tableArt, roughness: 0.35, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 }), 1);
    const side = new THREE.MeshStandardMaterial({ color: 0x18191c, metalness: 0.6, roughness: 0.5 });
    add(new THREE.Mesh(geo, [top, side]), { occ: true, cast: true });

    // 縁のメッキ帯
    const th = 0.02, bw = 0.32;
    const trim = occ(steel(3), 0.9); trim.roughness = 0.45;
    box(2 * L.NOTCH_X, th, bw, trim, 0, th / 2, L.FRONT_Z - bw / 2);
    for (const sx of [-1, 1]) {
      box(bw, th, L.FRONT_Z - L.NOTCH_Z, trim, sx * (L.NOTCH_X - bw / 2), th / 2, (L.FRONT_Z + L.NOTCH_Z) / 2);
      box(W - L.NOTCH_X, th, bw, trim, sx * (W + L.NOTCH_X) / 2, th / 2, L.NOTCH_Z - bw / 2);
    }
    // 手前の縁の丸み
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2 * L.NOTCH_X, 12, 1, false), trim);
    nose.rotation.z = Math.PI / 2; nose.position.set(0, -0.14, L.FRONT_Z - 0.02); add(nose);

    // 手前の面：黒い艶のある面に、琥珀色の LED の列
    plane(2 * L.NOTCH_X, 9.6, blackGloss, 0, -4.9, L.FRONT_Z + 0.01, '+z');
    const fl = ledStrip({ w: 2 * L.NOTCH_X - 0.8, h: 0.9, count: 36, speed: 4.2, gain: 5, wave: 0.9, white: 0.2, tint: '#ffb040' });
    fl.position.set(0, -1.25, L.FRONT_Z + 0.03); add(fl);
    box(2 * L.NOTCH_X, 0.2, 0.12, chrome, 0, -0.62, L.FRONT_Z + 0.04);
    box(2 * L.NOTCH_X, 0.2, 0.12, chrome, 0, -1.88, L.FRONT_Z + 0.04);
    // 落ち口の底（獲得は金色、ハズレは赤）
    plane(2 * W, L.GLASS_Z - L.FRONT_Z, lit(S.winGlow, 0.35), 0, -9.6, (L.GLASS_Z + L.FRONT_Z) / 2, '+y');
    for (const sx of [-1, 1]) {
      const m = plane(W - L.NOTCH_X, L.FRONT_Z - L.NOTCH_Z, lit(S.outGlow, 0.22), sx * (W + L.NOTCH_X) / 2, -9.6, (L.FRONT_Z + L.NOTCH_Z) / 2, '+y');
      m.rotation.z = Math.PI / 2;
      // 切り欠きの内側の面に、下向きの印
      plane(W - L.NOTCH_X, 9.6, blackGloss, sx * (W + L.NOTCH_X) / 2, -4.9, L.NOTCH_Z + 0.01, '+z');
      label('▼ ▼', { w: 256, h: 96, color: '#ff3030', font: '"Arial Black", Impact, sans-serif', size: 0.8, weight: 900 }, 2.2, 0.8, new THREE.Color(1.1, 1.1, 1.1), sx * (W + L.NOTCH_X) / 2, -1.1, L.NOTCH_Z + 0.03);
    }
  }

  // ---- 左右：腰板（鏡面）、LED の列、その上は透明なガラスと細い柱 ----
  const mirrors = [];
  const MIRROR_TOP = L.DECK_Y, RAIL_TOP = MIRROR_TOP + 2.3;
  const sideGlass = [];
  for (const sx of [-1, 1]) {
    const face = sx < 0 ? '+x' : '-x';
    const xi = sx * W; // 内側の面
    const zEnd = L.SILL_Z - 1.4;
    const zc = (L.BACK_Z + zEnd) / 2, zl = zEnd - L.BACK_Z;
    // 腰板の芯（外側は、隣とのあいだの三角の台に埋まる）
    box(0.7, MIRROR_TOP + 10.2, zl, blackGloss, sx * (W + 0.36), (MIRROR_TOP - 10.2) / 2, zc);
    // 鏡面の腰板。鏡を切ったとき（軽い設定）のために、下にふつうのステンレスも置いておく
    const kick = steel(1); kick.roughnessMap.repeat.set(3, 0.5); kick.roughness = 0.3;
    occ(kick, 0.9);
    plane(zl, MIRROR_TOP + 10, kick, xi - sx * 0.005, (MIRROR_TOP - 10) / 2, zc, face);
    if (!lite) {
      const mirror = new Reflector(new THREE.PlaneGeometry(zl, MIRROR_TOP + 10), { textureWidth: 1024, textureHeight: 640, clipBias: 0.02, multisample: 4, shader: MirrorShader });
      place(mirror, xi - sx * 0.012, (MIRROR_TOP - 10) / 2, zc, face, { receive: false });
      mirrors.push(mirror);
      for (let i = 0; i < 5; i++) screw(xi - sx * 0.012, MIRROR_TOP - 0.7, L.BACK_Z + 2.5 + i * 6, -sx, 0, 0);
      if (sx < 0) {
        // 注意書きのシール
        const m = plane(5.4, 1.7, new THREE.MeshStandardMaterial({ map: TX.cautionSticker(renderer), roughness: 0.45 }), xi + 0.03, 4.3, L.GLASS_Z - 5.2, face);
        m.renderOrder = 4;
      }
    }
    // メッキの見切りと LED（内向き）。裏は黒い箱
    box(0.5, 0.5, zl, chrome, xi - sx * 0.12, MIRROR_TOP + 0.25, zc);
    const led = ledStrip({ w: zl, h: 1.1, count: 48, speed: 2.6, phase: sx < 0 ? 0 : 0.6, gain: 5, wave: sx < 0 ? -0.42 : 0.42, white: 0.3 });
    place(led, xi - sx * 0.05, MIRROR_TOP + 1.1, zc, face);
    box(0.5, 0.4, zl, chrome, xi - sx * 0.12, MIRROR_TOP + 1.9, zc);
    box(0.62, RAIL_TOP - MIRROR_TOP, zl, blackGloss, sx * (W + 0.32), (RAIL_TOP + MIRROR_TOP) / 2, zc);
    // ガラス（手前のガラスの傾きに合わせた台形）
    {
      const sh = new THREE.Shape();
      sh.moveTo(L.BACK_Z, RAIL_TOP); sh.lineTo(frontGlassZ(RAIL_TOP), RAIL_TOP); sh.lineTo(frontGlassZ(L.WALL_TOP), L.WALL_TOP); sh.lineTo(L.BACK_Z, L.WALL_TOP); sh.closePath();
      const g = new THREE.ShapeGeometry(sh);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i); uv.setXY(i, (z - L.BACK_Z) / 34, (y - RAIL_TOP) / 34); p.setXYZ(i, 0, y, z); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, o.sideGlassMat);
      m.position.x = sx * (W + 0.3); m.renderOrder = 9; m.userData.noMerge = true;
      add(m, { receive: false });
      sideGlass.push(m);
      // ガラスの上の縁を押さえる細いメッキ
      box(0.5, 0.35, frontGlassZ(RAIL_TOP) - L.BACK_Z, chrome, sx * (W + 0.3), RAIL_TOP + 0.1, (L.BACK_Z + frontGlassZ(RAIL_TOP)) / 2);
    }
    // 手前の細い柱（ガラスの傾きに沿う）
    {
      const y0 = RAIL_TOP - 0.2, y1 = L.WALL_TOP, len = Math.hypot(y1 - y0, frontGlassZ(y1) - frontGlassZ(y0));
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, len, 0.7), chrome);
      m.position.set(sx * (W + 0.3), (y0 + y1) / 2, (frontGlassZ(y0) + frontGlassZ(y1)) / 2 - 0.35);
      m.rotation.x = Math.atan2(frontGlassZ(y1) - frontGlassZ(y0), y1 - y0);
      add(m, { receive: false });
    }
    // 腰板の手前の端（ガラスの下）
    rbox(1.5, MIRROR_TOP + 2.7, 1.5, 0.3, chrome, sx * (W + 0.36), (MIRROR_TOP + 2.7) / 2 - 0.2 + 0.6, zEnd + 0.1);

    // 隣の席とのあいだの三角の台（半分ずつ。上面は印刷）
    {
      const x0 = W + 0.7, zf = L.SILL_Z - 1.9, zb = L.CENTER_Z + x0 / TAN30;
      const sh = new THREE.Shape();
      sh.moveTo(sx * x0, -zb); sh.lineTo(sx * seamX(zf), -zf); sh.lineTo(sx * x0, -zf); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: MIRROR_TOP + 10, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); // 形の y → -z、押し出し → +y
      g.translate(0, -10, 0);
      const p = g.attributes.position, uv = g.attributes.uv;
      // 絵は、筒の持ち主（境の左側の席）から見た位置で貼る。左半分は、左隣の席の座標に直してから貼るので、境をまたいで絵がつながる
      const zc0 = -L.CENTER_Z, c60 = 0.5, s60 = Math.sqrt(3) / 2;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), z = p.getZ(i);
        if (sx < 0) { const xa = c60 * x + s60 * (z + zc0), za = -zc0 - s60 * x + c60 * (z + zc0); x = xa; z = za; }
        uv.setXY(i, 0.6 + (x - L.TUBE_X) / 62, 0.35 - (z - L.TUBE_Z) / 93);
      }
      const deckTop = new THREE.MeshPhysicalMaterial({ map: S.deckArt, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0xffffff, emissiveMap: S.deckArt, emissiveIntensity: 0.10 });
      add(new THREE.Mesh(g, [deckTop, blackGloss]), {});
      // 台の縁の LED（腰板の外側に沿う）
      const dl = ledStrip({ w: zf - zb - 2, h: 0.5, count: 40, mode: 2, gain: 3.2 });
      place(dl, sx * (x0 + 0.9), MIRROR_TOP + 0.02, (zf + zb) / 2 + 1, '+y');
      dl.rotation.z = Math.PI / 2;
    }
  }

  // ---- 奥の壁：かき出しの桟、枚数の表示、投入口、その上に大きな液晶 ----
  let displays = null;
  const HOUSING_TOP = L.LCD_Y + L.LCD_H / 2 + 1.2;
  const lcd = {};
  {
    const zf = L.BACK_Z; // 壁の面
    const hw = seamX(L.BACK_Z); // 隣の席の壁と、角でつながる幅
    box(2 * hw, HOUSING_TOP + 10, 3, blackMatte, 0, (HOUSING_TOP - 10) / 2, zf - 1.52);
    // かき出しの桟（押し板の上をこする）とゴム
    box(2 * W - 0.1, 0.4, 0.5, rubber, 0, L.TRAY_TOP + 0.22, zf + 0.26, { occ: true });
    rbox(2 * W - 0.06, 1.5, 0.7, 0.08, steelXOcc, 0, L.TRAY_TOP + 1.15, zf + 0.35, { cast: true, occ: true });
    for (let i = 0; i < 7; i++) screw(-15 + i * 5, L.TRAY_TOP + 1.15, zf + 0.7, 0, 0, 1);

    // 表示器の帯
    const by = 5.25, bh = 3.0;
    plane(2 * W, bh, blackGloss, 0, by + bh / 2, zf + 0.03, '+z');
    box(2 * W, 0.16, 0.3, chrome, 0, by, zf + 0.15);
    box(2 * W, 0.16, 0.3, chrome, 0, by + bh, zf + 0.15);
    if (!lite) {
      const credit = new SegmentDisplay(renderer, { digits: 5, color: '#ffb31a', w: 8.6, h: 1.95 });
      const win = new SegmentDisplay(renderer, { digits: 5, color: '#ff3d1c', w: 8.6, h: 1.95 });
      const smoked = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, transparent: true, opacity: 0.32, clearcoat: 1 });
      for (const [d, x, text] of [[credit, -10.6, 'CREDIT　クレジット'], [win, 10.6, 'WIN　獲得枚数']]) {
        // 枠（黒い樹脂）と表示面、手前の濃色カバー
        rbox(9.4, 2.6, 0.2, 0.08, blackMatte, x, by + 1.22, zf + 0.06);
        d.mesh.position.set(x, by + 1.22, zf + 0.18); add(d.mesh, { receive: false });
        plane(8.9, 2.25, smoked, x, by + 1.22, zf + 0.24, '+z', { receive: false }).renderOrder = 3;
        label(text, { w: 512, h: 64, size: 0.72 }, 7.2, 0.5, 0xb8bcc4, x, by + 2.66, zf + 0.05);
        for (const sx of [-1, 1]) screw(x + sx * 5.1, by + 1.22, zf + 0.04, 0, 0, 1);
      }
      displays = { credit, win };
      // 中央の銘板
      const plate = steel(1, 0.3);
      rbox(8.2, 1.7, 0.12, 0.05, plate, 0, by + 1.4, zf + 0.08);
      label(TX.TITLE, { w: 1024, h: 160, color: '#15161a', font: '"Arial Black", Impact, sans-serif', size: 0.56, weight: 900 }, 7.4, 1.15, 0xffffff, 0, by + 1.45, zf + 0.145);
      for (const sx of [-1, 1]) screw(sx * 3.75, by + 0.78, zf + 0.14, 0, 0, 1);
      label('メダルは投入口から 1 枚ずつ', { w: 512, h: 48, size: 0.7 }, 6, 0.42, 0x8a8e96, 0, by + 0.36, zf + 0.05);
    }

    // 投入口（メダルが出てくる横長の口）：黒い開口に、上はメッキのひさし、下は黒アルマイトの受け
    const sy = L.SLOT_Y;
    plane(2 * W, 2.3, dark, 0, sy, zf + 0.02, '+z');
    rbox(2 * W - 1.2, 0.42, 1.9, 0.12, chrome, 0, sy + 0.95, zf + 0.9, { cast: true, occ: true });
    const lip = rbox(2 * W - 1.2, 0.26, 1.5, 0.08, anodized, 0, sy - 0.82, zf + 0.7, { cast: true });
    lip.rotation.x = 0.22;
    for (const sx of [-1, 1]) rbox(0.5, 2.1, 1.9, 0.12, chrome, sx * (W - 0.85), sy + 0.05, zf + 0.9);
    // 口の中の仕切り（メダルの通り道）
    if (!lite) for (let i = -4; i <= 4; i++) box(0.1, 1.3, 1.0, anodized, i * 3.8, sy + 0.1, zf + 0.5);

    // 投入口の上の LED
    const led = ledStrip({ w: 2 * W - 1, h: 0.9, count: 42, speed: 3.1, phase: 1.3, gain: 5, wave: 0.6, white: 0.3 });
    led.position.set(0, sy + 1.85, zf + 0.06); add(led);

    // ---- 液晶 ----
    const ly = L.LCD_Y, lw = L.LCD_W, lh = L.LCD_H;
    const y0 = sy + 2.4, y1 = HOUSING_TOP; // 枠の下端と上端
    box(2 * W, 0.2, 0.5, chrome, 0, y0, zf + 0.25);
    // 枠の面（黒い艶）と、画面のまわりの立ち上がり
    plane(2 * W, y1 - y0, blackGloss, 0, (y0 + y1) / 2, zf + 0.04, '+z');
    const bz = 0.7; // 枠が画面より前に出ている量
    const bezel = new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
    box(lw + 1.6, 0.8, bz, bezel, 0, ly + lh / 2 + 0.4, zf + bz / 2 + 0.04);
    box(lw + 1.6, 0.8, bz, bezel, 0, ly - lh / 2 - 0.4, zf + bz / 2 + 0.04);
    for (const sx of [-1, 1]) box(0.8, lh, bz, bezel, sx * (lw / 2 + 0.4), ly, zf + bz / 2 + 0.04);
    // 枠の外周の細いメッキ
    box(lw + 2.0, 0.16, bz + 0.1, chrome, 0, ly + lh / 2 + 0.88, zf + bz / 2 + 0.06);
    box(lw + 2.0, 0.16, bz + 0.1, chrome, 0, ly - lh / 2 - 0.88, zf + bz / 2 + 0.06);
    for (const sx of [-1, 1]) box(0.16, lh + 1.9, bz + 0.1, chrome, sx * (lw / 2 + 0.92), ly, zf + bz / 2 + 0.06);
    // 画面
    const panelMat = lcdMaterial(o.screenTexture, { gain: lite ? 1.0 : 1.15 });
    lcd.panel = plane(lw, lh, panelMat, 0, ly, zf + 0.1, '+z', { receive: false });
    lcd.panel.userData.noMerge = true;
    // 画面の光が、枠の内側の面に当たって見える（奥行きの手がかり）
    lcd.spill = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.2, 0.6), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    plane(lw, bz, lcd.spill, 0, ly + lh / 2 - 0.002, zf + bz / 2 + 0.06, '-y', { receive: false });
    plane(lw, bz, lcd.spill, 0, ly - lh / 2 + 0.002, zf + bz / 2 + 0.06, '+y', { receive: false });
    for (const sx of [-1, 1]) plane(bz, lh, lcd.spill, sx * (lw / 2 - 0.002), ly, zf + bz / 2 + 0.06, sx > 0 ? '-x' : '+x', { receive: false });
    // 手前の保護ガラス（店内の光が映る）
    if (o.lcdGlassMat) { const g = plane(lw + 1.6, lh + 1.6, o.lcdGlassMat, 0, ly, zf + bz + 0.1, '+z', { receive: false }); g.renderOrder = 8; g.userData.noMerge = true; lcd.glass = g; }
    // 画面の左右：スピーカーの網と、またたく LED
    const grilleMat = new THREE.MeshStandardMaterial({ map: S.grille, metalness: 0.85, roughness: 0.45 });
    grilleMat.map = S.grille.clone(); grilleMat.map.repeat.set(1.2, 7); grilleMat.map.needsUpdate = true;
    for (const sx of [-1, 1]) {
      const gx = sx * (lw / 2 + 1.0 + (W - lw / 2 - 1.0) / 2);
      plane(W - lw / 2 - 1.5, lh - 1, grilleMat, gx, ly, zf + 0.08, '+z');
      const vled = ledStrip({ w: lh + 1.4, h: 0.5, count: 26, mode: 2, gain: 4.5 });
      vled.geometry.rotateZ(Math.PI / 2);
      place(vled, sx * (W - 0.45), ly, zf + 0.09, '+z');
      for (const yy of [ly + lh / 2 - 0.3, ly - lh / 2 + 0.3]) screw(gx, yy, zf + 0.06, 0, 0, 1);
    }
    // 枠の上：メッキの笠木と、上向きの LED
    rbox(2 * hw, 0.5, 3.6, 0.12, chrome, 0, y1 + 0.2, zf - 1.3);
    const tl = ledStrip({ w: 2 * W - 2, h: 0.8, count: 40, speed: 2.0, phase: 2.2, gain: 4, wave: 0.7, white: 0.25 });
    place(tl, 0, y1 + 0.47, zf - 1.0, '+y');
  }

  // ---- 押し板（上段）----
  const tray = new THREE.Group();
  tray.userData.keepGroup = true;
  root.add(tray);
  const gates = [];
  {
    const tw = 2 * W - 0.14;
    const body = steel(4, 0.5);
    box(tw, L.TRAY_H - 0.04, L.TRAY_LEN, body, 0, L.TRAY_GAP + L.TRAY_H / 2 - 0.02, -L.TRAY_LEN / 2, { parent: tray, cast: true, occ: true });
    // 天面：下から照らされた印刷板
    const art = S.trayArt;
    const top = occ(new THREE.MeshPhysicalMaterial({ color: 0x0a0a0a, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.55, map: art, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05 }), 1);
    if (!lite) {
      // 光る面も、メダルの下では暗くする
      const prev = top.onBeforeCompile;
      top.onBeforeCompile = (shader, r) => {
        prev(shader, r);
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float ev = heightVisibility(vOccW, vec3(0.0, 1.0, 0.0)); totalEmissiveRadiance *= mix(0.25, 1.0, ev * ev); }`);
      };
      top.customProgramCacheKey = () => 'traytop';
    }
    plane(tw, L.TRAY_LEN, top, 0, L.TRAY_TOP + 0.002, -L.TRAY_LEN / 2, '+y', { parent: tray });
    // 手前の縁のメッキ帯とネジ
    box(tw, 0.03, 1.1, chromeOcc, 0, L.TRAY_TOP + 0.015, -0.55, { parent: tray });
    for (let i = 0; i < 6; i++) screw(-15 + i * 6, L.TRAY_TOP + 0.03, -0.55, 0, 1, 0, tray);
    // 前面：上下のメッキと、あいだの LED
    rbox(tw, 0.62, 0.3, 0.1, chrome, 0, L.TRAY_TOP - 0.3, 0.0, { parent: tray, cast: true });
    rbox(tw, 0.7, 0.3, 0.1, chrome, 0, L.TRAY_GAP + 0.36, 0.0, { parent: tray });
    const led = ledStrip({ w: tw - 0.4, h: L.TRAY_H - 1.3, count: 32, speed: 3.4, gain: 5, wave: 0.5, white: 0.45 });
    led.position.set(0, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.06); tray.add(led);

    // チェッカーの門：2 本のメッキの柱と、そのあいだの光る踏み板。前面には琥珀色の表示窓
    L.CHECKER_X.forEach((cx) => {
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.25) });
      const gw = L.CHECKER_W;
      for (const s of [-1, 1]) {
        rbox(L.POST_W, L.POST_H, L.POST_D, 0.1, chromeOcc, cx + s * (gw + L.POST_W) / 2, L.TRAY_TOP + L.POST_H / 2, -L.POST_D / 2, { parent: tray, cast: true, occ: true });
        screw(cx + s * (gw + L.POST_W) / 2, L.TRAY_TOP + L.POST_H, -L.POST_D / 2, 0, 1, 0, tray);
      }
      // 踏み板（乳白の板の下に明かり）
      const pad = plane(gw - 0.1, 1.08, lamp, cx, L.TRAY_TOP + 0.034, -0.55, '+y', { parent: tray, receive: false });
      pad.renderOrder = 1;
      // 前面の表示窓（LED の列の上に重ねる）
      rbox(gw + 1.3, L.TRAY_H - 0.9, 0.22, 0.08, chrome, cx, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.08, { parent: tray });
      plane(gw + 0.8, L.TRAY_H - 1.4, lamp, cx, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.20, '+z', { parent: tray, receive: false });
      const lb = label('▼ CHECKER ▼', { w: 512, h: 128, color: '#3a1600', font: '"Arial Black", Impact, sans-serif', size: 0.5, weight: 900 }, gw + 0.6, (gw + 0.6) / 4, 0xffffff, cx, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.21);
      if (lb) { tray.add(lb); }
      gates.push({ lamp, x: cx, flash: 0 });
    });
  }

  // ---- 手前：落ち口の向こうの枠、ガラス受け、操作部 ----
  {
    const z0 = L.GLASS_Z, he = L.HEX_HALF_EDGE;
    box(2 * he, 11.2, L.SILL_Z - z0, blackGloss, 0, -4.6, (L.SILL_Z + z0) / 2);
    // 細いメッキの見切りと、ガラスを受ける黒いゴム
    rbox(2 * W + 1.4, 0.16, 0.22, 0.06, chrome, 0, 1.04, z0 + 0.14);
    box(2 * he, 0.2, 1.3, rubber, 0, 1.05, GLASS_Z0);
    const led = ledStrip({ w: 2 * he - 4, h: 0.5, count: 110, mode: 2, gain: 3.5 });
    place(led, 0, 1.02, L.SILL_Z - 0.55, '+y');
    // 操作部の天板と、その下の胴
    box(2 * he, 4, 26, blackGloss, 0, -1.2, L.SILL_Z + 13);
    box(2 * he, 80, 22, blackMatte, 0, -43, L.SILL_Z + 9);
    box(2 * he, 0.5, 0.6, chrome, 0, 0.82, L.SILL_Z + 25.8);
    // 操作部の上：ステンレスの受け皿（獲得したメダルが出てくる所）と、左右のメダル投入口
    {
      const cz = L.SILL_Z + 11, ty = 0.8;
      const pan = steel(2, 2); pan.roughness = 0.4;
      box(20, 0.12, 9, pan, 0, ty + 0.02, cz, { receive: true });
      for (const [w, d, x, z] of [[21, 0.9, 0, cz - 4.95], [21, 0.9, 0, cz + 4.95], [0.9, 10.8, -10.45, cz], [0.9, 10.8, 10.45, cz]]) rbox(w, 1.2, d, 0.3, chrome, x, ty + 0.5, z);
      for (const sx of [-1, 1]) {
        rbox(7, 0.7, 5, 0.25, chrome, sx * 21, ty + 0.3, cz - 1);
        box(3.2, 0.1, 0.5, dark, sx * 21, ty + 0.68, cz - 1);
        const ring = ledStrip({ w: 6, h: 0.5, count: 9, mode: 2, gain: 3 });
        place(ring, sx * 21, ty + 0.03, cz + 2.4, '+y');
        label('メダル投入', { w: 256, h: 64, size: 0.62 }, 4.6, 1.15, 0xc8ccd4, sx * 21, ty + 0.04, cz + 3.6, '+y');
      }
      label('獲得メダル', { w: 256, h: 64, size: 0.62 }, 5, 1.25, 0xc8ccd4, 0, ty + 0.04, cz + 6.9, '+y');
    }
  }

  // ---- 庇（天井）と、フィールドを照らす白い LED バー ----
  buildCanopy(root, S, { lite, box });

  // ---- 角の柱（右側のぶんだけ作る。左は、左隣の席が作る）----
  buildPosts(root, S, { box, HOUSING_TOP });

  // ---- ネジ（まとめて描く）----
  if (screws.length) {
    const headGeo = new THREE.CylinderGeometry(0.2, 0.25, 0.09, 18);
    const slotGeo = new THREE.BoxGeometry(0.3, 0.03, 0.055);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xd8dade, metalness: 1, roughness: 0.28 });
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
    const groups = new Map();
    for (const s of screws) { const k = s.parent || root; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [parent, list] of groups) {
      const heads = new THREE.InstancedMesh(headGeo, headMat, list.length);
      const slots = new THREE.InstancedMesh(slotGeo, dark, list.length * 2);
      list.forEach((s, i) => {
        q.setFromUnitVectors(up, s.n);
        const spin = new THREE.Quaternion().setFromAxisAngle(up, (i * 2.399) % Math.PI);
        const qq = q.clone().multiply(spin);
        heads.setMatrixAt(i, m.compose(s.p.clone().addScaledVector(s.n, 0.045), qq, one));
        const sp = s.p.clone().addScaledVector(s.n, 0.085);
        slots.setMatrixAt(i * 2, m.compose(sp, qq, one));
        slots.setMatrixAt(i * 2 + 1, m.compose(sp, qq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2)), one));
      });
      heads.receiveShadow = true;
      parent.add(heads, slots);
    }
  }

  mergeStatic(root);
  return { root, tray, displays, mirrors, gates, lcd, sideGlass };
}

// 庇：席の扇形ぶんの天井。下面に白い LED バーと、小さなスポットの列
function buildCanopy(root, S, { lite, box }) {
  const y = L.WALL_TOP, W = L.WALL_X;
  const zIn = L.CENTER_Z + 27, zOut = L.SILL_Z + 1.5;
  const sh = new THREE.Shape();
  sh.moveTo(-seamX(zIn), -zIn); sh.lineTo(seamX(zIn), -zIn); sh.lineTo(seamX(zOut), -zOut); sh.lineTo(-seamX(zOut), -zOut); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  const slab = new THREE.Mesh(g, S.blackMatte);
  root.add(slab);
  // 外周の幕板（外から見える側）：光る帯
  const fascia = ledStrip({ w: 2 * seamX(zOut) - 1, h: 1.6, count: 60, speed: 1.6, gain: 3.5, wave: 0.3, white: 0.2 });
  fascia.position.set(0, y + 1.7, zOut + 0.02); root.add(fascia);
  const white = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.8, 6.4) });
  for (const z of [-7, 8]) {
    box(31, 0.3, 1.7, white, 0, y - 0.15, z, { receive: false });
    box(33, 0.5, 2.6, S.chrome, 0, y - 0.05, z, { receive: false });
  }
  if (!lite) {
    // 小さく強いスポットの列。メダルに点々ときらめきが映る
    const spotGeo = new THREE.CircleGeometry(0.55, 14);
    const spotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(46, 44, 40) });
    const spots = new THREE.InstancedMesh(spotGeo, spotMat, 33);
    const sm = new THREE.Matrix4(), sq = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    let si = 0;
    for (const z of [-3, 3.5, -11]) for (let i = 0; i < 11; i++) spots.setMatrixAt(si++, sm.compose(new THREE.Vector3(-15 + i * 3, y - 0.03, z), sq, new THREE.Vector3(1, 1, 1)));
    root.add(spots);
  }
  for (const z of lite ? [0.5] : [-12.5, 0.5, 13]) {
    const l = ledStrip({ w: 2 * W - 2, h: 1.2, count: 34, speed: 2.2, phase: z, gain: 5, white: 0.2 });
    l.rotation.x = Math.PI / 2; l.position.set(0, y - 0.02, z); root.add(l);
  }
}

// 六角形の角の柱と、奥の角の柱（どちらも右側）
function buildPosts(root, S, { box, HOUSING_TOP }) {
  const he = L.HEX_HALF_EDGE;
  // 手前の角：ガラスとガラスの合わせ目
  const y0 = 1.0, y1 = L.WALL_TOP, zt = frontGlassZ(y1), xt = seamX(zt), zb = frontGlassZ(y0), xb = seamX(zb);
  const len = Math.hypot(y1 - y0, zt - zb, xt - xb);
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.3, len, 1.3), S.chrome);
  m.position.set((xt + xb) / 2, (y0 + y1) / 2, (zt + zb) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(xt - xb, y1 - y0, zt - zb).normalize());
  root.add(m);
  box(2.2, 2.2, 2.2, S.chrome, he - 0.6, 0.4, L.SILL_Z - 1.0);
  // 奥の角：液晶の枠の上から庇まで
  const bx = seamX(L.BACK_Z - 0.6);
  box(0.8, L.WALL_TOP - HOUSING_TOP, 0.8, S.chrome, bx, (L.WALL_TOP + HOUSING_TOP) / 2, L.BACK_Z - 0.6);
}

// 見えにくい奥の席（塔の向こう側）：庇と柱と、液晶の枠の背だけ
export function buildShell(renderer) {
  const S = getShared(renderer);
  const root = new THREE.Group();
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); root.add(m); return m; };
  const HOUSING_TOP = L.LCD_Y + L.LCD_H / 2 + 1.2;
  buildCanopy(root, S, { lite: true, box });
  buildPosts(root, S, { box, HOUSING_TOP });
  box(2 * seamX(L.BACK_Z), HOUSING_TOP + 10, 3, S.blackMatte, 0, (HOUSING_TOP - 10) / 2, L.BACK_Z - 1.52);
  box(2 * L.HEX_HALF_EDGE, 11.2, 3.4, S.blackGloss, 0, -4.6, L.SILL_Z - 1.7);
  return mergeStatic(root);
}

// 手前のガラス：六角形の 1 辺ぶん。店内の光がうっすら映る
export function buildFrontGlass(mat) {
  const y0 = GLASS_Y0, y1 = L.WALL_TOP + 0.5;
  const z0 = frontGlassZ(y0), z1 = frontGlassZ(y1);
  // 傾いているぶん、上の辺は少し短い（隣のガラスと角で合う）
  const g = new THREE.BufferGeometry();
  const x0 = seamX(z0), x1 = seamX(z1);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-x0, y0, z0, x0, y0, z0, x1, y1, z1, -x1, y1, z1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 10;
  return mesh;
}

// 店内：直接はぼんやりとしか見えない。メダルや金属やガラスに映り込む光として置く
export function buildRoom(renderer) {
  const g = new THREE.Group();
  const hdr = (r, gg, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gg, b) });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(1100, 320, 1100), new THREE.MeshBasicMaterial({ color: 0x030304, side: THREE.BackSide }));
  shell.position.set(0, 60, 0); g.add(shell);
  // 床（暗い絨毯）
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), new THREE.MeshBasicMaterial({ color: 0x050506 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -83; g.add(floor);
  // 天井のダウンライト
  const disc = new THREE.CircleGeometry(7, 20);
  const warm = hdr(26, 21, 15);
  for (let ix = -4; ix <= 4; ix++) for (let iz = -4; iz < 5; iz++) {
    const m = new THREE.Mesh(disc, warm);
    m.rotation.x = Math.PI / 2; m.position.set(ix * 95 + (((iz % 2) + 2) % 2) * 40, 215, -40 + iz * 85); g.add(m);
  }
  // ネオン管
  const tubes = [[-300, 150, 120, 4, 4, 260, [9, 1, 5]], [300, 130, 160, 4, 4, 220, [1, 6, 10]], [0, 190, 330, 360, 5, 5, [10, 5, 1]], [-120, 160, 345, 150, 5, 5, [2, 9, 6]], [160, 60, 345, 140, 5, 5, [8, 2, 10]],
    [-200, 120, -420, 180, 5, 5, [2, 7, 10]], [240, 150, -430, 200, 5, 5, [10, 3, 6]], [-430, 110, -200, 5, 5, 200, [9, 6, 1]], [430, 140, -240, 5, 5, 180, [3, 9, 5]]];
  for (const [x, y, z, w, h, d, c] of tubes) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hdr(...c)); m.position.set(x, y, z); g.add(m); }
  // ほかの台の画面・看板（奥にも置く。ガラス越しに、ぼけた光として見える）
  const screens = [[-170, 95, 300, 110, 80, 0, 3.2], [-30, 105, 330, 120, 90, 0, 2.6], [130, 90, 310, 100, 120, 0, 3], [-330, 90, 60, 150, 100, Math.PI / 2, 2.4], [330, 100, 40, 170, 110, -Math.PI / 2, 2.6], [250, 110, 280, 90, 70, -0.6, 3],
    [-260, 40, -400, 90, 60, Math.PI, 0.8], [-60, 60, -440, 110, 70, Math.PI, 0.7], [170, 35, -410, 80, 90, Math.PI, 0.8], [360, 50, -330, 90, 60, Math.PI + 0.6, 0.7], [-400, 45, -300, 90, 70, Math.PI - 0.6, 0.7],
    [-420, 30, -60, 80, 70, Math.PI / 2, 0.6], [430, 30, -100, 90, 70, -Math.PI / 2, 0.6]];
  screens.forEach(([x, y, z, w, h, ry, k], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: TX.roomScreen(renderer, i + 1), color: new THREE.Color(k, k, k) }));
    m.position.set(x, y, z); m.rotation.y = Math.PI + ry; g.add(m);
  });
  return mergeStatic(g);
}
