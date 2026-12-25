// 物理と遊びの進行を別スレッドで回す。画面側は毎フレーム「tick」を送り、結果（メダルの位置や、スロットの出来事）を受け取る。
import RAPIER from '@dimforge/rapier3d-compat';
import { SUBSTEP, MAX_COINS } from './physics.js';
import { PusherSim } from './sim.js';
import { L } from './layout.js';
import initial from './initial-state.json';

let sim = null, ph = null;
let acc = 0;

async function boot() {
  await RAPIER.init();
  sim = new PusherSim(RAPIER);
  ph = sim.ph;
  ph.restore(initial);
  ph.trackImpacts = true;
  postMessage({ type: 'ready' });
}

// 確認用：メダルの様子を数える（震え・はみ出し・立っている枚数など）
function probe() {
  let fast = 0, spin = 0, spin3 = 0, awake = 0, sumA = 0, out = 0, stand = 0, maxY = -99, minY = 99, sumV = 0, deep = 0;
  for (const { body } of ph.coins) {
    const p = body.translation(), v = body.linvel(), a = body.angvel(), q = body.rotation();
    const sp = Math.hypot(v.x, v.y, v.z), an = Math.hypot(a.x, a.y, a.z);
    sumV += sp;
    if (sp > 25) fast++;
    if (an > 12 && sp < 8) spin++; // ほぼ動いていないのに回っている = 震えの疑い
    if (an > 3 && sp < 6) spin3++;
    if (!body.isSleeping()) awake++;
    sumA += an;
    if (Math.abs(p.x) > L.WALL_X + 0.1 || p.z < L.BACK_Z - 0.1 || p.z > L.GLASS_Z + 0.1 || p.y > L.WALL_TOP) out++;
    // テーブルや押し板にめり込んでいないか
    if (p.y < 0.02 && p.z < L.FRONT_Z - 1.5 && (p.z < L.NOTCH_Z - 1.5 || Math.abs(p.x) < L.NOTCH_X - 1.5)) deep++;
    if (Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.5) stand++;
    maxY = Math.max(maxY, p.y); minY = Math.min(minY, p.y);
  }
  const g = sim.game;
  return { coins: ph.coins.length, balls: ph.balls.length, fast, spin, spin3, awake, meanAng: sumA / Math.max(1, ph.coins.length), out, stand, deep, maxY, minY, meanSpeed: sumV / Math.max(1, ph.coins.length), time: ph.time,
    count: sim.count, game: { state: g.state, hold: g.hold, tube: g.tube, payoutQueue: g.payoutQueue, stats: g.stats } };
}

onmessage = (e) => {
  const m = e.data;
  if (!ph) return;
  if (m.type === 'insert') { sim.insertCoin(m.x); return; }
  if (m.type === 'ball') { sim.insertBall(m.x, m.color); return; }
  if (m.type === 'freeze') { ph.frozen = !!m.on; return; } // 確認用：押し板を止める
  if (m.type === 'probe') { postMessage({ type: 'probe', data: probe() }); return; }
  // 確認用：演出を見るために、次の抽選の結果を決めておく／保留を足す／筒にオーブを足す
  if (m.type === 'debug') {
    const g = sim.game;
    if (m.force) {
      const w = sim.odds.WINS.find((x) => x.symbol === m.force);
      const orig = g._draw.bind(g);
      g._draw = () => {
        g._draw = orig;
        if (m.force === 'reach') { let d; do { d = orig(); } while (!(d.reach && !d.win)); return d; }
        let d; do { d = orig(); } while (d.win !== w); return d;
      };
    }
    if (m.hold) for (let i = 0; i < m.hold; i++) g.onChecker(0);
    if (m.tube) for (let i = 0; i < m.tube; i++) g.onOrbWon(i % 4);
    return;
  }
  if (m.type !== 'tick') return;

  acc = Math.min(acc + m.dt, SUBSTEP * 4);
  const events = [];
  const t0 = performance.now();
  let steps = 0;
  while (acc >= SUBSTEP) { sim.step(events); acc -= SUBSTEP; steps++; }
  const ms = performance.now() - t0;

  // メダル：id, x, y, z, qx, qy, qz, qw
  const n = ph.coins.length;
  const buf = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const c = ph.coins[i], p = c.body.translation(), q = c.body.rotation(), o = i * 8;
    buf[o] = c.id; buf[o + 1] = p.x; buf[o + 2] = p.y; buf[o + 3] = p.z;
    buf[o + 4] = q.x; buf[o + 5] = q.y; buf[o + 6] = q.z; buf[o + 7] = q.w;
  }
  const balls = ph.balls.map(({ body, color, id }) => {
    const p = body.translation(), q = body.rotation();
    return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, color, id];
  });
  // 音にする衝突は、強いものから数個だけ
  let impacts = ph.impacts;
  if (impacts.length > 6) { impacts.sort((a, b) => b.s - a.s); impacts = impacts.slice(0, 6); }
  ph.impacts = [];
  const g = sim.game;
  postMessage({ type: 'state', buf, n, balls, trayZ: ph.trayZ, time: ph.time, events, game: g.takeEvents(), hold: g.hold, tube: g.tube, queue: g.payoutQueue, impacts, ms, steps, full: n >= MAX_COINS }, [buf.buffer]);
};

boot();
