// 1 席ぶんの筐体：テーブル、押し板、腰板、ガラスの仕切り、奥の壁、液晶の枠、射出口、庇、電飾、ネジ。
// 自分の席は細かく作り（映り込みの鏡・影・ネジあり）、隣の席は同じ形を軽く作る（lite）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { L, orbRailPath, lcdPlate } from './layout.js';
import { OCC_LAYER } from './occlusion.js';
import { ledStrip } from './leds.js';
import { SegmentDisplay } from './display.js';
import { lcdMaterial } from './slotscreen.js';
import * as TX from './textures.js';
import { mergeStatic } from './merge.js';
import { F_DISPLAY, F_MINCHO, INK } from './lettering.js';
import { buildLanes } from './lane.js';
import { buildEjectors } from './ejector.js';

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
    trayArt: TX.trayTopArt(renderer, gu, L.CHECKER_W / (2 * W), L.BAY_R / (2 * W)),
    deckArt: TX.deckArt(renderer),
    sidePanel: TX.sidePanelArt(renderer),
    trayFront: TX.trayFrontArt(renderer, gu, L.CHECKER_W / (2 * W)),
    checker: TX.checkerArt(renderer),
    getGuide: TX.getGuideArt(renderer),
    waist: TX.waistArt(renderer),
    notice: TX.noticeLabel(renderer),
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
  let guide = null;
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

    // 手前の面（獲得口の上）：黒い艶の面に、裏から灯す案内の印刷板。メッキの縁金具で上下を押さえ、両端をネジで留める。
    // メダルを獲得した瞬間だけ、この板が明るくなる（明るさは main.js が変える）
    plane(2 * L.NOTCH_X, 9.6, blackGloss, 0, -4.9, L.FRONT_Z + 0.01, '+z');
    guide = new THREE.MeshBasicMaterial({ map: S.getGuide, color: new THREE.Color(0.6, 0.6, 0.6) });
    plane(2 * L.NOTCH_X - 1.4, 1.02, guide, 0, -1.25, L.FRONT_Z + 0.03, '+z', { receive: false }).userData.noMerge = true;
    rbox(2 * L.NOTCH_X, 0.24, 0.2, 0.06, chrome, 0, -0.62, L.FRONT_Z + 0.06);
    rbox(2 * L.NOTCH_X, 0.24, 0.2, 0.06, chrome, 0, -1.88, L.FRONT_Z + 0.06);
    for (const sx of [-1, 1]) { box(0.62, 1.02, 0.1, anodized, sx * (L.NOTCH_X - 0.36), -1.25, L.FRONT_Z + 0.05); screw(sx * (L.NOTCH_X - 0.36), -1.25, L.FRONT_Z + 0.1, 0, 0, 1); }
    // その下：メダルの落ちる口の上あご（斜めの金属板）
    { const m = box(2 * L.NOTCH_X - 0.6, 0.08, 1.5, steelXOcc, 0, -2.55, L.FRONT_Z + 0.62); m.rotation.x = 0.5; }
    // 落ち口の底（獲得は金色、ハズレは赤）
    plane(2 * W, L.GLASS_Z - L.FRONT_Z, lit(S.winGlow, 0.35), 0, -9.6, (L.GLASS_Z + L.FRONT_Z) / 2, '+y');
    for (const sx of [-1, 1]) {
      const m = plane(W - L.NOTCH_X, L.FRONT_Z - L.NOTCH_Z, lit(S.outGlow, 0.22), sx * (W + L.NOTCH_X) / 2, -9.6, (L.FRONT_Z + L.NOTCH_Z) / 2, '+y');
      m.rotation.z = Math.PI / 2;
      // 切り欠きの内側の面に、下向きの印
      plane(W - L.NOTCH_X, 9.6, blackGloss, sx * (W + L.NOTCH_X) / 2, -4.9, L.NOTCH_Z + 0.01, '+z');
      label('▼ ▼', { w: 256, h: 96, color: '#ff3030', font: F_DISPLAY, size: 0.7, weight: 400 }, 2.2, 0.8, new THREE.Color(1.1, 1.1, 1.1), sx * (W + L.NOTCH_X) / 2, -1.1, L.NOTCH_Z + 0.03);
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
    // 腰の見切り：メッキのモールで挟んだ印刷の化粧帯（光らない）と、その上の細い管の灯り。帯は 3 枚継ぎで、継ぎ目にネジ
    rbox(0.5, 0.5, zl, 0.1, chrome, xi - sx * 0.12, MIRROR_TOP + 0.25, zc);
    const waist = new THREE.MeshPhysicalMaterial({ map: S.waist, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
    plane(zl, 0.86, waist, xi - sx * 0.04, MIRROR_TOP + 0.93, zc, face);
    for (let i = 1; i < 3; i++) { const z = L.BACK_Z + (zl * i) / 3; box(0.06, 0.86, 0.05, dark, xi - sx * 0.05, MIRROR_TOP + 0.93, z); for (const dz of [-0.45, 0.45]) screw(xi - sx * 0.045, MIRROR_TOP + 0.93, z + dz, -sx, 0, 0); }
    const led = ledStrip({ w: zl - 0.6, h: 0.34, kind: 'tube', phase: sx < 0 ? 0 : 1.7, gain: 3.2, idle: 0.42, role: [1, 1, 0] });
    place(led, xi - sx * 0.05, MIRROR_TOP + 1.56, zc, face);
    rbox(0.5, 0.36, zl, 0.1, chrome, xi - sx * 0.12, MIRROR_TOP + 1.92, zc);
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
    // 手前の角：柱は立てない。横のガラスと手前のガラスを突き合わせ、その合わせ目の縁だけが細く光って見える
    {
      const y0 = RAIL_TOP + 0.3, y1 = L.WALL_TOP, len = Math.hypot(y1 - y0, frontGlassZ(y1) - frontGlassZ(y0));
      const edge = (S.glassEdge ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.62, 0.6), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, len, 0.09), edge);
      m.position.set(sx * (W + 0.3), (y0 + y1) / 2, (frontGlassZ(y0) + frontGlassZ(y1)) / 2 - 0.05);
      m.rotation.x = Math.atan2(frontGlassZ(y1) - frontGlassZ(y0), y1 - y0);
      m.renderOrder = 9; add(m, { receive: false });
    }
    // 腰板の手前の端：メッキの角柱の台。上は、面取りした笠で終わる（その上はガラスだけ）
    rbox(1.5, MIRROR_TOP + 2.7, 1.5, 0.3, chrome, sx * (W + 0.36), (MIRROR_TOP + 2.7) / 2 - 0.2 + 0.6, zEnd + 0.1);
    rbox(1.74, 0.22, 1.74, 0.1, anodized, sx * (W + 0.36), MIRROR_TOP + 2.7 + 0.47, zEnd + 0.1);
    rbox(1.3, 0.14, 1.3, 0.06, chrome, sx * (W + 0.36), MIRROR_TOP + 2.7 + 0.64, zEnd + 0.1);

    // 隣の席とのあいだの三角の台（半分ずつ。上面は印刷）
    {
      const x0 = W + 0.7, zf = L.SILL_Z - 1.9, zb = L.CENTER_Z + x0 / TAN30;
      const sh = new THREE.Shape();
      sh.moveTo(sx * x0, -zb); sh.lineTo(sx * seamX(zf), -zf); sh.lineTo(sx * x0, -zf); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: MIRROR_TOP + 10, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); // 形の y → -z、押し出し → +y
      g.translate(0, -10, 0);
      const p = g.attributes.position, uv = g.attributes.uv;
      // 絵は、小クルーンの皿の持ち主（境の左側の席）から見た位置で貼る（絵の輪の中心が、皿の中心）。左半分は、左隣の席の座標に直してから貼るので、境をまたいで絵がつながる
      const zc0 = -L.CENTER_Z, c60 = 0.5, s60 = Math.sqrt(3) / 2;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), z = p.getZ(i);
        if (sx < 0) { const xa = c60 * x + s60 * (z + zc0), za = -zc0 - s60 * x + c60 * (z + zc0); x = xa; z = za; }
        uv.setXY(i, 0.6 + (x - L.CROON_X) / 62, 0.35 - (z - L.CROON_Z) / 93);
      }
      const deckTop = new THREE.MeshPhysicalMaterial({ map: S.deckArt, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0xffffff, emissiveMap: S.deckArt, emissiveIntensity: 0.10 });
      add(new THREE.Mesh(g, [deckTop, blackGloss]), {});
      // 台の縁の LED（腰板の外側に沿う）
      const dl = ledStrip({ w: zf - zb - 2, h: 0.3, kind: 'tube', gain: 2.2, idle: 0.35, role: [1, 0, 0] });
      place(dl, sx * (x0 + 0.9), MIRROR_TOP + 0.02, (zf + zb) / 2 + 1, '+y');
      dl.rotation.z = Math.PI / 2;
    }
  }

  // ---- 奥の壁：かき出しの桟、枚数の表示、化粧帯、その上に大きな液晶 ----
  let displays = null;
  const HOUSING_TOP = L.LCD_Y + L.LCD_H / 2 + 1.2;
  const lcd = {};
  {
    const zf = L.BACK_Z; // 壁の面
    const hw = seamX(L.BACK_Z); // 隣の席の壁と、角でつながる幅
    // 背の箱。液晶のくぼみ（倒した液晶が奥へ下がるぶん）の所は、あけてある
    const PY = L.LCD_PIVOT_Y, RW = L.LCD_HALF_W;
    box(2 * hw, PY + 10, 3, blackMatte, 0, (PY - 10) / 2, zf - 1.52);
    for (const sx of [-1, 1]) box(hw - RW, HOUSING_TOP - PY, 3, blackMatte, sx * (hw + RW) / 2, (HOUSING_TOP + PY) / 2, zf - 1.52);
    // かき出しの桟（押し板の上をこする）とゴム
    box(2 * W - 0.1, 0.4, L.BACK_FACE - 0.03, rubber, 0, L.TRAY_TOP + 0.22, zf + (L.BACK_FACE - 0.03) / 2, { occ: true });
    rbox(2 * W - 0.06, 1.5, L.BACK_FACE, 0.08, steelXOcc, 0, L.TRAY_TOP + 1.15, zf + L.BACK_FACE / 2, { cast: true, occ: true });
    for (const sx of [-1, 1]) screw(sx * 15, L.TRAY_TOP + 1.15, zf + L.BACK_FACE, 0, 0, 1);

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
      }
      displays = { credit, win };
      // 中央の題字。黒い帯にじかに刷る
      const logoMat = new THREE.MeshBasicMaterial({ map: TX.logoTexture(renderer), transparent: true });
      plane(7.06, 2.6, logoMat, 0, by + 1.5, zf + 0.05, '+z', { receive: false }).renderOrder = 2;
    }

    // 奥の壁の帯（返しの台の下）：むかしの払い出し口の所。いまは、払い出しは左右の射出口（ejector.js）から出るので、口はふさいで、
    // 腰の見切りと同じ印刷の化粧帯を当ててある。上はメッキのひさし（返しの台が載る）、下は黒アルマイトの細い見切り、両端はメッキの耳
    const sy = L.SLOT_Y;
    plane(2 * W, 2.3, dark, 0, sy, zf + 0.02, '+z');
    {
      const band = (S.backBand ||= new THREE.MeshPhysicalMaterial({ map: S.waist, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }));
      plane(2 * W - 2.2, 1.24, band, 0, sy + 0.06, zf + 0.06, '+z');
      if (!lite) for (const x of [-11.2, 0, 11.2]) { box(0.07, 1.24, 0.05, dark, x, sy + 0.06, zf + 0.07); }
    }
    rbox(2 * W - 1.2, 0.42, 1.9, 0.12, chrome, 0, sy + 0.95, zf + 0.9, { cast: true, occ: true });
    rbox(2 * W - 1.2, 0.22, L.BACK_FACE, 0.08, anodized, 0, sy - 0.72, zf + L.BACK_FACE / 2, { cast: true });
    for (const sx of [-1, 1]) rbox(0.5, 2.1, 1.9, 0.12, chrome, sx * (W - 0.85), sy + 0.05, zf + 0.9);

    // 返しの台：奥の帯のひさしの上に載る、前下がりの棚つきの台（黒アルマイト）。液晶の保護板を滑ってきたメダルが、ここで勢いを落とす。
    // 台の前面には、メッキの溝にはめた乳白の拡散板の灯り。ふだんはうっすら。荷舟のメダルが滝を落ちているあいだ、光が流れる
    const plate = lcdPlate(), fw = L.FALL_HALF_W, shelfB = L.FALL_SHELF_DROP;
    const shelfZ = plate.z0 + Math.cos(shelfB) * L.FALL_SHELF_LEN, shelfY = plate.y0 - Math.sin(shelfB) * L.FALL_SHELF_LEN, hoodTop = sy + 0.74;
    {
      const sh = new THREE.Shape();
      sh.moveTo(-zf, hoodTop); sh.lineTo(-shelfZ, hoodTop); sh.lineTo(-shelfZ, shelfY); sh.lineTo(-plate.z0, plate.y0); sh.lineTo(-zf, plate.y0); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 2 * fw, bevelEnabled: false });
      g.rotateY(Math.PI / 2); g.translate(-fw, 0, 0); // 形の x → -z、押し出し → x
      add(new THREE.Mesh(g, anodized), { cast: true });
      const ledY = (hoodTop + shelfY) / 2 + 0.02;
      const led = ledStrip({ w: 2 * fw - 2.4, h: 0.56, count: 30, kind: 'bar', phase: 1.3, gain: 3.4, idle: 0.3, role: [1, 0.6, 1] });
      led.position.set(0, ledY, shelfZ + 0.02); add(led);
      for (const sx of [-1, 1]) { rbox(0.7, 0.8, 0.12, 0.04, chrome, sx * (fw - 0.6), ledY, shelfZ + 0.05); screw(sx * (fw - 0.6), ledY, shelfZ + 0.11, 0, 0, 1); }
    }
    // 返しの当て板：台の前に立つ透明な樹脂の板。棚から前へ飛び出したメダルを受け止めて、真下（上段）へ落とす。両端の板で壁に留め、上の縁を黒アルマイトの桟で押さえる
    {
      const [y0, y1] = L.FALL_STOP_Y, zs = L.FALL_STOP_Z, clear = (S.fallClear ||= new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.05, transparent: true, opacity: 0.13, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
      const m = plane(2 * fw, y1 - y0, clear, 0, (y0 + y1) / 2, zs + 0.1, '+z', { receive: false }); m.renderOrder = 6; m.userData.noMerge = true;
      rbox(2 * fw + 0.5, 0.2, 0.3, 0.06, anodized, 0, y1 + 0.05, zs + 0.1);
      for (const sx of [-1, 1]) {
        const e = plane(zs - zf, y1 - L.FALL_END_Y, clear, sx * (fw + 0.1), (y1 + L.FALL_END_Y) / 2, (zs + zf) / 2, sx > 0 ? '-x' : '+x', { receive: false }); e.renderOrder = 6; e.userData.noMerge = true;
        rbox(0.3, 0.2, zs - zf + 0.2, 0.06, anodized, sx * (fw + 0.1), y1 + 0.05, (zs + zf) / 2);
        for (const yy of [10.6, y1 - 0.6]) screw(sx * (fw + 0.1) - sx * 0.02, yy, zs + 0.2, 0, 0, 1);
      }
    }

    // ---- 液晶：下の縁を軸に、上の端が奥へ下がる向きに倒してある（席から見下ろす目線に、画面が正対する）。
    // 枠の面からくぼんだ所に収まり、手前は透明な保護板。荷舟の落としたメダルは、この保護板の上を滑り落ちる ----
    const ly = L.LCD_Y, lw = L.LCD_W, lh = L.LCD_H;
    const y0 = sy + 2.4, y1 = HOUSING_TOP; // 枠の下端と上端
    box(2 * W, 0.2, 0.5, chrome, 0, y0, zf + 0.25);
    // 枠の面（黒い艶）：くぼみの両脇と、下の細い帯
    for (const sx of [-1, 1]) plane(W - RW, y1 - y0, blackGloss, sx * (W + RW) / 2, (y0 + y1) / 2, zf + 0.04, '+z');
    plane(2 * RW, PY - y0, blackGloss, 0, (y0 + PY) / 2, zf + 0.04, '+z');
    // くぼみの内側の壁（左右）。奥は、倒した液晶そのもの
    const topZ = plate.at(plate.len).z;
    for (const sx of [-1, 1]) {
      const g = new THREE.BufferGeometry();
      // 下のほうは保護板が枠の面より前に出るので、そのぶんだけ前へ張り出す
      const yc = PY + (L.LCD_GLASS / Math.sin(L.LCD_TILT)) * Math.cos(L.LCD_TILT) + 0.3;
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, PY, zf + L.LCD_GLASS + 0.1, 0, yc, zf, 0, y1, zf, 0, y1, topZ - 1.0, 0, PY, zf - 1.0], 3));
      g.setIndex(sx > 0 ? [0, 1, 4, 1, 2, 3, 1, 3, 4] : [0, 4, 1, 1, 3, 2, 1, 4, 3]); g.computeVertexNormals();
      const m = new THREE.Mesh(g, blackGloss); m.position.x = sx * RW; add(m);
    }
    // 保護板の上の端から、船の走路の下まで立つ背板（落ちてきたメダルが、液晶の裏へ回らない）
    plane(2 * RW, L.SHIP_Y - 0.75 - y1, blackGloss, 0, (L.SHIP_Y - 0.75 + y1) / 2, topZ - 0.1, '+z');
    // 倒してある部分（枠の立ち上がり、画面、保護板、両脇の囲い）
    const tilt = new THREE.Group(); tilt.userData.keepGroup = true;
    tilt.position.set(0, PY, zf); tilt.rotation.x = -L.LCD_TILT; root.add(tilt);
    const T = { parent: tilt }, py = ly - PY; // py = 画面の中心（軸からの高さ）
    const bz = 0.7; // 枠が画面より前に出ている量
    const bezel = new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
    plane(2 * RW, plate.len, blackGloss, 0, plate.len / 2, 0.02, '+z', T); // 裏打ち
    box(lw + 1.6, 0.8, bz, bezel, 0, py + lh / 2 + 0.4, bz / 2 + 0.04, T);
    box(lw + 1.6, 0.8, bz, bezel, 0, py - lh / 2 - 0.4, bz / 2 + 0.04, T);
    for (const sx of [-1, 1]) box(0.8, lh, bz, bezel, sx * (lw / 2 + 0.4), py, bz / 2 + 0.04, T);
    // 枠の上の細いメッキ
    box(lw + 1.6, 0.16, bz + 0.04, chrome, 0, py + lh / 2 + 0.88, bz / 2 + 0.04, T);
    // 画面
    const panelMat = lcdMaterial(o.screenTexture, { gain: lite ? 1.0 : 1.15 });
    lcd.panel = plane(lw, lh, panelMat, 0, py, 0.1, '+z', { receive: false, parent: tilt });
    lcd.panel.userData.noMerge = true;
    // 画面の光が、枠の内側の面に当たって見える（奥行きの手がかり）
    lcd.spill = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.2, 0.6), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    plane(lw, bz, lcd.spill, 0, py + lh / 2 - 0.002, bz / 2 + 0.06, '-y', { receive: false, parent: tilt });
    plane(lw, bz, lcd.spill, 0, py - lh / 2 + 0.002, bz / 2 + 0.06, '+y', { receive: false, parent: tilt });
    for (const sx of [-1, 1]) plane(bz, lh, lcd.spill, sx * (lw / 2 - 0.002), py, bz / 2 + 0.06, sx > 0 ? '-x' : '+x', { receive: false, parent: tilt });
    // 手前の保護板（くぼみの幅いっぱい、下の縁から上の端まで。店内の光が映る）
    if (o.lcdGlassMat) { const g = plane(2 * RW - 0.04, plate.len, o.lcdGlassMat, 0, plate.len / 2, L.LCD_GLASS, '+z', { receive: false, parent: tilt }); g.renderOrder = 8; g.userData.noMerge = true; lcd.glass = g; }
    // 両脇の囲い：保護板に立てた、透明な樹脂の細い立ち上がり（メダルが横へ逃げて、供給の筒や枠に当たらない）
    {
      const clear = (S.fallClear ||= new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.05, transparent: true, opacity: 0.13, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
      for (const sx of [-1, 1]) { const m = plane(L.FALL_RIB_H, plate.len, clear, sx * L.FALL_RIB_X, plate.len / 2, L.LCD_GLASS + L.FALL_RIB_H / 2, sx > 0 ? '-x' : '+x', { receive: false, parent: tilt }); m.renderOrder = 7; m.userData.noMerge = true; }
    }
    // 画面の左右：一段彫り込んだ所に、印刷の化粧板（藍に金の罫、下はスピーカーの打ち抜き）を黒い丸ネジで留める。
    // 画面寄りに、ラメ入りの拡散板の細い縦の灯りが 1 本ずつ。リーチのあいだ朱く脈打つ
    const sideMat = new THREE.MeshPhysicalMaterial({ map: S.sidePanel, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 });
    for (const sx of [-1, 1]) {
      const pw = 1.5, gx = sx * (W - 0.2 - pw / 2);
      rbox(pw + 0.3, lh + 0.5, 0.16, 0.05, anodized, gx, ly, zf + 0.06);
      plane(pw, lh + 0.2, sideMat, gx, ly, zf + 0.15, '+z');
      for (const yy of [ly + lh / 2 - 0.15, ly, ly - lh / 2 + 0.15]) screw(gx, yy, zf + 0.15, 0, 0, 1);
      const bx = sx * (lw / 2 + 1.42);
      rbox(0.62, lh + 0.9, 0.3, 0.08, chrome, bx, ly, zf + 0.12);
      const vled = ledStrip({ w: lh + 0.5, h: 0.4, count: 30, kind: 'bar', phase: sx, gain: 4.2, idle: 0.5, tint: '#ffe6c4', role: [1, 1, 0] });
      vled.geometry.rotateZ(Math.PI / 2);
      place(vled, bx, ly, zf + 0.28, '+z');
    }
    // 枠の上：メッキの笠木と、上向きの LED
    for (const sx of [-1, 1]) rbox(hw - RW, 0.5, 3.6, 0.12, chrome, sx * (hw + RW) / 2, y1 + 0.2, zf - 1.3);
    rbox(2 * RW + 0.3, 0.5, 0.7, 0.12, chrome, 0, y1 + 0.2, zf + 0.1); // くぼみの上は、メダルの落ちてくる口。前に細い桟だけ渡してある
    // 笠木の上：席の番号の銘板（朱の内照。メッキの枠に入れて、少し手前へ倒してある）
    {
      const plateMat = lit(TX.seatPlate(renderer, o.seatNo || 3), 0.9);
      const g = new THREE.Group(); g.position.set(0, y1 + 1.12, zf - 0.2); g.rotation.x = -0.16; root.add(g);
      rbox(8.3, 1.72, 0.5, 0.12, chrome, 0, 0, 0, { parent: g });
      plane(7.8, 1.3, plateMat, 0, 0, 0.26, '+z', { parent: g, receive: false });
      for (const sx of [-1, 1]) box(0.3, 0.5, 0.3, chrome, sx * 3.4, -0.98, -0.05, { parent: g });
    }
  }

  // ---- 押し板（上段）----
  const tray = new THREE.Group();
  tray.userData.keepGroup = true;
  root.add(tray);
  const gates = [];
  let bayLamp = null;
  {
    const tw = 2 * W - 0.14, hw = tw / 2, B = L.BAY_R, LEN = L.TRAY_LEN;
    const body = steel(4, 0.5);
    // 板の形：前の縁の中央が、半径 BAY_R の半円にへこんでいる（ここにメダルタワーが立つ）。物理（physics.js の _buildTray）と同じ形。
    // 形は (x, 奥行き) で描き、寝かせて使う（奥行き 0 が前の縁）
    const outline = new THREE.Shape();
    outline.moveTo(-hw, LEN); outline.lineTo(-hw, 0); outline.lineTo(-B, 0); outline.absarc(0, 0, B, Math.PI, 0, true); outline.lineTo(hw, 0); outline.lineTo(hw, LEN); outline.closePath();
    const SEG = lite ? 12 : 40;
    {
      const g = new THREE.ExtrudeGeometry(outline, { depth: L.TRAY_H - 0.04, bevelEnabled: false, curveSegments: SEG });
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, body); m.position.y = L.TRAY_GAP;
      add(m, { parent: tray, cast: true, occ: true });
    }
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
    {
      const g = new THREE.ShapeGeometry(outline, SEG);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + hw) / tw, p.getY(i) / LEN);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, top); m.position.y = L.TRAY_TOP + 0.002;
      add(m, { parent: tray });
    }
    // 手前の縁のメッキ帯とネジ。へこみのまわりは、同じ幅の帯が半円に沿って回る
    const BAND = 0.6;
    for (const s of [-1, 1]) box(hw - B - BAND, 0.03, 1.1, chromeOcc, s * (hw + B + BAND) / 2, L.TRAY_TOP + 0.015, -0.55, { parent: tray });
    {
      const ring = new THREE.RingGeometry(B, B + BAND, SEG, 1, 0, Math.PI); ring.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(ring, chromeOcc); m.position.y = L.TRAY_TOP + 0.03; add(m, { parent: tray });
      // へこみの口の縁：丸いメッキの見切り（天面の角）と、下の縁の細い見切り
      for (const [y, r] of [[L.TRAY_TOP - 0.02, 0.09], [L.TRAY_GAP + 0.1, 0.06]]) {
        const lip = new THREE.TorusGeometry(B - 0.01, r, 8, SEG, Math.PI); lip.rotateX(-Math.PI / 2);
        const t = new THREE.Mesh(lip, chrome); t.position.y = y; add(t, { parent: tray, cast: false });
      }
      // へこみの中の壁：黒い艶の曲面。まんなかの高さに、真鍮の細い筋を 1 本まわす
      const wallMat = (S.bayWall ||= new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.BackSide }));
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(B - 0.02, B - 0.02, L.TRAY_H - 0.1, SEG, 1, true, Math.PI / 2, Math.PI), wallMat);
      wall.position.y = L.TRAY_GAP + L.TRAY_H / 2; add(wall, { parent: tray });
      const brass = (S.brass ||= new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.28 }));
      const line = new THREE.TorusGeometry(B - 0.04, 0.035, 6, SEG, Math.PI); line.rotateX(-Math.PI / 2);
      const lm = new THREE.Mesh(line, brass); lm.position.y = L.TRAY_GAP + L.TRAY_H * 0.36; add(lm, { parent: tray, cast: false });
      // 壁の足もとの、細い管の灯り（タワーの出る所だと知らせる。ふだんは弱く灯り、塔が出ると明るくなる。明るさは main.js が変える）
      if (!lite) {
        bayLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.42, 0.1), side: THREE.BackSide });
        const lg = new THREE.CylinderGeometry(B - 0.05, B - 0.05, 0.16, SEG, 1, true, Math.PI / 2 + 0.06, Math.PI - 0.12);
        const lamp = new THREE.Mesh(lg, bayLamp); lamp.position.y = L.TRAY_GAP + 0.34; lamp.userData.noMerge = true; add(lamp, { parent: tray, receive: false });
      }
      // 口の両端：前面の縁金具と壁の合わせ目に、メッキの丸い柱
      for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, L.TRAY_H - 0.06, 14), chrome); c.position.set(s * (B + 0.02), L.TRAY_GAP + L.TRAY_H / 2, 0.0); add(c, { parent: tray, cast: true }); }
      for (const a of [0.42, Math.PI / 2, Math.PI - 0.42]) screw(Math.cos(a) * (B + BAND / 2), L.TRAY_TOP + 0.045, -Math.sin(a) * (B + BAND / 2), 0, 1, 0, tray);
    }
    for (const x of [-15.6, -11.6, 11.6, 15.6]) screw(x, L.TRAY_TOP + 0.03, -0.55, 0, 1, 0, tray);
    // 前面：上下をメッキの縁金具で押さえた、ヘアラインの金属板。朱の矢羽根（門へ寄せる向き）と刻印を刷ってある。
    // 光るのはチェッカーの窓だけにして、押し出される金属の面を主役にする。中央は、へこみの口で切れている
    const fascia = new THREE.MeshStandardMaterial({ map: S.trayFront, metalness: 0.85, roughness: 0.42 });
    for (const s of [-1, 1]) {
      const x0 = B + 0.2, x1 = hw, cx = s * (x0 + x1) / 2, w = x1 - x0;
      rbox(w, 0.62, 0.3, 0.1, chrome, cx, L.TRAY_TOP - 0.3, 0.0, { parent: tray, cast: true });
      rbox(w, 0.7, 0.3, 0.1, chrome, cx, L.TRAY_GAP + 0.36, 0.0, { parent: tray });
      const f = plane(w - 0.05, L.TRAY_H - 1.3, fascia, cx, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.06, '+z', { parent: tray });
      const uv = f.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (cx + (uv.getX(i) - 0.5) * (w - 0.05) + hw) / tw);
    }
    for (const x of [-17.6, 17.6]) screw(x, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.06, 0, 0, 1, tray);

    // チェッカー：前面の 4 つの行灯の窓。メダルが前を落ちると光る。上段の縁には、狙いの目印の細い灯りだけを置く（メダルの流れをじゃまするものは立てない）
    L.CHECKER_X.forEach((cx) => {
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.25) });
      const paper = new THREE.MeshBasicMaterial({ map: S.checker }); // 窓の面。明るさは main.js が変える
      const gw = L.CHECKER_W, cy = L.TRAY_GAP + L.TRAY_H / 2 + 0.03;
      const pad = plane(gw, 0.42, lamp, cx, L.TRAY_TOP + 0.034, -0.5, '+y', { parent: tray, receive: false });
      pad.renderOrder = 1;
      rbox(gw + 0.8, L.TRAY_H - 0.9, 0.22, 0.08, chrome, cx, cy, 0.08, { parent: tray });
      plane(gw + 0.4, L.TRAY_H - 1.3, paper, cx, cy, 0.20, '+z', { parent: tray, receive: false });
      // 窓の両端：通過センサー。メッキの角柱が前へ少し突き出し、内側に向き合う受光の窓、正面に小さな赤い灯り（通ると光る）。
      // 見た目だけで、当たり判定は持たない（メダルの落ち方と、通りやすさを変えない）
      const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.1, 0.05) });
      for (const s of [-1, 1]) {
        const sx = cx + s * (gw / 2 + 0.42), front = 0.52;
        rbox(0.5, L.TRAY_H - 0.62, front, 0.1, chrome, sx, cy, front / 2, { parent: tray, cast: true });
        box(0.03, 1.3, 0.2, dark, sx - s * 0.25, cy, front - 0.16, { parent: tray });
        plane(0.26, 1.5, dark, sx, cy, front + 0.006, '+z', { parent: tray, receive: false });
        plane(0.13, 0.5, eye, sx, cy + 0.36, front + 0.014, '+z', { parent: tray, receive: false });
      }
      gates.push({ lamp, paper, eye, x: cx, flash: 0 });
    });
  }

  // ---- 手前：落ち口の向こうの枠、ガラス受け、操作部 ----
  {
    const z0 = L.GLASS_Z, he = L.HEX_HALF_EDGE;
    box(2 * he, 11.2, L.SILL_Z - z0, blackGloss, 0, -4.6, (L.SILL_Z + z0) / 2);
    // 細いメッキの見切りと、ガラスを受ける黒いゴム
    rbox(2 * W + 1.4, 0.16, 0.22, 0.06, chrome, 0, 1.04, z0 + 0.14);
    box(2 * he, 0.2, 1.3, rubber, 0, 1.05, GLASS_Z0);
    // ガラスの下の黒い帯：メッキの縁金具、鍵（シリンダー錠）、注意書きのラベル、検査の小札
    rbox(2 * he - 3, 0.14, 0.5, 0.05, chrome, 0, 1.03, L.SILL_Z - 0.45);
    if (!lite) {
      const top = 1.012, zt = (z0 + GLASS_Z0 - 0.65) / 2 + 0.35;
      const KX = -6.4; // 鍵は中央を避ける（中央には、大塔のあいだだけ小さい液晶がせり出す口がある。towerview.js の buildSubMonitor）
      const key = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.16, 24), chrome); key.position.set(KX, top + 0.08, zt); add(key);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16), steel(1)); core.position.set(KX, top + 0.1, zt); add(core);
      box(0.07, 0.03, 0.36, dark, KX, top + 0.2, zt);
      const nm = plane(7.6, 1.11, new THREE.MeshStandardMaterial({ map: S.notice, roughness: 0.5 }), 10.2, top + 0.004, zt, '+y'); nm.rotation.z = 0.012; nm.renderOrder = 4;
      const tag = plane(3.0, 0.6, new THREE.MeshStandardMaterial({ map: S.labelTex('検 査 済', { w: 320, h: 64, color: '#b01818', bg: '#f4f2ea', border: '#b01818', size: 0.56 }), roughness: 0.5 }), -11.5, top + 0.004, zt + 0.1, '+y'); tag.rotation.z = -0.02; tag.renderOrder = 4;
      for (const sx of [-1, 1]) screw(sx * (W + 0.2), top, zt, 0, 1, 0);
    }
    // 操作部の天板と、その下の胴
    box(2 * he, 4, 26, blackGloss, 0, -1.2, L.SILL_Z + 13);
    box(2 * he, 80, 22, blackMatte, 0, -43, L.SILL_Z + 9);
    box(2 * he, 0.5, 0.6, chrome, 0, 0.82, L.SILL_Z + 25.8);
    // 操作部の上：ステンレスの受け皿（獲得したメダルが出てくる所）と、左右の投入の受け皿の下の棚板
    {
      const cz = L.SILL_Z + 11, ty = 0.8;
      const pan = steel(2, 2); pan.roughness = 0.4;
      box(20, 0.12, 9, pan, 0, ty + 0.02, cz, { receive: true });
      for (const [w, d, x, z] of [[21, 0.9, 0, cz - 4.95], [21, 0.9, 0, cz + 4.95], [0.9, 10.8, -10.45, cz], [0.9, 10.8, 10.45, cz]]) rbox(w, 1.2, d, 0.3, chrome, x, ty + 0.5, z);
      // 投入の受け皿（軸と腕は lane.js）の下：ステンレスの棚板。入れ方の説明を刷った板を貼ってある
      const guideMat = lite ? null : new THREE.MeshStandardMaterial({ map: (S.laneGuide ||= TX.laneGuideArt(renderer)), roughness: 0.42, metalness: 0.1 });
      for (const sx of [-1, 1]) {
        const sxp = sx * L.LANE.PIVOT_X, zc = L.SILL_Z + 4.6;
        rbox(7.4, 0.5, 8.2, 0.12, pan, sxp, ty + 0.2, zc, { cast: true });
        if (guideMat) { const g = plane(6.4, 4.4, guideMat, sxp, ty + 0.46, zc + 1.5, '+y'); g.renderOrder = 4; for (const dx of [-3.35, 3.35]) for (const dz of [-3.7, 3.7]) screw(sxp + dx, ty + 0.45, zc + dz, 0, 1, 0); }
      }
      label('獲得メダル', { w: 256, h: 64, size: 0.62 }, 5, 1.25, 0xc8ccd4, 0, ty + 0.04, cz + 6.9, '+y');
    }
  }

  // ---- 下段の両脇：壁に沿って立つ透明な樹脂の板。上の縁を波の形に切り抜いてある（壁に密着した飾りで、メダルには当たらない）----
  {
    const z0 = 1.0, z1 = L.NOTCH_Z - 0.2, n = 6, h0 = 1.9, amp = 0.55;
    const sh = new THREE.Shape();
    sh.moveTo(z0, 0.02); sh.lineTo(z1, 0.02); sh.lineTo(z1, h0);
    for (let i = n; i > 0; i--) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i - 1)) / n; sh.quadraticCurveTo((a + b) / 2, h0 + amp * 2, b, h0); }
    sh.closePath();
    const geo = new THREE.ShapeGeometry(sh, lite ? 4 : 10);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, 0, p.getY(i), p.getX(i));
    geo.computeVertexNormals();
    const wave = (S.waveClear ||= new THREE.MeshPhysicalMaterial({ color: 0xcfe0ea, roughness: 0.05, transparent: true, opacity: 0.2, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(geo, wave); m.position.x = sx * (W - 0.05); m.renderOrder = 6; m.userData.noMerge = true; add(m, { receive: false });
      for (const z of [z0 + 0.5, z1 - 0.5]) screw(sx * (W - 0.06), 0.9, z, -sx, 0, 0);
    }
  }

  // ---- オーブのレール（左の壁ぎわ。全席共通）----
  buildOrbRail(root, S, { lite, screw, label });

  // ---- メダルの投入レーン（左右 2 本）----
  const lanes = buildLanes(root, S, { lite, screw });

  // ---- メダルの射出口（左右の壁。小さい払い出しが、ここから飛び出す）----
  const ejectors = buildEjectors(root, S, { lite, screw, renderer });

  // ---- 庇（天井）と、フィールドを照らす白い LED バー ----
  buildCanopy(root, S, { lite, box, layers: o.lightLayers });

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
  return { root, tray, displays, mirrors, gates, lcd, sideGlass, guide, lanes, ejectors, bayLamp };
}

