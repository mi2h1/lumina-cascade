// オーブ（光る玉）：フィールドを転がるもの、供給の筒に並ぶもの、隣の席に飾るもの。見た目は共通（小クルーンの筒と皿の玉は croonview.js）。
import * as THREE from 'three';
import { L } from './layout.js';

// 祭りの灯りの色：電球色、朱、乳白、浅葱
export const ORB_COLORS = [new THREE.Color(1.0, 0.56, 0.10), new THREE.Color(1.0, 0.13, 0.05), new THREE.Color(1.0, 0.82, 0.62), new THREE.Color(0.10, 0.62, 0.78)];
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

// 供給の筒の中の玉：いつも満タン。lift(色) で、奥から新しい玉が下に入り、全体が 1 つぶん押し上がる。
// 上がりきった玉は、物理の玉（レールを走る）に引き継いで消す（release）
export class SupplyOrbs {
  constructor(parent, colors, { layer = null, lite = false } = {}) {
    this.items = colors.map((c) => this._mesh(parent, c, layer, lite));
    this.spare = this._mesh(parent, 0, layer, lite); this.spare.visible = false;
    this.t = -1; // 押し上げの進み（秒）。負なら止まっている
    this.shake = 0;
    this._place(0);
  }

  _mesh(parent, color, layer, lite) {
    const m = new THREE.Mesh(lite ? orbGeometryLite : orbGeometry, orbMaterial(color));
    if (layer !== null) m.layers.set(layer);
    m.rotation.set(color * 1.3, color * 2.1, 0);
    parent.add(m); return m;
  }

  lift(color) {
    if (this.t >= 0) this.release();
    this.spare.material = orbMaterial(color); this.spare.visible = true; this.t = 0;
  }

  release() {
    if (this.t < 0) return;
    const out = this.items.pop(); out.visible = false;
    this.items.unshift(this.spare); this.spare = out;
    this.t = -1; this.shake = 1; this._place(0);
  }

  _place(k) {
    const dy = Math.sin(this.shake * 18) * this.shake * 0.12;
    this.items.forEach((m, i) => m.position.set(L.SUPPLY_X, L.SUPPLY_Y + (i + k) * L.SUPPLY_STEP + dy, L.SUPPLY_Z));
    // 新しい玉は、奥の壁の中から、上の玉が空けたすき間へ入ってくる
    this.spare.position.set(L.SUPPLY_X, L.SUPPLY_Y - 1.2 * (1 - k), L.SUPPLY_Z - 3.4 * (1 - k));
  }

  update(dt) {
    if (this.t >= 0) {
      this.t += dt;
      const u = Math.min(1, this.t / L.SUPPLY_LIFT);
      this._place(u * u * (3 - 2 * u)); // ゆっくり動き出し、ゆっくり止まる
    } else if (this.shake > 0.001) { this.shake *= Math.exp(-dt * 9); this._place(0); }
  }
}
