// 枚数の表示器：7セグメント LED。台の奥の壁に付く。
import * as THREE from 'three';

// セグメントの並び：a 上、b 右上、c 右下、d 下、e 左下、f 左上、g 中
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

function segPath(ctx, seg, w, h, t) {
  const g = t * 0.14, hh = h / 2;
  const hor = (y) => { ctx.moveTo(t * 0.5 + g, y); ctx.lineTo(t + g, y - t / 2); ctx.lineTo(w - t - g, y - t / 2); ctx.lineTo(w - t * 0.5 - g, y); ctx.lineTo(w - t - g, y + t / 2); ctx.lineTo(t + g, y + t / 2); ctx.closePath(); };
  const ver = (x, y0, y1) => { ctx.moveTo(x, y0 + t * 0.5 + g); ctx.lineTo(x + t / 2, y0 + t + g); ctx.lineTo(x + t / 2, y1 - t - g); ctx.lineTo(x, y1 - t * 0.5 - g); ctx.lineTo(x - t / 2, y1 - t - g); ctx.lineTo(x - t / 2, y0 + t + g); ctx.closePath(); };
  ctx.beginPath();
  if (seg === 'a') hor(t / 2);
  if (seg === 'g') hor(hh);
  if (seg === 'd') hor(h - t / 2);
  if (seg === 'f') ver(t / 2, 0, hh);
  if (seg === 'b') ver(w - t / 2, 0, hh);
  if (seg === 'e') ver(t / 2, hh, h);
  if (seg === 'c') ver(w - t / 2, hh, h);
}

export class SegmentDisplay {
  // digits 桁。color は点灯色
  constructor(renderer, { digits = 5, color = '#ff5a1e', w = 9.2, h = 2.5 } = {}) {
    this.digits = digits;
    this.color = color;
    this.value = -1;
    const cv = (this.canvas = document.createElement('canvas'));
    cv.width = 640; cv.height = Math.round((640 * h) / w);
    this.ctx = cv.getContext('2d');
    const tex = (this.texture = new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.material = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(3.2, 3.2, 3.2) });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.material);
    this.set(0);
  }

  set(v) {
    v = Math.max(0, Math.min(10 ** this.digits - 1, Math.floor(v)));
    if (v === this.value) return;
    this.value = v;
    const { ctx, canvas: cv, digits } = this;
    const W = cv.width, H = cv.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050101'; ctx.fillRect(0, 0, W, H);
    const pad = H * 0.14, dh = H - pad * 2, dw = dh * 0.56, gap = dh * 0.2, t = dh * 0.125, x0 = (W - dw * digits - gap * (digits - 1)) / 2; // 桁は詰めて、窓のまんなかに並べる
    const s = String(v);
    for (let i = 0; i < digits; i++) {
      const ch = s[i - (digits - s.length)];
      const on = ch === undefined ? '' : DIGITS[+ch];
      ctx.setTransform(1, 0, -0.09, 1, x0 + i * (dw + gap) + dh * 0.045, pad);
      for (const seg of 'abcdefg') {
        segPath(ctx, seg, dw, dh, t);
        if (on.includes(seg)) {
          ctx.shadowColor = this.color; ctx.shadowBlur = t * 1.6;
          ctx.fillStyle = this.color; ctx.fill();
          ctx.shadowBlur = 0;
          // 中心は白っぽく飛ぶ
          ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = '#140807'; ctx.fill();
        }
      }
    }
    this.texture.needsUpdate = true;
  }
}
