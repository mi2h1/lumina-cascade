// メダルタワーの足もと：下段の床の、塔がせり上がる丸い口と、塔を台座ごと前へ運ぶ溝。
// 塔のメダルそのものは、ふつうのメダルと同じ並びで届いて描かれる（coins.js）。ここは、床の金物と台座だけを受け持つ。
//   溝   … 床に埋めた金属の板（長円）。塔の口から、塔を運ぶ先（TOWER.Z_OUT）まで
//   台座 … 口をぴったりふさぐ円い蓋。メダルの輪がせり上がる所は真鍮の押し上げ板、まんなかは朱の芯。
//           塔が伸びるあいだ、芯は塔のてっぺんの高さまで一緒に上がる（輪のまんなかの穴をふさぐ）。確定すると、台座ごと前へ滑って塔を置く
//   絞り … 塔を置いた台座は、その場で床の下へ沈み、羽根の絞りが閉じて溝の板に戻る。台座は床の下を戻り、口の絞りが開いて、また顔を出す
import * as THREE from 'three';
import { L } from './layout.js';
import { TOWER } from './tower.js';
import { INK, F_MINCHO, makeCanvas, rng } from './lettering.js';
import { ledTime } from './leds.js';

const T = TOWER, R_OUT = T.RING_R + L.COIN_R; // 塔の外径（4.19）
export const BASE_R = R_OUT + 0.42; // 台座の半径
const CORE_R = T.RING_R - L.COIN_R - 0.1; // 芯の半径（輪の内側）

// 溝の板の絵（上が奥）。px = 1cm あたりの画素
function trackArt(px, w, len) {
  const W = Math.round(w * px), H = Math.round(len * px), [c, ctx] = makeCanvas(W, H), rnd = rng(71), r = W / 2;
  const path = (g) => { ctx.beginPath(); ctx.arc(r, r, r - g, Math.PI, 0); ctx.lineTo(W - g, H - r); ctx.arc(r, H - r, r - g, 0, Math.PI); ctx.closePath(); };
  path(0); ctx.fillStyle = '#b9bcc2'; ctx.fill(); // メッキの縁
  path(0.16 * px); ctx.fillStyle = '#101114'; ctx.fill();
  path(0.24 * px); ctx.save(); ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#3a3d43'); g.addColorStop(0.5, '#565a61'); g.addColorStop(1, '#3a3d43');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // ヘアライン（前後の向き）
  for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '10,10,12'},${0.04 + rnd() * 0.08})`; ctx.fillRect(rnd() * W, rnd() * H, 1, 20 + rnd() * 120); }
  // 蛇腹の継ぎ目（塔を運ぶあいだ、床をふさぐ板）
  for (let y = r * 0.4; y < H; y += 0.62 * px) { ctx.fillStyle = 'rgba(8,8,10,0.7)'; ctx.fillRect(0, y, W, 0.05 * px); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(0, y + 0.05 * px, W, 0.03 * px); }
  // 両脇の案内の筋と、進む向きの朱の矢羽根
  for (const s of [-1, 1]) { ctx.fillStyle = '#1a1b1e'; ctx.fillRect(r + s * r * 0.78 - 0.07 * px, 0, 0.14 * px, H); }
  ctx.fillStyle = INK.shuDeep;
  for (let y = r * 2 + 0.6 * px; y < H - r * 0.6; y += 1.25 * px) { ctx.beginPath(); ctx.moveTo(r - 0.55 * px, y); ctx.lineTo(r, y + 0.42 * px); ctx.lineTo(r + 0.55 * px, y); ctx.lineTo(r + 0.55 * px, y + 0.3 * px); ctx.lineTo(r, y + 0.72 * px); ctx.lineTo(r - 0.55 * px, y + 0.3 * px); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  return c;
}
// 台座の絵（真上から）。芯の絵も同じ絵の中央を使う
function baseArt(S) {
  const [c, ctx] = makeCanvas(S, S), k = S / (2 * BASE_R), rnd = rng(23);
  ctx.translate(S / 2, S / 2);
  const disc = (r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r * k, 0, 7); ctx.fill(); };
  disc(BASE_R, '#c9ccd2'); // メッキの外輪
  disc(BASE_R - 0.14, '#0c0c0e');
  disc(BASE_R - 0.2, '#d2d5da');
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; ctx.fillStyle = 'rgba(20,20,24,0.75)'; ctx.save(); ctx.rotate(a); ctx.fillRect((R_OUT + 0.12) * k, -0.03 * k, 0.16 * k, 0.06 * k); ctx.restore(); }
  disc(R_OUT + 0.04, '#0c0c0e');
  // メダルの輪がせり上がる所：真鍮の押し上げ板。旋盤の筋と、メダル 7 枚の座
  disc(R_OUT, '#a8853f');
  for (let i = 0; i < 46; i++) { const r = CORE_R + (R_OUT - CORE_R) * rnd(); ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '255,236,180' : '60,40,10'},${0.08 + rnd() * 0.14})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r * k, 0, 7); ctx.stroke(); }
  for (let i = 0; i < T.RING; i++) {
    const a = (i / T.RING) * Math.PI * 2, x = Math.sin(a) * T.RING_R * k, y = Math.cos(a) * T.RING_R * k;
    ctx.strokeStyle = 'rgba(40,26,6,0.7)'; ctx.lineWidth = 0.05 * k; ctx.beginPath(); ctx.arc(x, y, (L.COIN_R - 0.06) * k, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,190,0.35)'; ctx.lineWidth = 0.03 * k; ctx.beginPath(); ctx.arc(x, y, (L.COIN_R - 0.14) * k, 0, 7); ctx.stroke();
  }
  // 芯：墨の縁、朱の面に生成りの輪と「灯」
  disc(CORE_R + 0.1, '#0c0c0e'); disc(CORE_R, INK.shu);
  ctx.strokeStyle = INK.kinari; ctx.lineWidth = 0.07 * k; ctx.beginPath(); ctx.arc(0, 0, (CORE_R - 0.22) * k, 0, 7); ctx.stroke();
  ctx.fillStyle = INK.kinari; ctx.font = `400 ${1.5 * k}px ${F_MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('灯', 0, 0.05 * k);
  return c;
}

