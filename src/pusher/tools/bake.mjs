// 初期状態を作る道具：メダルを降らせ、投入口から入れ続けて「入れた分だけ落ちる」釣り合いまで回し、
// さらにスロットの払い出しも込みでしばらく遊んだあとの状態を保存する。隣の席に飾るメダルの山（動かさない見た目だけのもの）も一緒に作る。
// 使い方：node src/pusher/tools/bake.mjs
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { writeFileSync } from 'node:fs';
import { SUBSTEP } from '../physics.js';
import { PusherSim } from '../sim.js';
import { L } from '../layout.js';

await RAPIER.init();
// 乱数は固定（毎回同じ結果にする）
let seed = 20261225;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const sim = new PusherSim(RAPIER, { rnd });
const ph = sim.ph, game = sim.game;
sim.game = null; // 山ができるまでは、スロットを止めておく
const out = [];
const steps = (sec, each) => {
  const n = Math.round(sec / SUBSTEP);
  for (let i = 0; i < n; i++) {
    each && each(i);
    sim.step(out);
  }
};
const rq = () => sim.randomQuat();

const t0 = performance.now();
// 1) 降らせる：上段と下段の両方に
let spawned = 0;
const RAIN = Number(process.argv[2] || 330);
steps(14, (i) => {
  if (i % 4 === 0 && spawned < RAIN) {
    const upper = rnd() < 0.42;
    const x = (rnd() - 0.5) * 2 * (L.WALL_X - 2);
    const z = upper ? L.BACK_Z + 1.5 + rnd() * (ph.trayZ - L.BACK_Z - 2.5) : ph.trayZ + 2 + rnd() * (L.FRONT_Z - ph.trayZ - 4);
    ph.addCoin(x, (upper ? L.TRAY_TOP : 0) + 4 + rnd() * 5, z, rq());
    spawned++;
  }
});
// 2) 投入口から入れ続ける。30 秒ごとに出入りを見る
const every = Math.round(0.4 / SUBSTEP);
// 遊ぶときと同じ投入レーンから入れる（口が違うと、山の付きかたが変わる）。前の回に向けておいた側へ入れてから、次の狙いへ首を振る
let aimSide = 1;
const feed = () => {
  sim.laneInsert(aimSide);
  const x = (rnd() - 0.5) * 2 * (L.WALL_X - 1.8);
  aimSide = x < 0 ? -1 : 1; sim.laneAim(aimSide, x);
};
let fed = 0, lastOut = 0, lastFed = 0;
const fell = () => out.filter((e) => e.type === 'coin').length;
for (let block = 0; block < 12; block++) {
  steps(30, (i) => { if (i % every === 0) { feed(); fed++; } });
  const o = fell();
  console.log(`t=${ph.time.toFixed(0)} coins=${ph.coins.length} in=${fed - lastFed} out=${o - lastOut}`);
  const balanced = o - lastOut >= (fed - lastFed) * 0.9;
  lastOut = o; lastFed = fed;
  if (balanced && block >= 3) break;
}
// 3) スロット込みで遊ぶ（5 分）。そのあと、払い出しが残っていない区切りまで待つ
sim.game = game;
steps(300, (i) => { if (i % every === 0) feed(); });
for (let i = 0; i < 400 && (game.state !== 'idle' || game.yoi.active || game.yoi.pending || sim.owed > 0 || game.hold > 0 || game.tubeBusy > 0); i++) steps(0.5, (j) => { if (j % every === 0) feed(); });
sim.game = null;
console.log(`遊んだあと: coins=${ph.coins.length} balls=${ph.balls.length}`, game.stats);
// 4) オーブを置き、足さずに回して落ち着かせる
while (ph.balls.length) { ph.world.removeRigidBody(ph.balls.pop().body); }
// オーブはレールから下段にしか出ないので、置くのも下段だけ
const place = () => { ph.addBall(-9, 6.5, 5.5, 0); ph.addBall(6.5, 6.5, 2.6, 1); };
place();
steps(L.TRAY_PERIOD * 4);
// 落ち着くまでに落ちてしまったら、置き直す
for (let k = 0; k < 5 && ph.balls.length < 2; k++) { while (ph.balls.length) ph.world.removeRigidBody(ph.balls.pop().body); place(); steps(L.TRAY_PERIOD * (3 + k * 0.37)); }

let stand = 0, maxY = 0;
for (const { body } of ph.coins) {
  const q = body.rotation(), p = body.translation();
  if (Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.5) stand++;
  maxY = Math.max(maxY, p.y);
}
writeFileSync(new URL('../initial-state.json', import.meta.url), JSON.stringify(ph.snapshot()));
const cw = out.filter((o) => o.type === 'coin' && o.win).length, cl = out.filter((o) => o.type === 'coin' && !o.win).length;
console.log({ coins: ph.coins.length, balls: ph.balls.length, fed, win: cw, lose: cl, stand, maxY, simSec: ph.time });

// 5) 隣の席用：さらに回し、押し板がいちばん前に出た瞬間の山を 2 通り保存する（見た目だけに使う。数値は粗く丸める）
const r2 = (n) => Math.round(n * 100) / 100, r3 = (n) => Math.round(n * 1000) / 1000;
const piles = [];
for (let k = 0; k < 2; k++) {
  sim.game = game;
  steps(70 + k * 13, (i) => { if (i % every === 0) feed(); });
  sim.game = null;
  steps(1.5); // レーンに残ったメダルが、落ちて寝るまで
  // いちばん前に出る瞬間（sin = 1）まで進める
  const phase = (ph.time / L.TRAY_PERIOD) % 1;
  steps(((1.25 - phase) % 1) * L.TRAY_PERIOD);
  piles.push({
    trayZ: r2(ph.trayZ),
    coins: ph.coins.map(({ body }) => { const p = body.translation(), q = body.rotation(); return [r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; }),
    balls: ph.balls.map(({ body, color }) => { const p = body.translation(); return [r2(p.x), r2(p.y), r2(p.z), color]; }),
  });
  console.log(`隣の席 ${k}: coins=${ph.coins.length} trayZ=${ph.trayZ.toFixed(2)}`);
}
writeFileSync(new URL('../neighbor-state.json', import.meta.url), JSON.stringify(piles));
console.log({ wallSec: (performance.now() - t0) / 1000 });
