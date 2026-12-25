// 液晶の中の映像：滝の里の夜祭り。左に滝、下に灯籠の流れる川、上に保留の提灯、右に配当の札。真ん中に 3 本のリール。
// 地の絵とリールは 1 枚のシェーダーで描く。リーチや当たりの描き文字は canvas に描いて上に重ねる（fx.js 相当の処理もここに持つ）。
import * as THREE from 'three';
import { L } from './layout.js';
import { ODDS, STRIPS, SYMBOLS } from './odds.js';
import { stripTexture, symbolCanvas } from './symbols.js';
import { INK, F_DISPLAY, F_MINCHO, F_NUM, F_BRUSH, WORDS, payGlyphs, drawLettering, drawLogo, letteringSprite, makeCanvas, wear } from './lettering.js';
import { CROON } from './croon.js';
import { TOWER } from './tower.js';
import { drawCroonTag } from './croonart.js';
import { DIGIT, digitAtlas, SJP_TAG, sjpTagCanvas, FALLS_TAG, fallsTagCanvas, FALLS_BAR, fallsBarCanvas, CENTER_WORD_N, centerGlyph, challengeSprite, centerCurtain, fallsGlyph, sjpWord, coinsSprite, missTag } from './centerart.js';
import { YOI_SHOW, PANEL, NOTE, LEFT_AT, lanternSlot, drawYoiPanel, drawCeilNote, titleGlyph, nightSprite, addSprite, toroSprite, ceilingSeal, centerSprite, endLabel, endNote } from './yoiart.js';

const K = STRIPS[0].length;
const FW = 1024, FH = 512; // 重ねる絵（描き文字）の大きさ。液晶の座標は x: 0〜2、y: 0〜1（上が 1）

const CR_X = 624, CR_Y = 234, CR_R = 100; // 小クルーンの絵：穴の中身の一覧のまんなかと、まんなかの輪の半径（液晶の絵の px）
const BOARD = { x: 36, y: 222, w: 276, h: 182 }; // 左の札を貼る所