// 台座の口をふさぐ、羽根の絞り。閉じきると溝の板と同じ絵になるので、継ぎ目が残らない
const BLADES = 8, IRIS_SEG = 6; // 羽根の数と、羽根 1 枚の分割
function buildIris(mat, tw, tl) {
  const N = BLADES * IRIS_SEG, V = (N + 1) * 2, pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), uv = new Float32Array(V * 2), col = new Float32Array(V * 3), idx = [];
  for (let i = 0; i < V; i++) nor[i * 3 + 1] = 1;
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const geo = new THREE.BufferGeometry();
  for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) geo.setAttribute(k, new THREE.BufferAttribute(a, n));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false;
  const zc = (T.Z + T.Z_OUT) / 2, step = (Math.PI * 2) / BLADES;
  // k = 閉じ具合（0 = 開ききり、1 = 閉じきり）、z = 口の中心
  mesh.userData.set = (k, z) => {
    mesh.visible = k > 0.001;
    if (!mesh.visible) return;
    const turnA = k * 1.1, edge = (BASE_R + 0.05) * (1 - k);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, loc = (((a - turnA) % step) + step) % step;
      const rin = Math.min(BASE_R, (edge * Math.cos(step / 2)) / Math.cos(loc - step / 2)); // 羽根のまっすぐな縁（八角形の穴）
      for (let j = 0; j < 2; j++) {
        const v = i * 2 + j, r = j ? rin : BASE_R + 0.03, x = Math.sin(a) * r, zz = z + Math.cos(a) * r;
        pos[v * 3] = x; pos[v * 3 + 1] = 0.02; pos[v * 3 + 2] = zz;
        uv[v * 2] = 0.5 + x / tw; uv[v * 2 + 1] = 0.5 - (zz - zc) / tl;
        const c = 1 - (1 - k) * (0.12 + 0.5 * (loc / step)); // 羽根の重なりの陰。閉じきると消える
        col[v * 3] = col[v * 3 + 1] = col[v * 3 + 2] = c;
      }
    }
    for (const n of ['position', 'uv', 'color']) geo.attributes[n].needsUpdate = true;
  };
  return mesh;
}

