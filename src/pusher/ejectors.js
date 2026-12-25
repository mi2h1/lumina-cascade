// メダルの射出口（左右の壁に 1 つずつ）の進行。払い出しの順番待ち（game.payoutQueue）のメダルを、左右交互に 1 枚ずつ、台の中央へ向けて飛ばす。
// 物理の時間で進める（画面には触れない）。35 枚以上の払い出しは宝船（fleet.js）が運び、船が出せずに順番待ちへ回したぶんは、ここから出る。
// 飛ばす前に確かめること：
//   口の前 … ほかのメダルが居たら、その側は出さずに待つ（もう片方が空いていれば、そちらから出す）。居すわっていたら、中央へ押しのける
//   投入レーン … レーンには物理の当たりが無いので、落ちていく所にレーンが来ていたら、速さを変えて手前に落とすか飛び越す。
//               変えられる範囲の速さでは、どうしても重なるときは、もう片方の口から出す。両方だめなら、レーンが動いているあいだだけ少し待ち、それでも空かなければ、ずっと遅くして口のすぐ先に落とすか、そのまま出す（止めない）
// 枚数：当たりの枚数 ＝ 出した数（sim.count.payoutOut）＋ まだ出していない数（sim.owed）。
// 出来事は events に { type: 'payout', side, x, y, z } を積む（x, y, z = 口の位置）
import { L, ejectWindow, laneInEjectBand } from './layout.js';

const E = L.EJECT;
const W0 = ejectWindow(0), W1 = ejectWindow(1), K = [W1[0] - W0[0], W1[1] - W0[1]];
const ROOM = 20; // メダルの上限まで、これだけ余裕を残す
const HOLD = 0.3; // 両方の口の先にレーンが来ているとき、待つ長さ（秒）
const SHOVE = 24; // 口の前がふさがったままのとき、じゃまなメダルを押しのける間隔（刻みの数）

export class Ejectors {
  constructor(sim) {
    this.sim = sim;
    this.next = -1; // 次に出す側
    this.t = 0; // 次の 1 枚までの残り秒数
    this.hold = 0; // レーンをよけて待っている秒数
    this.stuck = [0, 0]; // 口の前がふさがっている刻みの数（左・右）
    this.count = { out: [0, 0], blocked: 0, shoved: 0, dodged: 0, swapped: 0, eased: 0, forced: 0 }; // 出した数（左・右）、口の前がふさがっていて待った刻みの数、押しのけた回数、速さを変えた回数、反対の口へ回した回数、ずっと遅くして出した回数、レーンと重なるまま出した回数
  }

  step(events, dt) {
    const sim = this.sim, g = sim.game, ph = sim.ph;
    if (this.t > 0) this.t -= dt;
    if (!g || g.payoutQueue <= 0) { this.hold = 0; return; }
    if (this.t > 0 || ph.coins.length >= ph.capacity - ROOM) return;
    // 順番の側から試し、だめなら反対の側
    let side = 0, v = 0, laneBusy = false;
    for (const s of [this.next, -this.next]) {
      const k = s < 0 ? 0 : 1;
      if (!this._clear(s)) { this.count.blocked++; if (++this.stuck[k] % SHOVE === 0) this._shove(s); continue; }
      this.stuck[k] = 0;
      const pick = this._speed(s);
      if (pick) { side = s; v = pick; break; }
      laneBusy = true;
    }
    if (!side) {
      if (!laneBusy) return; // 口の前がふさがっている：空くまで待つ
      // どちらの口の先にも、レーンが来ている：レーンが動いているあいだは少し待ち、止まっているか、待っても空かなければ、順番の側（空いているほう）からそのまま出す
      const turning = sim.lanes.lanes.some((l) => Math.abs(l.v) > 0.2);
      if (turning && (this.hold += dt) < HOLD) return;
      // まず、ずっと遅くして口のすぐ先に落とせるかを見る。それもだめなら、ふつうの速さで出す
      for (const s of [this.next, -this.next]) { if (!this._clear(s)) continue; side ||= s; const slow = this._speed(s, E.SPEED_LAST); if (slow) { side = s; v = slow; break; } }
      if (v) this.count.eased++;
      else { const [a, b] = E.SPEED; v = a + sim.rnd() * (b - a); this.count.forced++; }
    } else if (side !== this.next) this.count.swapped++;
    this.hold = 0;
    this._fire(side, v, events);
    this.next = -side;
    this.t = sim.odds.TIME.payoutEvery;
  }