const frag = /* glsl */ `
  uniform sampler2D tStrip, tHud, tFx, tDish, tTags, tBoard, tYoi, tNote, tDigits, tSjpTag, tFallsTag, tFallsBar;
  // SJP の枚数の小さな札（uSjpOn）と、大滝（uFalls = 落としている途中か、uFallsBar = リールの下の大きな帯、uFallsLeft = 残りの枚数）
  uniform float uSjp, uSjpOn, uFalls, uFallsBar, uFallsLeft;
  // 宵祭り：uYoi = 地の絵と提灯を宵の色に、uYoiP = 右の札、uCover = 幕（はじまり・続くか・おわりの絵）が下りている量、uSky = 幕の絵の空（0 = 藍の夜、1 = 宵）、uLamp = 幕の絵の提灯
  uniform float uYoi, uYoiP, uYoiPulse, uCover, uSky, uRays, uNote;
  uniform float uLamp[${YOI_SHOW.LAMPS}];
  uniform float uCrHole;
  uniform float uTime, uK, uReach, uWin, uFlash, uTier, uHold, uHoldFlash, uTube, uTubeFull, uFx, uFxScale, uDark, uBurst, uFall, uFallX, uCroon;
  uniform vec2 uFxPivot;
  uniform vec3 uOff, uVel, uHot;
  varying vec2 vUv;

  const vec3 KINL = vec3(0.93, 0.76, 0.33), SUMI = vec3(0.012, 0.010, 0.008), KINARI = vec3(0.86, 0.76, 0.56), SHU = vec3(0.64, 0.045, 0.016), KIN = vec3(0.70, 0.38, 0.045), AI = vec3(0.011, 0.031, 0.097);
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sdRR(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  // 数字（右詰め、4 桁まで。上の桁の 0 は出さない）。q = 絵の px、right = 右端の x と中心の y、cell = 1 字の幅と高さ。数字の絵（tDigits）から拾うので、数が変わっても絵を送り直さない
  float numA(vec2 q, float n, vec2 right, vec2 cell) {
    vec2 l = vec2(right.x - q.x, q.y - right.y + cell.y * 0.5) / cell;
    float k = floor(l.x);
    if (l.x < 0.0 || k > 3.5 || l.y < 0.0 || l.y > 1.0) return 0.0;
    float pw = pow(10.0, k);
    if (n < pw - 0.5 && k > 0.5) return 0.0;
    float d = mod(floor(n / pw + 0.001), 10.0);
    vec2 g = vec2(0.1, 1.0) / cell; // 字の境で、拾う所が飛ぶ。粗い絵（ミップ）が選ばれて筋が出ないように、傾きを自分で渡す
    return textureGrad(tDigits, vec2((d + 1.0 - fract(l.x)) / 10.0, 1.0 - l.y), dFdx(q) * g, dFdy(q) * g).a;
  }

  // 地の絵：藍の夜。左に滝、下に川。色は平たく塗り、境をはっきりさせる（版画のように）
  // 宵の空：山ぎわの金から、朱・茜・紫・紫紺へ。色の帯を平たく重ね、境はゆるく波打たせる（版画の空。ぼかさない）。k を上げると、帯が山ぎわからせり上がる
  vec3 yoiSky(vec2 p, float k) {
    float y = p.y + 0.012 * sin(p.x * 7.0 + 1.3) + 0.007 * sin(p.x * 17.0 + 0.4);
    vec3 c = mix(vec3(0.010, 0.018, 0.055), vec3(0.030, 0.014, 0.075), smoothstep(0.0, 0.3, k));
    c = mix(c, vec3(0.105, 0.026, 0.135), step(y, 0.2 + 0.66 * k) * step(0.02, k));
    c = mix(c, vec3(0.30, 0.040, 0.105), step(y, 0.2 + 0.45 * k) * step(0.02, k));
    c = mix(c, vec3(0.60, 0.085, 0.030), step(y, 0.2 + 0.27 * k) * step(0.02, k));
    c = mix(c, vec3(0.90, 0.33, 0.045), step(y, 0.2 + 0.12 * k) * step(0.02, k));
    return c;
  }
  // 川：横に流れる短い波と、流れる灯籠。warm = 宵の色（0〜1）。宵のあいだは、灯籠が増える
  vec3 river(vec2 p, float warm) {
    vec3 c = mix(vec3(0.012, 0.036, 0.085), vec3(0.040, 0.010, 0.036), warm);
    float row = floor(p.y * 26.0), hr = hash(vec2(row, 5.0));
    float dash = step(0.62, fract(p.x * (2.2 + hr * 2.0) - uTime * (0.05 + 0.07 * hr) + hr * 9.0)) * step(abs(fract(p.y * 26.0) - 0.5), 0.14);
    c += mix(vec3(0.05, 0.11, 0.20), vec3(0.20, 0.05, 0.02), warm) * dash;
    for (int k = 0; k < 15; k++) {
      float fk = float(k), hk = hash(vec2(fk, 2.0));
      float there = step(fk, 5.5 + 9.0 * warm);
      vec2 lp = vec2(fract(fk * 0.171 + uTime * 0.011 * (1.0 + 0.4 * hk)) * 1.75 + 0.1, 0.045 + 0.12 * hk + 0.004 * sin(uTime * 1.4 + fk * 2.0));
      vec2 q = p - lp;
      float d = sdRR(q, vec2(0.013, 0.017), 0.003);
      float lit = (0.75 + 0.25 * sin(uTime * (2.0 + hk * 3.0) + fk) + uWin * step(1.5, uTier)) * there;
      c += vec3(1.0, 0.50, 0.10) * exp(-max(d, 0.0) * 55.0) * 0.16 * lit;                      // 水に映る明かり
      c += vec3(1.0, 0.50, 0.10) * step(abs(q.x), 0.010) * step(q.y, -0.02) * step(-0.07, q.y) * 0.07 * lit;
      c = mix(c, vec3(1.0, 0.60, 0.16) * lit * (1.0 - 0.5 * smoothstep(0.0, 0.016, length(q))), step(d, 0.0) * there);
      c = mix(c, SUMI, step(sdRR(q - vec2(0.0, 0.018), vec2(0.015, 0.003), 0.001), 0.0) * there);
    }
    return c;
  }
  vec3 background(vec2 p) {
    vec3 c = mix(vec3(0.016, 0.034, 0.085), vec3(0.006, 0.013, 0.038), smoothstep(0.2, 1.0, p.y));
    if (uYoi > 0.001) c = mix(c, yoiSky(p, 1.0), uYoi);
    // 滝の筋：白い水が束になって落ちる。左の柱がいちばん濃く、リールの後ろはうっすら
    float column = smoothstep(0.30, 0.20, p.x) * smoothstep(0.02, 0.05, p.x);
    float fall = 0.0;
    for (int l = 0; l < 3; l++) {
      float fl = float(l), sc = 34.0 + fl * 27.0;
      float id = floor(p.x * sc), h = hash(vec2(id, fl * 7.3 + 1.0));
      float f = fract(p.y * (0.9 + 0.7 * h) + uTime * (0.32 + 0.38 * h) * (1.0 + 1.6 * uReach) + h * 13.0);
      if (uFalls > 0.001) f = mix(f, fract(p.y * (0.9 + 0.7 * h) + uTime * (1.5 + 1.1 * h) + h * 13.0), step(hash(vec2(id, fl + 40.0)), uFalls)); // 大滝：筋が、束ごとに速い流れへ替わる
      float lx = abs(fract(p.x * sc) - 0.5);
      fall += step(0.42, h) * step(lx, 0.16 + 0.22 * h) * step(f, 0.55 + 0.3 * h) * (0.45 + 0.3 * fl);
    }
    vec3 water = mix(mix(vec3(0.30, 0.46, 0.62), vec3(0.80, 0.50, 0.30), uYoi), SHU * 1.5, uReach * 0.85); // 宵祭りのあいだは、提灯の明かりを映して、あたたかい色で落ちる
    water = mix(water, vec3(0.62, 0.74, 0.86), uFalls * (1.0 - uReach));
    c += water * fall * (0.035 + 0.30 * column + 0.15 * uFalls) * step(0.2, p.y) * (1.0 - 0.6 * uYoi);
    c = mix(c, c * 0.35, step(p.x, 0.035) + step(0.245, p.x) * step(p.x, 0.262)); // 岩
    // 川：横に流れる短い波と、滝つぼのしぶき
    if (p.y < 0.2) {
      c = river(p, uYoi);
      vec2 m = p - vec2(0.14, 0.2);
      c += mix(vec3(0.20, 0.27, 0.32), vec3(0.42, 0.24, 0.12), uYoi) * step(length(m * vec2(1.0, 1.8) + 0.012 * sin(vec2(uTime * 2.0, uTime * 2.6 + p.x * 40.0))), 0.11) * 0.5; // 滝つぼのしぶき
    }
    return c;
  }

  // 提灯ひとつ（丸い胴に、ひごの筋と、上下の黒い輪）。lit = 灯り（1 を超えたぶんは、灯った瞬間の明るさ）。色は平たく 2 色で塗る
  vec3 lantern(vec3 c, vec2 q, vec2 r, float lit, vec3 paper) {
    float on = step(0.5, lit);
    float d = length(q / r) - 1.0;
    vec3 body = mix(paper * 0.05 + vec3(0.012, 0.006, 0.006), paper, on);
    body = mix(body, mix(paper, vec3(1.0, 0.86, 0.50), 0.62) * 1.25, on * step(length(q / (r * vec2(0.55, 0.66))), 1.0)); // 中の火の明るい所
    body *= 1.0 - 0.30 * step(abs(fract(q.y / (r.y * 0.25)) - 0.5), 0.1);
    body *= 1.0 + max(0.0, lit - 1.0);
    c = mix(c, body, step(d, 0.0));
    c = mix(c, SUMI, step(sdRR(vec2(q.x, abs(q.y) - r.y), vec2(r.x * 0.48, r.y * 0.13), r.y * 0.03), 0.0));
    return c;
  }
  // 幕の絵：宵の空、山なみ、川、綱に下がる大きな提灯。はじまり・続くか・おわりで、空の色と提灯の灯りだけを変える
  vec3 yoiScene(vec2 p) {
    vec3 c = yoiSky(p, uSky);
    { // 藍の夜（はじまりの前と、祭りのあと）には、月が出ている。細い雲がひとすじ掛かる
      vec2 q = p - vec2(1.63, 0.52);
      float moon = step(length(q), 0.062) * (1.0 - step(abs(q.y + 0.012 - 0.01 * sin(p.x * 9.0)), 0.007) * step(-0.02, q.x));
      c = mix(c, vec3(0.80, 0.76, 0.58), moon * (1.0 - smoothstep(0.0, 0.25, uSky)));
    }
    if (uRays > 0.001) { // 金の集中線（7 から入ったとき、続いたとき）
      vec2 cc = p - vec2(1.0, 0.40);
      float av = atan(cc.y, cc.x) / 6.2832 * 84.0 + uTime * 0.16, hs = hash(vec2(floor(av), 11.0));
      float fan = step(0.42, hs) * step(abs(fract(av) - 0.5), 0.08 + 0.26 * fract(hs * 5.0)) * step(0.36 + 0.22 * fract(hs * 9.0), length(cc));
      c = mix(c, KIN * 1.35, fan * uRays);
    }
    float r1 = 0.34 + 0.06 * sin(p.x * 2.6 + 0.7) + 0.03 * sin(p.x * 6.3 + 2.1) + 0.008 * sin(p.x * 31.0);
    c = mix(c, mix(vec3(0.008, 0.014, 0.040), vec3(0.085, 0.018, 0.070), uSky), step(p.y, r1));
    float r2 = 0.255 + 0.04 * sin(p.x * 4.1 + 4.0) + 0.02 * sin(p.x * 11.0) + 0.006 * sin(p.x * 47.0);
    c = mix(c, mix(vec3(0.004, 0.007, 0.020), vec3(0.028, 0.008, 0.030), uSky), step(p.y, r2));
    if (p.y < 0.2) c = river(p, uSky);
    float sag = 0.957 - 0.032 * abs(sin((p.x - 0.125) / 0.25 * 3.14159));
    c = mix(c, SUMI, step(abs(p.y - sag), 0.0035));
    for (int i = 0; i < ${YOI_SHOW.LAMPS}; i++) {
      vec2 q = p - vec2(0.25 + 0.25 * float(i), 0.795 + 0.004 * sin(uTime * 1.3 + float(i) * 1.7));
      float l = uLamp[i], on = step(0.5, l), rr = length(q);
      // 光の輪（刷りの輪。ぼかさない）
      c = mix(c, vec3(0.95, 0.30, 0.04), on * 0.20 * step(rr, 0.185));
      c = mix(c, vec3(1.0, 0.46, 0.08), on * 0.24 * step(rr, 0.135));
      c = mix(c, SUMI, step(abs(q.x), 0.003) * step(0.09, q.y) * step(q.y, 0.135));
      c = lantern(c, q, vec2(0.074, 0.092), l, vec3(1.0, 0.33, 0.045) * 1.1);
      c = mix(c, SHU * 0.8, step(abs(q.x), 0.012) * step(q.y, -0.104) * step(-0.135, q.y)); // 下の房
    }
    return c;
  }

  void main() {
    vec2 p = vec2(vUv.x * 2.0, vUv.y);
    vec3 col = background(p);
    vec2 cc = p - vec2(0.90, 0.555);
    float ang = atan(cc.y, cc.x), rad = length(cc);

    // リーチ：まわりを沈め、真ん中のリールへ向かう朱の集中線
    col *= 1.0 - 0.55 * uReach;
    if (uReach > 0.001) {
      float seg = floor(ang / 6.2832 * 64.0), hs = hash(vec2(seg, 3.0));
      float line = step(0.55, hs) * step(abs(fract(ang / 6.2832 * 64.0) - 0.5), 0.10 + 0.3 * hs);
      float reach = step(0.42 + 0.35 * fract(hs * 7.0 + uTime * 1.3), rad);
      col = mix(col, SHU * (0.9 + 0.5 * sin(uTime * 12.0)), line * reach * uReach * 0.8);
    }
    // 中当たり：川から上がる灯りで、画面の下が温まる
    col += vec3(0.55, 0.22, 0.03) * uWin * step(1.5, uTier) * step(uTier, 2.5) * smoothstep(0.75, 0.0, p.y) * 0.5;
    // 大あたり：朱と濃い朱の扇が回り、花火が上がる
    if (uBurst > 0.001) {
      // 太さのまちまちな集中線（金）が、朱の地の上をゆっくり回る
      float av = ang / 6.2832 * 46.0 + uTime * 0.12, hs2 = hash(vec2(floor(av), 11.0));
      float fan = step(0.5, hs2) * step(abs(fract(av) - 0.5), 0.12 + 0.34 * fract(hs2 * 5.0)) * step(0.30 + 0.25 * fract(hs2 * 9.0), rad);
      vec3 bc = mix(SHU * (0.50 + 0.45 * smoothstep(1.3, 0.0, rad)), KIN * 1.5, fan);
      col = mix(col, bc, uBurst);
      for (int k = 0; k < 3; k++) {
        float fk = float(k), cyc = uTime * 0.62 + fk * 0.37, n = floor(cyc), t = fract(cyc);
        vec2 fc = vec2(0.22 + 1.5 * hash(vec2(n, fk)), 0.60 + 0.30 * hash(vec2(fk, n)));
        vec2 q = p - fc; float r = length(q), a = atan(q.y, q.x);
        float R = 0.30 * (1.0 - pow(1.0 - t, 3.0));
        float spoke = step(abs(fract(a / 6.2832 * 14.0) - 0.5), 0.14);
        float ring = step(abs(r - R), 0.012) + step(abs(r - R * 0.6), 0.009);
        col = mix(col, mix(KIN * 1.9, KINARI * 1.2, step(0.5, fract(fk * 0.5 + n * 0.5))), spoke * ring * step(t, 0.8) * uBurst);
      }
    }

    // 小クルーンの抽選のあいだ：地を沈めて皿の絵の場所をあけ、リールは左上へ小さく寄せる（スロットは、そのまま回り続ける）
    float rk = mix(1.0, 0.37, uCroon);
    vec2 rc0 = mix(vec2(0.90, 0.555), vec2(0.335, 0.735), uCroon);
    col *= 1.0 - 0.78 * uCroon * step(0.2, p.y) * step(p.x, 1.615);

    // ---- リール（行灯のように、裏から灯した紙）----
    for (int i = 0; i < 3; i++) {
      vec2 c = rc0 + vec2((float(i) - 1.0) * 0.46 * rk, 0.0), hs = vec2(0.205, 0.295) * rk;
      vec2 q = p - c;
      float d = sdRR(q, hs, 0.018 * rk);
      float off = i == 0 ? uOff.x : i == 1 ? uOff.y : uOff.z;
      float vel = i == 0 ? uVel.x : i == 1 ? uVel.y : uVel.z;
      float hot = i == 0 ? uHot.x : i == 1 ? uHot.y : uHot.z;
      col *= 1.0 - 0.7 * step(sdRR(q - vec2(0.012, -0.016) * rk, hs + 0.014 * rk, 0.02 * rk), 0.0); // 枠の影（ぼかさない）
      if (d < 0.0) {
        // 円筒に巻いた帯：上下の端へ向かって図柄がつまり、暗くなる
        float ly = q.y / hs.y;
        float a = asin(clamp(ly * 0.95, -1.0, 1.0));
        float sy = a / 1.2532;
        float lx = clamp(q.x / hs.x * 0.5 + 0.5, 0.004, 0.996);
        vec3 acc = vec3(0.0);
        float jit = hash(gl_FragCoord.xy + float(i) * 17.0) - 0.5;
        for (int s = 0; s < 12; s++) {
          float o = ((float(s) + 0.5 + jit) / 12.0 - 0.5) * vel * 0.016; // 回っているあいだは、流れてぼける
          acc += texture2D(tStrip, vec2((float(i) + lx) / 3.0, (off + sy * 0.924 + o + 0.5) / uK)).rgb; // 0.924 = 真ん中の図柄の縦横が、ちょうど同じ比率に見える倍率
        }
        vec3 rc = acc / 12.0;
        rc *= mix(0.12, 1.0, pow(cos(a), 1.25));
        rc *= mix(0.4, 1.0, smoothstep(0.0, -0.025 * rk, d)); // 枠のきわの影
        rc *= 0.84 + hot * 0.30 * (0.5 + 0.5 * sin(uTime * 14.0));
        rc *= 1.0 - 0.45 * uReach * (i == 1 ? 0.0 : 1.0) * (1.0 - hot); // リーチ中は、回っている真ん中を目立たせる
        col = rc;
      }
      // 枠：墨の太い縁に、内側の細い金。当たりの図柄がそろうと、朱と金で明滅する
      float fr = step(-0.004 * rk, d) * step(d, 0.015 * rk);
      vec3 fc = mix(mix(SUMI * 3.0, SHU * 0.62, uYoi), mix(SHU, KIN * 1.5, step(0.0, sin(uTime * 17.0))), hot); // 宵祭りのあいだは、枠が朱になる
      col = mix(col, fc, fr);
      col = mix(col, KIN * (1.0 + hot * 0.6), step(-0.0095 * rk, d) * step(d, -0.006 * rk));
    }
    // 当たりの線を指す、左右の朱の札
    for (int s = 0; s < 2; s++) {
      float sx = s == 0 ? -1.0 : 1.0;
      vec2 q = vec2((p.x - (rc0.x + sx * 0.695 * rk)) * sx, p.y - rc0.y) / rk;
      float tri = max(abs(q.y) * 0.8 + q.x - 0.016, -q.x - 0.018);
      col = mix(col, SHU * 1.2, step(tri, 0.0));
    }

    // 保留の提灯（上の綱に 4 つ下がる）
    {
      float sag = 0.972 - 0.007 * abs(sin((p.x - 0.21) / 0.30 * 3.14159));
      col = mix(col, KINARI * 0.35, step(abs(p.y - sag), 0.0022) * step(0.045, p.x) * step(p.x, 1.585));
      for (int j = 0; j < 4; j++) {
        vec2 q = p - vec2(0.36 + float(j) * 0.30, 0.925);
        float on = step(float(j) + 0.5, uHold);
        float chase = uWin * step(1.5, uTier) * step(0.0, sin(uTime * 9.0 - float(j) * 1.5708));
        float newest = on * step(uHold, float(j) + 1.5) * uHoldFlash;
        float lit = max(on, chase);
        float d = length(q / vec2(0.034, 0.040)) - 1.0;
        vec3 body = mix(vec3(0.085, 0.030, 0.020), vec3(1.0, 0.50, 0.10) * (1.25 + newest * 1.4) * (1.0 - 0.45 * dot(q, q) / 0.0016), lit);
        body *= 1.0 - 0.28 * step(abs(fract(q.y / 0.0115) - 0.5), 0.12);                    // ひごの筋
        col += vec3(1.0, 0.45, 0.08) * lit * exp(-max(d, 0.0) * 5.0) * (0.22 + newest * 0.5);
        col = mix(col, body, step(d, 0.0));
        col = mix(col, SUMI, step(sdRR(q - vec2(0.0, 0.039), vec2(0.016, 0.006), 0.002), 0.0) + step(sdRR(q + vec2(0.0, 0.039), vec2(0.016, 0.006), 0.002), 0.0));
        col = mix(col, KINARI * 0.35, step(abs(q.x), 0.0018) * step(0.045, q.y) * step(q.y, 0.05));
      }
    }

    // 宵祭りのあいだ：保留の綱に、紅白の小さな提灯が並ぶ。左の滝の前にも、斜めの綱で下がる
    if (uYoi > 0.001) {
      for (int j = 0; j < 6; j++) {
        float fj = float(j);
        vec2 q = p - vec2(j < 5 ? 0.21 + 0.30 * fj : 1.555, 0.938 + 0.002 * sin(uTime * 1.7 + fj * 2.1));
        vec3 paper = mod(fj, 2.0) < 0.5 ? vec3(1.0, 0.24, 0.05) : vec3(1.0, 0.80, 0.52);
        vec3 lc = lantern(col, q, vec2(0.020, 0.025), 1.0, paper);
        lc = mix(lc, KINARI * 0.35, step(abs(q.x), 0.0016) * step(0.028, q.y) * step(q.y, 0.036));
        col = mix(col, lc, uYoi);
      }
      vec2 a = vec2(0.030, 0.845), b = vec2(0.250, 0.500), ab = b - a;
      float ya = 1.0 - uCroon;
      float h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
      vec2 on = a + ab * h - vec2(0.0, 0.035 * sin(h * 3.14159));
      col = mix(col, KINARI * 0.3, step(length(p - on), 0.0022) * uYoi * ya);
      for (int j = 0; j < 4; j++) {
        float fj = float(j), hh = 0.14 + 0.24 * fj;
        vec2 q = p - (a + ab * hh - vec2(0.0, 0.035 * sin(hh * 3.14159) + 0.036 + 0.002 * sin(uTime * 1.5 + fj)));
        vec3 paper = mod(fj, 2.0) < 0.5 ? vec3(1.0, 0.80, 0.52) : vec3(1.0, 0.24, 0.05);
        col = mix(col, lantern(col, q, vec2(0.023, 0.029), 1.0, paper), uYoi * ya);
      }
    }

    // 文字や札などの、あまり変わらない表示（大あたりのあいだは引っ込む）
    vec4 hud = texture2D(tHud, vUv);
    float ha = hud.a * (1.0 - 0.9 * uBurst);
    if (p.y < 0.2 && p.x < 1.6) ha *= 1.0 - max(uFx, uFallsBar);
    vec2 px = vec2(p.x * 512.0, (1.0 - p.y) * 512.0);
    // 宵祭りの札：配当の札と同じ形で、その場所に掛け替わる（上から下へ）
    if (uYoiP > 0.001) {
      vec2 l = (px - vec2(${(PANEL.x - PANEL.w / 2).toFixed(1)}, ${(PANEL.y - PANEL.h / 2).toFixed(1)})) / vec2(${PANEL.w.toFixed(1)}, ${PANEL.h.toFixed(1)});
      if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < uYoiP) {
        vec4 t = texture2D(tYoi, vec2(l.x, 1.0 - l.y));
        hud.rgb = mix(hud.rgb, t.rgb + KINL * 0.32 * uYoiPulse, t.a);
      }
    }
    col = mix(col, hud.rgb * (1.0 - 0.4 * uReach), ha);
    // 天井が近いときの短冊
    if (uNote > 0.001) {
      vec2 l = (px - vec2(${NOTE.x.toFixed(1)}, ${NOTE.y.toFixed(1)})) / vec2(${NOTE.w.toFixed(1)}, ${NOTE.h.toFixed(1)});
      if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) { vec4 t = texture2D(tNote, vec2(l.x, 1.0 - l.y)); col = mix(col, t.rgb * (1.0 - 0.4 * uReach), t.a * uNote * (1.0 - uCroon) * (1.0 - 0.9 * uBurst) * (1.0 - uFalls)); }
    }
    // いまの SJP の枚数（左上の小さな札）。小クルーンと宵祭りのあいだは、場所が無いので出さない
    if (uSjpOn > 0.001) {
      vec2 lp = px - vec2(${SJP_TAG.x.toFixed(1)}, ${SJP_TAG.y.toFixed(1)}), l = lp / vec2(${SJP_TAG.w.toFixed(1)}, ${SJP_TAG.h.toFixed(1)});
      if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) {
        float sa = uSjpOn * (1.0 - uCroon) * (1.0 - uYoi) * (1.0 - 0.9 * uBurst);
        vec4 t = texture2D(tSjpTag, vec2(l.x, 1.0 - l.y));
        col = mix(col, t.rgb * (1.0 - 0.4 * uReach), t.a * sa);
        col = mix(col, KINL, numA(lp, uSjp, vec2(${SJP_TAG.num[0].toFixed(1)}, ${SJP_TAG.num[1].toFixed(1)}), vec2(${SJP_TAG.num[2].toFixed(1)}, ${SJP_TAG.num[3].toFixed(1)})) * sa);
      }
    }
    // 大滝：左の滝の前に、残りの枚数の木札（回転中も読める）。リールの下には、大きな帯（描き文字が出ているあいだは引っ込む）
    if (uFalls > 0.001) {
      float fa = uFalls * (1.0 - uCroon) * (1.0 - 0.9 * uBurst);
      vec2 lp = px - vec2(${FALLS_TAG.x.toFixed(1)}, ${FALLS_TAG.y.toFixed(1)}) + vec2(0.0, (1.0 - uFalls) * 60.0), l = lp / vec2(${FALLS_TAG.w.toFixed(1)}, ${FALLS_TAG.h.toFixed(1)});
      if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) {
        vec4 t = texture2D(tFallsTag, vec2(l.x, 1.0 - l.y));
        col = mix(col, t.rgb * (1.0 - 0.4 * uReach), t.a * fa);
        col = mix(col, SHU * 0.9, numA(lp, uFallsLeft, vec2(${FALLS_TAG.num[0].toFixed(1)}, ${FALLS_TAG.num[1].toFixed(1)}), vec2(${FALLS_TAG.num[2].toFixed(1)}, ${FALLS_TAG.num[3].toFixed(1)})) * fa);
      }
      float ba = uFallsBar * (1.0 - uFx) * (1.0 - uCroon) * (1.0 - 0.9 * uBurst);
      lp = px - vec2(${FALLS_BAR.x.toFixed(1)}, ${FALLS_BAR.y.toFixed(1)}); l = lp / vec2(${FALLS_BAR.w.toFixed(1)}, ${FALLS_BAR.h.toFixed(1)});
      if (ba > 0.001 && l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) {
        vec4 t = texture2D(tFallsBar, vec2(l.x, 1.0 - l.y));
        col = mix(col, t.rgb, t.a * ba);
        vec2 nr = vec2(${FALLS_BAR.num[0].toFixed(1)}, ${FALLS_BAR.num[1].toFixed(1)}), nc = vec2(${FALLS_BAR.num[2].toFixed(1)}, ${FALLS_BAR.num[3].toFixed(1)});
        col = mix(col, SUMI, numA(lp - vec2(2.5, 3.0), uFallsLeft, nr, nc) * ba);
        col = mix(col, KINL * 1.08, numA(lp, uFallsLeft, nr, nc) * ba);
      }
    }

    // 小クルーンの絵：6 つの穴の中身の一覧（並びは皿と同じ）と、まんなかの「抽選中」。玉の行方は映さない（実物の皿で見るもの）。
    // 穴に入って結果が決まると、入った所の札だけが金に光り、ほかは沈む（大きな結果の札は、描き文字として上に重なる）
    if (uCroon > 0.001) {
      float ua = uCroon * (1.0 - 0.9 * uBurst);
      const float R = ${CR_R.toFixed(1)};
      vec2 d = vec2(p.x * 512.0 - ${CR_X.toFixed(1)}, (1.0 - p.y) * 512.0 - ${CR_Y.toFixed(1)}); // まんなかからのずれ（px。下が手前）
      float dl = length(d), wait = step(uCrHole, -0.5);
      col = mix(col, col * 0.4, step(length(d - vec2(5.0, 7.0)), R + 9.0) * ua);
      if (dl < R + 9.0) {
        vec3 dc = mix(SUMI, SHU, step(abs(dl - (R + 4.0)), 2.5));
        if (dl < R) {
          dc = mix(AI * 1.6, AI * 0.7, smoothstep(0.0, R, dl));
          // 待ちの演出：輪の刻みが、ぜんぶ一緒に、ゆっくり息をする（どの穴も指さない）
          float seg = abs(fract(atan(d.y, d.x) / 6.2831853 * 36.0) - 0.5);
          float tick = step(seg, 0.16) * step(R - 13.0, dl) * step(dl, R - 5.0);
          dc = mix(dc, KINARI * (0.35 + 0.65 * wait * (0.5 + 0.5 * sin(uTime * 4.0))), tick);
          dc = mix(dc, KINARI, step(abs(dl - (R - 18.0)), 0.7));
          vec4 t = texture2D(tDish, vec2(0.5 + d.x / (2.0 * R), 0.5 - d.y / (2.0 * R)));
          dc = mix(dc, t.rgb, t.a * wait);
          for (int k = 0; k < 3; k++) { // 字の下の 3 つの点が、順に灯る
            float on = 0.3 + 0.7 * step(0.5, fract(uTime * 0.9 - float(k) * 0.22));
            dc = mix(dc, KINARI * on, step(length(d - vec2((float(k) - 1.0) * 15.0, 30.0)), 3.6) * wait);
          }
        }
        col = mix(col, dc, ua);
      }
      // 穴の中身の札：皿と同じ並び（角度は、皿に付いた向き。右が 0 番で、手前へまわる）
      for (int i = 0; i < ${CROON.HOLES}; i++) {
        float a = float(i) * ${(Math.PI * 2 / CROON.HOLES).toFixed(6)}, hit = step(abs(uCrHole - float(i)), 0.5), beat = 0.5 + 0.5 * sin(uTime * 12.0);
        vec2 tc = vec2(cos(a) * (R + 66.0), sin(a) * (R + 46.0)), hsz = vec2(50.0, 25.0) * (1.0 + hit * (0.14 + 0.05 * beat));
        vec2 l = (d - tc) / hsz;
        float box = max(abs(l.x), abs(l.y));
        col += KINL * hit * ua * (0.35 + 0.35 * beat) * exp(-max(box - 0.9, 0.0) * 9.0) * step(0.9, box); // 入った所のまわりの、金のにじみ
        if (box < 1.0) {
          vec4 t = texture2D(tTags, vec2((float(i) + 0.5 + l.x * 0.5) / ${CROON.HOLES}.0, 0.5 - l.y * 0.5));
          vec3 tcol = t.rgb * (uCrHole > -0.5 && hit < 0.5 ? 0.32 : 1.0) * (1.0 + hit * 0.25 * beat);
          col = mix(col, tcol, t.a * ua);
        }
      }
      // 左の札（この回の枚数、塔の段と枚数）
      vec2 bl = (vec2(p.x * 512.0, (1.0 - p.y) * 512.0) - vec2(${BOARD.x.toFixed(1)}, ${BOARD.y.toFixed(1)})) / vec2(${BOARD.w.toFixed(1)}, ${BOARD.h.toFixed(1)});
      if (bl.x > 0.0 && bl.x < 1.0 && bl.y > 0.0 && bl.y < 1.0) { vec4 t = texture2D(tBoard, vec2(bl.x, 1.0 - bl.y)); col = mix(col, t.rgb, t.a * ua); }
    }

    // オーブの数（右下に 5 つ）
    for (int k = 0; k < 5; k++) {
      vec2 q = p - vec2(1.668 + float(k) * 0.066, 0.068);
      float r = length(q);
      float blink = uTubeFull * step(0.0, sin(uTime * 14.0 - float(k) * 1.2));
      float on = max(step(float(k) + 0.5, uTube), blink);
      vec3 orb = mix(vec3(0.02, 0.035, 0.07), mix(KIN * 1.6, vec3(1.0, 0.80, 0.45), smoothstep(0.022, 0.0, length(q - vec2(-0.005, 0.006)))) * (1.0 + blink), on);
      col = mix(col, KINARI * 0.5, step(r, 0.0275) * (1.0 - 0.9 * uBurst));
      col = mix(col, orb, step(r, 0.0235) * (1.0 - 0.9 * uBurst * (1.0 - on)));
    }

    // 宵祭りの幕：上から下りて、画面ぜんたいを幕の絵に替える（縁は墨と金の細い帯）
    if (uCover > 0.001) {
      float edge = 1.0 - uCover * 1.05;
      if (p.y > edge) {
        col = yoiScene(p);
        col = mix(col, SUMI, step(p.y, edge + 0.02));
        col = mix(col, KIN * 1.3, step(p.y, edge + 0.013) * step(edge + 0.007, p.y));
      }
    }

    // 荷舟のメダルが保護板を流れ落ちているあいだ：落ちてくる所に、白い水の筋をうっすら重ね、下の川に波紋としぶきを出す。
    // 絵柄や字が読みにくくならないよう、薄く・細くしてある（描き文字は、この上に重なる）
    if (uFall > 0.002) {
      float dx = (vUv.x - uFallX) * 2.0;
      float band = smoothstep(0.17, 0.03, abs(dx));
      float sc = 90.0, fh = hash(vec2(floor(vUv.x * sc), 4.0));
      float ff = fract(vUv.y * (1.2 + fh) + uTime * (1.6 + 1.2 * fh) + fh * 9.0);
      float streak = step(0.55, fh) * step(abs(fract(vUv.x * sc) - 0.5), 0.22) * step(ff, 0.35);
      col = mix(col, vec3(0.80, 0.86, 0.90), streak * band * 0.2 * uFall);
      float rr = length(vec2(dx, (vUv.y - 0.05) * 3.2)), ring = 0.0;
      for (int i = 0; i < 3; i++) { float ph = fract(uTime * 0.9 + float(i) / 3.0); ring += smoothstep(0.012, 0.0, abs(rr - ph * 0.42)) * (1.0 - ph); }
      col = mix(col, vec3(0.86, 0.90, 0.92), min(1.0, ring) * step(vUv.y, 0.17) * 0.55 * uFall);
      // しぶき：小さな丸いしずくが、落ちる所から弧を描いて跳ね、小さくなって消える（升目ごとに 1 粒。縁はぼかす）
      float sprayBand = smoothstep(0.3, 0.0, abs(dx)) * smoothstep(0.3, 0.02, vUv.y);
      for (int i = 0; i < 2; i++) {
        vec2 gp = vec2(dx * 9.0 + float(i) * 0.37, vUv.y * 9.0 + float(i) * 0.53), gid = floor(gp);
        float h1 = hash(gid + float(i) * 17.0), h2 = hash(gid + 31.0), ph = fract(uTime * (1.1 + 0.6 * h1) + h2);
        vec2 dc = vec2(0.5) + (vec2(h1, h2) - 0.5) * 0.4 + vec2((h1 - 0.5) * 0.4 * ph, 0.8 * ph * (1.0 - ph) - 0.1);
        vec2 dd = fract(gp) - dc;
        dd.y *= 0.72; dd.x *= 1.0 + 1.6 * smoothstep(0.0, 0.1, dd.y); // 上がすぼまった、しずくの形
        float dr = 0.085 * (1.0 - 0.6 * ph) * step(0.4, h2);
        col = mix(col, vec3(0.90, 0.93, 0.95), smoothstep(dr, dr * 0.5, length(dd)) * sprayBand * (1.0 - ph) * 0.6 * uFall);
      }
    }

    // 描き文字（リーチ、当たりなど）。鼓動に合わせて、決めた点を中心に少し伸び縮みする
    if (uFx > 0.001) {
      vec2 fu = (vUv - uFxPivot) / uFxScale + uFxPivot;
      vec4 f = texture2D(tFx, fu);
      col = col * (1.0 - f.a * uFx) + f.rgb * uFx; // 重ねた絵は、透明度を掛けた色で入っている
    }
    col *= 1.0 - uDark;
    col += vec3(1.0, 0.95, 0.86) * uFlash;
    gl_FragColor = vec4(col, 1.0);
  }`;

