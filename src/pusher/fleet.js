// 宝船の船団の進行。船団（宝船と、後ろにつないだ 3 艘の荷舟）は、ふだんはメダルを満杯に積んで、塔をまわる走路をゆっくり巡っている。
// 大きい払い出しが出ると、急いでその席まで来て、払い出す枚数だけを落とす（80 枚なら 35・35・10。残りは積んだまま）。
// 減った舟は、補充の席（L.REFILL_SEAT）の樋の下をくぐるあいだに、また満杯になる（急いでいる途中でも）。積み荷は見せるためのもので、払い出しの枚数には関わらない。荷を積んだ舟が 1 艘ずつ液晶の中央へ来て止まり、底を開いて、
// 物理のメダルとして落とす（落とす → 次の舟が中央へ進む → 落とす…）。メダルは舟の長さいっぱいに広がって、いっぺんに落ちる。
// 落ちたメダルは、倒した液晶の保護板を滑り、下の縁の返しを通って上段へ落ちる（その当たりは physics.js の _buildFall）。
// 物理の時間で進める（画面には触れない）。ブラウザでも、払い出し率を測る Node の道具でも同じに動く。
// 船の位置は pos（走路の道のり。layout.js の shipRoute が、台の中の位置に直す）。画面へは pos をそのまま渡す。
// 出来事は events に { type: 'ship', phase } を積んで知らせる：
//   fill（樋の下で 1 艘の積み荷が増える）、call（急ぎはじめる）→ [ arrive（舟が中央に止まる）→ open（底が開く）→ coin（1 枚落ちる）… → empty（空）→ shift（次の舟を中央へ送る）] × 荷を積んだ舟の数 → depart（また巡りはじめる）
import { L, shipRoute } from './layout.js';

// 払い出しを、積み荷 stock のある舟から順に割り当てる（満杯なら 35 → [35, 0, 0]、80 → [35, 35, 10]）
export function boatLoads(coins, stock) {
  return stock.map((n) => { const k = Math.min(n, coins); coins -= k; return k; });
}

const ROOM = 20; // メダルの上限まで、これだけ余裕を残す（射出口からの払い出しと同じ）
const LANES = [-2.95, 0, 2.95]; // メダルを出す 3 つの列（荷舟の中心から、進む向きに）。2.95cm ずつ離れているので、隣の列とは重ならず、同時に出せる
const LANE_DY = [0, -0.45, 0]; // 列ごとの出す高さの差（まんなかの列を少し下げて、横へ散ったメダルどうしが同じ高さでぶつかりにくくする）
const GAP_Y = 0.75; // 同じ列の前のメダルが、これだけ下がってから次を出す（傾きは 0.3 rad までなので、この間隔でほぼ重ならない）
const JAM = 1.5; // 出す場所がこれだけ長くふさがったままなら、残りは射出口からの払い出しに回す（止まったままにしない）

export class Fleet {
  constructor(sim) {
    this.sim = sim;
    this.route = shipRoute();
    this.pos = this.route.loop * 0.55; // 宝船の道のり（増える一方。はじめは、塔の向こう側にいる）
    this.v = sim.odds.SHIP.cruise; // いまの速さ
    this.run = null; // いまの配達
    this.stock = Array(sim.odds.SHIP.BOATS_MAX).fill(sim.odds.SHIP.BOAT_CAP); // 荷舟ごとの積み荷の枚数
    this.count = { voyages: 0, dropped: 0, skipped: 0, skippedCoins: 0, spilled: 0, waitSum: 0, waitMax: 0 }; // 配達の数、落とした枚数、満杯で配達をやめた回数とその枚数、途中で射出口へ回した枚数、当たりから止まるまでの秒数（合計と最長）
  }

  // 荷舟に残っている（まだ落としていない）枚数
  get carrying() { let n = 0; if (this.run) for (const k of this.run.left) n += k; return n; }

  // 補充：樋の下をくぐっている舟の積み荷を、進んだぶんだけ増やす。樋の近くに、まだ満杯でない舟があれば true
  _refill(events) {
    const cap = this.sim.odds.SHIP.BOAT_CAP, { loop, tow, pitch, refillS } = this.route, H = L.REFILL_HALF;
    let near = false;
    for (let i = 0; i < this.stock.length; i++) {
      if (this.stock[i] >= cap) continue;
      const d = ((((this.pos - tow - i * pitch - refillS + loop / 2) % loop) + loop) % loop) - loop / 2; // 樋の口から、舟の中心までの道のり
      if (d < -H - 1.5 || d > H + 1) continue;
      near = true;
      const n = Math.min(cap, Math.floor((cap * (d + H)) / (2 * H)));
      if (n > this.stock[i]) { this.stock[i] = n; events.push({ type: 'ship', phase: 'fill', boat: i, stock: n }); }
    }
    return near;
  }