let shared = null;
// occ = すき間の暗がりを足す関数（自分の席だけ）。lite = 隣の席（動かない）
export function buildTowerBase(renderer, { occ = (m) => m, lite = false } = {}) {
  if (!shared) {
    const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
    shared = { track: tex(trackArt(48, 2 * BASE_R + 0.5, T.Z_OUT - T.Z + 2 * BASE_R + 0.5)), base: tex(baseArt(512)) };
  }
  const group = new THREE.Group();
  const flat = (geo, mat, y) => { geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = !lite; return m; };
  // 溝の板
  const tw = 2 * BASE_R + 0.5, tl = T.Z_OUT - T.Z + tw;
  const trackMat = occ(new THREE.MeshStandardMaterial({ map: shared.track, metalness: 0.75, roughness: 0.42, alphaTest: 0.5 }), 1);
  const track = flat(new THREE.PlaneGeometry(tw, tl), trackMat, 0.004); track.position.z = (T.Z + T.Z_OUT) / 2; group.add(track);
  // 台座（溝に沿って動く）
  const base = new THREE.Group(); base.position.z = T.Z; group.add(base);
  const baseMat = occ(new THREE.MeshStandardMaterial({ map: shared.base, metalness: 0.8, roughness: 0.34 }), 1);
  base.add(flat(new THREE.CircleGeometry(BASE_R, lite ? 32 : 64), baseMat, 0.009));
  if (lite) return { group };
  // 外輪の内側の、細い灯り（塔が出るあいだ、明るくなる）
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.24, 0.06) });
  base.add(flat(new THREE.RingGeometry(R_OUT + 0.05, R_OUT + 0.13, 64), lamp, 0.011));
  // 芯：黒い艶の柱に、朱の蓋（台座の絵の中央）
  const core = new THREE.Group(); base.add(core);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(CORE_R, CORE_R, 20, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 }));
  post.position.y = -10.02; core.add(post);
  const capGeo = new THREE.CircleGeometry(CORE_R + 0.1, 40), cuv = capGeo.attributes.uv, f = (CORE_R + 0.1) / BASE_R;
  for (let i = 0; i < cuv.count; i++) cuv.setXY(i, 0.5 + (cuv.getX(i) - 0.5) * f, 0.5 + (cuv.getY(i) - 0.5) * f);
  core.add(flat(capGeo, baseMat, 0));
  const brass = new THREE.Mesh(new THREE.TorusGeometry(CORE_R + 0.02, 0.06, 6, 40), new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26 }));
  brass.rotation.x = Math.PI / 2; brass.position.y = -0.03; core.add(brass);
  core.position.y = 0.012;
  const iris = buildIris(occ(new THREE.MeshStandardMaterial({ map: shared.track, metalness: 0.75, roughness: 0.42, vertexColors: true }), 1), tw, tl); group.add(iris);
  const st = { z: T.Z, top: 0, glow: 0, flash: 0, back: -1 }; // back = 台座が床の下を戻りはじめてからの秒数（-1 = 戻っていない）
  const SHUT = 0.45, UNDER = 0.35, ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }; // 絞りが閉じる（開く）時間と、床の下を戻る時間（秒）
  return {
    group, lamp, state: st,
    flash(v = 1) { st.flash = Math.max(st.flash, v); },
    // tw = 物理から届いた塔の状態（{ state, h, z }）
    update(dt, tw) {
      const active = tw && tw.state !== 'idle';
      // 芯：塔のてっぺんのすぐ下まで上がる。塔を置いたら、すばやく沈む
      const top = active && (tw.state !== 'retract') ? Math.max(0, tw.h - 0.03) : 0;
      st.top = top >= st.top ? top : Math.max(top, st.top - 38 * dt);
      core.position.y = 0.012 + st.top;
      // 台座：塔があるあいだは塔の真下。塔を置いて芯が沈みきったら、絞りを閉じ、床の下を戻って、口の絞りを開く（次の塔が上段の引くのを待っているあいだも続ける）
      if (active && tw.state !== 'retract') { st.z = tw.z; st.back = -1; }
      else if (st.back < 0 && st.z !== T.Z && st.top === 0) st.back = 0;
      let shut = 0;
      if (st.back >= 0) {
        st.back += dt;
        if (st.back < SHUT) shut = ease(st.back / SHUT);
        else { st.z = T.Z; shut = 1 - ease((st.back - SHUT - UNDER) / SHUT); if (shut <= 0) st.back = -1; }
      }
      base.position.z = st.z;
      iris.userData.set(shut, st.z);
      base.visible = shut < 1; core.visible = shut === 0; // 沈んだ芯の絵は、台座の絵の中央にもある
      baseMat.color.setScalar(1 - 0.75 * shut);
      st.glow += ((active ? 1 : 0) - st.glow) * (1 - Math.exp(-dt * 5)); st.flash *= Math.exp(-dt * 3);
      const k = 0.5 + 2.6 * st.glow * (0.7 + 0.3 * Math.sin(ledTime.value * 7)) + 5 * st.flash;
      lamp.color.setRGB(1.0 * k, 0.48 * k, 0.12 * k).multiplyScalar(1 - 0.9 * shut);
    },
  };
}

