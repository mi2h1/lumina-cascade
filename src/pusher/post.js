// 仕上げ：にじみ（ブルーム）、トーンマッピング、軽い周辺減光と粒子。かけすぎない。
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.32 }, uGrain: { value: 0.018 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.25, 0.95, length(d * vec2(1.0, 0.85)) * 1.25);
      // ごく軽いコントラストの締め
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      c *= 1.0 - v * uVignette;
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * uGrain;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// 被写界深度：ピントの合う距離から外れた所を、距離に応じてぼかす（カメラで撮ったような奥行き）
class DofPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.focus = 50; // ピントの距離（cm）
    this.strength = 1;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, uNear: { value: 1 }, uFar: { value: 1000 },
        uFocus: { value: 50 }, uScale: { value: 10 }, uMaxCoc: { value: 8 }, uTexel: { value: new THREE.Vector2() },
      },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uFocus, uScale, uMaxCoc; uniform vec2 uTexel; varying vec2 vUv;
        float dist(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
        float coc(float z) { return clamp(abs(z - uFocus) / z * uScale, 0.0, uMaxCoc); }
        void main() {
          float z0 = dist(vUv);
          float size0 = coc(z0);
          vec3 color = texture2D(tColor, vUv).rgb;
          float tot = 1.0, radius = 0.7;
          for (float ang = 0.0; radius < uMaxCoc; ang += 2.39996323) {
            vec2 tc = vUv + vec2(cos(ang), sin(ang)) * uTexel * radius;
            float zs = dist(tc);
            float sizeS = coc(zs);
            // 奥のぼけが、手前のくっきりした物の上へはみ出さないように
            if (zs > z0) sizeS = clamp(sizeS, 0.0, size0 * 2.0);
            float m = smoothstep(radius - 0.5, radius + 0.5, sizeS);
            color += mix(color / tot, texture2D(tColor, tc).rgb, m);
            tot += 1.0;
            radius += 1.15 / radius;
          }
          gl_FragColor = vec4(color / tot, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, px = readBuffer.height / 800;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.uNear.value = this.camera.near; u.uFar.value = this.camera.far;
    u.uFocus.value = this.focus;
    u.uScale.value = 8 * px * this.strength;
    u.uMaxCoc.value = 6 * px;
    u.uTexel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.material.dispose(); this.quad.dispose(); }
}

export function createPost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const dof = new DofPass(camera);
  composer.addPass(dof);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.16, 0.45, 1.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FinishShader);
  composer.addPass(finish);
  return { composer, bloom, finish, dof };
}