// オーブの供給の筒とレール：左の奥のすみに立つ透明な筒の口から、2 本のメッキの丸棒が壁ぎわを下り、らせんで 1 回転して、下段の中央へ玉を放り出す。
// レールの形は物理（physics.js の _buildRail）と同じ点から作る。筒の中の玉は orbs.js の SupplyOrbs が描く
function buildOrbRail(root, S, { lite, screw, label }) {
  const { pts, iLoop, end } = orbRailPath();
  const g = new THREE.Group(); root.add(g);
  const chrome = S.chrome, seg = lite ? 4 : 8, xw = -L.WALL_X;
  const V = (p) => new THREE.Vector3(p.x, p.y, p.z);
  const off = (p, side, down) => ({ x: p.x + p.tz * side, y: p.y - down, z: p.z - p.tx * side });
  const tube = (list, r = L.RAIL_ROD_R, mat = chrome) => {
    const curve = new THREE.CatmullRomCurve3(list.map(V), false, 'centripetal', 0.5);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, list.length * (lite ? 1 : 2), r, lite ? 4 : 7, false), mat);
    m.castShadow = !lite; g.add(m); return m;
  };
  const rod = (a, b, r, mat = chrome) => {
    const va = V(a), vb = V(b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), seg), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    g.add(m); return m;
  };
  const cap = (p, r = L.RAIL_ROD_R) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, 6), chrome); m.position.copy(V(p)); g.add(m); };
  const plate = (x, y, z, w, h, d, mat = chrome) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
  const half = L.RAIL_GAUGE / 2;

  // ---- 走る 2 本と、両側の外れ止め ----
  for (const s of [half, -half]) { tube(pts.map((p) => off(p, s, L.RAIL_DROP))); cap(off(pts[0], s, L.RAIL_DROP)); cap(off(end, s, L.RAIL_DROP)); }
  for (const s of [L.RAIL_GUARD, -L.RAIL_GUARD]) { const list = pts.map((p) => off(p, s, -0.25)); tube(list, 0.12); cap(list[0], 0.12); cap(list[list.length - 1], 0.12); }
  // 枕：U 字の線材が、下の 2 本と両側の外れ止めを抱える
  const step = lite ? 10 : 5;
  for (let i = 2; i < pts.length; i += i < iLoop ? 3 : step) {
    const p = pts[i], a = off(p, half, L.RAIL_DROP + 0.14), b = off(p, -half, L.RAIL_DROP + 0.14);
    rod(a, b, 0.08); rod(a, off(p, L.RAIL_GUARD, -0.25), 0.08); rod(b, off(p, -L.RAIL_GUARD, -0.25), 0.08);
  }

  // ---- 支え：らせんの前と後ろに柱を 1 本ずつ壁に留め、段ごとに腕を出して外れ止めを受ける ----
  const at = (turns) => pts[Math.min(pts.length - 1, iLoop + Math.round((turns / 1.25) * 50))];
  for (const [zs, turns] of [[1, [0.25, 1.25]], [-1, [0.75]]]) {
    const arms = turns.map((t) => off(at(t), -L.RAIL_GUARD, -0.25)), z = arms[0].z + zs * 0.14, x = xw + 0.42;
    const y0 = Math.min(...arms.map((a) => a.y)) - 1.2, y1 = Math.max(...arms.map((a) => a.y)) + 1.2;
    rod({ x, y: y0, z }, { x, y: y1, z }, 0.2); cap({ x, y: y1, z }, 0.26); cap({ x, y: y0, z }, 0.26);
    for (const y of [y0 + 0.5, y1 - 0.5]) {
      plate(xw + 0.06, y, z, 0.12, 0.9, 0.9); rod({ x: xw + 0.06, y, z }, { x, y, z }, 0.16);
      if (!lite) for (const dz of [-0.3, 0.3]) screw(xw + 0.12, y, z + dz, 1, 0, 0);
    }
    for (const a of arms) { rod({ x, y: a.y, z }, { x: a.x, y: a.y, z }, 0.12); cap({ x: a.x, y: a.y, z }, 0.18); }
  }
  // 直線部は、壁から短い腕で受ける
  for (const i of lite ? [4] : [3, 6]) {
    const p = pts[i], a = off(p, -half, L.RAIL_DROP + 0.14);
    plate(xw + 0.05, a.y, p.z, 0.1, 1.2, 0.8); rod({ x: xw + 0.05, y: a.y, z: p.z }, a, 0.1);
    if (!lite) for (const dy of [-0.4, 0.4]) screw(xw + 0.1, a.y + dy, p.z, 1, 0, 0);
  }

  // ---- 供給の筒 ----
  const X = L.SUPPLY_X, Z = L.SUPPLY_Z, R = L.SUPPLY_R + 0.1, yBox0 = L.SUPPLY_Y - L.BALL_R - 0.5, yBox1 = L.SUPPLY_Y + 0.5;
  const yTop = L.SUPPLY_Y + L.SUPPLY_N * L.SUPPLY_STEP - L.BALL_R - 0.15; // 筒の口（レールの丸棒のすぐ下）
  const cyl = (r0, r1, h, y, mat = chrome, open = false, a0 = 0, a1 = Math.PI * 2) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, lite ? 18 : 40, 1, open, a0, a1), mat); m.position.set(X, y, Z); g.add(m); return m; };
  // 足もとの箱：この中で、下から玉が押し込まれる
  const bw = 2 * (X - xw) - 0.08, bz = Z + R + 0.2;
  plate(X, (yBox0 + yBox1) / 2, (L.BACK_Z + bz) / 2, bw, yBox1 - yBox0, bz - L.BACK_Z, S.blackGloss);
  plate(X, yBox0 - 0.06, (L.BACK_Z + bz) / 2, bw + 0.1, 0.12, bz - L.BACK_Z + 0.12);
  cyl(R + 0.14, R + 0.14, 0.3, yBox1 + 0.12, chrome);
  const lb = label('オーブ', { w: 256, h: 96, color: INK.kinari, bg: INK.shu, font: F_MINCHO, size: 0.62, weight: 400 }, 2.7, 1.0, 0xffffff, X, (yBox0 + yBox1) / 2, bz + 0.02);
  if (lb) g.add(lb);
  if (!lite) for (const sx of [-1, 1]) for (const y of [yBox0 + 0.35, yBox1 - 0.35]) screw(X + sx * (bw / 2 - 0.3), y, bz, 0, 0, 1);
  // 透明な筒
  const clear = (S.railClear ||= new THREE.MeshPhysicalMaterial({ color: 0xc8d6dc, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.14, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  const glass = cyl(R, R, yTop - yBox1, (yTop + yBox1) / 2, clear, true); glass.renderOrder = 7; glass.userData.noMerge = true; glass.castShadow = false;
  // 筒を締める輪と、2 本の細い柱
  for (const y of [yBox1 + (yTop - yBox1) * 0.5]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.08, 6, lite ? 18 : 40), chrome); t.rotation.x = Math.PI / 2; t.position.set(X, y, Z); g.add(t); }
  const yHood = yTop + 2 * L.BALL_R + 0.75;
  for (const s of [-1, 1]) rod({ x: X + s * (R + 0.02), y: yBox1, z: Z - 0.5 }, { x: X + s * (R + 0.02), y: yHood, z: Z - 0.5 }, 0.1);
  // 口：メッキの輪と、玉を手前へ向ける背当て、屋根
  { const t = new THREE.Mesh(new THREE.TorusGeometry(R, 0.17, lite ? 6 : 10, lite ? 18 : 40), chrome); t.rotation.x = Math.PI / 2; t.position.set(X, yTop, Z); g.add(t); }
  const back = cyl(R, R, yHood - yTop, (yHood + yTop) / 2, S.supplyBack ||= new THREE.MeshStandardMaterial({ color: 0xe8e8ea, metalness: 1, roughness: 0.16, side: THREE.DoubleSide }), true, Math.PI * 0.62, Math.PI * 0.76); back.userData.noMerge = true;
  cyl(R + 0.12, R + 0.2, 0.3, yHood + 0.1);
  cyl(0.5, R + 0.1, 0.75, yHood + 0.6);
  cap({ x: X, y: yHood + 1.15, z: Z }, 0.42);
}

