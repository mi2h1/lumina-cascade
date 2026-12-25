// 電飾：部位ごとに作りの違う光を、1 つの素材で描く（動かない帯どうしは 1 つの形にまとめられる）。
//   bulb   … 看板まわりの電球の列（粒が見えるのは、ここだけ）
//   white  … フィールドを照らす白い照明
//   bar    … 乳白のラメ入り拡散板ごしに、面で光る細長い灯り
//   tube   … 細い管の光（縁取り）
// ふだんは控えめに灯り、出来事ごとに役目のある所だけが動く：荷舟の払い出し中は返しの台、リーチは液晶まわりと側壁、当たりは全体。
import * as THREE from 'three';

export const ledTime = { value: 0 };
// 演出の強さ（0〜1）。fever = 当たり、reach = リーチ、pay = 払い出しのメダルが出ている、dark = 大あたりの直前の暗転、yoi = 宵祭り（AT）のあいだ
export const ledFever = { value: 0 }, ledReach = { value: 0 }, ledPay = { value: 0 }, ledDark = { value: 0 }, ledYoi = { value: 0 };

// 台の灯りの色：電球色を基本に、ゆっくり揺れる（GLSL と JS で同じ式）
export const WARM = [1.0, 0.62, 0.26];
export function themeColor(t, out = new THREE.Color()) {
  const k = 0.5 + 0.5 * Math.sin(t * 6.2832);
  return out.setRGB(1.0, 0.56 + 0.12 * k, 0.2 + 0.14 * k);
}
export const THEME_SPEED = 0.028;

const MODES = { bulb: 0, white: 1, bar: 3, tube: 4 };

const ledMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: ledTime, uFever: ledFever, uReach: ledReach, uPay: ledPay, uDark: ledDark, uYoi: ledYoi },
  vertexShader: /* glsl */ `
    attribute vec4 aLedA; attribute vec4 aLedB; attribute vec4 aLedTint; attribute vec4 aLedRole;
    varying vec2 vUv; varying vec4 vA; varying vec4 vB; varying vec4 vTint; varying vec4 vRole;
    void main() { vUv = uv; vA = aLedA; vB = aLedB; vTint = aLedTint; vRole = aLedRole; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uFever, uReach, uPay, uDark, uYoi;
    varying vec2 vUv; varying vec4 vA; varying vec4 vB; varying vec4 vTint; varying vec4 vRole;
    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float hash2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    const vec3 SHU = vec3(1.0, 0.10, 0.03), GOLD = vec3(1.0, 0.66, 0.22);
    void main() {
      float uCount = vA.x, uAspect = vA.y, uMode = vA.z, uSpeed = vA.w, uPhase = vB.x, uGain = vB.y, uIdle = vB.z;
      // 役目：この灯りが、どの出来事に応えるか（隣の席は、どれにも応えない）
      float own = vTint.a;
      float fv = uFever * vRole.x * own, rc = uReach * vRole.y * own, py = uPay * vRole.z * own, dk = uDark * own, yo = uYoi * own;
      const vec3 CHOCHIN = vec3(1.0, 0.40, 0.11); // 宵祭りのあいだの色：提灯の朱がかった橙
      vec3 col = vTint.rgb; float on; vec3 e;
      if (uMode < 0.5) {
        // 電球：3 つに 1 つが灯って、ゆっくり送られる。古い球は少し暗い
        float x = vUv.x * uCount, id = floor(x);
        vec2 c = vec2((fract(x) - 0.5) * uAspect, vUv.y - 0.5);
        float d = length(c);
        float glass = smoothstep(0.34, 0.26, d);
        float chase = step(fract((id - floor(uTime * uSpeed + uPhase)) / 3.0), 0.2);
        on = mix(uIdle, 1.0, chase) * (0.72 + 0.28 * hash(id + uPhase * 3.0));
        // 宵祭り：3 つに 2 つが灯り、少し速く送られる（祭りの電球の列）
        float chase2 = step(fract((id - floor(uTime * uSpeed * 1.8 + uPhase)) / 3.0), 0.5);
        on = mix(on, mix(0.42, 1.15, chase2) * (0.78 + 0.22 * hash(id + uPhase * 3.0)), yo);
        col = mix(col, CHOCHIN, yo * 0.5);
        float fast = step(0.5, fract(id * 0.5 + floor(uTime * 9.0) * 0.5));
        on = mix(on, 0.25 + 1.2 * fast, fv);
        on = mix(on, 0.15 + 0.85 * step(0.0, sin(uTime * 9.0)), rc);
        col = mix(col, SHU, rc * 0.9);
        e = col * on * uGain * (glass * (0.55 + 0.9 * smoothstep(0.22, 0.0, d)) + exp(-d * d * 5.0) * 0.16);
        e += vec3(0.05, 0.035, 0.02) * glass; // 消えている球のガラス
      } else if (uMode < 1.5) {
        on = 1.0; e = vec3(1.0, 0.97, 0.92) * uGain; dk = 0.0;
      } else {
        // 面で光る灯り：端は暗く落ち、拡散板のラメが細かくきらつく
        float across = abs(vUv.y - 0.5) * 2.0;
        float prof = uMode < 3.5 ? smoothstep(1.0, 0.55, across) : exp(-across * across * 7.0) + 0.25 * smoothstep(1.0, 0.2, across);
        float ends = smoothstep(0.0, 0.012, vUv.x) * smoothstep(1.0, 0.988, vUv.x);
        // ラメ：ごく細かい粒のむらと、まばらな強いきらつき（粒の境はぼかす）
        vec2 gp = vec2(vUv.x * uCount * 22.0, vUv.y * 16.0), g = floor(gp), gf = fract(gp) - 0.5;
        float lame = uMode < 3.5 ? 0.93 + 0.14 * hash2(g) + step(0.975, hash2(g + 7.0)) * 0.8 * smoothstep(0.5, 0.1, length(gf)) : 1.0;
        on = uIdle * (0.9 + 0.1 * sin(uTime * 0.9 + uPhase));
        // 宵祭り：ふだんより明るく、あたたかい色で、ゆっくり波打つ
        on = mix(on, max(uIdle * 1.5, 0.62) * (0.85 + 0.4 * sin(vUv.x * uCount * 0.22 - uTime * 2.4 + uPhase)), yo);
        col = mix(col, CHOCHIN, yo * 0.7);
        // 払い出し：メダルの出る向きへ、光のかたまりが流れる
        float flow = pow(0.5 + 0.5 * sin(vUv.x * uCount * 0.9 - uTime * 14.0 + uPhase), 3.0);
        on = mix(on, 0.25 + 1.1 * flow, py);
        // リーチ：朱で鼓動する
        on = mix(on, 0.35 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 12.1), 2.0), rc);
        col = mix(col, SHU, rc);
        // 当たり：金と白が走る
        float run = pow(0.5 + 0.5 * sin(vUv.x * uCount * 0.5 * uSpeed - uTime * 11.0 + uPhase), 4.0);
        on = mix(on, 0.5 + 1.3 * run, fv);
        col = mix(col, mix(GOLD, vec3(1.0, 0.92, 0.8), run), fv);
        e = col * on * uGain * prof * ends * lame + vec3(0.03, 0.028, 0.024) * prof; // 消えていても、乳白の板は見える
      }
      e *= 1.0 - 0.94 * dk;
      gl_FragColor = vec4(e, 1.0);
    }`,
});