  step(events, dt) {
    const sim = this.sim, g = sim.game, ph = sim.ph, S = sim.odds.SHIP;
    let r = this.run;
    const filling = (!r || r.phase === 'rush') && this._refill(events);
    if (!r) {
      // ふだん：ゆっくり巡る（止まったあとは、ゆるやかに速さを戻す）。補充の樋の下は、さらにゆっくりくぐる
      this.v += ((filling ? S.refillSpeed : S.cruise) - this.v) * Math.min(1, dt * 1.6);
      this.pos += this.v * dt;
      const q = g.shipQueue[0];
      if (!q || sim.falls.state === 'open' || sim.falls.state === 'pour') return; // 大滝が落ちているあいだは待つ
      q.age = (q.age || 0) + dt;
      // フィールドがメダルでいっぱいのあいだは、配達を待つ。長く空かなければ、射出口からの払い出しに回す（枚数は減らさない）
      if (ph.coins.length + q.coins > ph.capacity - ROOM) {
        q.held = (q.held || 0) + dt;
        if (q.held >= S.fullWait) { g.shipQueue.shift(); g.payoutQueue += q.coins; this.count.skipped++; this.count.skippedCoins += q.coins; }
        return;
      }
      g.shipQueue.shift();
      const { loop, tow, pitch, stationS, refillS } = this.route, cap = S.BOAT_CAP;
      const lap = (to) => { const d = (((to - this.pos) % loop) + loop) % loop; return d > loop - 0.05 ? 0 : d; }; // 前へ進んで、次にその位置へ来るまでの道のり
      // はじめに落とす舟が、落とし位置（液晶の中央）の真上に来る所で止まる。動いていて近すぎるときは、止まりきれないので、もうひとまわり
      const still = this.v < 0.5, full = this.stock.map(() => cap);
      let start = 0, loads = boatLoads(q.coins, full), dist = lap(stationS + tow);
      // 途中で樋の下を通らず、減った舟があるままになるとき
      if (this.stock.some((n, i) => n < cap && lap(refillS + tow + i * pitch + L.REFILL_HALF) > dist)) {
        const first = this.stock.findIndex((n) => n > 0);
        if (still && first >= 0 && this.stock.reduce((a, n) => a + n, 0) >= q.coins) { start = first; loads = boatLoads(q.coins, this.stock); dist = lap(stationS + tow + start * pitch); } // 残りの積み荷で足りる：続けて落とす
        else dist += loop; // 足りない：ひとまわりして、補充してくる
      } else if (dist < S.rushMin && !still) dist += loop;
      const end = loads.reduce((a, n, i) => (n > 0 ? i : a), start); // 最後に落とす舟
      // 急ぐ時間。液晶の演出の字が出そろう（q.wait）より前には着かない
      const time = Math.max(q.wait + 0.2, S.rushBase + dist / S.rushSpeed);
      r = this.run = { loads, left: loads.slice(), phase: 'rush', t: 0, p0: this.pos, v0: this.v, dist, time, age: q.age, boat: start, end, out: 0, next: 0, lane: 0, last: 0 };
      this.count.voyages++;
      events.push({ type: 'ship', phase: 'call', loads, time });
      return;
    }
    r.t += dt;
    switch (r.phase) {
      case 'rush': {
        // いまの速さからなめらかに加速し、止まる位置でちょうど速さが 0 になる
        const u = Math.min(1, r.t / r.time), p = this.pos;
        this.pos = r.p0 + r.v0 * r.time * (u - 2 * u * u + u * u * u) + r.dist * (3 * u * u - 2 * u * u * u);
        this.v = (this.pos - p) / dt;
        if (u >= 1) {
          this.pos = r.p0 + r.dist; this.v = 0;
          const wait = r.age + r.time; this.count.waitSum += wait; if (wait > this.count.waitMax) this.count.waitMax = wait;
          this._go(r, 'arrive', events);
        }
        break;
      }
      case 'arrive': if (r.t >= S.settle) this._open(r, events); break;
      case 'pour': this._pour(r, events, dt); break;
      case 'gap': if (r.t >= S.gap) { r.boat++; r.p0 = this.pos; this._go(r, 'shift', events, { time: S.shift }); } break;
      case 'shift': {
        // 次の荷舟を中央へ送る：重い船団が、ゆっくり動き出して、ゆっくり止まる
        const u = Math.min(1, r.t / S.shift), e = u * u * u * (u * (u * 6 - 15) + 10), p = this.pos;
        this.pos = r.p0 + this.route.pitch * e; this.v = (this.pos - p) / dt;
        if (u >= 1) { this.v = 0; this._go(r, 'arrive', events); }
        break;
      }
      case 'linger': if (r.t >= S.linger) { events.push({ type: 'ship', phase: 'depart' }); this.run = null; } break;
    }
  }

