// メダルの投入レーン（左右 2 本、ハの字）の進行：首振り、溝の中を転がっているメダル、先端で物理のメダルへ引き継ぐところ。
// 物理の時間で進める（画面には触れない）。溝の中のメダルは物理には居らず、ここで位置だけを進める（立ったまま縁で転がる。速さは、下った高さから決まる）。
// 先端に着いた時点の向きで、立った姿勢・転がる回転のまま、物理のメダルとして飛び出す。
// 枚数：入れた数（count.in）＝ 溝の中と順番待ち（onLane）＋ 盤面へ出した数（count.out）。
// 出来事は events に { type: 'lane', phase: 'in'（軸を抜けて転がりはじめた）/ 'out'（先端から出た）, side, x } を積む
import { L, laneYaw, lanePoint, laneSpeed } from './layout.js';

const A = L.LANE;
const GAP = L.COIN_R * 2 + 0.2; // 溝の中で、前のメダルとあける間隔（立ったメダルどうしが、縁で触れない）
const TIP = L.COIN_R + 0.1; // 先端から、物理のメダルを出す位置まで（メダルが、溝の端をちょうど出たところ）
const SHOVE = 10; // 先端でつかえたとき、じゃまなメダルを押しのける間隔（刻みの数）
const LIFT = 0.9; // 先端の前に積もったメダルの山へ、乗り上げてよい高さ

export class Lanes {
  constructor(sim) {
    this.sim = sim;
    this.lanes = [-1, 1].map((side) => ({ side, yaw: 0.3, v: 0, target: 0.3, coins: [], queue: 0, waitAim: 0, stuck: 0 })); // coins = 溝の中のメダルの位置（支点からの距離。先頭が前）
    this.count = { in: 0, out: 0, held: 0 }; // 入れた数、盤面へ出した数、先端で待たされた刻みの数（詰まりの目安）
  }

  lane(side) { return this.lanes[side < 0 ? 0 : 1]; }
  // まだ盤面に出ていない枚数（順番待ち＋溝の中）
  get onLane() { let n = 0; for (const l of this.lanes) n += l.queue + l.coins.length; return n; }

  // 奥の壁での x を狙う
  aim(side, x) { const l = this.lane(side); l.x = x; l.target = laneYaw(side, this.sim.tower.state === 'idle' ? x : side * Math.max(-L.TOWER_AIM, side * x)); }
  // 塔が出入りしたとき、いまの狙いを向け直す
  reaim() { for (const l of this.lanes) if (l.x !== undefined) this.aim(l.side, l.x); }
  // 1 枚入れる。settle = true のときは、首が狙いに向ききってから入れる（タップ用）
  insert(side, settle = false) { const l = this.lane(side); l.queue++; if (settle) l.waitAim = 1; this.count.in++; }

