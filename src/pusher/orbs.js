// オーブ（光る玉）：フィールドを転がるもの、筒にたまるもの、隣の席に飾るもの。見た目は共通。
import * as THREE from 'three';
import { L } from './layout.js';

export const ORB_COLORS = [new THREE.Color(0.05, 0.55, 1.0), new THREE.Color(1.0, 0.12, 0.55), new THREE.Color(1.0, 0.6, 0.08), new THREE.Color(0.15, 1.0, 0.45)];
export const orbTime = { value: 0 };
export const orbGeometry = new THREE.SphereGeometry(L.BALL_R, 48, 32);
export const orbGeometryLite = new THREE.SphereGeometry(L.BALL_R, 20, 14);

const cache = new Map();
// 透明な殻の中に、光る芯がある玉。殻には店内や LED が映り、縁は中の光でにじむ
export function orbMaterial(i) {
  if (cache.has(i)) return cache.get(i);
  const c = ORB_COLORS[i];
  const mat = new THREE.MeshPhysicalMaterial({
    color: c.clone().multiplyScalar(0.06), emissive: c, emissiveIntensity: 1.0, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
    envMapIntensity: 1.6,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBallTime = orbTime;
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
  cache.set(i, mat);
  return mat;
}

// 筒の中のオーブ：上から 1 個ずつ落ちてきて積み重なる。空にするときは、底から抜ける
export class TubeOrbs {
  constructor(parent, size, layer) {
    this.size = size;
    this.items = []; // { mesh, y, vy, rest }
    this.pending = []; // 光っているあいだに届いたぶん
    this.busy = false; // いっぱいで光っている〜抜けている途中
    this.draining = false;
    this.pool = Array.from({ length: size }, () => {
      const m = new THREE.Mesh(orbGeometry, orbMaterial(0));
      m.visible = false; m.layers.set(layer);
      parent.add(m);
      return m;
    });
    this.onLand = null; // 着いたときの音など
  }

  restY(k) { return L.TUBE_Y + k * (L.BALL_R * 2 + 0.04); }

  add(color) {
    if (this.busy || this.items.length >= this.size) { this.pending.push(color); return; }
    const k = this.items.length, mesh = this.pool[k];
    mesh.material = orbMaterial(color); mesh.visible = true;
    this.items.push({ mesh, y: L.TUBE_Y + 20, vy: -6, rest: this.restY(k), landed: false, spin: Math.random() * 6 });
  }

  // いっぱいになった（光りはじめる）
  full() { this.busy = true; }
  // 空にする
  drain() { this.draining = true; for (const it of this.items) { it.vy = 0; it.landed = false; } }

  update(dt) {
    const g = 420;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (this.draining) {
        it.vy -= g * dt; it.y += it.vy * dt;
        if (it.y < L.DECK_Y - 2) it.mesh.visible = false;
      } else if (!it.landed) {
        it.vy -= g * dt; it.y += it.vy * dt;
        if (it.y <= it.rest) {
          it.y = it.rest;
          if (it.vy < -40) { it.vy = -it.vy * 0.28; if (this.onLand) this.onLand(i, true); }
          else { it.vy = 0; it.landed = true; }
        }
      }
      it.mesh.position.set(0, it.y, 0);
      it.mesh.rotation.set(it.spin + it.y * 0.2, it.spin, 0);
    }
    if (this.draining && this.items.every((it) => !it.mesh.visible)) {
      this.items = []; this.draining = false; this.busy = false;
      const p = this.pending; this.pending = [];
      for (const c of p) this.add(c);
    }
  }
}
