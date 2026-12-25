// 大滝：SJP などの、うんと大きい払い出し。塔の胴の水門が開き、液晶の幅いっぱいに、メダルが滝になって落ちる。
// 口を開けたまま、全部なくなるまで流しつづける。盤面にメダルがたまると前へ進まなくなる（詰まる）ので、そのあいだは押し板を速め、
// たまったぶんに応じて、重力をほんの少し前へ傾ける（見た目の台は傾けない）。さばけて枚数が減れば、傾きもひとりでに戻る。
// 落ちたメダルは、宝船のメダルと同じ道（倒した液晶の保護板 → 下の縁の返し → 上段）を通る。
// 出来事（events）：{ type: 'falls', phase: 'start' { coins } / 'wave' { left }（水門が開く） / 'coin' { x, left } / 'rest' { left }（水門が閉じる）/ 'end' }
import { L } from './layout.js';
import { G } from './physics.js';

const GAP = 2.95, N = 9; // 列の間隔と数（中心から ±11.8cm。両脇の透明な囲いの内側）

export class Falls {
  constructor(sim) {
    this.sim = sim;
    this.left = 0; // まだ落としていない枚数
    this.state = 'idle'; // idle → ready（はじまりの字）→ open（水門が開く）→ pour → rest（残りをさばく）→ idle
    this.t = 0; this.acc = 0; this.tilt = 0;
    this.count = { runs: 0, dropped: 0, sec: 0 };
  }

  get busy() { return this.state !== 'idle'; }
  add(coins) { this.left += coins; }

  // 重力の傾き：盤面の枚数が BASE を超えたぶんに応じて、最大 TILT 度。塔が建っているあいだは、倒れるので傾けない
  _lean(dt, on) {
    const F = this.sim.odds.FALLS, ph = this.sim.ph, w = ph.world;
    const goal = on && this.sim.tower.state === 'idle' ? F.TILT * Math.max(0, Math.min(1, (ph.coins.length - F.BASE) / F.SPAN)) : 0;
    if (this.tilt === 0 && goal === 0) return;
    this.tilt += (goal - this.tilt) * Math.min(1, dt * 2);
    if (goal === 0 && this.tilt < 0.02) this.tilt = 0;
    const a = (this.tilt * Math.PI) / 180;
    w.gravity = { x: 0, y: -G * Math.cos(a), z: G * Math.sin(a) };
  }

  step(events, dt) {
    const ph = this.sim.ph, F = this.sim.odds.FALLS, say = (phase, o) => events.push({ type: 'falls', phase, ...o });
    this._lean(dt, this.state === 'pour' || this.state === 'rest');
    if (this.state === 'idle') {
      if (this.left <= 0) return;
      this.count.runs++; say('start', { coins: this.left }); this.state = 'ready'; this.t = 0;
      return;
    }
    this.t += dt; this.count.sec += dt;
    ph.trayRate = F.TRAY; // 大滝のあいだは、押し板が速く動いて、どんどん押し出す
    if (this.state === 'ready') {
      if (this.t < F.READY || this.sim.fleet.run) return; // 宝船が荷を落としているあいだは待つ
      this.state = 'open'; this.t = 0; say('wave', { left: this.left });
      return;
    }
    if (this.state === 'open') { if (this.t >= F.OPEN) { this.state = 'pour'; this.t = 0; this.acc = 0; } return; }
    if (this.state === 'rest') {
      if (this.left > 0) { this.state = 'ready'; this.t = 0; return; }
      if (this.t >= F.REST && (ph.coins.length <= F.BASE + 10 || this.t >= F.DRAIN)) { this.state = 'idle'; ph.trayRate = 1; say('end'); }
      return;
    }
    // pour：口は開けたまま。盤面がいっぱいのときだけ、流れを止めて待つ
    if (this.left <= 0) { this.state = 'rest'; this.t = 0; say('rest', { left: 0 }); return; }
    this.acc = Math.min(2, this.acc + F.RATE * dt);
    if (this.acc < 1 || ph.coins.length >= Math.min(F.HIGH, ph.capacity - 20)) return;
    const rnd = this.sim.rnd, k0 = Math.floor(rnd() * N);
    for (let i = 0; i < N; i++) {
      const x = (((k0 + i) % N) - (N - 1) / 2) * GAP + (rnd() - 0.5) * 0.3, y = L.SHIP_Y - 0.9, z = L.CENTER_Z + L.SHIP_A + (rnd() - 0.5) * 0.3;
      if (!this.sim.fleet._clear(x, y, z)) continue;
      ph.addCoin(x, y, z, this.sim.fleet._tilted(), { x: (rnd() - 0.5) * 16, y: -(40 + rnd() * 20), z: (rnd() - 0.5) * 3 }, { x: (rnd() - 0.5) * 20, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 20 });
      this.left--; this.acc--; this.count.dropped++; this.sim.count.payoutOut++;
      say('coin', { x, left: this.left });
      return;
    }
  }
}