// 庇：席の扇形ぶんの天井。下面に白い LED バーと、小さなスポットの列
// layers = { env, view }：自分の席では、白い灯りを 2 通り置く。映り込みの撮影にだけ写る強い面（メダルのきらめきのもと。env の層）と、
// 目に見える控えめな面（view の層）。見上げても白飛びせず、盤面の映り込みは変わらない。盤面を照らす光そのものは、main.js の照明が別に持つ
function buildCanopy(root, S, { lite, box, layers = null }) {
  const y = L.WALL_TOP, W = L.WALL_X;
  const zIn = L.CENTER_Z + 27, zOut = L.SILL_Z + 1.5;
  const sh = new THREE.Shape();
  sh.moveTo(-seamX(zIn), -zIn); sh.lineTo(seamX(zIn), -zIn); sh.lineTo(seamX(zOut), -zOut); sh.lineTo(-seamX(zOut), -zOut); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  const slab = new THREE.Mesh(g, S.blackMatte);
  root.add(slab);
  // 外周の幕板（外から見える側）：光る帯
  const fascia = ledStrip({ w: 2 * seamX(zOut) - 1, h: 0.7, kind: 'tube', gain: 3, idle: 0.5 });
  fascia.position.set(0, y + 1.7, zOut + 0.02); root.add(fascia);
  const white = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.8, 6.4) });
  const whiteSeen = (S.whiteSeen ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.4, 1.3) })); // 目に見える面：乳白の板ごしの、やわらかい白
  for (const z of [-7, 8]) {
    if (layers) { box(31, 0.3, 1.7, white, 0, y - 0.15, z, { receive: false }).layers.set(layers.env); box(31, 0.3, 1.7, whiteSeen, 0, y - 0.15, z, { receive: false }).layers.set(layers.view); }
    else box(31, 0.3, 1.7, whiteSeen, 0, y - 0.15, z, { receive: false });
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
    if (layers) {
      // 強い粒は映り込みの撮影にだけ写し、目には小さく控えめな粒を見せる
      spots.layers.set(layers.env);
      const seen = new THREE.InstancedMesh(new THREE.CircleGeometry(0.34, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.15, 1.9) }), 33);
      seen.instanceMatrix.copy(spots.instanceMatrix); seen.layers.set(layers.view); root.add(seen);
    }
  }
  // 庇の下面：太い管の灯りを、奥と手前に 1 本ずつ（メッキの受けに載る）
  for (const z of lite ? [0.5] : [-12.5, 13]) {
    box(2 * W - 1.2, 0.16, 1.1, S.chrome, 0, y - 0.06, z, { receive: false });
    const l = ledStrip({ w: 2 * W - 2, h: 0.62, kind: 'tube', phase: z, gain: 2.4, idle: 0.5 });
    l.rotation.x = Math.PI / 2; l.position.set(0, y - 0.16, z); root.add(l);
  }
}