// 小さい液晶：大塔が高く伸びて奥の液晶が隠れるあいだだけ、手前のガラスの内側（獲得口の向こうの黒い帯）から、同じ映像を映してせり出す。
// 黒い艶の胴にメッキの細い縁、真鍮の見切り。席から正面に見える角度に寝かせてある。出ているあいだは、盤面の手前の縁の中央が 7cm ほど隠れる（これより大きくしない）
export function buildSubMonitor(material) {
  const W = 7.6, H = 3.8, TILT = 0.6, Y = 1.0, Z = L.GLASS_Z + 0.52; // 画面の幅と高さ、寝かせる角度、黒い帯の高さ、せり出す口の位置
  const group = new THREE.Group(); group.position.set(0, Y, Z);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.08 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26 });
  // せり出す口：天板に埋めたメッキの枠（いつも見えている）
  const box = (w, h, d, mat, x, y, z, parent = group) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; };
  box(W + 1.5, 0.06, 0.96, chrome, 0, 0.03, -0.1); box(W + 1.1, 0.08, 0.6, black, 0, 0.04, -0.1);
  // 本体：口から斜めにせり出す（傾けた板の、下の辺が軸）
  const arm = new THREE.Group(); arm.rotation.x = -TILT; group.add(arm);
  const body = new THREE.Group(); arm.add(body);
  box(W + 0.8, H + 0.8, 0.4, black, 0, (H + 0.8) / 2, -0.22, body);
  for (const [w, h, x, y] of [[W + 0.8, 0.11, 0, H + 0.745], [W + 0.8, 0.11, 0, 0.055], [0.11, H + 0.8, -(W + 0.69) / 2, (H + 0.8) / 2], [0.11, H + 0.8, (W + 0.69) / 2, (H + 0.8) / 2]]) box(w, h, 0.46, chrome, x, y, -0.21, body);
  box(W + 0.2, 0.05, 0.05, brass, 0, 0.27, 0.0, body); box(W + 0.2, 0.05, 0.05, brass, 0, H + 0.53, 0.0, body);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, H), material); panel.position.set(0, 0.4 + H / 2, 0.0); body.add(panel);
  const st = { up: 0, target: 0 };
  body.position.y = -(H + 1.0); body.visible = false;
  return {
    group, state: st,
    show(on) { st.target = on ? 1 : 0; },
    update(dt) {
      st.up += Math.max(-dt / 0.6, Math.min(dt / 0.7, st.target - st.up));
      const e = st.up * st.up * (3 - 2 * st.up);
      body.position.y = -(H + 1.0) * (1 - e); body.visible = st.up > 0.01;
    },
  };
}
