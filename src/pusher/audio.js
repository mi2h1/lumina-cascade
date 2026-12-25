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

  insert(x, gain = 0.4) { this.play('slot', gain, x / 22); }
  // 落ち口の奥の受け皿に落ちる音
  payout(x) { this.play('hopper', 0.55, x / 22, 1, 0.16 + Math.random() * 0.08); }
  lost(x) { this.play('dull', 0.3, x / 20, 0.9, 0.18); }

  // ---- ここから下は、スロットとオーブの音（電子音）。メダルの音と同じ経路（master → 圧縮 → 全体の音量）を通す ----

  // 1 音：発振器に、立ち上がりと減衰を付ける。f1 を渡すと、音の高さが滑らかに変わる
  _tone({ f, f1 = 0, t = 0, dur = 0.2, type = 'sine', gain = 0.1, pan = 0, attack = 0.004, send = 0.4, cutoff = 0 }) {
    if (!this.running || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + t;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    let last = o;
    if (cutoff) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; o.connect(lp); last = lp; }
    last.connect(g); g.connect(p); p.connect(this.master);
    if (send) { const sg = ctx.createGain(); sg.gain.value = send; p.connect(sg); sg.connect(this.send); }
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // 鐘のような電子音（基音と、整数倍にならない高い部分音。高いほうが早く消える）
  _bell(f, t = 0, dur = 0.5, gain = 0.1, pan = 0) {
    this._tone({ f, t, dur, gain, pan });
    this._tone({ f: f * 2.76, t, dur: dur * 0.45, gain: gain * 0.35, pan });
    this._tone({ f: f * 5.4, t, dur: dur * 0.2, gain: gain * 0.18, pan });
    this._tone({ f: f * 2, t, dur: dur * 0.7, gain: gain * 0.2, pan, type: 'triangle' });
  }

  // チェッカーをメダルが通った（保留がいっぱいのときは、低い音だけ）
  checker(x, full) {
    const pan = x / 22;
    if (full) { this._tone({ f: 330, f1: 247, dur: 0.12, type: 'triangle', gain: 0.07, pan }); return; }
    this._bell(1568, 0, 0.22, 0.09, pan); this._bell(2093, 0.07, 0.3, 0.09, pan);
  }

  // 回転中の「カタカタ」。左右が止まるまでは速く、リーチのあいだは図柄が 1 つ通るごとに鳴る
  spinStart(times) {
    const fast = times[2], total = times[1];
    for (let t = 0; t < fast; t += 0.075) this._tone({ f: 1250, f1: 800, t, dur: 0.03, type: 'triangle', gain: 0.035, send: 0.2 });
    for (let t = fast + 0.45; t < total - 0.25; t += 0.435) this._tone({ f: 900, f1: 520, t, dur: 0.07, type: 'triangle', gain: 0.07, send: 0.5 });
    this._tone({ f: 110, f1: 164, dur: 0.25, type: 'sawtooth', gain: 0.03, cutoff: 900 });
  }

  // リールが止まる「トン」
  reelStop(reel) {
    const pan = (reel - 1) * 0.35;
    this._tone({ f: 190, f1: 70, dur: 0.11, gain: 0.26, pan, send: 0.2 });
    this._tone({ f: 2400, f1: 900, dur: 0.03, type: 'square', gain: 0.03, pan, cutoff: 5000 });
  }

  // リーチ：高さがじわじわ上がる持続音と、鼓動のような低い拍。dur = 中のリールが止まるまでの秒数
  reach(tier, dur) {
    this._bell(1318, 0, 0.5, 0.1); this._bell(1760, 0.09, 0.5, 0.1); this._bell(2637, 0.18, 0.7, 0.1);
    if (!this.running || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.2, t1 = ctx.currentTime + dur;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.4); g.gain.linearRampToValueAtTime(0.085, t1 - 0.05); g.gain.linearRampToValueAtTime(0, t1 + 0.05);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(700, t0); lp.frequency.exponentialRampToValueAtTime(3200, t1);
    // ふるえ（音量のゆれ）がだんだん速くなる
    const trem = ctx.createGain(); trem.gain.value = 0.6;
    const lfo = ctx.createOscillator(); lfo.frequency.setValueAtTime(5, t0); lfo.frequency.linearRampToValueAtTime(13, t1);
    const lg = ctx.createGain(); lg.gain.value = 0.4; lfo.connect(lg); lg.connect(trem.gain);
    for (const [det, f] of [[-7, 220], [6, 220], [0, 330]]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 1.5, t1);
      o.connect(lp); o.start(t0); o.stop(t1 + 0.1);
    }
    lp.connect(trem); trem.connect(g); g.connect(this.master); g.connect(this.send);
    lfo.start(t0); lfo.stop(t1 + 0.1);
    for (let t = 0.3; t < dur - 0.2; t += 0.52) { this._tone({ f: 82, f1: 48, t, dur: 0.16, gain: 0.22, send: 0.1 }); this._tone({ f: 82, f1: 48, t: t + 0.16, dur: 0.13, gain: 0.13, send: 0.1 }); }
  }

  // リーチ外れ：下がる 2 音
  reachMiss() {
    this._tone({ f: 392, f1: 370, dur: 0.22, type: 'triangle', gain: 0.1 });
    this._tone({ f: 277, f1: 196, t: 0.2, dur: 0.5, type: 'triangle', gain: 0.1 });
  }

  // 当たり：鐘の上がる旋律。小は短く、中は和音まで、大は長いファンファーレ
  win(tier) {
    const C = 523.25, st = (n) => C * Math.pow(2, n / 12);
    if (tier === 1) { [0, 4, 7, 12].forEach((n, i) => this._bell(st(n + 12), i * 0.075, 0.5, 0.1, (i - 1.5) * 0.2)); return; }
    if (tier === 2) {
      [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this._bell(st(n + 12), i * 0.07, 0.6, 0.1, (i - 3) * 0.15));
      for (const n of [12, 16, 19, 24]) this._bell(st(n), 0.6, 1.6, 0.07);
      [24, 19, 24, 28, 31].forEach((n, i) => this._bell(st(n), 1.0 + i * 0.16, 0.5, 0.06, i % 2 ? 0.4 : -0.4));
      return;
    }
    // 大：下から駆け上がり、和音を 3 回たたいてから、きらめきが続く
    for (let i = 0; i < 16; i++) this._bell(st([0, 4, 7][i % 3] + 12 * Math.floor(i / 3)), i * 0.05, 0.4, 0.085, (i / 15 - 0.5) * 1.2);
    [[0.85, [12, 16, 19, 24]], [1.35, [14, 17, 21, 26]], [1.85, [16, 19, 24, 28]]].forEach(([t, ch]) => { for (const n of ch) this._bell(st(n), t, 1.2, 0.075); this._tone({ f: st(ch[0] - 24), t, dur: 0.5, type: 'sawtooth', gain: 0.07, cutoff: 1200 }); });
    for (let i = 0; i < 26; i++) this._bell(st([24, 28, 31, 36, 40][Math.floor(Math.random() * 5)]), 2.5 + i * 0.105, 0.5, 0.05, Math.random() * 1.6 - 0.8);
    for (const n of [12, 19, 24, 28, 31]) this._bell(st(n), 5.2, 2.2, 0.06);
  }

  // オーブがフィールドへ出てくる
  orbIn(x) {
    this._tone({ f: 180, f1: 620, dur: 0.45, gain: 0.12, pan: x / 22 });
    this._bell(988, 0.4, 0.9, 0.09, x / 22); this._bell(1480, 0.5, 0.9, 0.07, x / 22);
  }
  // オーブを手前に落とした
  orbWon(x) { [19, 16, 12, 7].forEach((n, i) => this._bell(523.25 * Math.pow(2, n / 12), 0.15 + i * 0.07, 0.5, 0.08, x / 22)); }
  // 筒の中でオーブが止まる「コン」（たまるほど高い音）
  orbLand(i) {
    const f = 660 * Math.pow(2, (i * 2) / 12);
    this._bell(f, 0, 0.5, 0.11, 0.7);
    this._tone({ f: 260, f1: 150, dur: 0.06, gain: 0.14, pan: 0.7, send: 0.2 });
  }
  // 筒がいっぱい
  tubeFull() {
    const C = 523.25, st = (n) => C * Math.pow(2, n / 12);
    for (let r = 0; r < 2; r++) [0, 4, 7, 11, 12, 16, 19, 23, 24].forEach((n, i) => this._bell(st(n + 12), r * 0.75 + i * 0.065, 0.5, 0.08, 0.2 + i * 0.07));
    for (const n of [12, 16, 19, 23]) this._bell(st(n), 1.5, 1.6, 0.07, 0.5);
  }
  // 筒が空になる
  tubeDrain() { for (let i = 0; i < 5; i++) this._tone({ f: 880 * Math.pow(2, (-i * 3) / 12), f1: 500 * Math.pow(2, (-i * 3) / 12), t: i * 0.06, dur: 0.12, type: 'triangle', gain: 0.09, pan: 0.7 }); }
}
