// チェッカーの確かめ：上段の前の縁からメダルが落ちた数と、窓が数えた数、窓ごとの割合、数えもれ・数えすぎを調べる。
// 使い方：node src/pusher/tools/checker.mjs [--minutes 10] [--seed 1] [--aim gate]（gate = 窓の幅だけを狙って入れる）
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { readFileSync } from 'node:fs';
import { SUBSTEP } from '../physics.js';
import { PusherSim } from '../sim.js';
import { L } from '../layout.js';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const minutes = +arg('minutes', 10), aim = arg('aim', 'all');
let seed = (+arg('seed', 1) * 2654435761) >>> 0;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
await RAPIER.init();
const sim = new PusherSim(RAPIER, { rnd, game: false }), ph = sim.ph;
ph.restore(JSON.parse(readFileSync(new URL('../initial-state.json', import.meta.url))));
const was = new Map(), hist = new Map(), wait = [], per = L.CHECKER_X.map(() => 0);
let left = 0, inGate = 0, n = 0, far = 0, side = 1;
const total = minutes * 60 / SUBSTEP, out = [];
for (let i = 0; i < total; i++) {
  if (i % 60 === 0) { const x = aim === 'gate' ? L.CHECKER_X[Math.floor(rnd() * L.CHECKER_X.length)] + (rnd() - 0.5) * 2 : (rnd() - 0.5) * 2 * (L.WALL_X - 1.8); side = x < 0 ? -1 : 1; sim.laneAim(side, x); }
  if (i % 60 === 36) sim.laneInsert(side);
  sim.step(out);
  for (const e of out) if (e.type === 'checker') { n++; per[e.gate]++; }
  out.length = 0;
  const zf = ph.trayZ;
  for (const c of ph.coins) {
    const p = c.body.translation(), up = p.y > L.TRAY_TOP && p.z < zf, w = was.get(c.id);
    if (w && !up && p.z >= zf) { // 縁を越えた
      left++; const k = Math.floor(Math.abs(p.x) / 2) * 2; hist.set(k, (hist.get(k) || 0) + 1);
      if (L.CHECKER_X.some((x) => Math.abs(p.x - x) < L.CHECKER_W / 2)) { inGate++; wait.push({ c, at: i }); }
    }
    was.set(c.id, up);
  }
  // 縁を越えて 2 秒たっても、まだ数える高さまで落ちていないもの
  while (wait.length && i - wait[0].at > 240) { if (wait.shift().c.up) far++; }
}
const ins = sim.count.inserted;
console.log(JSON.stringify({ minutes, aim, inserted: ins, left, inGate, counted: n, stillAbove: far, perInsert: +(n / ins).toFixed(3), per, leftByAbsX: Object.fromEntries([...hist].sort((a, b) => a[0] - b[0])) }));
