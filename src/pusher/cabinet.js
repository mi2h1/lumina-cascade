// 筐体：テーブル、押し板、壁、投入口、電飾、ガラス、ネジ。席から見える範囲だけを作る。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { L } from './layout.js';
import { OCC_LAYER } from './occlusion.js';
import { ledStrip } from './leds.js';
import { SegmentDisplay } from './display.js';
import * as TX from './textures.js';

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

export function buildCabinet(renderer, occlusion) {
  const root = new THREE.Group();
  const W = L.WALL_X;
  const tex = {
    brushX: TX.brushedTexture(renderer, 'x', 3),
    brushY: TX.brushedTexture(renderer, 'y', 4),
  };

  // ---- 素材 ----
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.06 });
  const chromeOcc = occlusion.install(chrome.clone(), 0.9);
  const steel = (map, rep = 1) => {
    const t = map.clone(); t.repeat.set(rep, rep); t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.62, roughnessMap: t });
  };
  const steelX = steel(tex.brushX, 2), steelXOcc = occlusion.install(steel(tex.brushX, 2), 0.9);
  const blackGloss = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 });
  const blackMatte = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.82 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 });
  const lit = (map, intensity = 1.2) => new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: intensity, roughness: 0.09, metalness: 0,
  });

  const add = (mesh, { cast = false, receive = true, occ = false, parent = root } = {}) => {
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    if (occ) mesh.layers.enable(OCC_LAYER);
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, mat, x, y, z, opt) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return add(m, opt);
  };
  const rbox = (w, h, d, r, mat, x, y, z, opt) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
    m.position.set(x, y, z);
    return add(m, opt);
  };
  // 向きを決めた板。face: '+x' '-x' '+y' '-y' '+z' '-z'（表の向き）
  const plane = (w, h, mat, x, y, z, face, opt) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    if (face === '+x') m.rotation.y = Math.PI / 2;
    if (face === '-x') m.rotation.y = -Math.PI / 2;
    if (face === '+y') m.rotation.x = -Math.PI / 2;
    if (face === '-y') m.rotation.x = Math.PI / 2;
    if (face === '-z') m.rotation.y = Math.PI;
    m.position.set(x, y, z);
    return add(m, opt);
  };
  const place = (mesh, x, y, z, face, opt) => {
    if (face === '+x') mesh.rotation.y = Math.PI / 2;
    if (face === '-x') mesh.rotation.y = -Math.PI / 2;
    if (face === '+y') mesh.rotation.x = -Math.PI / 2;
    if (face === '-y') mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    return add(mesh, opt);
  };

  // ネジは最後にまとめて作る
  const screws = [];
  const screw = (x, y, z, nx, ny, nz, parent = null) => screws.push({ p: new THREE.Vector3(x, y, z), n: new THREE.Vector3(nx, ny, nz), parent });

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
    const art = TX.tableArt(renderer, (L.NOTCH_X + W) / (2 * W), (L.FRONT_Z - L.NOTCH_Z) / TABLE_ART_LEN);
    const top = occlusion.install(new THREE.MeshPhysicalMaterial({ map: art, roughness: 0.35, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 }), 1);
    const side = new THREE.MeshStandardMaterial({ color: 0x18191c, metalness: 0.6, roughness: 0.5 });
    add(new THREE.Mesh(geo, [top, side]), { occ: true, cast: true });

    // 縁のメッキ帯
    const th = 0.02, bw = 0.32;
    const trim = occlusion.install(steel(tex.brushX, 3), 0.9); trim.roughness = 0.45;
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
    const winGlow = TX.glowPanel(renderer, '#ffb21e', '#ff7a00');
    plane(2 * W, L.GLASS_Z - L.FRONT_Z, lit(winGlow, 0.35), 0, -9.6, (L.GLASS_Z + L.FRONT_Z) / 2, '+y');
    const outGlow = TX.glowPanel(renderer, '#ff1a1a', '#a00000');
    for (const sx of [-1, 1]) {
      const m = plane(W - L.NOTCH_X, L.FRONT_Z - L.NOTCH_Z, lit(outGlow, 0.22), sx * (W + L.NOTCH_X) / 2, -9.6, (L.FRONT_Z + L.NOTCH_Z) / 2, '+y');
      m.rotation.z = Math.PI / 2;
      // 切り欠きの内側の面に「OUT」
      const outTex = TX.labelTexture(renderer, '▼ ▼', { w: 256, h: 96, color: '#ff3030', font: '"Arial Black", Impact, sans-serif', size: 0.8, weight: 900 });
      plane(W - L.NOTCH_X, 9.6, blackGloss, sx * (W + L.NOTCH_X) / 2, -4.9, L.NOTCH_Z + 0.01, '+z');
      const lab = plane(2.2, 0.8, new THREE.MeshBasicMaterial({ map: outTex, transparent: true, color: new THREE.Color(1.1, 1.1, 1.1) }), sx * (W + L.NOTCH_X) / 2, -1.1, L.NOTCH_Z + 0.03, '+z');
      lab.renderOrder = 2;
    }
  }

  // ---- 側壁 ----
  // 下は鏡面のステンレス（メダルが映る）、その上に LED の列、さらに上は電飾パネル
  const sideArt = [TX.sidePanelArt(renderer, false), TX.sidePanelArt(renderer, true)];
  const mirrors = [];
  const MIRROR_TOP = 6.3, RAIL_Z = 1.5;
  for (const sx of [-1, 1]) {
    const face = sx < 0 ? '+x' : '-x';
    const xi = sx * W; // 内側の面
    const zc = (L.BACK_Z + L.GLASS_Z) / 2, zl = L.GLASS_Z - L.BACK_Z;
    box(3.4, 46, zl + 4, blackMatte, sx * (W + 1.72), 12, zc + 1);
    // 鏡面の腰板。鏡を切ったとき（軽い設定）のために、下にふつうのステンレスも置いておく
    const kick = steel(tex.brushX, 1); kick.roughnessMap.repeat.set(3, 0.5); kick.roughness = 0.3;
    occlusion.install(kick, 0.9);
    plane(zl, MIRROR_TOP + 10, kick, xi - sx * 0.005, (MIRROR_TOP - 10) / 2, zc, face);
    const mirror = new Reflector(new THREE.PlaneGeometry(zl, MIRROR_TOP + 10), {
      textureWidth: 1024, textureHeight: 640, clipBias: 0.02, multisample: 4, shader: MirrorShader,
    });
    place(mirror, xi - sx * 0.012, (MIRROR_TOP - 10) / 2, zc, face, { receive: false });
    mirrors.push(mirror);
    for (let i = 0; i < 5; i++) screw(xi - sx * 0.012, MIRROR_TOP - 0.7, L.BACK_Z + 2.5 + i * 6, -sx, 0, 0);
    if (sx < 0) {
      // 注意書きのシール
      const st = TX.cautionSticker(renderer);
      const m = plane(5.4, 1.7, new THREE.MeshStandardMaterial({ map: st, roughness: 0.45 }), xi + 0.03, 4.3, L.GLASS_Z - 5.2, face);
      m.renderOrder = 4;
    }
    // メッキの見切りと LED
    box(0.5, 0.5, zl, chrome, xi - sx * 0.12, MIRROR_TOP + 0.25, zc);
    const led = ledStrip({ w: zl, h: 1.1, count: 44, speed: 2.6, phase: sx < 0 ? 0 : 0.6, gain: 5, wave: sx < 0 ? -0.42 : 0.42, white: 0.3 });
    place(led, xi - sx * 0.05, MIRROR_TOP + 1.1, zc, face);
    box(0.5, 0.4, zl, chrome, xi - sx * 0.12, MIRROR_TOP + 1.9, zc);
    // 電飾パネル
    const p0 = MIRROR_TOP + 2.1, ph = L.WALL_TOP - p0;
    plane(zl, ph, lit(sideArt[sx < 0 ? 0 : 1], 0.42), xi - sx * 0.02, p0 + ph / 2, zc, face);
    // パネルを区切る縦のメッキ桟
    for (const z of [L.BACK_Z + 0.4, RAIL_Z, L.GLASS_Z - 0.4]) box(0.3, ph, 0.7, chrome, xi - sx * 0.14, p0 + ph / 2, z);
    // 桟の両脇の、またたく LED（縦）
    for (const dz of [-0.75, 0.75]) {
      const vled = ledStrip({ w: ph, h: 0.55, count: 34, mode: 2, gain: 4.5 });
      vled.geometry.rotateZ(Math.PI / 2);
      place(vled, xi - sx * 0.04, p0 + ph / 2, RAIL_Z + dz, face);
    }
    // 柱の正面（席側）
    rbox(4.2, 46, 1.2, 0.3, chrome, sx * (W + 1.7), 12, L.GLASS_Z + 3.4);
  }

  // ---- 奥の壁 ----
  let displays;
  {
    const zf = L.BACK_Z; // 壁の面
    box(2 * W + 6.8, 46, 3, blackMatte, 0, 12, zf - 1.52);
    // かき出しの桟（押し板の上をこする）とゴム
    box(2 * W - 0.1, 0.4, 0.5, rubber, 0, L.TRAY_TOP + 0.22, zf + 0.26, { occ: true });
    rbox(2 * W - 0.06, 1.5, 0.7, 0.08, steelXOcc, 0, L.TRAY_TOP + 1.15, zf + 0.35, { cast: true, occ: true });
    for (let i = 0; i < 7; i++) screw(-15 + i * 5, L.TRAY_TOP + 1.15, zf + 0.7, 0, 0, 1);

    // 表示器の帯
    const by = 5.25, bh = 3.0;
    plane(2 * W, bh, blackGloss, 0, by + bh / 2, zf + 0.03, '+z');
    box(2 * W, 0.16, 0.3, chrome, 0, by, zf + 0.15);
    box(2 * W, 0.16, 0.3, chrome, 0, by + bh, zf + 0.15);
    const credit = new SegmentDisplay(renderer, { digits: 5, color: '#ffb31a', w: 8.6, h: 1.95 });
    const win = new SegmentDisplay(renderer, { digits: 5, color: '#ff3d1c', w: 8.6, h: 1.95 });
    const smoked = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, transparent: true, opacity: 0.32, clearcoat: 1 });
    const mkLabel = (t) => new THREE.MeshBasicMaterial({ map: TX.labelTexture(renderer, t, { w: 512, h: 64, size: 0.72 }), transparent: true, color: 0xb8bcc4 });
    for (const [d, x, label] of [[credit, -10.6, 'CREDIT　クレジット'], [win, 10.6, 'WIN　獲得枚数']]) {
      // 枠（黒い樹脂）と表示面、手前の濃色カバー
      rbox(9.4, 2.6, 0.2, 0.08, blackMatte, x, by + 1.22, zf + 0.06);
      d.mesh.position.set(x, by + 1.22, zf + 0.18); add(d.mesh, { receive: false });
      plane(8.9, 2.25, smoked, x, by + 1.22, zf + 0.24, '+z', { receive: false }).renderOrder = 3;
      plane(7.2, 0.5, mkLabel(label), x, by + 2.66, zf + 0.05, '+z', { receive: false }).renderOrder = 2;
      for (const sx of [-1, 1]) screw(x + sx * 5.1, by + 1.22, zf + 0.04, 0, 0, 1);
    }
    displays = { credit, win };
    // 中央の銘板
    const plate = steel(tex.brushX, 1); plate.roughnessMap.repeat.set(1, 0.3);
    rbox(8.2, 1.7, 0.12, 0.05, plate, 0, by + 1.4, zf + 0.08);
    const nameTex = TX.labelTexture(renderer, TX.TITLE, { w: 1024, h: 160, color: '#15161a', font: '"Arial Black", Impact, sans-serif', size: 0.56, weight: 900 });
    plane(7.4, 1.15, new THREE.MeshBasicMaterial({ map: nameTex, transparent: true }), 0, by + 1.45, zf + 0.145, '+z', { receive: false }).renderOrder = 2;
    for (const sx of [-1, 1]) screw(sx * 3.75, by + 0.78, zf + 0.14, 0, 0, 1);
    const subTex = TX.labelTexture(renderer, 'メダルは投入口から 1 枚ずつ', { w: 512, h: 48, size: 0.7 });
    plane(6, 0.42, new THREE.MeshBasicMaterial({ map: subTex, transparent: true, color: 0x8a8e96 }), 0, by + 0.36, zf + 0.05, '+z', { receive: false }).renderOrder = 2;

    // 投入口（メダルが出てくる横長の口）：黒い開口に、上はメッキのひさし、下は黒アルマイトの受け
    const sy = L.SLOT_Y;
    plane(2 * W, 2.3, dark, 0, sy, zf + 0.02, '+z');
    rbox(2 * W - 1.2, 0.42, 1.9, 0.12, chrome, 0, sy + 0.95, zf + 0.9, { cast: true, occ: true });
    const anodized = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.9, roughness: 0.42 });
    const lip = rbox(2 * W - 1.2, 0.26, 1.5, 0.08, anodized, 0, sy - 0.82, zf + 0.7, { cast: true });
    lip.rotation.x = 0.22;
    for (const sx of [-1, 1]) rbox(0.5, 2.1, 1.9, 0.12, chrome, sx * (W - 0.85), sy + 0.05, zf + 0.9);
    // 口の中の仕切り（メダルの通り道）
    for (let i = -4; i <= 4; i++) box(0.1, 1.3, 1.0, anodized, i * 3.8, sy + 0.1, zf + 0.5);
    // ひさしの下の注意書き
    const slotTex = TX.labelTexture(renderer, '▼ MEDAL IN ▼', { w: 512, h: 64, color: '#d9b25a', font: '"Arial Black", Impact, sans-serif', size: 0.6, weight: 900 });
    for (const x of [-10.5, 10.5]) plane(5.2, 0.6, new THREE.MeshBasicMaterial({ map: slotTex, transparent: true, color: 0x8c8c8c }), x, sy + 1.42, zf + 0.05, '+z', { receive: false }).renderOrder = 2;

    // 投入口の上の LED と電飾パネル
    const led = ledStrip({ w: 2 * W - 1, h: 1.0, count: 42, speed: 3.1, phase: 1.3, gain: 5, wave: 0.6, white: 0.3 });
    led.position.set(0, sy + 1.95, zf + 0.06); add(led);
    box(2 * W, 0.2, 0.35, chrome, 0, sy + 2.55, zf + 0.15);
    const py = sy + 2.65, ph = L.WALL_TOP - py;
    plane(2 * W, ph, lit(TX.backPanelArt(renderer), 0.6), 0, py + ph / 2, zf + 0.03, '+z');
    // パネルの上にかぶさる、フィールド照明の白い LED バー（視界の少し上。メダルにはこれが映る）
    for (const [yy, ww] of [[21.2, 30], [27.5, 26]]) {
      rbox(ww + 1.2, 1.9, 1.1, 0.2, chrome, 0, yy, zf + 0.6);
      const wl = ledStrip({ w: ww, h: 1.1, count: Math.round(ww / 0.75), mode: 1, gain: 6.5 });
      wl.position.set(0, yy, zf + 1.17); add(wl);
    }
  }

  // ---- 押し板（上段）----
  const tray = new THREE.Group();
  root.add(tray);
  {
    const tw = 2 * W - 0.14;
    const body = steel(tex.brushX, 1); body.roughnessMap.repeat.set(4, 0.5);
    box(tw, L.TRAY_H - 0.04, L.TRAY_LEN, body, 0, L.TRAY_GAP + L.TRAY_H / 2 - 0.02, -L.TRAY_LEN / 2, { parent: tray, cast: true, occ: true });
    // 天面：下から照らされた印刷板
    const art = TX.trayTopArt(renderer);
    const top = occlusion.install(new THREE.MeshPhysicalMaterial({
      color: 0x0a0a0a, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.55, map: art, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05,
    }), 1);
    // 光る面も、メダルの下では暗くする
    const prev = top.onBeforeCompile;
    top.onBeforeCompile = (shader, r) => {
      prev(shader, r);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float ev = heightVisibility(vOccW, vec3(0.0, 1.0, 0.0)); totalEmissiveRadiance *= mix(0.25, 1.0, ev * ev); }`);
    };
    top.customProgramCacheKey = () => 'traytop';
    const tp = plane(tw, L.TRAY_LEN, top, 0, L.TRAY_TOP + 0.002, -L.TRAY_LEN / 2, '+y', { parent: tray });
    tp.geometry.attributes.uv.array.set([0, 1, 1, 1, 0, 0, 1, 0]);
    // 手前の縁のメッキ帯とネジ
    box(tw, 0.03, 1.1, chromeOcc, 0, L.TRAY_TOP + 0.015, -0.55, { parent: tray });
    for (let i = 0; i < 6; i++) screw(-15 + i * 6, L.TRAY_TOP + 0.03, -0.55, 0, 1, 0, tray);
    // 前面：上下のメッキと、あいだの LED
    rbox(tw, 0.62, 0.3, 0.1, chrome, 0, L.TRAY_TOP - 0.3, 0.0, { parent: tray, cast: true });
    rbox(tw, 0.7, 0.3, 0.1, chrome, 0, L.TRAY_GAP + 0.36, 0.0, { parent: tray });
    const led = ledStrip({ w: tw - 0.4, h: L.TRAY_H - 1.3, count: 32, speed: 3.4, gain: 5, wave: 0.5, white: 0.45 });
    led.position.set(0, L.TRAY_GAP + L.TRAY_H / 2 + 0.03, 0.06); tray.add(led);
  }

  // ---- 手前：落ち口の向こうの枠、ガラス受け ----
  {
    const z0 = L.GLASS_Z;
    box(2 * W + 6.8, 11.2, 3.4, blackGloss, 0, -4.6, z0 + 1.7);
    // 細いメッキの見切りと、ガラスを受ける黒いゴム
    rbox(2 * W + 6.8, 0.16, 0.22, 0.06, chrome, 0, 1.04, z0 + 0.14);
    box(2 * W + 6.8, 0.2, 1.3, rubber, 0, 1.05, z0 + 1.2);
    const led = ledStrip({ w: 2 * W + 2, h: 0.5, count: 60, mode: 2, gain: 3.5 });
    place(led, 0, 1.02, z0 + 2.6, '+y');
    // 操作部の天板（ほとんど見えない）
    box(2 * W + 12, 4, 26, blackGloss, 0, -1.2, z0 + 3.4 + 13);
  }

  // ---- 天井（庇）と、フィールドを照らす白い LED バー ----
  const lightBars = [];
  {
    const y = L.WALL_TOP;
    box(2 * W + 6.8, 3, 38, blackMatte, 0, y + 1.5, 1);
    const white = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.8, 6.4) });
    for (const z of [-7, 8]) {
      box(31, 0.3, 1.7, white, 0, y - 0.15, z, { receive: false });
      box(33, 0.5, 2.6, chrome, 0, y - 0.05, z, { receive: false });
      lightBars.push(z);
    }
    // 小さく強いスポットの列。メダルに点々ときらめきが映る
    const spotGeo = new THREE.CircleGeometry(0.55, 14);
    const spotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(46, 44, 40) });
    const spots = new THREE.InstancedMesh(spotGeo, spotMat, 33);
    const sm = new THREE.Matrix4(), sq = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    let si = 0;
    for (const z of [-3, 3.5, -11]) for (let i = 0; i < 11; i++) spots.setMatrixAt(si++, sm.compose(new THREE.Vector3(-15 + i * 3, y - 0.03, z), sq, new THREE.Vector3(1, 1, 1)));
    root.add(spots);
    for (const z of [-12.5, 0.5, 13]) {
      const l = ledStrip({ w: 2 * W - 2, h: 1.2, count: 34, speed: 2.2, phase: z, gain: 5, white: 0.2 });
      place(l, 0, y - 0.02, z, '-y');
    }
  }

  // ---- ネジ（まとめて描く）----
  {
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

  return { root, tray, displays, lightBars, mirrors };
}

// 手前のガラス：店内の光がうっすら映る
export function buildGlass(roomCube) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { env: { value: roomCube } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube env; varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN);
        float ndv = max(dot(N, V), 0.0);
        float F = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, N);
        // ぼかして拾う（ガラス越しの映り込みは、くっきりしすぎると作り物に見える）
        vec3 c = textureCube(env, R, 4.5).rgb * F * 0.8;
        // 拭き跡とほこり（ごく薄く）
        float smear = noise(vUv * vec2(9.0, 3.0)) * noise(vUv * vec2(31.0, 47.0) + 3.0);
        c += vec3(0.010, 0.011, 0.013) * smear;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  // 下端は手前、上へ行くほど奥へ倒れる
  const y0 = 1.2, z0 = L.GLASS_Z + 1.5, y1 = L.WALL_TOP + 1, z1 = L.GLASS_Z - 7;
  const len = Math.hypot(y1 - y0, z1 - z0);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * L.WALL_X + 6, len), mat);
  mesh.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.rotation.x = -Math.atan2(z0 - z1, y1 - y0);
  mesh.renderOrder = 10;
  return mesh;
}

// 店内：直接はほとんど見えない。メダルや金属やガラスに映り込む光として置く
export function buildRoom(renderer) {
  const g = new THREE.Group();
  const hdr = (r, gg, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gg, b) });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(900, 320, 900), new THREE.MeshBasicMaterial({ color: 0x030304, side: THREE.BackSide }));
  shell.position.set(0, 60, 60); g.add(shell);
  // 天井のダウンライト
  const disc = new THREE.CircleGeometry(7, 20);
  const warm = hdr(26, 21, 15);
  for (let ix = -3; ix <= 3; ix++) for (let iz = 0; iz < 5; iz++) {
    const m = new THREE.Mesh(disc, warm);
    m.rotation.x = Math.PI / 2; m.position.set(ix * 95 + (iz % 2) * 40, 215, -40 + iz * 85); g.add(m);
  }
  // ネオン管
  const tubes = [[-300, 150, 120, 4, 4, 260, [9, 1, 5]], [300, 130, 160, 4, 4, 220, [1, 6, 10]], [0, 190, 330, 360, 5, 5, [10, 5, 1]], [-120, 160, 345, 150, 5, 5, [2, 9, 6]], [160, 60, 345, 140, 5, 5, [8, 2, 10]]];
  for (const [x, y, z, w, h, d, c] of tubes) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hdr(...c)); m.position.set(x, y, z); g.add(m); }
  // ほかの台の画面・看板
  const screens = [[-170, 95, 300, 110, 80, 0, 3.2], [-30, 105, 330, 120, 90, 0, 2.6], [130, 90, 310, 100, 120, 0, 3], [-330, 90, 60, 150, 100, Math.PI / 2, 2.4], [330, 100, 40, 170, 110, -Math.PI / 2, 2.6], [250, 110, 280, 90, 70, -0.6, 3]];
  screens.forEach(([x, y, z, w, h, ry, k], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: TX.roomScreen(renderer, i + 1), color: new THREE.Color(k, k, k) }));
    m.position.set(x, y, z); m.rotation.y = Math.PI + ry; g.add(m);
  });
  return g;
}
