// 払い出し率を測る道具：実際の物理（Rapier）とスロットの進行を一緒に回し、「入れた枚数」に対して「手前に落ちて獲得した枚数」を数える。
// 使い方：node src/pusher/tools/rtp.mjs [--minutes 60] [--seed 1] [--rate 2] [--window 10] [--nogame]
//   --rate    1 秒あたりに入れる枚数（遊ぶ人の速さ）
//   --window  ばらつきを見るための区切り（分）
//   --nogame  スロットを止めて、物理だけの戻り率を測る
import RAPIER from '@dimforge/rapier3d-compat';
import { readFileSync } from 'node:fs';
import { SUBSTEP } from '../physics.js';
import { PusherSim } from '../sim.js';
import { oddsSummary } from '../odds.js';
import { L } from '../layout.js';

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : (process.argv[i + 1] ?? true); };
const minutes = +arg('minutes', 60), rate = +arg('rate', 2), windowMin = +arg('window', 10), noGame = process.argv.includes('--nogame');
let seed = (+arg('seed', 1) * 2654435761) >>> 0;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

await RAPIER.init();
const sim = new PusherSim(RAPIER, { rnd, game: !noGame });
const ph = sim.ph, game = sim.game || { payoutQueue: 0, stats: { spins: 0, overflow: 0, wins: [0, 0, 0, 0], paid: 0, paidTube: 0, orbsOut: 0, tubeFulls: 0, reaches: 0 } };
ph.restore(JSON.parse(readFileSync(new URL('../initial-state.json', import.meta.url))));
const coins0 = ph.coins.length;

const every = Math.round(1 / rate / SUBSTEP), total = Math.round((minutes * 60) / SUBSTEP), win = Math.round((windowMin * 60) / SUBSTEP);
const out = [];
const windows = [];
let w0 = { inserted: 0, won: 0 }, maxCoins = 0, queueMax = 0;
const t0 = performance.now();
for (let i = 0; i < total; i++) {
  if (i % (win || 1) === 0 && i) process.stderr.write(`  ${Math.round((i * SUBSTEP) / 60)} 分 / ${minutes} 分\n`);
  if (i % every === 0) sim.insertCoin((rnd() - 0.5) * 2 * (L.WALL_X - 3));
  sim.step(out);
  out.length = 0;
  if (ph.coins.length > maxCoins) maxCoins = ph.coins.length;
  if (game.payoutQueue > queueMax) queueMax = game.payoutQueue;
  if ((i + 1) % win === 0) {
    windows.push(+(((sim.count.won - w0.won) / (sim.count.inserted - w0.inserted)) * 100).toFixed(1));
    w0 = { inserted: sim.count.inserted, won: sim.count.won };
  }
}
const c = sim.count, s = game.stats;
const mean = windows.reduce((a, b) => a + b, 0) / windows.length;
const sd = Math.sqrt(windows.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, windows.length - 1));
// フィールドに残っている枚数の増減も「まだ払い出されていない分」として見る
console.log(JSON.stringify({
  seed: +arg('seed', 1), minutes, rate, noGame,
  inserted: c.inserted, won: c.won, lost: c.lost,
  rtp: +((c.won / c.inserted) * 100).toFixed(2),
  rtpWithFieldChange: +(((c.won + ph.coins.length - coins0 + game.payoutQueue) / c.inserted) * 100).toFixed(2),
  frontShare: +((c.won / (c.won + c.lost)) * 100).toFixed(1),
  checker: c.checker, checkerPerInsert: +(c.checker / c.inserted).toFixed(3),
  spins: s.spins, overflow: s.overflow, wins: s.wins.slice(1), reaches: s.reaches,
  paidSlot: s.paid, paidTube: s.paidTube, orbsOut: s.orbsOut, orbWon: c.orbWon, orbLost: c.orbLost, tubeFulls: s.tubeFulls,
  coinsStart: coins0, coinsEnd: ph.coins.length, coinsMax: maxCoins, queueMax,
  windowMin, windows, windowMean: +mean.toFixed(1), windowSd: +sd.toFixed(1),
  odds: oddsSummary(), wallSec: Math.round((performance.now() - t0) / 1000),
}));