  // 飛び出す速さを決める。落ちていく所に、その側の投入レーンが来ていたら、手前に落ちる速さか、飛び越す速さへ変える。どちらも範囲の外なら null
  _speed(side, lo = E.SPEED_LIMIT[0]) {
    const rnd = this.sim.rnd, [a, b] = E.SPEED, v = a + rnd() * (b - a);
    const lane = laneInEjectBand(this.sim.lanes.lane(side).yaw);
    if (!lane) return v;
    // メダルがレーンと同じ高さを通る範囲は、速さ v に比例して伸びる：[W0[0] + K[0]·v, W0[1] + K[1]·v]
    const slow = (lane[0] - W0[1]) / K[1], fast = (lane[1] - W0[0]) / K[0]; // これより遅ければ手前に落ち、これより速ければ飛び越す
    if (v < slow || v > fast) return v;
    const hi = E.SPEED_LIMIT[1], vs = slow - 0.5 - rnd() * 3, vf = fast + 0.5 + rnd() * 3;
    const okS = vs >= lo, okF = vf <= hi;
    if (!okS && !okF) return null;
    this.count.dodged++;
    return okS && (!okF || v - vs < vf - v) ? vs : vf;
  }

  _fire(side, v, events) {
    const sim = this.sim, rnd = sim.rnd;
    const x = side * (E.X - E.TIP), y = E.Y, z = E.Z + (rnd() - 0.5) * 0.2;
    // 姿勢：寝たまま、先を少し上げる（進む向きに直角な水平の軸まわりに、わずかに傾ける）。向きはばらばら、表裏もばらばら
    const tilt = -(0.05 + rnd() * 0.12) * side + (rnd() < 0.5 ? Math.PI : 0), roll = (rnd() - 0.5) * 0.12, ya = rnd() * Math.PI * 2;
    const q = mul(mul({ x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) }, { x: Math.sin(roll / 2), y: 0, z: 0, w: Math.cos(roll / 2) }), { x: 0, y: Math.sin(ya / 2), z: 0, w: Math.cos(ya / 2) });
    sim.ph.addCoin(x, y, z, q,
      { x: -side * v, y: E.UP, z: E.VZ[0] + rnd() * (E.VZ[1] - E.VZ[0]) },
      { x: (rnd() - 0.5) * 3, y: (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 10), z: (rnd() - 0.5) * 3 }); // 水平に回りながら飛ぶ（ひらひらせず、寝たまま落ちる）
    sim.game.payoutQueue--; sim.count.payoutOut++; this.count.out[side < 0 ? 0 : 1]++;
    events.push({ type: 'payout', side, x: side * E.X, y, z: E.Z });
  }

  // 口の前（メダルを出す場所）に、ほかのメダルが居ないか。居たら _block に入れておく
  _clear(side) {
    const block = (this._block = []), R = L.COIN_R, cx = side * (E.X - E.TIP);
    for (const { body } of this.sim.ph.coins) {
      const p = body.translation();
      if (p.y < E.Y - 1.1 || p.y > E.Y + 1.6) continue;
      const dx = (cx - p.x) * side, dz = p.z - E.Z; // dx = 口から中央へ向かって、こちらが先にいる距離
      if (dx > -R - 0.4 && dx < 2 * R + 0.3 && Math.abs(dz) < 2 * R + 0.2) block.push(body);
    }
    return block.length === 0;
  }

  // 口の前に居すわったメダルを、中央へ押しのける
  _shove(side) {
    for (const body of this._block) { const v = body.linvel(); body.setLinvel({ x: v.x - side * 30, y: v.y + 4, z: v.z }, true); }
    this.count.shoved++;
  }
}

// 回転の合成（a のあとに b ではなく、b を先に、a をあとに掛ける）
function mul(a, b) {
  return { x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z };
}