// 変わらない表示：題字、保留の札、配当の札、オーブの見出し、遊び方のひとこと
let sharedHud = null;
function hudTexture() {
  if (sharedHud) return sharedHud;
  const [c, ctx] = makeCanvas(FW, FH);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // 題字（右上）
  drawLogo(ctx, 921, 35, 172, true);
  // 保留の札（綱の左端に下がる木札）
  ctx.save(); ctx.translate(64, 40); ctx.rotate(-0.04);
  ctx.fillStyle = INK.sumi; ctx.fillRect(-1, -30, 2, 14);
  ctx.beginPath(); ctx.roundRect(-34, -17, 68, 36, 4); ctx.fillStyle = INK.kinari; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK.sumi; ctx.stroke();
  ctx.font = `400 23px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('保留', 0, 2);
  ctx.restore();
  // 配当の札（右。少しだけ傾けて掛けてある）
  ctx.save(); ctx.translate(921, 248); ctx.rotate(-0.012);
  const bw = 170, bh = 336;
  ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(-bw / 2 + 5, -bh / 2 + 6, bw, bh);
  ctx.fillStyle = INK.kinari; ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
  ctx.fillStyle = INK.shu; ctx.fillRect(-bw / 2, -bh / 2, bw, 40);
  ctx.lineWidth = 3; ctx.strokeStyle = INK.sumi; ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
  ctx.beginPath(); ctx.moveTo(-bw / 2, -bh / 2 + 40); ctx.lineTo(bw / 2, -bh / 2 + 40); ctx.stroke();
  ctx.font = `400 25px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('配  当', 0, -bh / 2 + 21);
  ODDS.WINS.forEach((w, i) => {
    const y = -bh / 2 + 66 + i * 48.5;
    if (i) { ctx.fillStyle = 'rgba(23,19,15,0.25)'; ctx.fillRect(-bw / 2 + 10, y - 24.5, bw - 20, 1.5); }
    ctx.drawImage(symbolCanvas(w.symbol, 128, false), -bw / 2 + 6, y - 23, 46, 46);
    ctx.textAlign = 'right';
    ctx.font = `400 ${w.tier === 3 ? 38 : 33}px ${F_NUM}`; ctx.fillStyle = w.tier === 3 ? INK.shu : INK.sumi;
    ctx.save(); ctx.translate(bw / 2 - 30, y - (w.orb > 0 ? 5 : 0)); ctx.fillText(String(w.pay), 0, 0); ctx.restore();
    ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('枚', bw / 2 - 10, y - (w.orb > 0 ? 1 : -4));
    if (w.orb > 0) { ctx.font = `400 12px ${F_MINCHO}`; ctx.fillStyle = INK.shuDeep; ctx.fillText(w.orb >= 1 ? 'オーブつき' : 'ときどきオーブ', bw / 2 - 10, y + 15); }
    ctx.textAlign = 'center';
  });
  wear(ctx, -bw / 2, -bh / 2, bw, 40, 0.5, 4);
  ctx.restore();
  // オーブの見出し（右下）
  ctx.textAlign = 'left';
  ctx.font = `400 17px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.fillText('オーブ', 838, 448);
  ctx.textAlign = 'right';
  // 「5個で クルーン」：字は同梱の明朝（字はそろっている）、数は枚数と同じ飾り数字で、ひとまわり大きく
  { const tail = '個で クルーン'; ctx.font = `400 13px ${F_MINCHO}`; ctx.fillStyle = 'rgba(239,227,200,0.85)'; ctx.fillText(tail, 1006, 449.5); const w = ctx.measureText(tail).width; ctx.font = `400 19px ${F_NUM}`; ctx.fillStyle = INK.kinari; ctx.fillText(String(ODDS.TUBE_SIZE), 1006 - w - 2.5, 448); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (sharedHud = t);
}

// ---- 演出の部品（いちど描いたら使い回す）----
const partCache = new Map();
const part = (key, make) => { if (!partCache.has(key)) partCache.set(key, make()); return partCache.get(key); };

// 朱の丸い判（小当たり）
function sealSprite() {
  return part('seal', () => {
    const [c, ctx] = makeCanvas(170, 170);
    ctx.translate(85, 85);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.beginPath(); ctx.arc(4, 5, 72, 0, 7); ctx.fill();
    ctx.fillStyle = INK.shu; ctx.beginPath(); ctx.arc(0, 0, 72, 0, 7); ctx.fill();
    ctx.strokeStyle = INK.kinari; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 61, 0, 7); ctx.stroke();
    drawLettering(ctx, 1, 2, 66, WORDS.hit, { style: 'plainKinari', font: F_MINCHO, track: -0.05, sheen: 0 });
    wear(ctx, -85, -85, 170, 170, 0.9, 12); // 判のかすれ
    return c;
  });
}
// 生成りの木札に、墨の枚数
function tagSprite(pay, orb) {
  return part(`tag${pay}${orb}`, () => {
    const w = orb ? 300 : 210, [c, ctx] = makeCanvas(w + 20, 110);
    ctx.translate(10, 10);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.beginPath(); ctx.roundRect(5, 6, w, 84, 6); ctx.fill();
    ctx.fillStyle = INK.kinari; ctx.beginPath(); ctx.roundRect(0, 0, w, 84, 6); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = INK.sumi; ctx.stroke();
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.arc(16, 42, 5, 0, 7); ctx.fill();
    drawLettering(ctx, orb ? 112 : 112, 44, 60, payGlyphs(pay), { style: 'sumi', sheen: 0 });
    if (orb) { ctx.font = `400 26px ${F_DISPLAY}`; ctx.fillStyle = INK.shu; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('＋', 204, 44); ctx.drawImage(symbolCanvas('orb', 128, false), 222, 6, 72, 72); }
    return c;
  });
}
// 朱の祝儀袋（中当たり）
function envelopeSprite() {
  return part('envelope', () => {
    const [c, ctx] = makeCanvas(150, 200);
    ctx.translate(75, 100);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(-55, -80, 118, 172);
    ctx.fillStyle = INK.shu; ctx.fillRect(-60, -88, 118, 172);
    ctx.lineWidth = 4; ctx.strokeStyle = INK.sumi; ctx.strokeRect(-60, -88, 118, 172);
    ctx.fillStyle = INK.shuDeep; ctx.beginPath(); ctx.moveTo(-58, -86); ctx.lineTo(56, -86); ctx.lineTo(-1, -44); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK.kin; ctx.lineWidth = 2.5; ctx.strokeRect(-51, -79, 100, 154);
    drawLettering(ctx, 0, 14, 58, [{ ch: '大' }, { ch: '入', s: 1.04 }], { style: 'plainKinari', font: F_MINCHO, vertical: true, track: 0.02, sheen: 0 });
    return c;
  });
}
// 金の枚数（中・大）
const paySprite = (pay, size) => part(`pay${pay}_${size}`, () => letteringSprite(size, payGlyphs(pay), { style: 'kin', outline: 0.9 }));
const orbPlus = () => part('orbplus', () => {
  const [c, ctx] = makeCanvas(150, 90);
  drawLettering(ctx, 28, 46, 40, '＋', { style: 'kin', outline: 0.9, sheen: 0 });
  ctx.drawImage(symbolCanvas('orb', 128, false), 58, 2, 86, 86);
  return c;
});
// リーチの帯と字
function reachRibbon() {
  return part('ribbon', () => {
    const [c, ctx] = makeCanvas(820, 130);
    ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(800, 15); ctx.lineTo(772, 122); ctx.lineTo(0, 126); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.sumi; ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(808, 5); ctx.lineTo(778, 112); ctx.lineTo(0, 118); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK.kinari; ctx.beginPath(); ctx.moveTo(0, 20); ctx.lineTo(798, 11); ctx.lineTo(796, 16); ctx.lineTo(0, 25); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 107); ctx.lineTo(777, 102); ctx.lineTo(776, 107); ctx.lineTo(0, 112); ctx.closePath(); ctx.fill();
    return c;
  });
}
const reachWord = () => part('reach', () => letteringSprite(118, WORDS.reach, { style: 'shu', track: 0.0, skew: -0.14, rot: -0.035 }));
const bigGlyph = (i) => part('big' + i, () => letteringSprite(168, [{ ...WORDS.big[i], rot: 0 }], { style: 'kin', rot: WORDS.big[i].rot, skew: -0.06 }));
function burstBadge() {
  return part('badge', () => {
    const [c, ctx] = makeCanvas(220, 220);
    ctx.translate(110, 110);
    const star = (r0, r1, n) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r1 : r0, a = (i * Math.PI) / n; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); };
    ctx.save(); ctx.translate(5, 6); star(104, 86, 16); ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fill(); ctx.restore();
    star(104, 86, 16); ctx.fillStyle = INK.sumi; ctx.fill();
    star(97, 81, 16); ctx.fillStyle = INK.kinari; ctx.fill();
    return c;
  });
}
function fullPlate(coins) {
  return part('full' + coins, () => {
    const [c, ctx] = makeCanvas(210, 150);
    ctx.translate(105, 75); ctx.rotate(-0.03);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(-90, -58, 188, 124);
    ctx.fillStyle = INK.shu; ctx.fillRect(-96, -66, 188, 124);
    ctx.lineWidth = 4; ctx.strokeStyle = INK.sumi; ctx.strokeRect(-96, -66, 188, 124);
    ctx.strokeStyle = INK.kinari; ctx.lineWidth = 2; ctx.strokeRect(-89, -59, 174, 110);
    drawLettering(ctx, -2, -30, 40, WORDS.full, { style: 'plainKinari', sheen: 0 });
    drawLettering(ctx, -2, 22, 52, payGlyphs(coins), { style: 'kin', outline: 0.8 });
    return c;
  });
}

// ---- 小クルーンの絵の部品 ----
// まんなかの「抽選中」の字（待っているあいだだけ出る）
let waitTex = null;
function waitTexture() {
  if (waitTex) return waitTex;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK.kinari;
  ctx.font = `400 21px ${F_MINCHO}`; ctx.fillText('ク ル ー ン', 128, 74);
  ctx.fillStyle = 'rgba(239,227,200,0.5)'; ctx.fillRect(84, 90, 88, 1.5);
  ctx.fillStyle = INK.kinari; ctx.font = `400 33px ${F_MINCHO}`; ctx.fillText('抽選中', 128, 122);
  waitTex = new THREE.CanvasTexture(c); waitTex.colorSpace = THREE.SRGBColorSpace;
  return waitTex;
}
// 皿の絵と、穴の中身の札を 6 枚並べた絵（抽選の種類ごとに、いちど作って使い回す）
const croonTexCache = new Map();
function croonTextures(table) {
  if (croonTexCache.has(table)) return croonTexCache.get(table);
  const dish = waitTexture();
  const CW = 192, CH = 96, [c, ctx] = makeCanvas(CW * CROON.HOLES, CH);
  ODDS.CROON[table].forEach((p, i) => {
    ctx.save(); ctx.translate(CW * (i + 0.5), CH / 2);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(-82, -34, 175, 80);
    drawCroonTag(ctx, p, 175, 80);
    ctx.restore();
  });
  const tags = new THREE.CanvasTexture(c); tags.colorSpace = THREE.SRGBColorSpace;
  const t = { dish, tags };
  croonTexCache.set(table, t);
  return t;
}
// 入った穴の中身の、大きな札
function croonTagSprite(p, scale = 1) {
  return part(`ctag${p.kind}${p.coins}${scale}`, () => {
    const w = 300 * scale, h = 128 * scale, [c, ctx] = makeCanvas(w + 40, h + 40);
    ctx.translate(w / 2 + 20, h / 2 + 20);
    ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.beginPath(); ctx.roundRect(-w / 2 + 6, -h / 2 + 8, w, h, h * 0.12); ctx.fill();
    drawCroonTag(ctx, p, w, h);
    return c;
  });
}
// 墨の帯に、生成りの小さな字
function croonNote(text, size = 22) {
  return part(`cnote${text}${size}`, () => {
    const [m, mc] = makeCanvas(8, 8); mc.font = `400 ${size}px ${F_MINCHO}`;
    const w = Math.ceil(mc.measureText(text).width + size * 1.6), h = Math.ceil(size * 1.9), [c, ctx] = makeCanvas(w + 12, h + 12);
    ctx.fillStyle = 'rgba(8,6,4,0.5)'; ctx.fillRect(9, 10, w, h);
    ctx.fillStyle = INK.sumi; ctx.fillRect(4, 4, w, h);
    ctx.strokeStyle = INK.kinari; ctx.lineWidth = 1.5; ctx.strokeRect(8, 8, w - 8, h - 8);
    ctx.font = `400 ${size}px ${F_MINCHO}`; ctx.fillStyle = INK.kinari; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 4 + w / 2, 5 + h / 2);
    return c;
  });
}
// 「大タワー」：1 字ずつ（金の面に朱の縁）
const TALL_WORD = [{ ch: '大', s: 1.22, rot: -0.07, sx: 0.96 }, { ch: 'タ', font: F_BRUSH, s: 1.0, rot: 0.04, sx: 0.95 }, { ch: 'ワ', font: F_BRUSH, s: 1.0, rot: -0.05, sx: 0.95 }, { ch: 'ー', bar: true, len: 0.85, s: 1.0, rot: -0.06 }];
const tallGlyph = (i) => part('tall' + i, () => letteringSprite(150, [{ ...TALL_WORD[i], rot: 0 }], { style: 'kin', rot: TALL_WORD[i].rot, skew: -0.06 }));

// 止まるまでの残り時間から「残りの距離」を返す形で動きを作る（止まる位置と時刻を先に決めるため）
class Reel {
  constructor(pos) { this.pos = pos; this.prev = pos; this.vel = 0; this.spinning = false; this.since = 9; }

  // target：止まる図柄の番号、T：止まるまでの秒数、slow：ゆっくり送る秒数（リーチ。0 なら無し）
  start(target, T, slow = 0) {
    const VMIN = 12, vc = 2.3, Dc = 0.6, D = 0.24, tr = 0.35;
    const rem = (tau, V) => {
      if (slow <= 0) return tau <= D ? (V * tau * tau) / (2 * D) : (V * D) / 2 + V * (tau - D);
      const a = Math.min(tau, slow);
      let r = a <= Dc ? (vc * a * a) / (2 * Dc) : (vc * Dc) / 2 + vc * (a - Dc);
      if (tau > slow) {
        const x = tau - slow;
        r += x < tr ? vc * x + ((V - vc) * x * x) / (2 * tr) : vc * tr + ((V - vc) * tr) / 2 + V * (x - tr);
      }
      return r;
    };
    const A = rem(T, 0), B = rem(T, 1) - A;
    let dist = ((target - this.pos) % K + K) % K;
    while ((dist - A) / B < VMIN) dist += K;
    this.V = (dist - A) / B; this.F = this.pos + dist; this.T = T; this.t = 0; this.rem = rem; this.spinning = true;
  }

  update(dt) {
    this.prev = this.pos;
    if (this.spinning) {
      this.t += dt;
      if (this.t >= this.T) { this.spinning = false; this.since = this.t - this.T; this.pos = this.F; this.base = ((Math.round(this.F) % K) + K) % K; }
      else this.pos = this.F - this.rem(this.T - this.t, this.V);
    } else {
      this.since += dt;
      // 止まった直後の、小さな行きすぎと戻り
      if (this.base !== undefined) this.pos = this.base + 0.055 * Math.exp(-this.since * 13) * Math.sin(this.since * 30);
    }
    this.vel = dt > 0 ? Math.min(40, Math.abs(this.pos - this.prev) / dt) : 0;
    if (!this.spinning && this.since > 0.05) this.vel = 0;
  }
}

let sharedStrip = null;
const fxPlane = new THREE.PlaneGeometry(1, 1), fxTextures = new WeakMap(), fxClear = new THREE.Color();
const fxBlank = new THREE.Texture(); // 板の素材を作るときの仮の絵（絵の有無でシェーダーが作り直されないように）

export class SlotScreen {
  // attract = true：隣の席用。自分で適当に回り続ける（抽選はしない、見た目だけ）
  constructor(renderer, { width = 1024, height = 512, attract = false, seed = 1 } = {}) {
    this.renderer = renderer;
    this.attract = attract;
    let s = seed * 7919;
    this.rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    this.rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.texture = this.rt.texture;
    if (!sharedStrip) sharedStrip = stripTexture(renderer);
    // 描き文字を重ねる絵。隣の席のぶんは半分の大きさ。文字の部品は 1 度だけ GPU へ送り、板に貼って動かす（canvas に描き直して毎フレーム送ると、動くあいだだけ重くなる）
    this.fxRt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.fxScene = new THREE.Scene(); this.fxCam = new THREE.OrthographicCamera(0, FW, FH, 0, -1, 1); this.fxQuads = [];
    this.fx = { sprites: [], t: 0, animEnd: 0, dirty: false, throb: 0, pivot: [0.4, 0.14] };
    this.reels = [0, 1, 2].map(() => new Reel(Math.floor(this.rnd() * K)));
    for (const r of this.reels) r.base = r.pos;
    const u = (this.u = {
      tStrip: { value: sharedStrip }, tHud: { value: hudTexture() }, tFx: { value: this.fxRt.texture }, tDish: { value: null }, tTags: { value: null }, tBoard: { value: null }, uCroon: { value: 0 }, uCrHole: { value: -1 },
      uTime: { value: seed * 3.7 }, uK: { value: K }, uReach: { value: 0 }, uWin: { value: 0 }, uFlash: { value: 0 }, uTier: { value: 1 },
      uHold: { value: 0 }, uHoldFlash: { value: 0 }, uTube: { value: 0 }, uTubeFull: { value: 0 }, uFx: { value: 0 }, uFxScale: { value: 1 }, uFxPivot: { value: new THREE.Vector2(0.4, 0.14) },
      uDark: { value: 0 }, uBurst: { value: 0 }, uFall: { value: 0 }, uFallX: { value: 0.5 },
      tDigits: { value: null }, tSjpTag: { value: null }, tFallsTag: { value: null }, tFallsBar: { value: null }, uSjp: { value: 0 }, uSjpOn: { value: 0 }, uFalls: { value: 0 }, uFallsBar: { value: 0 }, uFallsLeft: { value: 0 },
      tYoi: { value: null }, tNote: { value: null }, uYoi: { value: 0 }, uYoiP: { value: 0 }, uYoiPulse: { value: 0 }, uCover: { value: 0 }, uSky: { value: 0 }, uRays: { value: 0 }, uNote: { value: 0 }, uLamp: { value: new Array(YOI_SHOW.LAMPS).fill(0) },
      uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uHot: { value: new THREE.Vector3() },
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: u, fragmentShader: frag, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.camera = new THREE.Camera();
    this.state = { reach: 0, win: 0, winDur: 1, winT: 9, tier: 0, hot: [0, 0, 0], tubeFull: 0, dark: 0, burstAt: 1e9, flashes: [] };
    this.nextAttract = 1 + this.rnd() * 4;
    this.glow = new THREE.Color(0.1, 0.14, 0.26); // 画面がまわりを照らす色（おおよそ）
    this.dark = 0; // 大あたりの直前の、ひと呼吸の暗転（台の LED も一緒に消す）
    // 小クルーンの絵（自分の席だけ）。中身の一覧はシェーダーが描き、左の札だけ、数が変わったときに描き直す
    this.croon = { on: false, off: 0, table: '', hole: -1, total: 0, shown: 0, tower: null, tall: 0, key: '' };
    if (!attract) {
      const c = document.createElement('canvas'); c.width = BOARD.w; c.height = BOARD.h;
      this.boardCtx = c.getContext('2d', { willReadFrequently: true });
      this.boardTex = new THREE.CanvasTexture(c); this.boardTex.colorSpace = THREE.SRGBColorSpace; this.boardTex.generateMipmaps = false; this.boardTex.minFilter = THREE.LinearFilter;
      u.tBoard.value = this.boardTex;
      this._croonTable('base');
      // 宵祭りの札と、天井の短冊（数が変わったときだけ描き直す）
      const tex = (w, h) => { const [cv, ctx] = makeCanvas(w, h), t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return [ctx, t]; };
      [this.yoiCtx, u.tYoi.value] = tex(PANEL.w, PANEL.h);
      [this.noteCtx, u.tNote.value] = tex(NOTE.w, NOTE.h);
      // 中央クルーンと大滝：数字の絵と、札の地（どれも、いちど送ったら描き直さない）
      const still = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
      u.tDigits.value = still(digitAtlas()); u.tSjpTag.value = still(sjpTagCanvas()); u.tFallsTag.value = still(fallsTagCanvas()); u.tFallsBar.value = still(fallsBarCanvas());
    }
    this.falls = { on: false, bar: false, wait: 0 }; // 大滝：落としている途中か、リールの下の帯を出すか
    // 宵祭り（AT）。phase：off → intro（はじまり）→ play ⇄ judge（続くか）→ end（おわり）→ off
    //   on = 地の絵と札が宵祭りのものか、cover = 幕が下りているか、lamps = 幕の絵の提灯、plan = これから起こすこと（{ t, fn }。t は phase に入ってからの秒数）
    //   held = まだ札に吸い込まれていない上乗せ、lampN = 札に灯っている灯籠、show = 続いたあと、進行が追いつくまで札に出しておく中身
    this.yoi = { view: null, phase: 'off', t: 0, on: false, cover: false, sky: 0, rays: 0, lamps: new Array(YOI_SHOW.LAMPS).fill(0), plan: [], held: [], lampN: 0, lampBusy: 0, show: null, key: '', noteKey: '', told: false };
    this.yoiGlow = 0; // 台の灯りへ渡す、宵祭りの明るさ（0〜1。続くかの場面では、提灯と一緒に落ちる）
  }

  // ---- 宵祭り ----
  // お囃子を鳴らしてよいか（幕の絵のあいだと、大あたりの囃子のあいだは止める）
  get yoiMusic() { const y = this.yoi, st = this.state; return y.on && (y.phase === 'play' || (y.phase === 'intro' && y.t > YOI_SHOW.introSlam[2] + 0.5)) && !(st.win > 0 && st.tier >= 2); }
  _yoiPlan(t, fn) { this.yoi.plan.push({ t: this.yoi.t + t, fn }); }
  _yoiPhase(phase) { const y = this.yoi; y.phase = phase; y.t = 0; y.plan = []; }
  // 毎フレーム：進行のいまの様子（worker から届いた yoi）
  yoiState(view) {
    const y = this.yoi; y.view = view;
    if (!view) return;
    // 知らせを取りこぼしても、画面が宵祭りのまま残ったり、ふだんのまま進んだりしないように合わせる
    // （おわりの絵は、進行が宵祭りを閉じるまで続ける。幕が上がりきる前に閉じられたときは、上がるのを待つ）
    if (!view.active && y.phase !== 'off' && (y.phase !== 'end' || y.t > YOI_SHOW.endLift + 0.4)) this._yoiOff();
    if (view.active && y.phase === 'off') { this._yoiPhase('play'); y.on = true; y.lampN = view.lanterns; }
    if (y.show && view.set >= y.show.set) y.show = null;
  }
  _yoiOff() { const y = this.yoi; this._yoiPhase('off'); y.on = false; y.cover = false; y.rays = 0; y.held = []; y.show = null; y.lampBusy = 0; this._clear('yoi'); this._clear('yoiBig'); }
  // はじまり：幕が下り、藍の夜に提灯が順に灯って、空が宵の色に変わる。「宵祭り」を 1 字ずつ叩きつけてから、幕が上がる
  yoiStart(ev) {
    const y = this.yoi, S = YOI_SHOW, N = S.LAMPS;
    this._yoiPhase('intro'); y.cover = true; y.sky = 0; y.rays = 0; y.lamps.fill(0); y.held = []; y.show = null; y.lampN = 0; y.lampBusy = 0;
    this._clear('yoi'); this._clear('yoiBig');
    this._yoiPlan(0.4, () => { y.on = true; });
    // 提灯から入ったときは、まんなかから外へ灯る。ほかは、左から右へ
    const order = ev.from === 'lantern' ? [3, 2, 4, 1, 5, 0, 6] : [0, 1, 2, 3, 4, 5, 6];
    order.forEach((k, i) => this._yoiPlan(S.introLamp(i), () => { y.lamps[k] = 1.7; y.sky = (i + 1) / N; }));
    if (ev.from === 'seven') this._yoiPlan(S.introSlam[0], () => { y.rays = 1; });
    [[322, 0], [518, 1], [694, 2]].forEach(([x, i]) => this._add('yoiBig', titleGlyph(i), x, 318 + (i === 2 ? 14 : 0), { kind: 'slam', t0: S.introSlam[i], dur: 0.15 }));
    S.introSlam.forEach((t, i) => this._yoiPlan(t + 0.15, () => { this.u.uFlash.value = Math.max(this.u.uFlash.value, i === 2 ? 0.42 : 0.22); }));
    if (ev.from === 'ceiling') this._add('yoiBig', ceilingSeal(), 866, 300, { kind: 'stamp', t0: S.introSlam[2] + 0.5, dur: 0.12, rot: 0.16, scale: 0.9 });
    this._yoiPlan(S.introLift, () => { this._clear('yoiBig'); y.cover = false; });
    this._yoiPlan(S.introLift + 0.45, () => { if (y.phase === 'intro') this._yoiPhase('play'); });
  }
  // 上乗せ：「+5回転」がリールの前に出て、札の残りの数へ吸い込まれる（数は、吸い込まれたときに増える）。10 は金の字で、叩きつける
  yoiAdd(ev) {
    const y = this.yoi, big = ev.spins >= 10, hold = big ? 0.95 : 0.6;
    this._add('yoi', addSprite(ev.spins), 462, 232, { kind: big ? 'slam' : 'pop', dur: big ? 0.15 : 0.14, fly: { x: LEFT_AT[0], y: LEFT_AT[1], at: hold, dur: 0.22 }, life: hold + 0.22 });
    y.held.push({ n: ev.spins, t: hold + 0.2 });
    this.u.uFlash.value = Math.max(this.u.uFlash.value, big ? 0.38 : 0.15);
  }
  // 灯籠が 1 つ灯る：リールの下にぽっと灯って、札の列へ飛ぶ
  yoiLantern(ev) {
    const y = this.yoi, [x, yy] = lanternSlot(Math.min(ev.max, ev.count) - 1);
    this._add('yoi', toroSprite(), 452, 440, { kind: 'pop', dur: 0.12, fly: { x, y: yy, at: 0.3, dur: 0.2, scale: 0.3 }, life: 0.5 });
    y.lampBusy = Math.max(y.lampBusy, 0.5); y.lampTo = ev.count; y.lampAt = 0.48;
  }
  // 灯籠が 10 個そろった：札の灯籠がいっせいに明るくなり、下に「中央への道」の帯と「中央クルーンへ」が出る（このあと centerStart が来る）
  yoiCenter(ev) {
    const y = this.yoi;
    y.lampBusy = 2.3;
    this._add('yoi', centerSprite(), 336, 436, { kind: 'wipe', t0: 0.5, dur: 0.25, life: 1.75 });
    this._add('yoi', croonNote('中央クルーンへ', 28), 690, 432, { kind: 'pop', t0: 0.8, dur: 0.16, life: 1.45 });
    this.yoi.pulseAt = 0.5;
  }
  // 続くか：幕が下り、提灯が外から一つずつ消えていく。最後の 1 つは、結果が出るまで揺れる
  yoiJudge(ev) {
    const y = this.yoi, S = YOI_SHOW;
    this._yoiPhase('judge'); y.cover = true; y.sky = 1; y.rays = 0; y.lamps.fill(1); y.told = false; y.held = [];
    this._clear('yoi'); this._clear('yoiBig');
    [0, 6, 1, 5, 2, 4].forEach((k, i) => this._yoiPlan(S.judgeOut[i], () => { y.lamps[k] = 0; y.sky = 0.3 + 0.7 * (5 - i) / 6; }));
  }
  // 結果。続けば、いっせいに灯って「第○夜」。終われば、最後の灯りも消えて暗くなる（幕は下りたまま、おわりの絵へ続く）
  yoiResult(ev) {
    const y = this.yoi, S = YOI_SHOW;
    if (y.phase !== 'judge') return;
    y.told = true; y.plan = [];
    if (ev.keep) {
      y.lamps.fill(1.9); y.sky = 1; y.rays = 1;
      y.show = { set: ev.set, left: ODDS.YOI.SPINS, sure: false };
      this.u.uFlash.value = Math.max(this.u.uFlash.value, 0.5);
      this._add('yoiBig', nightSprite(ev.set), 512, 318, { kind: 'slam', t0: 0.1, dur: 0.15 });
      this._yoiPlan(S.keepLift, () => { this._clear('yoiBig'); y.cover = false; y.rays = 0; });
      this._yoiPlan(S.keepLift + 0.4, () => { if (y.phase === 'judge') this._yoiPhase('play'); });
    } else { y.lamps.fill(0); y.sky = 0; }
  }
  // おわり：祭りのあとの夜。提灯は消え、川に灯籠が少しだけ残る。合計の枚数が数え上がり、何夜まで続いたかを添える
  yoiEnd(ev) {
    const y = this.yoi, S = YOI_SHOW;
    this._yoiPhase('end'); y.cover = true; y.on = false; y.sky = 0; y.rays = 0; y.lamps.fill(0); y.held = []; y.show = null;
    this._clear('yoi'); this._clear('yoiBig');
    this._add('yoiBig', endLabel(), 318, 300, { kind: 'pop', t0: 0.7, dur: 0.2 });
    this._add('yoiBig', paySprite(ev.total > 0 ? 1 : 0, 124), 600, 296, { kind: 'pop', t0: 0.9, dur: 0.15, rot: -0.03, count: ev.total > 0 ? { to: ev.total, dur: Math.min(1.3, 0.3 + ev.total / 150), make: (n) => paySprite(n, 124) } : null });
    this._add('yoiBig', endNote(ev.sets), 512, 418, { kind: 'wipe', t0: 2.5, dur: 0.3 });
    this._yoiPlan(S.endLift, () => { this._clear('yoiBig'); y.cover = false; });
  }
  // 毎フレーム：予定を進め、札と短冊を（変わったときだけ）描き直し、シェーダーへ渡す
  _yoiUpdate(dt) {
    const y = this.yoi, u = this.u, v = y.view, k = (r) => 1 - Math.exp(-dt * r);
    y.t += dt;
    for (let i = 0; i < y.plan.length; i++) if (y.plan[i].t <= y.t) { const p = y.plan.splice(i--, 1)[0]; p.fn(); }
    // 幕：決まった速さで下り、上がる。下りているあいだは、リールや小クルーンの描き文字を出さない
    const c0 = u.uCover.value;
    u.uCover.value = Math.max(0, Math.min(1, c0 + (y.cover ? 1 : -1) * dt * 3.4));
    const hide = u.uCover.value > 0.5;
    if (hide !== this.fx.hide) { this.fx.hide = hide; this.fx.dirty = true; }
    // 続くかの場面の、最後の 1 つ：消えそうに揺れる
    if (y.phase === 'judge' && !y.told && y.t > YOI_SHOW.judgeOut[5]) y.lamps[3] = Math.sin(y.t * 31) + Math.sin(y.t * 47 + 1) > -1.1 ? 1 : 0.2;
    let lit = 0;
    for (let i = 0; i < y.lamps.length; i++) { if (y.lamps[i] > 1) y.lamps[i] = Math.max(1, y.lamps[i] - dt * 3.5); u.uLamp.value[i] = y.lamps[i]; if (y.lamps[i] >= 0.5) lit++; }
    u.uSky.value += (y.sky - u.uSky.value) * k(9);
    u.uRays.value += (y.rays - u.uRays.value) * k(8);
    u.uYoi.value += ((y.on ? 1 : 0) - u.uYoi.value) * k(14);
    u.uYoiP.value = Math.max(0, Math.min(1, u.uYoiP.value + (y.on ? 1 : -1) * dt * 4));
    u.uYoiPulse.value *= Math.exp(-dt * 7);
    const glow = y.phase === 'play' ? 1 : y.phase === 'intro' || y.phase === 'judge' ? lit / y.lamps.length : 0;
    this.yoiGlow += (glow - this.yoiGlow) * k(6);
    if (!this.yoiCtx) return;
    // 札：上乗せは、吸い込まれたときに数へ足す。灯籠は、飛んできたときに灯る
    if (y.on && v) {
      let held = 0;
      for (let i = 0; i < y.held.length; i++) { const h = y.held[i]; h.t -= dt; if (h.t <= 0) { y.held.splice(i--, 1); u.uYoiPulse.value = 1; } else held += h.n; }
      if (y.lampBusy > 0) {
        y.lampBusy -= dt;
        if (y.lampAt > 0 && (y.lampAt -= dt) <= 0) { y.lampN = y.lampTo; u.uYoiPulse.value = Math.max(u.uYoiPulse.value, 0.6); }
        if (y.pulseAt > 0 && (y.pulseAt -= dt) <= 0) u.uYoiPulse.value = 1;
      } else y.lampN = v.lanterns;
      const d = y.show ? { set: y.show.set, left: y.show.left, sure: y.show.sure, total: v.total, lanterns: y.lampN } : { set: v.set, left: Math.max(0, v.left - held), sure: v.sure, total: v.total, lanterns: y.lampN };
      const key = `${d.set}/${d.left}/${d.total}/${d.lanterns}/${d.sure}`;
      if (key !== y.key) { y.key = key; drawYoiPanel(this.yoiCtx, d); u.tYoi.value.needsUpdate = true; }
    }
    // 天井まで残り 50 回を切ったら、ふだんの画面に短冊を下げる
    const n = v && !v.active && y.phase === 'off' && v.toCeiling > 0 && v.toCeiling < 50 ? v.toCeiling : 0;
    if (n > 0 && n !== y.noteKey) { y.noteKey = n; drawCeilNote(this.noteCtx, n); u.tNote.value.needsUpdate = true; }
    u.uNote.value = Math.max(0, Math.min(1, u.uNote.value + (n > 0 ? 1 : -1) * dt * 3));
  }

  // ---- 小クルーン ----
  // 抽選が始まる（玉が皿へ向かう）
  croonStart(ev) {
    const c = this.croon;
    if (ev.first) { c.total = 0; c.shown = 0; c.tall = 0; }
    c.on = true; c.off = 0; c.hole = -1; this._croonTable(ev.table);
    this._clear('croon');
  }
  // 毎フレーム：塔の進み具合（worker から届いた tower）。玉の位置は受け取らない（液晶には映さない）
  croonState(tw) { this.croon.tower = tw || null; }
  // 入った穴の中身：皿の上に、大きな札で見せる。JP は、枚数ではなく「中央クルーンへ」（このあと centerStart が来る）
  croonResult(ev) {
    const c = this.croon; c.total = ev.total; c.hole = ev.hole;
    this._clear('croon');
    const jp = ev.kind === 'jp', quiet = ev.kind === 'end';
    this._add('croon', croonTagSprite(ev, jp ? 0.8 : 1), CR_X, CR_Y + (jp ? -14 : 0), { kind: quiet ? 'pop' : 'stamp', dur: quiet ? 0.2 : 0.12, rot: -0.045 });
    if (jp) { this._add('croon', croonNote('中央クルーンへ', 26), CR_X, CR_Y + 66, { kind: 'pop', t0: 0.25, dur: 0.18 }); this.u.uFlash.value = Math.max(this.u.uFlash.value, 0.24); }
    if (!quiet) this.u.uFlash.value = Math.max(this.u.uFlash.value, ev.kind === 'tower' || ev.coins >= 80 ? 0.24 : 0.1);
  }
  // 大塔の始まり：画面いっぱいに朱と金の扇が回り、1 字ずつ叩きつける
  croonTall(ev) {
    const c = this.croon; c.tall = 3.0; c.total = ev.coins; this._croonTable('tall');
    this._clear('croon');
    [[300, 0.25], [470, 0.47], [610, 0.63], [744, 0.79]].forEach(([x, t0], i) => this._add('croon', tallGlyph(i), x, 236 + (i ? 12 : 0), { kind: 'slam', t0, dur: 0.15 }));
    this._add('croon', croonNote(`${ev.coins}枚から どこまでも`, 34), 512, 372, { kind: 'pop', t0: 1.25, dur: 0.2 });
    this.croonFlashes = [[0.4, 0.6], [0.62, 0.45], [0.78, 0.45], [0.94, 0.9]]; this.croonFlashT = 0;
  }
  croonEnd(ev) { const c = this.croon; c.total = ev.total; c.off = ODDS.CROON.TIME.total; }

  // 皿の絵と札を、抽選の種類（base / tower / tall）のものに替える
  _croonTable(table) {
    const c = this.croon; if (c.table === table) return;
    c.table = table;
    const t = croonTextures(table); this.u.tDish.value = t.dish; this.u.tTags.value = t.tags;
  }
  _drawBoard(dt) {
    const c = this.croon, ctx = this.boardCtx;
    // 左の札：この回の枚数。塔の抽選では、いまの塔の枚数と段
    const tower = c.table !== 'base', tw = c.tower, bw = 262, bh = 168;
    c.shown += (c.total - c.shown) * Math.min(1, dt * 7); if (Math.abs(c.total - c.shown) < 0.6) c.shown = c.total;
    const n = tower && tw ? tw.n : 0, layers = tower && tw ? Math.min(Math.ceil(n / TOWER.RING), Math.floor(tw.h / TOWER.PITCH + 0.5)) : 0, lim = c.table === 'tall' ? TOWER.TALL : TOWER.FULL;
    const key = c.table + Math.round(c.shown) + '/' + layers;
    if (key === c.key) return;
    c.key = key;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, BOARD.w, BOARD.h);
    ctx.translate(4 + bw / 2, 4 + bh / 2); ctx.rotate(-0.012); ctx.translate(-bw / 2, -bh / 2);
    ctx.fillStyle = 'rgba(8,6,4,0.55)'; ctx.fillRect(5, 6, bw, bh);
    ctx.fillStyle = INK.kinari; ctx.fillRect(0, 0, bw, bh);
    ctx.fillStyle = c.table === 'tall' ? INK.kin : tower ? INK.shu : INK.ai; ctx.fillRect(0, 0, bw, 38);
    ctx.lineWidth = 3; ctx.strokeStyle = INK.sumi; ctx.strokeRect(0, 0, bw, bh); ctx.beginPath(); ctx.moveTo(0, 38); ctx.lineTo(bw, 38); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `400 23px ${F_MINCHO}`; ctx.fillStyle = c.table === 'tall' ? INK.sumi : INK.kinari;
    ctx.fillText(c.table === 'tall' ? '大 タ ワ ー' : tower ? 'メダルタワー' : 'ク ル ー ン', bw / 2, 20);
    ctx.fillStyle = INK.sumi; ctx.textAlign = 'left'; ctx.font = `400 17px ${F_MINCHO}`; ctx.fillText('この回', 16, 62);
    ctx.textAlign = 'right'; ctx.font = `400 ${tower ? 62 : 74}px ${F_NUM}`; ctx.fillStyle = c.total > 0 ? INK.shu : 'rgba(23,19,15,0.35)';
    ctx.fillText(String(Math.round(c.shown)), bw - 50, tower ? 88 : 104);
    ctx.font = `400 24px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('枚', bw - 16, tower ? 100 : 118);
    if (tower) {
      // いま建っている塔：段の数と枚数（せり上がりに合わせて増える）
      ctx.fillStyle = 'rgba(23,19,15,0.25)'; ctx.fillRect(12, 122, bw - 24, 1.5);
      ctx.textAlign = 'left'; ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = INK.sumi; ctx.fillText('いまのタワー', 16, 145);
      ctx.textAlign = 'right'; ctx.font = `400 26px ${F_NUM}`; ctx.fillText(String(layers), bw - 122, 144); ctx.font = `400 15px ${F_MINCHO}`; ctx.fillText('段', bw - 102, 147);
      ctx.font = `400 26px ${F_NUM}`; ctx.fillText(String(layers * TOWER.RING), bw - 36, 144); ctx.font = `400 15px ${F_MINCHO}`; ctx.fillText('枚', bw - 16, 147);
      // 上限までの目盛り
      ctx.fillStyle = 'rgba(23,19,15,0.18)'; ctx.fillRect(16, 158, bw - 32, 4);
      ctx.fillStyle = INK.shu; ctx.fillRect(16, 158, (bw - 32) * Math.min(1, (layers * TOWER.RING) / lim), 4);
    } else { ctx.textAlign = 'center'; ctx.font = `400 15px ${F_MINCHO}`; ctx.fillStyle = 'rgba(23,19,15,0.7)'; ctx.fillText('玉が入ると 当たり', bw / 2, 148); }
    this.boardTex.needsUpdate = true;
  }

  // ---- 中央クルーンと大滝 ----
  // 前ふり：墨の幕が引かれ、「中央クルーン」を 1 字ずつ叩きつけて、「SJP チャレンジ」が滑り込む（このあと、画面は中央のカメラへ切り替わる）
  centerStart(ev) {
    const c = this.croon; c.on = false; c.off = 0;
    this._clear('croon'); this._clear('center');
    this._add('center', centerCurtain(), 512, 262, { kind: 'wipe', dur: 0.18 });
    for (let i = 0; i < CENTER_WORD_N; i++) this._add('center', centerGlyph(i), 512 + (i - (CENTER_WORD_N - 1) / 2) * 124 + (i >= 2 ? 6 : -6), 214 + (i % 2 ? 8 : 0), { kind: 'slam', t0: 0.14 + i * 0.085, dur: 0.14 });
    this._add('center', challengeSprite(), 512, 346, { kind: 'slide', t0: 0.82, dur: 0.26 });
    this.centerFlashes = [[0.28, 0.2], [0.45, 0.2], [0.71, 0.45]]; this.centerFlashT = 0;
  }
  // おわり（席の視点へ戻る）。はずれは、木札で枚数を出す。あたりと SJP は、このあと大滝が始まる（fallsStart）
  centerEnd(ev) {
    this._clear('center');
    if (ev.kind === 'miss' && ev.coins > 0) this._add('center', missTag(ev.coins), 452, 444, { kind: 'pop', t0: 0.25, dur: 0.16, rot: 0.03, life: 2.6 });
  }
  // 毎フレーム：いまの SJP の枚数（表示器と同じ数）と、大滝の様子（worker から届いた falls）
  centerState(sjp, falls) {
    const u = this.u, f = this.falls;
    u.uSjp.value = sjp;
    f.on = !!falls && falls.state !== 'idle';
    if (falls) u.uFallsLeft.value = falls.left;
  }
  // 大滝のはじまり：「大滝」（SJP なら「SJP」）と枚数を、リールの下に叩きつける。そのあとは、残りの枚数の帯に替わる
  fallsStart(ev) {
    this._clear('falls'); this._clear('center');
    if (ev.sjp) this._add('falls', sjpWord(128), 262, 428, { kind: 'slam', t0: 0.1, dur: 0.15, life: 2.5 });
    else [[196, 0.1], [340, 0.26]].forEach(([x, t0], i) => this._add('falls', fallsGlyph(i, 128), x, 424 + i * 8, { kind: 'slam', t0, dur: 0.15, life: 2.5 - t0 }));
    this._add('falls', coinsSprite(ev.coins, 104), 628, 432, { kind: 'pop', t0: 0.55, dur: 0.16, rot: -0.03, life: 1.95 });
    this.centerFlashes = [[0.25, 0.4], [0.41, 0.3]]; this.centerFlashT = 0;
    this.falls.wait = 2.5;
  }

  // ---- 描き文字の部品を並べて動かす ----
  // kind: slam（上から叩きつける）、slide（横から滑り込む）、stamp（判を押す）、pop（はじけて出る）、wipe（左から幕が引かれる）
  // life = 出てから消えるまでの秒数（無ければ、片づけるまで残る）。fly = { x, y, at, dur, scale }：at 秒たったら、その点へ小さくなりながら飛んでいく
  _add(group, img, x, y, { t0 = 0, dur = 0.2, kind = 'pop', rot = 0, scale = 1, count = null, life = 0, fly = null } = {}) {
    const f = this.fx;
    f.sprites.push({ group, img, x, y, t0: f.t + t0, dur, kind, rot, scale, count, life, fly });
    if (life) f.expire = true;
    f.animEnd = Math.max(f.animEnd, f.t + t0 + Math.max(life, dur + (kind === 'slam' ? 0.35 : 0.05) + (count ? count.dur : 0)));
    f.dirty = true;
  }
  _clear(group) {
    const f = this.fx, n = f.sprites.length;
    f.sprites = group ? f.sprites.filter((s) => s.group !== group) : [];
    if (f.sprites.length !== n) f.dirty = true;
    if (!f.sprites.length) f.throb = 0;
  }
  _drawFx() {
    const f = this.fx;
    let used = 0;
    for (const s of f.sprites) {
      const t = f.t - s.t0;
      if (t < 0 || (f.hide && s.group !== 'yoiBig')) continue; // 宵祭りの幕が下りているあいだは、幕の上の字だけを描く
      const u = Math.min(1, t / s.dur), after = Math.max(0, t - s.dur);
      let sc = s.scale, dx = 0, dy = 0, alpha = 1, rot = s.rot, clip = 1;
      if (s.kind === 'slam') { sc *= 1 + 1.5 * (1 - u) ** 2.2 + (u >= 1 ? -0.09 * Math.exp(-after * 14) * Math.cos(after * 34) : 0); alpha = Math.min(1, u * 3); dy = u >= 1 ? 5 * Math.exp(-after * 12) * Math.sin(after * 40) : 0; }
      else if (s.kind === 'slide') { const e = 1 - (1 - u) ** 3; dx = -420 * (1 - e) + (u >= 1 ? 14 * Math.exp(-after * 10) * Math.cos(after * 26) : 0); alpha = Math.min(1, u * 4); }
      else if (s.kind === 'stamp') { sc *= 1 + 0.7 * (1 - u) ** 2; rot += 0.25 * (1 - u); alpha = Math.min(1, u * 2.5); }
      else if (s.kind === 'pop') { sc *= u < 1 ? 1.12 * (1 - (1 - u) ** 3) : 1 + 0.12 * Math.exp(-after * 16) * Math.cos(after * 28); }
      else if (s.kind === 'wipe') clip = 1 - (1 - u) ** 3;
      if (s.fly && t > s.fly.at) { const e = Math.min(1, (t - s.fly.at) / s.fly.dur) ** 2; dx += (s.fly.x - s.x) * e; dy += (s.fly.y - s.y) * e; sc *= 1 + ((s.fly.scale ?? 0.22) - 1) * e; }
      let img = s.img;
      // 枚数が数え上がる
      if (s.count) { const cu = Math.min(1, after / s.count.dur); img = s.count.make(cu >= 1 ? s.count.to : Math.max(1, Math.floor(s.count.to * cu))); if (cu < 1) sc *= 1 + 0.05 * Math.sin(after * 50); }
      const q = (this.fxQuads[used] ||= this._fxQuad()), w = img.width * sc, h = img.height * sc, back = (w * (1 - clip)) / 2; used++;
      q.visible = true; q.renderOrder = used;
      q.material.map = this._fxTexture(img, q, !!s.count); q.material.map.repeat.x = clip; q.material.opacity = alpha;
      // 液晶の絵は下向きが正、板は上向きが正。clip は、左の端を止めたまま右へ開く
      q.position.set(s.x + dx - Math.cos(rot) * back, FH - (s.y + dy - Math.sin(rot) * back), 0); q.rotation.z = -rot; q.scale.set(w * clip, h, 1);
    }
    for (let i = used; i < this.fxQuads.length; i++) this.fxQuads[i].visible = false;
    const r = this.renderer, prev = r.getRenderTarget(), pa = r.getClearAlpha(); r.getClearColor(fxClear);
    r.setRenderTarget(this.fxRt); r.setClearColor(0x000000, 0); r.clear(); r.render(this.fxScene, this.fxCam);
    r.setRenderTarget(prev); r.setClearColor(fxClear, pa);
  }
  _fxQuad() {
    const q = new THREE.Mesh(fxPlane, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, map: fxBlank }));
    q.frustumCulled = false; this.fxScene.add(q); return q;
  }
  // 部品の絵 → テクスチャ。数え上がる枚数の絵は次々に替わるので、板ごとに 1 枚だけ持ち、替わったら捨てる
  _fxTexture(img, q, counting) {
    if (fxTextures.has(img)) return fxTextures.get(img);
    if (counting && q.userData.img === img) return q.userData.tex;
    const t = new THREE.CanvasTexture(img); t.colorSpace = THREE.SRGBColorSpace;
    if (!counting) { fxTextures.set(img, t); return t; }
    if (q.userData.tex) q.userData.tex.dispose();
    q.userData.img = img; q.userData.tex = t; return t;
  }

  // ---- 進行からの知らせ ----
  // 荷舟のメダルが、保護板の上を流れ落ちている（x = 落ちている所。台の座標）。呼ばれなくなると、少しして消える
  splash(x) {
    this.fallX = Math.max(0.04, Math.min(0.96, x / L.LCD_W + 0.5)); this.fallT = 0.7;
    if (this.u.uFall.value < 0.05) this.u.uFallX.value = this.fallX;
  }

  spin(ev) {
    const t = ev.times;
    this.reels[0].start(ev.stops[0], t[0]);
    this.reels[2].start(ev.stops[2], t[2]);
    this.reels[1].start(ev.stops[1], t[1], ev.reach ? t[1] - t[2] - 0.15 : 0);
    const st = this.state;
    st.hot = [0, 0, 0]; st.win = 0; st.reach = 0; st.burstAt = 1e9; st.dark = 0;
    this._clear('main');
    this.spinInfo = ev;
  }
  // リーチ：墨の帯が左から引かれ、朱の字が滑り込む。真ん中のリールが止まるまで、鼓動のように伸び縮みする
  reach() {
    const st = this.state;
    st.reach = 1; st.hot = [0.55, 0, 0.55];
    this._clear('main');
    this._add('main', reachRibbon(), 400, 448, { kind: 'wipe', dur: 0.22 });
    this._add('main', reachWord(), 392, 438, { kind: 'slide', t0: 0.08, dur: 0.3 });
    this.fx.throb = 1; this.fx.pivot = [0.38, 0.14];
    this.u.uFlash.value = 0.25;
  }
  win(ev) {
    const st = this.state, tier = ev.tier;
    st.reach = 0; st.win = 1; st.winDur = ODDS.TIME.celebrate[tier]; st.winT = 0; st.tier = tier; st.hot = [1, 1, 1];
    this.u.uTier.value = tier;
    this._clear('main');
    this.fx.throb = 0;
    if (tier === 1 && ev.yoi) {
      // 宵祭りの小当たり：次の回転まで 0.6 秒しかないので、金の枚数だけを、ぱっと出す（灯籠の当たりは、灯籠が灯る。yoiLantern）
      st.winDur = ODDS.YOI.TIME.win;
      if (!ev.lantern) {
        this._add('main', paySprite(ev.pay, 96), ev.orb ? 400 : 452, 438, { kind: 'pop', dur: 0.1, rot: -0.03 });
        if (ev.orb) this._add('main', orbPlus(), 600, 442, { kind: 'pop', t0: 0.08, dur: 0.12, scale: 0.8 });
      }
      st.flashes = [[0.02, 0.1]];
    } else if (tier === 1) {
      // 小：判をひとつ押して、木札で枚数を出す。画面は光らせない
      this._add('main', sealSprite(), 236, 436, { kind: 'stamp', dur: 0.1, rot: -0.2 });
      this._add('main', tagSprite(ev.pay, ev.orb), ev.orb ? 500 : 452, 444, { kind: 'pop', t0: 0.16, dur: 0.16, rot: 0.035 });
      st.flashes = [[0.1, 0.12]];
    } else if (tier === 2) {
      // 中：ひと呼吸おいて祝儀袋がはじけ、金の枚数が滑り込む。提灯が順に灯る
      this._add('main', envelopeSprite(), 214, 414, { kind: 'pop', t0: 0.18, dur: 0.2, rot: -0.1 });
      this._add('main', paySprite(ev.pay, 124), 500, 432, { kind: 'slide', t0: 0.5, dur: 0.3, rot: -0.03 });
      if (ev.orb) this._add('main', orbPlus(), 742, 440, { kind: 'pop', t0: 0.95, dur: 0.18 });
      st.flashes = [[0.18, 0.5]];
      this.fx.throb = 0.5; this.fx.pivot = [0.48, 0.15];
    } else {
      // 大：いちど暗転して黙り、1 字ずつ叩きつける。そのあと朱の扇が回り、花火が上がって、枚数が数え上がる
      st.dark = 0.42;
      [[162, 0.42], [348, 0.66], [520, 0.84], [676, 1.02]].forEach(([x, t0], i) => this._add('main', bigGlyph(i), x, 398 + (i ? 10 : 0), { kind: 'slam', t0, dur: 0.15 }));
      this._add('main', burstBadge(), 912, 392, { kind: 'pop', t0: 1.5, dur: 0.2 });
      this._add('main', paySprite(1, 74), 912, 390, { kind: 'pop', t0: 1.55, dur: 0.15, rot: -0.06, count: { to: ev.pay, dur: 1.3, make: (n) => paySprite(n, 74) } });
      if (ev.orb) this._add('main', orbPlus(), 800, 478, { kind: 'pop', t0: 3.0, dur: 0.18, scale: 0.75 });
      st.flashes = [[0.57, 0.7], [0.81, 0.5], [0.99, 0.5], [1.17, 1.0]];
      st.burstAt = 1.2;
      this.fx.pivot = [0.42, 0.2];
    }
  }
  lose() { this.state.reach = 0; this.state.hot = [0, 0, 0]; this._clear('main'); }
  idle() { const st = this.state; st.hot = [0, 0, 0]; st.win = 0; st.burstAt = 1e9; this._clear('main'); }
  setHold(n, flash = false) { this.u.uHold.value = n; if (flash) this.u.uHoldFlash.value = 1; }
  setTube(n) { this.u.uTube.value = n; }
  // 筒がいっぱい：右下のオーブの数の上に、朱の札を出す（リールの演出とは別の場所なので、重ならない）
  tubeFull(ev) {
    this.state.tubeFull = ev.duration;
    this._clear('tube');
    this._add('tube', fullPlate(ev.coins), 920, 372, { kind: 'pop', dur: 0.2 });
    this.u.uFlash.value = 0.3;
  }

  // 隣の席：それらしく回り続ける
  _attract(dt) {
    this.nextAttract -= dt;
    if (this.nextAttract > 0 || this.reels.some((r) => r.spinning)) return;
    const rnd = this.rnd, T = ODDS.TIME;
    if (this.pendingEnd) { this.pendingEnd = false; this.idle(); this.nextAttract = 0.6 + rnd() * 5; this.setHold(Math.floor(rnd() * 3)); return; }
    const u = rnd(), sym = Math.floor(rnd() * SYMBOLS.length);
    const find = (r, s) => STRIPS[r].indexOf(s);
    let stops, reach = false, tier = 0;
    if (u < 0.16) { reach = true; tier = sym <= 1 ? 2 : 1; stops = [find(0, sym), find(1, sym), find(2, sym)]; }
    else if (u < 0.3) { reach = true; stops = [find(0, sym), (find(1, sym) + 1) % K, find(2, sym)]; }
    else { stops = [Math.floor(rnd() * K), Math.floor(rnd() * K), 0]; do { stops[2] = Math.floor(rnd() * K); } while (STRIPS[2][stops[2]] === STRIPS[0][stops[0]]); }
    const t1 = reach ? T.stop2 + T.reach[tier] : T.stop3;
    this.spin({ stops, times: [T.stop1, t1, T.stop2], reach, tier });
    this.attractPlan = { reach, tier, t: 0, mark: 0, t1, pay: tier ? ODDS.WINS.find((w) => SYMBOLS.indexOf(w.symbol) === sym).pay : 0 };
  }

  render(dt) {
    const u = this.u, st = this.state, f = this.fx;
    if (this.attract) {
      this._attract(dt);
      const p = this.attractPlan;
      if (p) {
        p.t += dt;
        if (p.mark === 0 && p.t >= ODDS.TIME.stop2) { p.mark = 1; if (p.reach) this.reach(); }
        if (p.mark === 1 && p.t >= p.t1) {
          p.mark = 2; this.attractPlan = null;
          if (p.tier) { this.win({ tier: p.tier, pay: p.pay, orb: false }); this.nextAttract = ODDS.TIME.celebrate[p.tier]; this.pendingEnd = true; }
          else { this.lose(); this.nextAttract = 0.5 + this.rnd() * 6; }
        }
      }
    }
    u.uTime.value += dt;
    this.reels.forEach((r, i) => { r.update(dt); u.uOff.value.setComponent(i, ((r.pos % K) + K) % K); u.uVel.value.setComponent(i, r.vel); });
    const k = 1 - Math.exp(-dt * 8);
    u.uReach.value += (st.reach - u.uReach.value) * k;
    if (st.win > 0) {
      st.win = Math.max(0, st.win - dt / st.winDur);
      const t0 = st.winT; st.winT += dt;
      for (const [ft, amp] of st.flashes) if (t0 < ft && st.winT >= ft) u.uFlash.value = Math.max(u.uFlash.value, amp);
    }
    u.uWin.value += ((st.win > 0 ? Math.min(1, st.win * 4) : 0) - u.uWin.value) * k;
    // 暗転（大あたりの直前）と、そのあとの扇
    if (st.dark > 0) st.dark -= dt;
    this.dark += ((st.dark > 0 ? 1 : 0) - this.dark) * (1 - Math.exp(-dt * 30));
    u.uDark.value = this.dark * 0.9;
    const burst = Math.max(st.win > 0 && st.winT >= st.burstAt ? Math.min(1, st.win * 6) : 0, this.croon.tall > 0 ? Math.min(1, this.croon.tall * 2.5, (3.0 - this.croon.tall) * 4) : 0);
    u.uBurst.value += (burst - u.uBurst.value) * (1 - Math.exp(-dt * 10));
    u.uFlash.value *= Math.exp(-dt * 7);
    this.fallT = Math.max(0, (this.fallT || 0) - dt);
    u.uFall.value += ((this.fallT > 0 ? 1 : 0) - u.uFall.value) * (1 - Math.exp(-dt * 5));
    u.uFallX.value += ((this.fallX ?? 0.5) - u.uFallX.value) * (1 - Math.exp(-dt * 6));
    u.uHoldFlash.value *= Math.exp(-dt * 4);
    if (st.tubeFull > 0) { st.tubeFull -= dt; if (st.tubeFull <= 0) this._clear('tube'); }
    u.uTubeFull.value += ((st.tubeFull > 0 ? 1 : 0) - u.uTubeFull.value) * k;
    for (let i = 0; i < 3; i++) u.uHot.value.setComponent(i, u.uHot.value.getComponent(i) + (st.hot[i] - u.uHot.value.getComponent(i)) * k);
    // 小クルーンの絵：抽選のあいだだけ描く。終わると、少し結果を見せてから引っ込む
    {
      const c = this.croon;
      if (c.off > 0) { c.off -= dt; if (c.off <= 0) { c.on = false; this._clear('croon'); } }
      if (c.tall > 0) {
        c.tall -= dt;
        const t0 = this.croonFlashT; this.croonFlashT += dt;
        for (const [ft, amp] of this.croonFlashes || []) if (t0 < ft && this.croonFlashT >= ft) u.uFlash.value = Math.max(u.uFlash.value, amp);
        if (c.tall <= 0) this._clear('croon');
      }
      u.uCroon.value += ((c.on ? 1 : 0) - u.uCroon.value) * (1 - Math.exp(-dt * 7));
      if (this.boardCtx && u.uCroon.value > 0.004) {
        this._drawBoard(dt);
        u.uCrHole.value = c.hole;
      }
    }
    // 中央クルーンの前ふりと、大滝
    {
      const fl = this.falls, on = fl.on && !this.attract;
      if (this.centerFlashes) { const t0 = this.centerFlashT; this.centerFlashT += dt; for (const [ft, amp] of this.centerFlashes) if (t0 < ft && this.centerFlashT >= ft) u.uFlash.value = Math.max(u.uFlash.value, amp); if (this.centerFlashT > 2) this.centerFlashes = null; }
      if (fl.wait > 0) fl.wait -= dt;
      u.uFalls.value += ((on ? 1 : 0) - u.uFalls.value) * (1 - Math.exp(-dt * 5));
      u.uFallsBar.value += ((on && fl.wait <= 0 ? 1 : 0) - u.uFallsBar.value) * (1 - Math.exp(-dt * 8));
      u.uSjpOn.value = this.attract ? 0 : 1;
    }
    this._yoiUpdate(dt);
    // 描き文字：動いているあいだだけ描き直す
    f.t += dt;
    if (f.expire) { const n = f.sprites.length; f.sprites = f.sprites.filter((s) => !s.life || f.t < s.t0 + s.life); f.expire = f.sprites.some((s) => s.life); if (f.sprites.length !== n) f.dirty = true; }
    if (f.dirty || f.t < f.animEnd) { this._drawFx(); f.dirty = false; }
    u.uFx.value += ((f.sprites.length ? 1 : 0) - u.uFx.value) * (1 - Math.exp(-dt * 18));
    u.uFxPivot.value.set(f.pivot[0], f.pivot[1]);
    u.uFxScale.value = 1 + f.throb * 0.035 * Math.max(0, Math.sin(u.uTime.value * 12.1)) ** 2;
    // まわりを照らす色（ふだんは暗い藍、リーチは朱、当たりは電球色）
    const w = u.uWin.value * (st.tier >= 2 ? 1 : 0.3), fl = u.uFlash.value;
    const yg = this.yoiGlow; // 宵祭りのあいだは、提灯の色
    this.glow.setRGB(0.10 + 0.9 * w + 0.75 * u.uReach.value + fl + 0.5 * yg, 0.14 + 0.5 * w + 0.05 * u.uReach.value + fl + 0.04 * yg, 0.26 - 0.1 * w - 0.2 * u.uReach.value + fl * 0.8 - 0.14 * yg).multiplyScalar(1 - this.dark);

    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.camera);
    r.setRenderTarget(prev);
  }
}

// 液晶パネルの素材：自分で光り、斜めから見ると暗くなり、近くで見ると画素の格子がうっすら見える
export function lcdMaterial(texture, { width = 1024, height = 512, gain = 1.15 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: texture }, uRes: { value: new THREE.Vector2(width, height) }, uGain: { value: gain } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform vec2 uRes; uniform float uGain; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb;
        // 画素の格子（遠いと見えない）
        vec2 px = vUv * uRes;
        float fw = max(fwidth(px.x), fwidth(px.y));
        vec2 g = abs(fract(px) - 0.5);
        float grid = 1.0 - 0.16 * smoothstep(0.34, 0.5, max(g.x, g.y)) * smoothstep(0.55, 0.2, fw);
        // バックライトのむら（四隅がわずかに暗い）と、黒浮き
        vec2 d = vUv - 0.5;
        float edge = 1.0 - 0.22 * smoothstep(0.25, 0.75, length(d * vec2(1.0, 1.25)));
        float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float view = mix(0.35, 1.0, pow(ndv, 0.75)); // 斜めから見ると暗い
        c = (c * grid + vec3(0.006, 0.007, 0.010)) * edge * view * uGain;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
