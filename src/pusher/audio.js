// 音：すべてその場で合成する（素材ファイルは使わない）。
// 金属の音は「いくつもの高い響きが、それぞれ違う速さで消える」ことと「細かく数回はねる」ことで作る。
export class PusherAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastPlay = 0;
    this.playedThisFrame = 0;
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  // 最初の操作のあとで呼ぶ
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const master = (this.master = ctx.createGain());
    master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.12;
    // 全体の音量。圧縮の後ろで下げるので、音のバランスは変わらない
    const out = ctx.createGain(); out.gain.value = 0.25;
    master.connect(comp); comp.connect(out); out.connect(ctx.destination);
    // 筐体の中で響く短い残響
    const conv = ctx.createConvolver();
    conv.buffer = this._impulse(0.55, 0.11);
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    this.send = ctx.createGain(); this.send.gain.value = 1;
    this.send.connect(conv); conv.connect(wet); wet.connect(master);

    let seed = 9001;
    const rnd = (this._rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296));
    this.bank = {
      pile: Array.from({ length: 10 }, () => this._clink({ rnd, f0: 5200 + rnd() * 3600, tau: 0.012 + rnd() * 0.02, chatter: rnd() < 0.5 ? 1 : 0, dur: 0.16 })),
      ring: Array.from({ length: 8 }, () => this._clink({ rnd, f0: 4600 + rnd() * 3200, tau: 0.045 + rnd() * 0.06, chatter: 1 + Math.floor(rnd() * 3), dur: 0.42 })),
      hopper: Array.from({ length: 6 }, () => this._clink({ rnd, f0: 4200 + rnd() * 2600, tau: 0.035 + rnd() * 0.04, chatter: 2 + Math.floor(rnd() * 2), dur: 0.5, body: 1 })),
      dull: Array.from({ length: 4 }, () => this._clink({ rnd, f0: 3000 + rnd() * 1500, tau: 0.012, chatter: 1, dur: 0.25, body: 0.7, bright: 0.35 })),
      slot: Array.from({ length: 4 }, () => this._slot(rnd)),
      ball: Array.from({ length: 4 }, () => this._thud(rnd)),
    };
    this._motor();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  _impulse(dur, tau) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate;
        const w = Math.random() * 2 - 1;
        // 時間とともに高い音から消える
        const k = Math.min(1, 0.9 * Math.exp(-t / 0.08) + 0.12);
        lp += (w - lp) * k;
        // 初期反射（金属とガラスの箱）
        const early = t < 0.02 ? 1.6 : 1;
        d[i] = lp * Math.exp(-t / tau) * early * 0.5;
      }
    }
    return buf;
  }

  // メダルの「チン／カチャ」。f0 = いちばん低い響き、tau = 消える速さ、chatter = はね返りの回数
  _clink({ rnd, f0, tau, chatter = 0, dur = 0.2, body = 0, bright = 1 }) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const one = new Float32Array(n);
    // 円板の響き：整数倍にならない高い部分音。各部分音はわずかにずれた2本で、うなりが出る
    const ratios = [1, 1.52, 2.09, 2.74, 3.43, 4.31];
    const parts = [];
    ratios.forEach((r, k) => {
      const f = f0 * r * (1 + (rnd() - 0.5) * 0.03);
      if (f > sr * 0.46) return;
      const a = (Math.pow(k + 1, -0.55) * (0.55 + rnd() * 0.6)) * (k > 2 ? bright : 1);
      const t = tau * (1.25 - k * 0.14) * (0.8 + rnd() * 0.4);
      const split = 1 + (0.002 + rnd() * 0.006);
      parts.push([f, a, t, rnd() * 6.28], [f * split, a * 0.7, t * 0.9, rnd() * 6.28]);
    });
    if (body) {
      // 受け皿（鉄板）の低めの響き
      for (let k = 0; k < 5; k++) parts.push([650 + rnd() * 2600, body * (0.25 + rnd() * 0.3), 0.03 + rnd() * 0.09, rnd() * 6.28]);
    }
    for (const [f, a, t, ph] of parts) {
      const w = (2 * Math.PI * f) / sr;
      for (let i = 0; i < n; i++) one[i] += a * Math.sin(w * i + ph) * Math.exp(-i / sr / t);
    }
    // 当たった瞬間の「カッ」：ごく短い雑音
    let hp = 0, prev = 0;
    for (let i = 0; i < Math.min(n, sr * 0.006); i++) {
      const w = rnd() * 2 - 1;
      hp = 0.82 * (hp + w - prev); prev = w;
      one[i] += hp * 1.3 * bright * Math.exp(-i / sr / 0.0009);
    }
    // はね返り：数ミリ秒おきに小さく繰り返す
    const hits = [[0, 1]];
    let t = 0, amp = 1;
    for (let c = 0; c < chatter; c++) {
      t += 0.007 + rnd() * 0.02 * (1 - c * 0.2);
      amp *= 0.45 + rnd() * 0.25;
      hits.push([Math.floor(t * sr), amp]);
    }
    let peak = 0;
    for (const [off, a] of hits) for (let i = 0; i + off < n; i++) d[i + off] += one[i] * a;
    for (let i = 0; i < n; i++) {
      d[i] *= Math.min(1, (n - i) / (sr * 0.01)); // 終わりを滑らかに
      peak = Math.max(peak, Math.abs(d[i]));
    }
    for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
    return buf;
  }

  // 投入口をメダルが滑る音
  _slot(rnd) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * 0.16);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let b1 = 0, b2 = 0;
    const fc = 2400 + rnd() * 1400, w = (2 * Math.PI * fc) / sr, q = 0.12;
    for (let i = 0; i < n; i++) {
      const t = i / sr, x = rnd() * 2 - 1;
      // 2次の共振で帯域を絞った雑音（金属レールの擦れ）
      b1 += w * (x - b1 * q - b2); b2 += w * b1;
      const env = Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.05) / 0.03);
      d[i] = b1 * 0.5 * env;
    }
    // 終わりにレールの端へ当たる「カチッ」
    const f = 6200 + rnd() * 1800;
    const o = Math.floor(sr * 0.085);
    for (let i = 0; i + o < n; i++) d[i + o] += 0.5 * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / sr / 0.012) + (rnd() - 0.5) * Math.exp(-i / sr / 0.001);
    let peak = 0;
    for (let i = 0; i < n; i++) { d[i] *= Math.min(1, (n - i) / (sr * 0.01)); peak = Math.max(peak, Math.abs(d[i])); }
    for (let i = 0; i < n; i++) d[i] *= 0.8 / peak;
    return buf;
  }

  // 玉（樹脂）が当たる鈍い音
  _thud(rnd) {
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * 0.14);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const f1 = 210 + rnd() * 80, f2 = 1500 + rnd() * 700;
    let lp = 0, ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (f1 * (1 + 0.6 * Math.exp(-t / 0.008)))) / sr;
      lp += ((rnd() * 2 - 1) - lp) * 0.25;
      d[i] = Math.sin(ph) * Math.exp(-t / 0.03) * 0.9 + Math.sin(2 * Math.PI * f2 * t) * Math.exp(-t / 0.005) * 0.35 + lp * Math.exp(-t / 0.003) * 0.6;
      d[i] *= 0.65 * Math.min(1, (n - i) / (sr * 0.01));
    }
    return buf;
  }

  // 押し板の駆動音（ごく小さく）
  _motor() {
    const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 2;
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) {
      lp += ((Math.random() * 2 - 1) - lp) * 0.02; lp2 += (lp - lp2) * 0.05;
      d[i] = lp2 * 6 + Math.sin((2 * Math.PI * 97 * i) / sr) * 0.05 + Math.sin((2 * Math.PI * 194 * i) / sr) * 0.02;
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.motorGain = ctx.createGain(); this.motorGain.gain.value = 0;
    src.connect(this.motorGain); this.motorGain.connect(this.master);
    src.start();
  }

  // 押し板の速さ（-1〜1）に合わせて駆動音を変える
  setTraySpeed(v) {
    if (!this.running) return;
    this.motorGain.gain.setTargetAtTime(0.035 + Math.abs(v) * 0.075, this.ctx.currentTime, 0.1);
  }

  frame() { this.playedThisFrame = 0; }

  play(kind, gain = 1, pan = 0, rate = 1, delay = 0) {
    if (!this.running || this.muted) return;
    const ctx = this.ctx, list = this.bank[kind];
    const src = ctx.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(g); g.connect(p); p.connect(this.master); p.connect(this.send);
    src.start(ctx.currentTime + delay);
  }

  // 物理から届いた衝突を音にする。s = 速度の変化（cm/s）
  impact(x, s, isBall) {
    if (this.playedThisFrame >= 4) return;
    this.playedThisFrame++;
    const pan = x / 22;
    if (isBall) { this.play('ball', Math.min(0.8, 0.15 + s / 160), pan); return; }
    const g = Math.min(1, Math.pow(Math.max(0, s - 5) / 140, 0.75));
    if (g < 0.02) return;
    if (s > 55) this.play('ring', 0.2 + g * 0.5, pan);
    else this.play('pile', 0.06 + g * 0.45, pan, 1.05);
  }

  insert(x) { this.play('slot', 0.4, x / 22); }
  // 落ち口の奥の受け皿に落ちる音
  payout(x) { this.play('hopper', 0.55, x / 22, 1, 0.16 + Math.random() * 0.08); }
  lost(x) { this.play('dull', 0.3, x / 20, 0.9, 0.18); }
}