// 六角形の角の柱と、奥の角の柱（どちらも右側）
function buildPosts(root, S, { box, HOUSING_TOP }) {
  const he = L.HEX_HALF_EDGE;
  // 手前の角：ガラスとガラスの突き合わせ。柱は立てず、合わせ目の縁の細い反射だけ。下に、低いメッキの角柱の台
  const y0 = 1.0, y1 = L.WALL_TOP, zt = frontGlassZ(y1), xt = seamX(zt), zb = frontGlassZ(y0), xb = seamX(zb);
  const len = Math.hypot(y1 - y0, zt - zb, xt - xb);
  const edge = (S.glassEdge ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.62, 0.6), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, len, 0.1), edge);
  m.position.set((xt + xb) / 2, (y0 + y1) / 2, (zt + zb) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(xt - xb, y1 - y0, zt - zb).normalize());
  m.renderOrder = 9; root.add(m);
  box(2.2, 2.2, 2.2, S.chrome, he - 0.6, 0.4, L.SILL_Z - 1.0);
  box(2.4, 0.16, 2.4, S.anodized, he - 0.6, 1.58, L.SILL_Z - 1.0);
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
  box(2 * seamX(L.BACK_Z), HOUSING_TOP + 10, 3, S.blackMatte, 0, (HOUSING_TOP - 10) / 2, L.BACK_Z - 1.52); // 奥の席は、くぼみを作らない（見えない）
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
  // ネオン管（電球色と白が主で、朱と浅葱が少し）
  const tubes = [[-300, 150, 120, 4, 4, 260, [10, 5, 1.5]], [300, 130, 160, 4, 4, 220, [2, 7, 9]], [0, 190, 330, 360, 5, 5, [10, 6, 2]], [-120, 160, 345, 150, 5, 5, [9, 8, 6]], [160, 60, 345, 140, 5, 5, [10, 2, 1]],
    [-200, 120, -420, 180, 5, 5, [3, 7, 9]], [240, 150, -430, 200, 5, 5, [10, 5, 2]], [-430, 110, -200, 5, 5, 200, [9, 7, 4]], [430, 140, -240, 5, 5, 180, [10, 3, 1.5]]];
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
