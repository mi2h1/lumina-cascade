// 初期状態を作る道具：メダルを降らせ、投入口から入れ続けて「入れた分だけ落ちる」釣り合いまで回し、その状態を保存する。
// 使い方：node src/pusher/tools/bake.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';
import { PusherPhysics, SUBSTEP } from '../physics.js';
import { L } from '../layout.js';

await RAPIER.init();
// 乱数は固定（毎回同じ結果にする）
let seed = 20261225;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const ph = new PusherPhysics(RAPIER);
const out = [];
const steps = (sec, each) => {
  const n = Math.round(sec / SUBSTEP);
  for (let i = 0; i < n; i++) { each && each(i); ph.step(out); }
};
const rq = () => {
  // ほぼ水平で少しだけ傾いた向き。図柄の向きと表裏はばらばらにする
  const a = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 0.5 + (rnd() < 0.5 ? Math.PI : 0);
  const c = Math.cos(tilt / 2), s = Math.sin(tilt / 2);
  const t = { x: Math.cos(a) * s, y: 0, z: Math.sin(a) * s, w: c };
  const ya = rnd() * Math.PI * 2, yc = Math.cos(ya / 2), ys = Math.sin(ya / 2);
  return { x: t.x * yc - t.z * ys, y: t.w * ys, z: t.z * yc + t.x * ys, w: t.w * yc };
};
const feed = () => ph.addCoin((rnd() - 0.5) * 2 * (L.WALL_X - 2.4), L.SLOT_Y, L.SLOT_Z, rq(),
  { x: (rnd() - 0.5) * 7, y: 2, z: 30 + rnd() * 9 }, { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 10, z: (rnd() - 0.5) * 6 });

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
let fed = 0, lastOut = 0, lastFed = 0;
for (let block = 0; block < 12; block++) {
  steps(30, (i) => { if (i % every === 0 && feed()) fed++; });
  const o = out.filter((e) => e.type === 'coin').length;
  console.log(`t=${ph.time.toFixed(0)} coins=${ph.coins.length} in=${fed - lastFed} out=${o - lastOut}`);
  const balanced = o - lastOut >= (fed - lastFed) * 0.9;
  lastOut = o; lastFed = fed;
  if (balanced && block >= 3) break;
}
// 3) 玉を置き、足さずに回して落ち着かせる
ph.addBall(-7.5, 6, 7, 0);
ph.addBall(6.5, 6, 3.5, 1);
ph.addBall(1.5, 9, -8, 2);
steps(L.TRAY_PERIOD * 4);

let stand = 0, maxY = 0;
for (const { body } of ph.coins) {
  const q = body.rotation(), p = body.translation();
  if (Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.5) stand++;
  maxY = Math.max(maxY, p.y);
}
writeFileSync(new URL('../initial-state.json', import.meta.url), JSON.stringify(ph.snapshot()));
const cw = out.filter((o) => o.type === 'coin' && o.win).length, cl = out.filter((o) => o.type === 'coin' && !o.win).length;
console.log({ coins: ph.coins.length, balls: ph.balls.length, fed, win: cw, lose: cl, stand, maxY, simSec: ph.time, wallSec: (performance.now() - t0) / 1000 });
