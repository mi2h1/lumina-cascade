// 物理を別スレッドで回す。画面側は毎フレーム「tick」を送り、結果（メダルの位置など）を受け取る。
import RAPIER from '@dimforge/rapier3d-compat';
import { PusherPhysics, SUBSTEP, MAX_COINS } from './physics.js';
import { L } from './layout.js';
import initial from './initial-state.json';

let ph = null;
let acc = 0;
let rnd = Math.random;

const randomQuat = () => {
  // 少し傾いた、向きばらばらの姿勢
  const a = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.7 + (rnd() < 0.5 ? Math.PI : 0);
  const c = Math.cos(tilt / 2), s = Math.sin(tilt / 2);
  const t = { x: Math.cos(a) * s, y: 0, z: Math.sin(a) * s, w: c };
  const ya = rnd() * Math.PI * 2, yc = Math.cos(ya / 2), ys = Math.sin(ya / 2);
  return { x: t.x * yc - t.z * ys, y: t.w * ys, z: t.z * yc + t.x * ys, w: t.w * yc };
};

async function boot() {
  await RAPIER.init();
  ph = new PusherPhysics(RAPIER);
  ph.restore(initial);
  ph.trackImpacts = true;
  postMessage({ type: 'ready' });
}

function insertCoin(x) {
  const cx = Math.max(-L.WALL_X + 2.2, Math.min(L.WALL_X - 2.2, x));
  return ph.addCoin(cx, L.SLOT_Y, L.SLOT_Z, randomQuat(),
    { x: (rnd() - 0.5) * 7, y: 2, z: 30 + rnd() * 9 },
    { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 6 });
}

function insertBall(x, color) {
  const cx = Math.max(-L.WALL_X + 3, Math.min(L.WALL_X - 3, x));
  return ph.addBall(cx, L.SLOT_Y + 6, L.SLOT_Z + 2.2, color, { x: (rnd() - 0.5) * 4, y: 0, z: 14 });
}

// 確認用：メダルの様子を数える（震え・はみ出し・立っている枚数など）
function probe() {
  let fast = 0, spin = 0, spin3 = 0, awake = 0, sumA = 0, out = 0, stand = 0, maxY = -99, minY = 99, sumV = 0, deep = 0;
  const worst = [];
  for (const { body } of ph.coins) {
    const p = body.translation(), v = body.linvel(), a = body.angvel(), q = body.rotation();
    const sp = Math.hypot(v.x, v.y, v.z), an = Math.hypot(a.x, a.y, a.z);
    sumV += sp;
    if (sp > 25) fast++;
    if (an > 12 && sp < 8) spin++; // ほぼ動いていないのに回っている = 震えの疑い
    if (an > 3 && sp < 6) { spin3++; worst.push([+p.x.toFixed(1), +p.y.toFixed(2), +p.z.toFixed(1), +a.x.toFixed(1), +a.y.toFixed(1), +a.z.toFixed(1), +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2), +sp.toFixed(1)]); }
    if (!body.isSleeping()) awake++;
    sumA += an;
    if (Math.abs(p.x) > L.WALL_X + 0.1 || p.z < L.BACK_Z - 0.1 || p.z > L.GLASS_Z + 0.1 || p.y > L.WALL_TOP) out++;
    // テーブルや押し板にめり込んでいないか
    if (p.y < 0.02 && p.z < L.FRONT_Z - 1.5 && (p.z < L.NOTCH_Z - 1.5 || Math.abs(p.x) < L.NOTCH_X - 1.5)) deep++;
    if (Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.5) stand++;
    maxY = Math.max(maxY, p.y); minY = Math.min(minY, p.y);
  }
  return { worst: worst.slice(0, 8), coins: ph.coins.length, balls: ph.balls.length, fast, spin, spin3, awake, meanAng: sumA / Math.max(1, ph.coins.length), out, stand, deep, maxY, minY, meanSpeed: sumV / Math.max(1, ph.coins.length), time: ph.time };
}

onmessage = (e) => {
  const m = e.data;
  if (!ph) return;
  if (m.type === 'insert') { insertCoin(m.x); return; }
  if (m.type === 'ball') { insertBall(m.x, m.color); return; }
  if (m.type === 'freeze') { ph.frozen = !!m.on; return; } // 確認用：押し板を止める
  if (m.type === 'probe') { postMessage({ type: 'probe', data: probe() }); return; }
  if (m.type !== 'tick') return;

  acc = Math.min(acc + m.dt, SUBSTEP * 4);
  const events = [];
  const t0 = performance.now();
  let steps = 0;
  while (acc >= SUBSTEP) { ph.step(events); acc -= SUBSTEP; steps++; }
  const ms = performance.now() - t0;

  // メダル：id, x, y, z, qx, qy, qz, qw
  const n = ph.coins.length;
  const buf = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const c = ph.coins[i], p = c.body.translation(), q = c.body.rotation(), o = i * 8;
    buf[o] = c.id; buf[o + 1] = p.x; buf[o + 2] = p.y; buf[o + 3] = p.z;
    buf[o + 4] = q.x; buf[o + 5] = q.y; buf[o + 6] = q.z; buf[o + 7] = q.w;
  }
  const balls = ph.balls.map(({ body, color }) => {
    const p = body.translation(), q = body.rotation();
    return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, color];
  });
  // 音にする衝突は、強いものから数個だけ
  let impacts = ph.impacts;
  if (impacts.length > 6) { impacts.sort((a, b) => b.s - a.s); impacts = impacts.slice(0, 6); }
  ph.impacts = [];
  postMessage({ type: 'state', buf, n, balls, trayZ: ph.trayZ, time: ph.time, events, impacts, ms, steps, full: n >= MAX_COINS }, [buf.buffer]);
};

boot();