  step(events, dt) {
    const ph = this.sim.ph, rnd = this.sim.rnd;
    for (const l of this.lanes) {
      // 首振り：ばねで狙いへ寄せ、速さに上限をかける
      const goal = l.target;
      l.v += ((goal - l.yaw) * A.TURN_K - l.v * A.TURN_C) * dt;
      l.v = Math.max(-A.TURN, Math.min(A.TURN, l.v));
      l.yaw += l.v * dt;
      // 口：順番待ちのメダルを、前のメダルとの間があいたら入れる
      if (l.queue > 0 && (!l.waitAim || (Math.abs(goal - l.yaw) < 0.012 && Math.abs(l.v) < 0.15))) {
        const last = l.coins[l.coins.length - 1];
        if (last === undefined || last >= GAP) {
          l.queue--; l.coins.push(0); if (l.queue === 0) l.waitAim = 0;
          events.push({ type: 'lane', phase: 'in', side: l.side, x: l.side * A.PIVOT_X });
        }
      }
      // 溝の中を転がる。前のメダルには追いつかない
      for (let i = 0; i < l.coins.length; i++) l.coins[i] = Math.min(l.coins[i] + laneSpeed(l.coins[i]) * dt, i ? l.coins[i - 1] - GAP : A.LEN);
      // 先端：立ったまま、転がる回転のまま、物理のメダルとして飛び出す。上限に届いているか、出る所がふさがっていたら、先端で待つ
      if (l.coins.length && l.coins[0] >= A.LEN) {
        const p = lanePoint(l.side, l.yaw, A.LEN + TIP), y = this._exitY(p, p.y + L.COIN_R + 0.03), v = laneSpeed(A.LEN);
        if (ph.coins.length < ph.capacity && y !== null) {
          // 姿勢：メダルの軸（円柱の y 軸）を、進む向きに直角な水平の向き n へ倒す。回転は、n のまわりに v / r（縁で転がる向き）
          const nx = p.dz, nz = -p.dx, h = Math.SQRT1_2, roll = rnd() * 6.283, c = Math.cos(roll / 2), s = Math.sin(roll / 2);
          // y 軸 → n：軸 (nz, 0, -nx) のまわりに 90 度。そのあと、n のまわりに適当な角度だけ回しておく（刻印の向きをばらす）
          const q1 = { x: nz * h, y: 0, z: -nx * h, w: h }, q2 = { x: nx * s, y: 0, z: nz * s, w: c };
          const q = { x: q2.w * q1.x + q2.x * q1.w + q2.y * q1.z - q2.z * q1.y, y: q2.w * q1.y - q2.x * q1.z + q2.y * q1.w + q2.z * q1.x, z: q2.w * q1.z + q2.x * q1.y - q2.y * q1.x + q2.z * q1.w, w: q2.w * q1.w - q2.x * q1.x - q2.y * q1.y - q2.z * q1.z };
          const w = v / L.COIN_R;
          const lean = (rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * 1.5); // 溝を出たメダルは、どちらかへ少し傾きはじめている（壁ぎわで、立ったまま残りにくい）
          ph.addCoin(p.x, y, p.z, q, { x: p.dx * v, y: 0, z: p.dz * v }, { x: nx * w + p.dx * lean, y: 0, z: nz * w + p.dz * lean });
          l.coins.shift(); l.stuck = 0; this.count.out++;
          events.push({ type: 'lane', phase: 'out', side: l.side, x: p.x });
        } else { this.count.held++; if (++l.stuck % SHOVE === 0) this._shove(p); }
      }
    }
  }

  // メダルを出す高さ。出る所の下に寝たメダルが積もっていたら、その山に乗り上げる高さまで上げる。
  // LIFT より高い山や、立ったメダルでふさがっているときは null（先端で待つ）。そのとき、じゃまなメダルを _block に入れておく
  _exitY(p, y0) {
    const R = L.COIN_R, near = [], block = (this._block = []);
    let y = y0;
    for (const { body } of this.sim.ph.coins) {
      const o = body.translation();
      if (o.y < y0 - R - 0.2 || o.y > y0 + LIFT + 2.6) continue;
      const rx = o.x - p.x, rz = o.z - p.z, along = Math.abs(rx * p.dx + rz * p.dz), across = Math.abs(rx * p.dz - rz * p.dx);
      if (along >= 2 * R + 0.05 || across >= R + 0.12) continue;
      const q = body.rotation(), up = Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z))), half = (L.COIN_H / 2) * up + R * Math.sqrt(1 - up * up);
      // 立ったメダルの下の縁は丸いので、真下から離れているほど低くてよい（need = このメダルを越えるのに要る中心の高さ）
      const g = Math.max(0, along - R), need = o.y + half + Math.sqrt(Math.max(0, R * R - g * g)) + 0.02;
      near.push([body, need, o.y - half]);
      if (o.y < y0) y = Math.max(y, Math.min(need, y0 + LIFT));
    }
    for (const [body, need, bottom] of near) if (need > y + 1e-6 && bottom < y + R) block.push(body);
    return block.length ? null : y;
  }

  // つかえたとき：後ろから転がってきたメダルが当たったのと同じように、じゃまなメダルを奥と横へ押しのける
  _shove(p) {
    for (const body of this._block) {
      const o = body.translation(), v = body.linvel(), rx = o.x - p.x, rz = o.z - p.z, s = rx * p.dz - rz * p.dx < 0 ? -1 : 1;
      body.setLinvel({ x: v.x + p.dx * 14 + p.dz * s * 26, y: v.y + 6, z: v.z + p.dz * 14 - p.dx * s * 26 }, true);
    }
  }
}
