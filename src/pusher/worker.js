// 物理と遊びの進行を別スレッドで回す。画面側は毎フレーム「tick」を送り、結果（メダルの位置や、スロットの出来事）を受け取る。
import RAPIER from '@dimforge/rapier3d-simd-compat';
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
    count: sim.count, game: { state: g.state, hold: g.hold, tube: g.tube, payoutQueue: g.payoutQueue, stats: g.stats },
    lanes: { onLane: sim.lanes.onLane, count: sim.lanes.count }, owed: sim.owed, ejectors: sim.ejectors.count,
    ship: { waiting: g.shipWaiting, carrying: sim.fleet.carrying, phase: sim.fleet.run ? sim.fleet.run.phase : 'cruise', pos: sim.fleet.pos, count: sim.fleet.count } };
}

onmessage = (e) => {
  const m = e.data;
  if (!ph) return;
  // 投入レーン：aim = そのレーンを x へ向ける、insert = そのレーンへ 1 枚入れる（x があれば、先に向ける。settle = 向ききってから蹴り出す）
  if (m.type === 'aim') { sim.laneAim(m.side, m.x); return; }
  if (m.type === 'insert') { if (m.x !== undefined) sim.laneAim(m.side, m.x); sim.laneInsert(m.side, !!m.settle); return; }
  if (m.type === 'ball') { sim.game.orbQueue++; return; } // 確認用：オーブを 1 個、レールへ出す
  if (m.type === 'freeze') { ph.frozen = !!m.on; return; } // 確認用：押し板を止める
  if (m.type === 'probe') { postMessage({ type: 'probe', data: probe() }); return; }
  // 確認用：演出を見るために、次の抽選の結果を決めておく／保留を足す／筒にオーブを足す
  if (m.type === 'debug') {
    const g = sim.game;
    if (m.force) { // 次の抽選だけ差し替える。続けて送られても入れ子にせず、最後のものだけを使う。引けないものなら、ふつうの抽選に戻す
      const draw = () => Object.getPrototypeOf(g)._draw.call(g);
      const ok = m.force === 'reach' ? (d) => d.reach && !d.win : (d) => d.win && d.win.symbol === m.force; // 宵祭りとふだんで表が違うので、図柄の名前で比べる
      g._draw = () => { delete g._draw; let d, k = 0; do { d = draw(); } while (!ok(d) && ++k < 2e4); return d; };
    }
    if (m.hold) for (let i = 0; i < m.hold; i++) g.onChecker(0);
    if (m.croon) { sim.croon.forceTall = !!m.tall; sim.croon.force.push(...[].concat(m.croon)); if (!sim.croon.busy) g.croonQueue.push(1); } // 確認用：小クルーンを始め、入った穴の結果を順に決める（例：['tower', 'add', 'add', 'end']）
    if (m.yoi && !g.yoi.active) g.yoi.pending = m.yoi === true ? 'seven' : m.yoi; // 確認用：宵祭りに入れる（'seven'・'lantern'・'ceiling'）
    if (m.yoiKeep !== undefined) g.yoi.force = m.yoiKeep; // 次の「続くか」の結果
    if (m.yoiLeft !== undefined) g.yoi.left = m.yoiLeft; // 残りの回転数
    if (m.yoiLanterns !== undefined) g.yoi.lanterns = m.yoiLanterns; // 灯っている灯籠の数
    if (m.yoiAdd) { g.yoi.left += m.yoiAdd; g.events.push({ type: 'yoiAdd', spins: m.yoiAdd, left: g.yoi.left, gate: 0 }); }
    if (m.yoiSince !== undefined) g.yoi.since = m.yoiSince; // 前の宵祭りから回した数（天井の確認）
    if (m.pay) g.payoutQueue += m.pay | 0; // 確認用：射出口から、その枚数を出す
    if (m.fall) for (const s of sim.tower.standing) { const p = s.body.translation(); s.body.setTranslation({ x: p.x, y: p.y, z: L.FRONT_Z - 1 }, true); } // 確認用：立っている塔を手前の縁へ動かして、崩す
    if (m.center) { g.centerQueue.push(m.from || 'croon'); if (Array.isArray(m.center)) sim.center.force.push(...m.center); } // 確認用：中央クルーンを始める。['sjp'] などで結果を決める
    if (m.sjp) sim.center.sjp = Math.min(sim.odds.CENTER.SJP.max, Math.max(sim.odds.CENTER.SJP.start, m.sjp | 0)); // SJP の枚数（前に遊んだときの続き）
    if (m.falls) sim.falls.add(m.falls | 0); // 確認用：大滝で落とす
    if (m.tube) for (let i = 0; i < m.tube; i++) g.onOrbWon(i % 4);
    if (m.seat) L.SEAT_NO = m.seat; // 確認用：別の席に座って見る（補充の樋の位置が、そのぶんずれる）
    if (m.stock) sim.fleet.stock = m.stock.slice(); // 確認用：荷舟の積み荷を決める（例：[0, 0, 25]）
    if (m.shipAt !== undefined) sim.fleet.pos = m.shipAt; // 確認用：船団を、走路のその道のり（cm。0 = 自分の席の中央）へ置く
    if (m.ship) g._pay(Math.max(sim.odds.SHIP.MIN_PAY, m.ship | 0)); // 船団に荷を積んで呼ぶ（枚数を渡す。35 で 1 艘、80 で 3 艘）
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
  // 塔のメダル（床から顔を出しているものと、立っている塔）も、同じ並びに足す（物理のメダルになっても番号は変わらない）
  const tw = sim.tower, inTower = [];
  tw.each((...c) => inTower.push(c));
  const n0 = ph.coins.length, n = Math.min(MAX_COINS, n0 + inTower.length);
  const buf = new Float32Array(n * 8);
  for (let i = n0; i < n; i++) buf.set(inTower[i - n0], i * 8);
  for (let i = 0; i < n0; i++) {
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
  const g = sim.game, cr = sim.croon.croon, cb = cr.ball, ce = sim.center.croon.ball;
  postMessage({ type: 'state', buf, n, balls, trayZ: ph.trayZ, time: ph.time, events, game: g.takeEvents(), hold: g.hold, tube: g.tube, yoi: g.yoi.view, queue: g.payoutQueue, shipQueue: g.shipQueue.length, ship: sim.fleet.pos, lanes: sim.lanes.lanes.map((l) => [l.yaw, ...l.coins]), impacts, ms, steps, full: n >= MAX_COINS,
    // 小クルーン：皿の向きと、皿の上の玉（皿の中心からの位置と姿勢）。塔：進み具合と枚数
    croon: { angle: cr.angle, table: sim.croon.table, state: sim.croon.state, ball: cb ? [cb.x, cb.y, cb.z, ...cb.q, cb.color] : null },
    center: { angle: sim.center.croon.angle, state: sim.center.state, sjp: sim.center.sjp, ball: ce ? [ce.x, ce.y, ce.z, ...ce.q, ce.color] : null },
    falls: { state: sim.falls.state, left: sim.falls.left },
    tower: { state: tw.state, n: tw.n, h: tw.h, z: tw.z, tall: tw.tall, stand: tw.standing.map((s) => s.h) } }, [buf.buffer]);
};

boot();