  _go(r, phase, events, extra) { r.phase = phase; r.t = 0; events.push({ type: 'ship', phase, ...extra }); }

  _open(r, events) {
    r.phase = 'pour'; r.t = 0; r.out = 0; r.next = 0.02; r.last = 0;
    events.push({ type: 'ship', phase: 'open', boat: r.boat, coins: r.left[r.boat], stock: this.stock[r.boat] });
  }

  // 底が開いた荷舟から、メダルを出す。はじめの数枚はぱらぱらと、そのあとは 2 列でいっぺんに（塊になって）落ちる。
  // 同じ場所に重ねて出すと物理が破裂するので、前のメダルが下がって場所が空いてから次を出す
  _pour(r, events, dt) {
    const sim = this.sim, ph = sim.ph, g = sim.game, S = sim.odds.SHIP, b = r.boat;
    if (r.left[b] > 0 && r.t >= r.next) {
      if (ph.coins.length >= ph.capacity || r.t - Math.max(r.last, r.next) > JAM) {
        // 上限に届いた（または、出す場所がふさがったまま）：残りは射出口からの払い出しに回す（そちらは、場所が空くまで待つ）
        g.payoutQueue += r.left[b]; this.count.spilled += r.left[b]; r.left[b] = 0;
      } else {
        const rnd = sim.rnd, spill = r.out < S.spillCoins, s = this.pos - this.route.tow - b * this.route.pitch;
        for (let k = 0; k < LANES.length && r.left[b] > 0 && ph.coins.length < ph.capacity; k++) {
          const lane = (r.lane + k) % LANES.length;
          const d = this.route.drop(s, LANES[lane] + (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.3), x = d.x, y = d.y + LANE_DY[lane], z = d.z;
          if (!this._clear(x, y, z)) continue;
          ph.addCoin(x, y, z, this._tilted(),
            { x: (rnd() - 0.5) * 30, y: -(36 + rnd() * 14), z: (rnd() - 0.5) * 3 }, // 横へ少し散らす（板の上で、幅のある流れになる）
            { x: (rnd() - 0.5) * 22, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 22 });
          r.left[b]--; this.stock[b]--; r.out++; r.last = r.t;
          sim.count.payoutOut++; this.count.dropped++;
          events.push({ type: 'ship', phase: 'coin', boat: b, stock: this.stock[b], x, y, z });
          if (spill || r.out === S.spillCoins) { r.lane = lane + 1; r.next = spill ? r.t + S.spill / S.spillCoins : S.spill; break; } // こぼれはじめは、1 枚ずつ
          r.next = r.t + S.pourEvery;
        }
      }
    }
    if (r.left[b] <= 0) {
      const last = b >= r.end;
      r.phase = last ? 'linger' : 'gap'; r.t = 0;
      events.push({ type: 'ship', phase: 'empty', boat: b, last });
    }
  }

  // 寝た姿勢から少し傾いた向き（表裏と向きはばらばら、傾きは 0.3 rad まで）
  _tilted() {
    const rnd = this.sim.rnd, a = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.6 + (rnd() < 0.5 ? Math.PI : 0);
    const c = Math.cos(tilt / 2), s = Math.sin(tilt / 2), ya = rnd() * Math.PI * 2, yc = Math.cos(ya / 2), ys = Math.sin(ya / 2);
    const t = { x: Math.cos(a) * s, z: Math.sin(a) * s, w: c };
    return { x: t.x * yc - t.z * ys, y: t.w * ys, z: t.z * yc + t.x * ys, w: t.w * yc };
  }

  // 出す場所に、まだ前のメダルが残っていないか
  _clear(x, y, z) {
    for (const { body } of this.sim.ph.coins) {
      const p = body.translation();
      if (p.y < y - GAP_Y || p.y > y + GAP_Y) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < 2.55 * 2.55) return false;
    }
    return true;
  }
}
