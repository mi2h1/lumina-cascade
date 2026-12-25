// 真上から見た「高さの地図」を毎フレーム描き、それを使って重なりの隙間を暗くする。
// 金属は環境の映り込みでほぼ見た目が決まるので、影だけでは浮いて見える。そこを補うための仕掛け。
import * as THREE from 'three';
import { L } from './layout.js';

export const OCC_LAYER = 2;
const X0 = -L.WALL_X - 3, X1 = L.WALL_X + 3;
const Z0 = L.BACK_Z - 2, Z1 = L.GLASS_Z + 3;
const Y_BASE = 20; // 高さは y + 20 で書き込む（何も無い所は 0 = とても低い）

export class HeightOcclusion {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(1024, 1024, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    });
    this.rt.texture.generateMipmaps = false;
    const cam = (this.camera = new THREE.OrthographicCamera(X0, X1, -Z0, -Z1, 1, 80));
    // 真上から。画面の上が奥（-z）
    cam.position.set(0, 50, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    cam.layers.set(OCC_LAYER);
    this.material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          vec4 w = modelMatrix * p;
          vY = w.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying float vY;
        void main() { gl_FragColor = vec4(vY + ${Y_BASE.toFixed(1)}, 0.0, 0.0, 1.0); }`,
    });
    this.uniforms = {
      occMap: { value: this.rt.texture },
      occRect: { value: new THREE.Vector4(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)) },
      occStrength: { value: 1.0 },
    };
  }

  render(scene) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevAuto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    scene.overrideMaterial = this.material;
    scene.background = null;
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(scene, this.camera);
    r.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    r.shadowMap.autoUpdate = prevAuto;
  }

  // 素材に「隙間を暗くする」処理を足す。amount は効き具合
  install(material, amount = 1) {
    const u = this.uniforms;
    const prev = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      if (prev) prev(shader, renderer);
      shader.uniforms.occMap = u.occMap;
      shader.uniforms.occRect = u.occRect;
      shader.uniforms.occStrength = u.occStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOccW;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec4 occP = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              occP = instanceMatrix * occP;
            #endif
            vOccW = (modelMatrix * occP).xyz; }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vOccW;
          uniform sampler2D occMap;
          uniform vec4 occRect;
          uniform float occStrength;
          float occIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          // まわりが自分よりどれだけ高いかを調べ、空の見え具合（1 = 開けている）を返す
          float heightVisibility(vec3 w, vec3 n) {
            float rot = occIgn(gl_FragCoord.xy) * 6.2831853;
            float occ = 0.0;
            // 面の少し外側から調べる（自分自身を数えない）
            vec3 p = w + n * 0.04;
            // 立った面（積んだメダルの縁、塔の側面）は、面の裏側＝自分の入っている山を数えない。面の向いている側にあるものだけが、空をふさぐ
            float side = 1.0 - smoothstep(0.45, 0.8, abs(n.y));
            vec2 nh = n.xz / (length(n.xz) + 1e-4);
            for (int i = 0; i < 12; i++) {
              float fi = (float(i) + 0.5) / 12.0;
              float r = mix(0.12, 2.6, fi * fi);
              float a = rot + float(i) * 2.399963;
              vec2 o = vec2(cos(a), sin(a)) * r;
              vec2 uv = vec2((p.x + o.x - occRect.x) * occRect.z, 1.0 - (p.z + o.y - occRect.y) * occRect.w);
              float h = texture2D(occMap, uv).r - ${Y_BASE.toFixed(1)};
              float dh = h - p.y - 0.03;
              // 水平からの仰角で見た遮り
              float block = clamp(dh / (r * 0.6 + 0.04), 0.0, 1.0);
              // 遠くの高いもの（壁など）は効かせすぎない
              block *= mix(1.0, smoothstep(0.05, 0.5, dot(o / r, nh)), side);
              occ += block * mix(1.0, 0.45, fi);
            }
            occ /= 12.0 * 0.5;
            return clamp(1.0 - occ, 0.0, 1.0);
          }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          { float hv = heightVisibility(vOccW, normalize(cross(dFdx(vOccW), dFdy(vOccW))));
            hv = mix(1.0, hv * hv * 0.97 + 0.03, occStrength * ${amount.toFixed(2)});
            reflectedLight.indirectSpecular *= hv;
            reflectedLight.indirectDiffuse *= hv;
            // 直接光も、深い隙間では少し落とす（影の地図の粗さを補う）
            reflectedLight.directSpecular *= mix(1.0, hv, 0.8);
            reflectedLight.directDiffuse *= mix(1.0, hv, 0.85);
          }`);
    };
    // 同じ素材を使い回してもプログラムが混ざらないように
    const key = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
    material.customProgramCacheKey = () => key + '|occ' + amount;
    return material;
  }
}