// w × h（cm）の灯り。kind: 'bulb' | 'white' | 'bar' | 'tube'
// count = 電球の数（bar・tube では、長さの目安。ラメの細かさと流れの波の数になる）、idle = ふだんの明るさ（0〜1）
// role = [当たり, リーチ, 払い出し] に応える強さ
export function ledStrip({ w, h, count = Math.round(w), kind = 'bar', speed = 1, phase = 0, gain = 4, idle = 0.35, tint = null, role = [1, 1, 0] }) {
  const geo = new THREE.PlaneGeometry(w, h);
  const t = tint ? new THREE.Color(tint) : new THREE.Color(...WARM);
  const a = [], b = [], c = [], r = [];
  for (let i = 0; i < 4; i++) { a.push(count, w / count / h, MODES[kind], speed); b.push(phase, gain, idle, 0); c.push(t.r, t.g, t.b, 1); r.push(role[0], role[1], role[2] || 0, 0); }
  geo.setAttribute('aLedA', new THREE.Float32BufferAttribute(a, 4));
  geo.setAttribute('aLedB', new THREE.Float32BufferAttribute(b, 4));
  geo.setAttribute('aLedTint', new THREE.Float32BufferAttribute(c, 4));
  geo.setAttribute('aLedRole', new THREE.Float32BufferAttribute(r, 4));
  return new THREE.Mesh(geo, ledMaterial);
}

// 皿の面の LED ビジョン：絵を粒ごとに拾い直し、粒と粒のあいだを暗く落とす。粒の上は透明な保護板なので、映り込みや玉の影には掛けない。
// n = 皿の直径に並ぶ粒の数。emissivemap_fragment の代わりに使い、ledUv（粒の中心）と ledDot（粒の明るさ）を後ろの式へ渡す。
// 字がつぶれないよう、もとの絵を少し混ぜる。粒が画面の画素より細かくなる遠目では、むらが出ないよう平らな明るさへ戻す
export const ledPanelGLSL = (n, texSize = 1024) => /* glsl */ `
  vec2 ledP = vMapUv * ${n.toFixed(1)}, ledUv = (floor(ledP) + 0.5) / ${n.toFixed(1)};
  float ledFw = max(length(dFdx(ledP)), length(dFdy(ledP)));
  float ledNear = 1.0 - smoothstep(0.42, 0.85, ledFw);
  vec3 ledSharp = texture2D(emissiveMap, vMapUv).rgb, ledCell = textureLod(emissiveMap, ledUv, ${Math.max(0, Math.log2(texSize / n) - 0.6).toFixed(2)}).rgb;
  totalEmissiveRadiance *= mix(ledSharp, mix(ledCell, ledSharp, 0.4), ledNear);
  vec2 ledQ = abs(fract(ledP) - 0.5);
  float ledD = pow(pow(ledQ.x, 3.0) + pow(ledQ.y, 3.0), 1.0 / 3.0); // 角の丸い四角の粒
  float ledDot = mix(1.0, mix(0.30, 1.42, 1.0 - smoothstep(0.36 - ledFw * 0.5, 0.40 + ledFw * 0.5, ledD)), ledNear);
  vec2 ledQv = mix(vMapUv, ledUv, ledNear);`;
