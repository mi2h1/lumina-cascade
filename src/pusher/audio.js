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
    if (m && this.railGain) this.railGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    if (m && this.shipGain) this.shipGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    if (m && this.centerGain) this.centerGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    if (m && this.fallsGain) this.fallsGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    if (m && this.yoiBus) { this.yoiBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); this.yoiOn = false; } // お囃子は、いちど止める（鳴らしてよいあいだは、setYoi がまた始める）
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

  frame() { this.playedThisFrame = 0; this._yoiTick(); }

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

  // ---- ここから下は、スロットとオーブの音。祭りの鳴り物（鉦・拍子木・太鼓・笛・鈴）を、発振器と雑音で作る。
  // メダルの音と同じ経路（master → 圧縮 → 全体の音量）を通す ----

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
    last.connect(g); g.connect(p);
    if (this._out) p.connect(this._out); // お囃子：専用の出口へ（止めるとき、鳴り残りごと消せるように）
    else { p.connect(this.master); if (send) { const sg = ctx.createGain(); sg.gain.value = send; p.connect(sg); sg.connect(this.send); } }
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // 短い雑音（叩いた瞬間の音）。hp = 高い音だけ残す、lp = 低い音だけ残す
  _noise({ t = 0, dur = 0.05, gain = 0.1, pan = 0, hp = 0, lp = 0, send = 0.3 }) {
    if (!this.running || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + t;
    if (!this._nbuf) { const n = ctx.sampleRate * 0.5, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this._nbuf = b; }
    const src = ctx.createBufferSource(); src.buffer = this._nbuf;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    let last = src;
    if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; last.connect(f); last = f; }
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; last.connect(f); last = f; }
    last.connect(g); g.connect(p);
    if (this._out) p.connect(this._out);
    else { p.connect(this.master); if (send) { const sg = ctx.createGain(); sg.gain.value = send; p.connect(sg); sg.connect(this.send); } }
    src.start(t0, Math.random() * 0.3, dur + 0.05);
  }

  // 鉦（かね）：澄んだ金物の音。整数倍にならない高い部分音が、早く消える
  _kane(f, t = 0, dur = 0.5, gain = 0.1, pan = 0) {
    this._tone({ f, t, dur, gain, pan });
    this._tone({ f: f * 2.41, t, dur: dur * 0.5, gain: gain * 0.4, pan });
    this._tone({ f: f * 3.93, t, dur: dur * 0.28, gain: gain * 0.22, pan });
    this._tone({ f: f * 5.6, t, dur: dur * 0.12, gain: gain * 0.14, pan });
  }
  // 拍子木：乾いた木の「カン」
  _ki(t = 0, gain = 0.12, pan = 0, f = 1750) {
    this._tone({ f, f1: f * 0.94, t, dur: 0.07, type: 'triangle', gain, pan, attack: 0.001, send: 0.5 });
    this._tone({ f: f * 1.52, t, dur: 0.04, gain: gain * 0.6, pan, attack: 0.001 });
    this._noise({ t, dur: 0.012, gain: gain * 0.7, pan, hp: 2500 });
  }
  // 太鼓：皮の低い「ドン」と、ばちの当たる音
  _taiko(t = 0, gain = 0.25, f = 96) {
    this._tone({ f: f * 1.7, f1: f * 0.62, t, dur: 0.34, gain, attack: 0.002, send: 0.25 });
    this._tone({ f: f * 2.9, f1: f * 1.6, t, dur: 0.09, gain: gain * 0.35, attack: 0.001 });
    this._noise({ t, dur: 0.035, gain: gain * 0.45, lp: 1400 });
  }
  // 笛：やわらかく立ち上がり、少し揺れる
  _fue(f, t = 0, dur = 0.3, gain = 0.07, pan = 0) {
    this._tone({ f: f * 0.985, f1: f, t, dur, gain, pan, attack: 0.035, send: 0.6 });
    this._tone({ f: f * 2, t, dur: dur * 0.8, gain: gain * 0.22, pan, attack: 0.05, type: 'triangle' });
    this._noise({ t, dur: Math.min(0.12, dur), gain: gain * 0.12, pan, hp: 3000, lp: 9000 });
  }
  // 鈴：細かい金物がいくつも鳴る「シャン」
  _suzu(t = 0, gain = 0.05, pan = 0) {
    for (let i = 0; i < 6; i++) this._tone({ f: 2600 + Math.random() * 3200, t: t + Math.random() * 0.03, dur: 0.12 + Math.random() * 0.15, gain: gain * (0.5 + Math.random() * 0.5), pan, attack: 0.001 });
    this._noise({ t, dur: 0.06, gain: gain * 0.5, pan, hp: 6000 });
  }

  // チェッカーをメダルが通った：鈴と鉦（保留がいっぱいのときは、木を軽く叩く音だけ）
  checker(x, full) {
    const pan = x / 22;
    if (full) { this._ki(0, 0.05, pan, 620); return; }
    this._suzu(0, 0.045, pan); this._kane(1975, 0.02, 0.3, 0.07, pan);
  }

  // 回転中の「カタカタ」。左右が止まるまでは速く、リーチのあいだは図柄が 1 つ通るごとに鳴る
  spinStart(times, k = 1) { // k = 音の大きさ（宵祭りの速い回転では、お囃子の下で小さく）
    const fast = times[2], total = times[1];
    for (let t = 0; t < fast; t += 0.075) this._tone({ f: 1250, f1: 800, t, dur: 0.03, type: 'triangle', gain: 0.035 * k, send: 0.2 });
    for (let t = fast + 0.45; t < total - 0.25; t += 0.435) this._tone({ f: 900, f1: 520, t, dur: 0.07, type: 'triangle', gain: 0.07 * k, send: 0.5 });
  }

  // リールが止まる：拍子木と、低い「トン」
  reelStop(reel, k = 1) {
    const pan = (reel - 1) * 0.35;
    this._tone({ f: 190, f1: 70, dur: 0.11, gain: 0.2 * k, pan, send: 0.2 });
    this._ki(0, 0.09 * k, pan, 1500 + reel * 120);
  }

  // リーチ：拍子木の連打で始まり、太鼓が鼓動のように打ち、笛の長い音がじわじわ上がる。dur = 中のリールが止まるまでの秒数
  reach(tier, dur) {
    for (let i = 0; i < 5; i++) this._ki(i * (0.11 - i * 0.012), 0.1, (i % 2 ? 0.3 : -0.3));
    if (!this.running || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.25, t1 = ctx.currentTime + dur;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.4); g.gain.linearRampToValueAtTime(0.085, t1 - 0.05); g.gain.linearRampToValueAtTime(0, t1 + 0.05);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t0); lp.frequency.exponentialRampToValueAtTime(2600, t1);
    // 息の揺れが、だんだん速くなる
    const trem = ctx.createGain(); trem.gain.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.setValueAtTime(5, t0); lfo.frequency.linearRampToValueAtTime(11, t1);
    const lg = ctx.createGain(); lg.gain.value = 0.3; lfo.connect(lg); lg.connect(trem.gain);
    for (const [type, f, det] of [['triangle', 587, -5], ['sine', 587, 4], ['triangle', 880, 0]]) {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
      o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 1.335, t1);
      o.connect(lp); o.start(t0); o.stop(t1 + 0.1);
    }
    lp.connect(trem); trem.connect(g); g.connect(this.master); g.connect(this.send);
    lfo.start(t0); lfo.stop(t1 + 0.1);
    for (let t = 0.3; t < dur - 0.2; t += 0.52) { this._taiko(t, 0.2); this._taiko(t + 0.16, 0.11, 88); }
  }

  // リーチ外れ：笛が 2 音、力なく下がる
  reachMiss() {
    this._fue(587, 0, 0.2, 0.08); this._fue(440, 0.2, 0.5, 0.08);
    this._taiko(0.2, 0.1, 70);
  }

  // 当たり。小は鉦と拍子木でひと声。中は太鼓ふたつのあと、笛の短い囃子。大は黙ってから太鼓を 3 つ叩きつけ、囃子が続く
  win(tier) {
    // 陽音階（レ ミ ソ ラ シ）
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24], n = (i) => D * Math.pow(2, yo[i] / 12);
    if (tier === 1) { this._ki(0.02, 0.11); this._kane(n(5), 0.04, 0.5, 0.09, -0.2); this._kane(n(7), 0.16, 0.6, 0.09, 0.2); this._suzu(0.16, 0.04); return; }
    if (tier === 2) {
      this._taiko(0.18, 0.26); this._taiko(0.5, 0.22, 110);
      [5, 6, 7, 6, 7, 9, 10].forEach((k, i) => this._fue(n(k), 0.5 + i * 0.14, i === 6 ? 0.8 : 0.16, 0.075, (i - 3) * 0.12));
      for (let i = 0; i < 8; i++) this._kane(n(i % 2 ? 7 : 5) * 2, 0.5 + i * 0.28, 0.25, 0.045, i % 2 ? 0.4 : -0.4);
      this._suzu(0.5, 0.05); this._suzu(1.48, 0.05);
      for (const k of [5, 7, 9]) this._kane(n(k), 1.5, 1.5, 0.055);
      return;
    }
    // 大：0.42 秒の無音 → 1 字ごとに太鼓 → 囃子（太鼓の地打ち、鉦の刻み、笛の節）
    [0.57, 0.85, 1.13].forEach((t, i) => { this._taiko(t, 0.3, 90 + i * 8); this._ki(t, 0.1, (i - 1) * 0.4); });
    this._suzu(1.13, 0.07);
    const B = 0.21, T0 = 1.5;
    for (let i = 0; i < 18; i++) { if (i % 4 === 0 || i % 8 === 3 || i % 8 === 6) this._taiko(T0 + i * B, i % 4 === 0 ? 0.2 : 0.12, i % 4 === 0 ? 96 : 120); this._kane(n(i % 2 ? 9 : 7) * 2, T0 + i * B, 0.18, i % 2 ? 0.03 : 0.045, i % 2 ? 0.5 : -0.5); }
    [7, 7, 9, 10, 9, 7, 6, 7, 9, 9, 10, 9, 7, 6, 5, 7].forEach((k, i) => this._fue(n(k), T0 + i * B, B * 0.9, 0.07, Math.sin(i) * 0.3));
    for (let i = 0; i < 4; i++) this._suzu(T0 + i * B * 4, 0.045);
    for (const k of [5, 7, 9, 10]) this._kane(n(k), T0 + 16 * B, 2.0, 0.055);
    this._taiko(T0 + 16 * B, 0.26); this._fue(n(10), T0 + 16 * B, 1.2, 0.07);
  }

  // オーブが払い出し口から出てくる：中で落ちる「ゴトン」と、口の金具の「カチン」
  // 筒の下から玉が押し込まれ、全体がせり上がる
  orbLift(x) {
    const pan = x / 22;
    this._tone({ f: 95, f1: 170, dur: 0.6, gain: 0.07, pan, send: 0.1 });
    [0.05, 0.3, 0.56].forEach((t, i) => this._ki(t, 0.035 + i * 0.01, pan, 760 + i * 120));
  }
  orbIn(x) {
    const pan = x / 22;
    this._tone({ f: 150, f1: 70, dur: 0.12, gain: 0.18, pan, send: 0.2 });
    this._noise({ dur: 0.04, gain: 0.07, pan, lp: 900 });
    this._kane(2350, 0.06, 0.18, 0.05, pan);
  }
  // レールの上を玉が転がる音の大きさ（0〜1）。main.js が、玉の速さから毎フレーム決める
  setRail(v, pan = -0.7) {
    if (!this.running) return;
    if (!this.railGain) {
      // 丸棒の上を転がる「コロコロ」：低めの帯の雑音に、枕を越えるたびの小さな段がつく
      const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 2, buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = (2 * Math.PI * 520) / sr;
        b1 += w * ((Math.random() * 2 - 1) - b1 * 0.35 - b2); b2 += w * b1;
        const bump = 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(t * Math.PI * 9)), 6);
        d[i] = b1 * 0.9 * bump + Math.sin(2 * Math.PI * 2100 * t) * 0.012 * bump;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.railGain = ctx.createGain(); this.railGain.gain.value = 0;
      this.railPan = ctx.createStereoPanner();
      src.connect(this.railGain); this.railGain.connect(this.railPan); this.railPan.connect(this.master); this.railPan.connect(this.send);
      src.start(); this.railSrc = src;
    }
    const t = this.ctx.currentTime;
    this.railGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.2, v * 0.2), t, 0.03);
    this.railSrc.playbackRate.setTargetAtTime(0.7 + v * 0.7, t, 0.05);
    this.railPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
  // 玉がレールの外れ止めに当たる
  railHit(x, s) {
    const g = Math.min(1, s / 70), pan = x / 22;
    this._ki(0, 0.05 + 0.07 * g, pan, 980);
    this._tone({ f: 240, f1: 130, dur: 0.07, gain: 0.1 * g, pan, send: 0.2 });
  }
  // オーブを手前に落とした
  orbWon(x) { this._suzu(0.15, 0.05, x / 22); [9, 7, 5].forEach((k, i) => this._kane(587.33 * Math.pow(2, [0, 2, 5, 7, 9, 12, 14, 17, 19, 21][k] / 12), 0.15 + i * 0.08, 0.45, 0.07, x / 22)); }
  // 筒の中でオーブが止まる「コン」（たまるほど高い音）
  orbLand(i) {
    const f = 587.33 * Math.pow(2, [0, 2, 5, 7, 9][i % 5] / 12 + 0);
    this._kane(f * 2, 0, 0.5, 0.1, 0.7);
    this._tone({ f: 260, f1: 150, dur: 0.06, gain: 0.14, pan: 0.7, send: 0.2 });
  }
  // 筒がいっぱい：鈴を振り、鉦が駆け上がる
  tubeFull() {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24];
    for (let r = 0; r < 2; r++) { this._suzu(r * 0.75, 0.06, 0.5); yo.slice(0, 9).forEach((s, i) => this._kane(D * Math.pow(2, s / 12) * 2, r * 0.75 + i * 0.065, 0.4, 0.07, 0.2 + i * 0.07)); }
    this._taiko(1.5, 0.22); for (const s of [0, 7, 12, 19]) this._kane(D * Math.pow(2, s / 12), 1.5, 1.5, 0.06, 0.5);
  }
  // ---- 投入レーン ----
  // メダルが軸を抜け、坂を下って溝を転がる：金属の板のあいだを転がる「コロロ…」（だんだん速く、高くなって、0.4 秒ほどで先端へ抜ける）
  laneRun(x) {
    const pan = x / 22;
    this._ki(0, 0.04, pan, 1500);
    for (let i = 0; i < 9; i++) { const t = 0.04 + 0.36 * Math.pow(i / 9, 0.7); this._tone({ f: 520 + i * 55, f1: 380 + i * 40, t, dur: 0.035, type: 'triangle', gain: 0.022 + i * 0.002, pan: pan * (1 - i / 14), attack: 0.002, send: 0.25 }); }
    this._noise({ t: 0.05, dur: 0.36, gain: 0.02, pan: pan * 0.6, hp: 1800, lp: 6000, send: 0.2 });
  }
  // 先端から飛び出す：板の端をはなれる小さな「チッ」（落ちて倒れる音は、物理の衝突が別に鳴らす）
  laneOut(x) { this._ki(0, 0.03, x / 22, 2300); }

  // ---- 宝船 ----
  // 荷を積んで急ぎはじめる合図：鉦をふたつ、低い法螺の音がせり上がる
  shipCall(x) {
    const pan = x / 22;
    this._kane(1175, 0, 0.5, 0.08, pan); this._kane(1568, 0.2, 0.6, 0.08, pan);
    this._tone({ f: 146, f1: 196, t: 0.05, dur: 0.75, type: 'sawtooth', gain: 0.05, pan, attack: 0.08, cutoff: 620, send: 0.6 });
    this._ki(0.42, 0.06, pan, 900);
  }
  // 走っているあいだの音（0〜1）：車輪が丸棒を転がる低い「ゴロゴロ」と、送りの歯車の細かい刻み。main.js が、船の速さから毎フレーム決める
  setShip(v, pan = 0) {
    if (!this.running) return;
    if (!this.shipGain) {
      if (v <= 0) return;
      const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 2, buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = (2 * Math.PI * 240) / sr;
        b1 += w * ((Math.random() * 2 - 1) - b1 * 0.5 - b2); b2 += w * b1;
        const tick = Math.pow(Math.abs(Math.sin(t * Math.PI * 22)), 14); // 歯車の刻み（1 秒に 22 回）
        d[i] = b1 * 0.7 * (0.75 + 0.25 * Math.sin(t * Math.PI * 6)) + (Math.random() * 2 - 1) * 0.05 * tick + Math.sin(2 * Math.PI * 118 * t) * 0.035;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.shipGain = ctx.createGain(); this.shipGain.gain.value = 0;
      this.shipPan = ctx.createStereoPanner();
      src.connect(this.shipGain); this.shipGain.connect(this.shipPan); this.shipPan.connect(this.master); this.shipPan.connect(this.send);
      src.start(); this.shipSrc = src;
    }
    const t = this.ctx.currentTime;
    this.shipGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.16, v * 0.16), t, 0.05);
    this.shipSrc.playbackRate.setTargetAtTime(0.75 + v * 0.5, t, 0.08);
    this.shipPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
  // 止まる：連結のがたつき「カタン」
  shipStop(x) {
    const pan = x / 22;
    this._tone({ f: 170, f1: 80, dur: 0.1, gain: 0.14, pan, send: 0.2 });
    this._ki(0, 0.06, pan, 700); this._ki(0.07, 0.04, pan + 0.15, 620);
  }
  // 底板が開く：掛け金の「カチャ」と、板が垂れて当たる「バタン」
  shipOpen(x) {
    const pan = x / 22;
    this._ki(0, 0.1, pan, 1250); this._noise({ dur: 0.02, gain: 0.08, pan, hp: 3000 });
    this._tone({ f: 210, f1: 95, t: 0.07, dur: 0.12, gain: 0.2, pan, send: 0.25 });
    this._noise({ t: 0.07, dur: 0.05, gain: 0.1, pan, lp: 1200 });
    this._kane(1568, 0.02, 0.35, 0.05, pan);
  }
  // 荷舟からメダルが 1 枚こぼれる（落ちて当たる音は、物理の衝突が別に鳴らす）
  shipCoin(x) {
    if (this.playedThisFrame >= 5) return;
    this.playedThisFrame++;
    this.play('pile', 0.12 + Math.random() * 0.1, x / 22, 1.15);
  }
  // 空になって、底板が閉じる。最後の 1 艘なら、鈴をひと振り
  shipClose(x, last) {
    const pan = x / 22;
    this._tone({ f: 150, f1: 110, t: 0.32, dur: 0.08, gain: 0.12, pan, send: 0.2 });
    this._ki(0.34, 0.07, pan, 980);
    if (last) this._suzu(0.45, 0.05, pan);
  }
  // 配り終えて、また巡りはじめる：鉦をひとつ
  shipReturn(x) { this._kane(1175, 0, 0.5, 0.06, x / 22); }
  // 筒が空になる
  tubeDrain() { for (let i = 0; i < 5; i++) this._ki(i * 0.06, 0.07, 0.7, 1300 - i * 150); }

  // ---- 小クルーン ----
  // 樋を下る玉：丸棒の上を、だんだん速く転がる（dur 秒。first = 筒の上から 1 周ぶん）
  croonRun(dur, first) {
    const n = first ? 16 : 7, pan = 0.75;
    for (let i = 0; i < n; i++) { const u = i / n, t = dur * Math.pow(u, 0.62); this._tone({ f: 300 + 520 * u, f1: 240 + 380 * u, t, dur: 0.05, type: 'triangle', gain: 0.02 + 0.03 * u, pan, attack: 0.002, send: 0.3 }); }
    this._noise({ t: dur * 0.15, dur: dur * 0.85, gain: 0.02, pan, hp: 900, lp: 3800, send: 0.3 });
    this._ki(0, 0.05, pan, 1250);
  }
  // 皿に飛び込んだ瞬間：樹脂の皿を打つ「コッ」
  croonIn() { this._tone({ f: 330, f1: 170, dur: 0.09, gain: 0.16, pan: 0.75, send: 0.3 }); this._noise({ dur: 0.03, gain: 0.07, pan: 0.75, hp: 1500, lp: 6000 }); }
  // 皿の上を転がる「ゴロゴロ」（v = 速さ 0〜1。速いほど大きく、高い）
  setCroon(v, pan = 0.75) {
    if (!this.running) return;
    if (!this.croonGain) {
      if (v <= 0) return;
      // 樹脂の皿を転がる玉：低い帯の雑音に、皿の回りごとのうねりと、ごく細かい粒立ち
      const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 2, buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let b1 = 0, b2 = 0, c1 = 0, c2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = (2 * Math.PI * 230) / sr, w2 = (2 * Math.PI * 900) / sr, x = Math.random() * 2 - 1;
        b1 += w * (x - b1 * 0.5 - b2); b2 += w * b1;
        c1 += w2 * (x - c1 * 0.7 - c2); c2 += w2 * c1;
        d[i] = (b1 * 1.1 + c1 * 0.22) * (0.72 + 0.28 * Math.sin(t * Math.PI * 7));
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.croonGain = ctx.createGain(); this.croonGain.gain.value = 0;
      this.croonPan = ctx.createStereoPanner();
      src.connect(this.croonGain); this.croonGain.connect(this.croonPan); this.croonPan.connect(this.master); this.croonPan.connect(this.send);
      src.start(); this.croonSrc = src;
    }
    const t = this.ctx.currentTime;
    this.croonGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.3, v * 0.34), t, 0.04);
    this.croonSrc.playbackRate.setTargetAtTime(0.55 + v * 1.0, t, 0.06);
    this.croonPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
  // 皿の面や囲いに当たる（s = 強さ cm/秒。wall = 囲い）
  croonHit(s, wall, pan = 0.75) {
    const g = Math.min(1, s / 90);
    if (wall) { this._tone({ f: 620, f1: 420, dur: 0.05, type: 'triangle', gain: 0.05 + 0.1 * g, pan, attack: 0.001, send: 0.3 }); this._noise({ dur: 0.02, gain: 0.04 + 0.05 * g, pan, hp: 2200 }); }
    else this._tone({ f: 260, f1: 150, dur: 0.07, gain: 0.06 + 0.12 * g, pan, attack: 0.002, send: 0.2 });
  }
  // 穴に落ちる：縁を叩いて、受けの底で止まる「コトン」
  croonDrop(pan = 0.75) {
    this._ki(0, 0.06, pan, 900);
    this._tone({ f: 210, f1: 90, t: 0.07, dur: 0.16, gain: 0.2, pan, send: 0.35 });
    this._noise({ t: 0.07, dur: 0.04, gain: 0.06, pan, lp: 1200 });
    this._kane(1175, 0.1, 0.5, 0.05, pan);
  }
  // 入った穴の中身が決まった
  croonResult(kind, coins = 0) {
    const D = 587.33, yo = (s) => D * Math.pow(2, s / 12);
    if (kind === 'end') { this._ki(0.05, 0.1, 0.3, 1450); this._ki(0.33, 0.12, 0.3, 1450); this._taiko(0.33, 0.16, 84); this._fue(yo(-5), 0.36, 0.7, 0.04, 0.2); return; }
    if (kind === 'tower') { [0, 5, 7, 12].forEach((s, i) => this._kane(yo(s) * 2, 0.05 + i * 0.09, 0.5, 0.07, 0.3)); this._taiko(0.45, 0.24); this._suzu(0.45, 0.06, 0.3); return; }
    if (kind === 'jp' || kind === 'ship') { [0, 4, 7, 12, 16].forEach((s, i) => this._kane(yo(s) * 2, 0.05 + i * 0.07, 0.6, 0.07, 0.3)); this._taiko(0.42, 0.26); this._taiko(0.6, 0.2, 110); this._suzu(0.42, 0.07, 0.3); return; }
    // メダル、塔に足す枚数：枚数が多いほど、鉦が高く、数も多い
    const n = coins >= 80 ? 4 : coins >= 40 ? 3 : 2;
    for (let i = 0; i < n; i++) this._kane(yo([0, 5, 9, 12][i]) * 2, 0.04 + i * 0.08, 0.45, 0.07, 0.3);
    this._ki(0.04, 0.07, 0.3);
  }
  // 大塔の始まり：ひと呼吸の太鼓の連打から、笛が上がる
  croonTall() {
    for (let i = 0; i < 7; i++) this._taiko(i * 0.11 * (1 - i * 0.045), 0.12 + i * 0.025, 88 + i * 3);
    this._taiko(0.78, 0.34, 80); this._suzu(0.78, 0.09, 0);
    const D = 587.33; [0, 7, 12, 19].forEach((s, i) => this._kane(D * Math.pow(2, s / 12), 0.78, 1.6, 0.06, -0.3 + i * 0.2));
    this._fue(D * 2, 0.8, 0.5, 0.06); this._fue(D * 3, 1.2, 0.9, 0.06);
  }

  // ---- 宵祭り（スロットの AT）----
  // お囃子：宵祭りのあいだ、小さく鳴り続ける。main.js が毎フレーム「鳴らしてよいか」を渡す（宵祭りが終われば、必ず false になる）。
  // 少し先のぶんだけを予約していくので、止めれば 0.2 秒ほどで消える。ミュートのあいだは予約しない
  setYoi(on) {
    if (!this.running || this.muted) on = false;
    if (on === !!this.yoiOn) return;
    this.yoiOn = on;
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.yoiBus) {
      this.yoiBus = ctx.createGain(); this.yoiBus.gain.value = 0;
      const sg = ctx.createGain(); sg.gain.value = 0.4;
      this.yoiBus.connect(this.master); this.yoiBus.connect(sg); sg.connect(this.send);
    }
    this.yoiBus.gain.cancelScheduledValues(t);
    this.yoiBus.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.04 : 0.05);
    if (on) { this.yoiNext = t + 0.12; this.yoiStep = 0; }
  }
  _yoiTick() {
    if (!this.yoiOn || !this.running) return;
    const now = this.ctx.currentTime, S = 0.152; // 1 こま（16 こまで 1 小節）
    if (this.yoiNext < now - 0.2) this.yoiNext = now + 0.05; // 画面が裏で止まっていたあと：たまったぶんを、まとめて鳴らさない
    this._out = this.yoiBus;
    while (this.yoiNext < now + 0.22) { this._yoiBar(this.yoiStep++, Math.max(0, this.yoiNext - now), S); this.yoiNext += S; }
    this._out = null;
  }
  // お囃子の 1 こま：鉦の「チャン チキ」、締太鼓の刻み、大太鼓の地打ち、笛の節（陽音階。4 小節でひとまわり）
  _yoiBar(step, t, S) {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24], n = (i) => D * Math.pow(2, yo[i] / 12);
    const i = step % 16, bar = Math.floor(step / 16) % 4;
    // 鉦：表は高く、裏の「チキ」は低く小さく
    if (i % 4 === 0) this._kane(n(5) * 2, t, 0.2, 0.02, 0.45);
    else if (i % 4 >= 2) this._kane(n(3) * 2, t, 0.09, 0.011, 0.45);
    // 締太鼓：「テン テケ テン ツク」
    if ([1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1][i]) this._tone({ f: 330, f1: 235, t, dur: 0.07, gain: i % 4 === 0 ? 0.05 : 0.03, pan: -0.35, attack: 0.001 });
    // 大太鼓
    if (i === 0 || i === 8 || (bar === 3 && i === 14)) this._taiko(t, i === 0 ? 0.085 : 0.06, i === 0 ? 92 : 104);
    // 笛（- は、前の音をのばす）
    const tune = ['5-654-3-4-5-432-', '3-4-5-654-3-2-3-', '5-676-5-654-5-43', '2-343-2-3---3---'][bar];
    if (tune[i] !== '-') { let len = 1; while (i + len < 16 && tune[i + len] === '-') len++; this._fue(n(+tune[i]), t, S * len * 0.92, 0.026, 0.2); }
  }
  // はじまり：拍子木ふたつ → 提灯が灯るたびに鉦が上がる → 1 字ごとに太鼓 → 鈴と笛（lamps・slams = 絵と同じ時刻）
  yoiStart(from, lamps, slams) {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24], n = (i) => D * Math.pow(2, yo[i] / 12);
    this._ki(0, 0.1, -0.3, 1450); this._ki(0.22, 0.12, 0.3, 1450);
    if (from === 'ceiling') for (let i = 0; i < 5; i++) this._taiko(0.02 + i * 0.09, 0.06 + i * 0.012, 80);
    lamps.forEach((t, i) => { this._kane(n(i + 1) * (from === 'seven' ? 2 : 1), t, 0.35, 0.05, -0.6 + i * 0.2); this._tone({ f: 420 + i * 30, f1: 640 + i * 40, t, dur: 0.07, gain: 0.03, pan: -0.6 + i * 0.2 }); });
    slams.forEach((t, i) => { this._taiko(t + 0.14, 0.24 + i * 0.03, 88 + i * 7); this._ki(t + 0.14, 0.08, (i - 1) * 0.4); });
    const T = slams[slams.length - 1] + 0.14;
    this._suzu(T, 0.06); for (const k of [3, 5, 7]) this._kane(n(k), T, 1.4, 0.045);
    [5, 6, 7, 9].forEach((k, i) => this._fue(n(k), T + 0.12 + i * 0.11, i === 3 ? 0.5 : 0.1, 0.05, (i - 1.5) * 0.15));
  }
  // 宵祭りの小当たり：鉦をひとつ（お囃子の上で、軽く）
  yoiWin(pay = 0) { const D = 587.33; this._kane(D * (pay >= 10 ? 2.67 : pay >= 7 ? 2.245 : 2), 0.02, 0.35, 0.065, 0.1); this._ki(0.02, 0.05, -0.1, 1900); }
  // 上乗せ：鈴と、駆け上がる鉦。10 回転は、太鼓と笛も付く。少しあとに、札へ吸い込まれる音
  yoiAdd(n, land = 0.8) {
    const D = 587.33, big = n >= 10, steps = big ? [0, 5, 7, 12, 17] : n >= 5 ? [0, 7, 12] : [0, 7];
    this._suzu(0, big ? 0.07 : 0.045);
    steps.forEach((s, i) => this._kane(D * 2 * Math.pow(2, s / 12), 0.02 + i * 0.055, 0.4, 0.065, -0.2 + i * 0.1));
    if (big) { this._taiko(0.12, 0.26, 86); this._taiko(0.3, 0.2, 108); this._fue(D * 2, 0.3, 0.14, 0.05); this._fue(D * 3, 0.44, 0.4, 0.05); this._suzu(0.3, 0.06); }
    this._tone({ f: 900, f1: 1800, t: land - 0.12, dur: 0.12, type: 'triangle', gain: 0.03, pan: 0.5, send: 0.5 });
    this._kane(D * 4, land, 0.25, 0.05, 0.6);
  }
  // 灯籠が 1 つ灯る：火の入る「ポッ」と、灯るほど高くなる鉦
  yoiLantern(count) {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24];
    this._tone({ f: 520, f1: 880, dur: 0.11, gain: 0.09, attack: 0.012, send: 0.6 });
    this._noise({ dur: 0.05, gain: 0.02, lp: 1800 });
    this._kane(D * Math.pow(2, yo[Math.min(10, count)] / 12), 0.46, 0.5, 0.06, 0.6);
  }
  // 灯籠が 10 個そろった：鉦が駆け上がり、太鼓ふたつ（控えめに）
  yoiCenter() {
    const D = 587.33;
    [0, 5, 7, 12, 17, 19].forEach((s, i) => this._kane(D * Math.pow(2, s / 12), 0.5 + i * 0.07, 0.7, 0.055, -0.3 + i * 0.12));
    this._taiko(0.95, 0.2); this._taiko(1.13, 0.15, 110); this._suzu(0.95, 0.05);
  }
  // 続くか：お囃子が止み、提灯が消えるたびに太鼓がひとつ。最後は、鼓動のような小さな太鼓だけが残る（outs = 消える時刻、reveal = 結果が出る時刻）
  yoiJudge(outs, reveal) {
    this._ki(0.05, 0.1, 0, 1300);
    outs.forEach((t, i) => { this._taiko(t, 0.13 + i * 0.012, 100 - i * 4); this._tone({ f: 700 - i * 45, f1: 420 - i * 30, t, dur: 0.16, gain: 0.03, send: 0.6 }); });
    for (let t = outs[outs.length - 1] + 0.14; t < reveal - 0.06; t += 0.085) this._taiko(t, 0.035, 150);
    this._tone({ f: 147, f1: 139, t: 0.4, dur: reveal - 0.45, type: 'sawtooth', gain: 0.018, attack: 0.6, cutoff: 500, send: 0.5 });
  }
  // 結果。続く：太鼓と鈴、笛が駆け上がる（このあと、お囃子が戻る）。終わる：低い太鼓がひとつと、力なく下がる笛
  yoiResult(keep) {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24], n = (i) => D * Math.pow(2, yo[i] / 12);
    if (!keep) { this._taiko(0, 0.16, 66); this._fue(n(2), 0.12, 0.3, 0.035); this._fue(n(0), 0.42, 0.9, 0.035); return; }
    this._taiko(0, 0.3, 86); this._ki(0, 0.1); this._suzu(0, 0.08);
    this._taiko(0.24, 0.26, 96); this._suzu(0.24, 0.05);
    [5, 6, 7, 9, 10].forEach((k, i) => this._fue(n(k), 0.04 + i * 0.09, i === 4 ? 0.6 : 0.085, 0.055, (i - 2) * 0.15));
    for (const k of [5, 7, 9]) this._kane(n(k), 0.26, 1.3, 0.05);
  }
  // おわり：祭りのあとの静けさ。遠くの鉦がふたつ、ゆっくり消える。枚数の出るところで、鉦をひとつ。幕の上がるときに、拍子木をひとつ（lift = 幕が上がる時刻）
  yoiEnd(lift) {
    const D = 587.33;
    this._kane(D, 0.5, 2.8, 0.04, -0.3); this._kane(D * 0.75, 1.9, 3.0, 0.035, 0.3);
    this._kane(D * 2, 0.95, 0.6, 0.04, 0.1);
    this._fue(D * 0.75, 2.5, 1.5, 0.018, -0.1);
    this._ki(lift, 0.09, 0, 1350);
  }

  // ---- 中央クルーン ----
  // 前ふり：太鼓の刻みがせり上がり、鉦が重なって、太鼓と拍子木で締める（dur 秒）
  centerIntro(dur = 1.5) {
    const n = 9, D = 587.33;
    for (let i = 0; i < n; i++) { const u = i / (n - 1); this._taiko(0.06 + (dur - 0.5) * Math.pow(u, 0.72), 0.09 + 0.1 * u, 84 + 14 * u); }
    [0, 5, 7, 12].forEach((s, i) => this._kane(D * Math.pow(2, s / 12), 0.14 + i * 0.09, 0.6, 0.05, -0.3 + i * 0.2));
    this._taiko(dur - 0.34, 0.3, 76); this._ki(dur - 0.34, 0.1, 0, 1300); this._suzu(dur - 0.32, 0.06);
  }
  // 中央へ移る：低い唸りがせり上がって、鈴がひと振り
  centerMove() {
    this._tone({ f: 70, f1: 150, dur: 0.5, type: 'sawtooth', gain: 0.04, attack: 0.12, cutoff: 480, send: 0.6 });
    this._noise({ dur: 0.35, gain: 0.025, hp: 1200, lp: 5000, send: 0.5 });
    this._suzu(0.2, 0.045); this._kane(880, 0.22, 1.2, 0.035);
  }
  // 大玉が、提灯の口から樋に載って下る（dur 秒）：太い丸棒の上を、だんだん速く。重い玉なので、低い
  centerRun(dur) {
    const n = 14;
    this._tone({ f: 190, f1: 110, dur: 0.14, gain: 0.13, send: 0.3 }); this._ki(0, 0.045, 0, 760);
    for (let i = 1; i < n; i++) { const u = i / n, t = dur * Math.pow(u, 0.6); this._tone({ f: 150 + 230 * u, f1: 120 + 170 * u, t, dur: 0.07, type: 'triangle', gain: 0.025 + 0.035 * u, attack: 0.003, send: 0.35 }); }
    this._noise({ t: dur * 0.1, dur: dur * 0.9, gain: 0.028, hp: 300, lp: 1800, send: 0.35 });
  }
  // 皿に飛び込んだ瞬間：重い玉が、樹脂の皿を打つ「ゴッ」
  centerIn() { this._tone({ f: 200, f1: 82, dur: 0.17, gain: 0.24, send: 0.35 }); this._noise({ dur: 0.05, gain: 0.09, lp: 900 }); this._ki(0, 0.035, 0, 600); }
  // 皿の上を転がる、重い「ゴロゴロ」（v = 速さ 0〜1）。main.js が毎フレーム決める（玉が無ければ 0 になって、必ず止まる）
  setCenterRoll(v, pan = 0) {
    if (!this.running) return;
    if (!this.centerGain) {
      if (v <= 0) return;
      const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 2, buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let b1 = 0, b2 = 0, c1 = 0, c2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = (2 * Math.PI * 125) / sr, w2 = (2 * Math.PI * 520) / sr, x = Math.random() * 2 - 1;
        b1 += w * (x - b1 * 0.5 - b2); b2 += w * b1;
        c1 += w2 * (x - c1 * 0.7 - c2); c2 += w2 * c1;
        d[i] = (b1 * 1.5 + c1 * 0.2) * (0.7 + 0.3 * Math.sin(t * Math.PI * 5));
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.centerGain = ctx.createGain(); this.centerGain.gain.value = 0;
      this.centerPan = ctx.createStereoPanner();
      src.connect(this.centerGain); this.centerGain.connect(this.centerPan); this.centerPan.connect(this.master); this.centerPan.connect(this.send);
      src.start(); this.centerSrc = src;
    }
    const t = this.ctx.currentTime;
    this.centerGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.34, v * 0.38), t, 0.04);
    this.centerSrc.playbackRate.setTargetAtTime(0.6 + v * 0.8, t, 0.06);
    this.centerPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }
  // 皿の面や囲いに当たる（s = 強さ cm/秒。wall = 囲い）
  centerHit(s, wall, pan = 0) {
    const g = Math.min(1, s / 120);
    if (wall) { this._tone({ f: 390, f1: 240, dur: 0.07, type: 'triangle', gain: 0.06 + 0.12 * g, pan, attack: 0.001, send: 0.35 }); this._noise({ dur: 0.025, gain: 0.04 + 0.05 * g, pan, hp: 1400 }); }
    else this._tone({ f: 150, f1: 84, dur: 0.1, gain: 0.07 + 0.14 * g, pan, attack: 0.002, send: 0.25 });
  }
  // 穴に落ちる：縁を叩いて、深い受けの底で止まる「ゴトン」
  centerDrop(pan = 0) {
    this._ki(0, 0.06, pan, 700);
    this._tone({ f: 140, f1: 56, t: 0.09, dur: 0.28, gain: 0.3, pan, send: 0.4 });
    this._noise({ t: 0.09, dur: 0.06, gain: 0.08, pan, lp: 800 });
    this._kane(587.33, 0.14, 1.0, 0.05, pan);
  }
  // SJP の数字が回って増える（t0 秒後から dur 秒）：小さな鉦が駆け上がり、止まった所で、ひとつ
  centerCount(t0, dur) {
    const D = 587.33, n = 11;
    for (let i = 0; i < n; i++) this._tone({ f: D * 2 * Math.pow(2, i / 12), t: t0 + (dur * i) / n, dur: 0.07, type: 'triangle', gain: 0.03, attack: 0.002, send: 0.4 });
    this._kane(D * 4, t0 + dur, 0.7, 0.05); this._ki(t0 + dur, 0.05, 0, 1500);
  }
  // 入った穴の結果（S = 演出の時刻。centerview.js の CENTER_SHOW）
  //   sjp  … 低い太鼓ひとつで黙り、火が入ると太鼓の刻みがせり上がって、燃え上がった所で大太鼓と鉦。そのあと、祝いの囃子をひとくさり
  //   coin … 鉦が駆け上がり、太鼓ふたつ。miss … 拍子木と低い太鼓、下がる笛。どちらも、そのあと SJP の数字が増える
  centerResult(kind, S) {
    const D = 587.33, yo = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24], n = (i) => D * Math.pow(2, yo[i] / 12);
    if (kind === 'sjp') {
      this._taiko(0.02, 0.34, 62); this._tone({ f: 110, f1: 55, t: 0.02, dur: 1.0, gain: 0.07, send: 0.6 });
      const t0 = S.ignite, t1 = S.blaze, k = 15;
      for (let i = 0; i < k; i++) { const u = i / k; this._taiko(t0 + (t1 - t0) * Math.pow(u, 0.62), 0.07 + 0.14 * u, 80 + 30 * u); }
      this._tone({ f: 196, f1: 587, t: t0, dur: t1 - t0, type: 'sawtooth', gain: 0.028, attack: 0.5, cutoff: 1400, send: 0.6 });
      this._noise({ t: t0, dur: t1 - t0 + 0.3, gain: 0.03, hp: 700, lp: 5000, send: 0.5 }); // 火の回る音
      this._taiko(t1, 0.4, 70); this._taiko(t1 + 0.02, 0.26, 112); this._ki(t1, 0.12); this._suzu(t1, 0.1); this._suzu(t1 + 0.16, 0.07);
      [0, 3, 5, 7, 8].forEach((i, j) => this._kane(n(i), t1, 2.4, 0.05, -0.4 + j * 0.2));
      const m = t1 + 0.34;
      [[5, 0, 0.16], [6, 0.18, 0.16], [7, 0.36, 0.3], [6, 0.7, 0.14], [7, 0.86, 0.14], [8, 1.02, 0.3], [7, 1.38, 0.14], [8, 1.54, 0.14], [9, 1.7, 0.2], [10, 1.92, 1.0]].forEach(([i, t, len], j) => this._fue(n(i), m + t, len, 0.05, (j % 3 - 1) * 0.15));
      for (let b = 0; b < 7; b++) { this._taiko(m + b * 0.34, b % 2 ? 0.14 : 0.22, b % 2 ? 108 : 84); if (b % 2) this._suzu(m + b * 0.34, 0.04, 0.2); }
      this._taiko(m + 1.92, 0.34, 76); this._suzu(m + 1.92, 0.08); [5, 7, 8].forEach((i) => this._kane(n(i), m + 1.92, 1.8, 0.045));
      return;
    }
    if (kind === 'coin') {
      [0, 2, 3, 5].forEach((i, j) => this._kane(n(i) * 2, 0.05 + j * 0.08, 0.55, 0.065, -0.2 + j * 0.13));
      this._taiko(0.42, 0.26); this._taiko(0.6, 0.2, 110); this._suzu(0.42, 0.07);
      this.centerCount(S.countCoin, S.countDur);
    } else {
      this._ki(0.04, 0.09, 0, 1300); this._taiko(0.3, 0.18, 70);
      this._fue(n(3), 0.34, 0.22, 0.035); this._fue(n(1), 0.56, 0.5, 0.035);
      this.centerCount(S.countMiss, S.countDur);
    }
  }

  // ---- 大滝 ----
  // はじまり：大太鼓と鈴、鉦がふたつ
  fallsStart() { this._taiko(0.1, 0.32, 72); this._taiko(0.27, 0.22, 100); this._suzu(0.1, 0.07); this._kane(1175, 0.12, 0.9, 0.05, -0.2); this._kane(1568, 0.3, 1.0, 0.05, 0.2); }
  // 水門が開く：掛け金の「カン」、重い板が引き上がる唸り、上で止まる「ゴトン」
  gateOpen() {
    this._ki(0, 0.09, 0, 1100);
    this._tone({ f: 92, f1: 150, t: 0.03, dur: 0.42, type: 'sawtooth', gain: 0.035, attack: 0.08, cutoff: 520, send: 0.4 });
    this._tone({ f: 180, f1: 78, t: 0.4, dur: 0.13, gain: 0.2, send: 0.3 }); this._noise({ t: 0.4, dur: 0.04, gain: 0.06, lp: 1200 });
    this._kane(1175, 0.42, 0.5, 0.04);
  }
  // 水門が閉じる：板が下りて、敷居に当たる
  gateClose() {
    this._tone({ f: 150, f1: 92, dur: 0.24, type: 'sawtooth', gain: 0.03, attack: 0.05, cutoff: 480, send: 0.4 });
    this._tone({ f: 160, f1: 68, t: 0.22, dur: 0.13, gain: 0.2, send: 0.3 }); this._ki(0.23, 0.06, 0, 820);
  }
  // 落ちているあいだの轟き（v = 0〜1）。main.js が毎フレーム決める（落ちていなければ 0 になって、必ず止まる）
  setFalls(v) {
    if (!this.running) return;
    if (!this.fallsGain) {
      if (v <= 0) return;
      // 水の落ちる低い轟きに、しぶきの細かい音を少し
      const ctx = this.ctx, sr = ctx.sampleRate, n = sr * 3, buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
      let b = 0, h1 = 0, h2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, x = Math.random() * 2 - 1, w = (2 * Math.PI * 2600) / sr;
        b += 0.035 * (x - b); // 低い帯
        h1 += w * (x - h1 * 0.9 - h2); h2 += w * h1;
        const fade = Math.min(1, t / 0.05, (3 - t) / 0.05); // つなぎ目で途切れないように
        d[i] = (b * 5.5 * (0.8 + 0.2 * Math.sin(t * Math.PI * 2 * 0.67)) + h1 * 0.05) * fade;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.fallsGain = ctx.createGain(); this.fallsGain.gain.value = 0;
      src.connect(this.fallsGain); this.fallsGain.connect(this.master); this.fallsGain.connect(this.send);
      src.start(); this.fallsSrc = src;
    }
    this.fallsGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.2, v * 0.2), this.ctx.currentTime, 0.12);
  }
  // 滝のメダルが 1 枚こぼれる（落ちて当たる音は、物理の衝突が別に鳴らす）。続けて届くので、間をあけて鳴らす
  fallsCoin(x) {
    const now = performance.now();
    if (now - (this.lastFallsCoin || 0) < 45 || this.playedThisFrame >= 5) return;
    this.lastFallsCoin = now; this.playedThisFrame++;
    this.play(Math.random() < 0.3 ? 'ring' : 'pile', 0.09 + Math.random() * 0.07, x / 22, 1.1);
  }
  // 残りを落としきった：鈴をふた振りと、鉦がみっつ、拍子木で締める
  fallsEnd() {
    const D = 587.33;
    this._suzu(0.1, 0.07); this._suzu(0.34, 0.05);
    [0, 7, 12].forEach((s, i) => this._kane(D * Math.pow(2, s / 12), 0.1 + i * 0.12, 1.2, 0.05, -0.2 + i * 0.2));
    this._taiko(0.5, 0.2, 80); this._ki(0.5, 0.08, 0, 1350);
  }

  // ---- メダルタワー ----
  // 上段が引いて、床の口があく
  towerOpen() { this._tone({ f: 120, f1: 70, dur: 0.22, type: 'triangle', gain: 0.12, send: 0.3 }); this._ki(0.18, 0.08, 0, 820); this._kane(880, 0.2, 0.7, 0.05); }
  // せり上がる：1 段ごとの軽い「カチ」。高い塔ほど、少しずつ音が上がる
  towerTick(layer) {
    const f = 1500 + Math.min(900, layer * 9) + (layer % 2) * 120;
    this._tone({ f, f1: f * 0.9, dur: 0.028, type: 'triangle', gain: 0.03, attack: 0.001, send: 0.25 });
    this._noise({ dur: 0.008, gain: 0.02, hp: 3500 });
    if (layer % 4 === 0) this.play('pile', 0.07, 0, 1.2);
  }
  // 台座ごと前へ運ぶ：低いうなりと、送りねじの細かい音（dur 秒）
  towerSlide(dur) {
    this._tone({ f: 58, f1: 74, dur, type: 'sawtooth', gain: 0.05, attack: 0.25, send: 0.2, cutoff: 420 });
    this._tone({ f: 174, f1: 222, dur, type: 'triangle', gain: 0.022, attack: 0.3, send: 0.2 });
    const n = Math.floor(dur * 11);
    for (let i = 0; i < n; i++) this._tone({ f: 1150, f1: 1000, t: 0.15 + (i / n) * (dur - 0.3), dur: 0.02, type: 'triangle', gain: 0.012, attack: 0.001, send: 0.2 });
  }
  // 塔を置く：台座が止まる「コトン」
  towerStand() { this._tone({ f: 150, f1: 72, dur: 0.16, gain: 0.2, send: 0.3 }); this._ki(0.02, 0.07, 0, 980); this.play('ring', 0.25, 0, 0.9, 0.03); }
  // 崩れる：n 枚のメダルが、いっぺんに鳴りながら落ちていく
  towerFall(n, x = 0) {
    if (!this.running || this.muted) return;
    const k = Math.min(1, n / 300), cnt = Math.round(14 + 30 * k), pan = x / 22;
    this._taiko(0, 0.3, 78); this._noise({ dur: 0.5 + 0.5 * k, gain: 0.07 + 0.06 * k, hp: 2500, lp: 9000, send: 0.4 });
    for (let i = 0; i < cnt; i++) {
      const t = Math.pow(Math.random(), 1.6) * (0.7 + 1.1 * k), kind = Math.random() < 0.45 ? 'ring' : Math.random() < 0.6 ? 'hopper' : 'pile';
      this.play(kind, (0.5 - 0.3 * (t / 1.8)) * (0.6 + 0.4 * Math.random()), pan + (Math.random() - 0.5) * 0.8, 0.85 + Math.random() * 0.4, t);
    }
    this._suzu(0.05, 0.08, pan); this._suzu(0.3, 0.06, pan);
  }
}
