// 払い出し率を測る道具：実際の物理（Rapier）とスロットの進行を一緒に回し、「入れた枚数」に対して「手前に落ちて獲得した枚数」を数える。
// 使い方：node src/pusher/tools/rtp.mjs [--minutes 60] [--seed 1] [--rate 2] [--window 10] [--nogame]
//   --rate    1 秒あたりに入れる枚数（遊ぶ人の速さ）
//   --window  ばらつきを見るための区切り（分）
//   --nogame  スロットを止めて、物理だけの戻り率を測る
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { readFileSync } from 'node:fs';
import { SUBSTEP } from '../physics.js';
import { PusherSim } from '../sim.js';
import { oddsSummary } from '../odds.js';
import { L, orbRailPath } from '../layout.js';

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : (process.argv[i + 1] ?? true); };
const minutes = +arg('minutes', 60), rate = +arg('rate', 2), windowMin = +arg('window', 10), noGame = process.argv.includes('--nogame');
let seed = (+arg('seed', 1) * 2654435761) >>> 0;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

await RAPIER.init();
const sim = new PusherSim(RAPIER, { rnd, game: !noGame });
const ph = sim.ph, game = sim.game || { payoutQueue: 0, stats: { spins: 0, overflow: 0, wins: [0, 0, 0, 0], paid: 0, orbsOut: 0, tubeFulls: 0, reaches: 0 } };
ph.restore(JSON.parse(readFileSync(new URL('../initial-state.json', import.meta.url))));
const coins0 = ph.coins.length;

const every = Math.round(1 / rate / SUBSTEP), total = Math.round((minutes * 60) / SUBSTEP), win = Math.round((windowMin * 60) / SUBSTEP);
const out = [];
const windows = [];
// オーブの居座りとレールの詰まりを見るための記録
const railEnd = orbRailPath().end;
const orb = { ages: [], onRail: new Map(), railTimes: [], railMax: 0, fieldMax: 0, fieldSum: 0, coinOnRail: 0, samples: 0 };
let w0 = { inserted: 0, won: 0 }, maxCoins = 0, queueMax = 0, aimX = 0, aimSide = 1, aimAt = -1;
const back = { samples: 0, sum: 0, max: 0, stuck: 0 }, backAge = new Map(); // 奥の壁ぎわ（壁から 1.6cm 以内）にいるメダルの数と、同じメダルが居つづけた秒数
const t0 = performance.now();
for (let i = 0; i < total; i++) {
  if (i % (win || 1) === 0 && i) process.stderr.write(`  ${Math.round((i * SUBSTEP) / 60)} 分 / ${minutes} 分\n`);
  // 投入：狙う x を左右いっぱいに散らす。x の側のレーンを向け、0.3 秒あと（首が向いたころ）に 1 枚入れる
  if (i % every === 0) { aimX = (rnd() - 0.5) * 2 * (L.WALL_X - 1.8); aimSide = aimX < 0 ? -1 : 1; sim.laneAim(aimSide, aimX); aimAt = i + 36; }
  if (i === aimAt) sim.laneInsert(aimSide);
  sim.step(out);
  for (const e of out) if (e.type === 'ball') orb.ages.push(e.age);
  out.length = 0;
  // レールの上にいる時間（払い出し口を出てから、レールの端を落ちるまで）
  for (const b of ph.balls) {
    if (b.offRail) continue;
    const p = b.body.translation();
    if (p.y < railEnd.y - 2.2) { b.offRail = true; if (b.born > 0 && orb.onRail.delete(b.id)) orb.railTimes.push(ph.time - b.born); }
    else if (b.born > 0) { orb.onRail.set(b.id, ph.time - b.born); if (ph.time - b.born > orb.railMax) orb.railMax = ph.time - b.born; }
  }
  if (i % 120 === 0) {
    orb.samples++; orb.fieldSum += ph.balls.length; if (ph.balls.length > orb.fieldMax) orb.fieldMax = ph.balls.length;
    // レールに載って止まっているメダル（詰まりのもと）が無いか
    for (const { body } of ph.coins) { const p = body.translation(); if (p.y > 6.5 && p.x < -6 && p.z > -9.5) { const v = body.linvel(); if (Math.hypot(v.x, v.y, v.z) < 3) orb.coinOnRail++; } }
  }
  // 壁ぎわのメダルが、押し板の往復で前へ送り出されているか（同じメダルが 60 秒をこえて壁ぎわに居たら、挟まりとして数える）
  if (i % 120 === 0) {
    let n = 0; const seen = new Set();
    for (const c of ph.coins) { const p = c.body.translation(); if (p.z < L.BACK_Z + L.COIN_R + 0.35 && p.y > L.TRAY_TOP - 0.2 && p.y < 9) { n++; seen.add(c.id); const a = (backAge.get(c.id) || 0) + 1; backAge.set(c.id, a); if (a > back.max) back.max = a; if (a === 61) back.stuck++; } }
    for (const id of backAge.keys()) if (!seen.has(id)) backAge.delete(id);
    back.samples++; back.sum += n;
  }
  if (ph.coins.length > maxCoins) maxCoins = ph.coins.length;
  if (sim.owed > queueMax) queueMax = sim.owed;
  if ((i + 1) % win === 0) {
    windows.push(+(((sim.count.won - w0.won) / (sim.count.inserted - w0.inserted)) * 100).toFixed(1));
    w0 = { inserted: sim.count.inserted, won: sim.count.won };
  }
}
const c = sim.count, s = game.stats;
const sorted = (a) => [...a].sort((x, y) => x - y), pct = (a, q) => (a.length ? +sorted(a)[Math.min(a.length - 1, Math.floor(a.length * q))].toFixed(1) : null);
const left = ph.balls.map((b) => +(ph.time - b.born).toFixed(0));
const mean = windows.reduce((a, b) => a + b, 0) / windows.length;
const sd = Math.sqrt(windows.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, windows.length - 1));
// フィールドに残っている枚数の増減も「まだ払い出されていない分」として見る
console.log(JSON.stringify({
  seed: +arg('seed', 1), minutes, rate, noGame,
  inserted: c.inserted, won: c.won, lost: c.lost,
  rtp: +((c.won / c.inserted) * 100).toFixed(2),
  rtpWithFieldChange: +(((c.won + ph.coins.length - coins0 + sim.owed + sim.lanes.onLane) / c.inserted) * 100).toFixed(2),
  frontShare: +((c.won / (c.won + c.lost)) * 100).toFixed(1),
  checker: c.checker, checkerPerInsert: +(c.checker / c.inserted).toFixed(3),
  spins: s.spins, overflow: s.overflow, wins: s.wins.slice(1), reaches: s.reaches,
  paidSlot: s.paid, yoi: sim.game ? sim.game.yoi.stats : null, croon: sim.croon.count, center: { ...sim.center.count, sjp: sim.center.sjp }, falls: sim.falls.count, orbsOut: s.orbsOut, orbWon: c.orbWon, orbLost: c.orbLost, tubeFulls: s.tubeFulls,
  // オーブ：フィールドにいた秒数（出てから落ちるまで）、終わりに残っている玉のいた秒数、同時にいた数、レールの上にいた秒数
  orbStay: { n: orb.ages.length, median: pct(orb.ages, 0.5), p90: pct(orb.ages, 0.9), max: pct(orb.ages, 1), over5min: orb.ages.filter((a) => a > 300).length, leftAtEnd: left },
  orbField: { mean: +(orb.fieldSum / Math.max(1, orb.samples)).toFixed(2), max: orb.fieldMax },
  rail: { n: orb.railTimes.length, median: pct(orb.railTimes, 0.5), max: +orb.railMax.toFixed(2), stuckNow: orb.onRail.size, coinOnRailSamples: orb.coinOnRail },
  lanes: { ...sim.lanes.count, onLaneAtEnd: sim.lanes.onLane }, // 投入レーン：入れた数、盤面へ出した数、先端で待たされた刻みの数、終わりに樋の上に残っていた数
  backWall: { mean: +(back.sum / Math.max(1, back.samples)).toFixed(2), longestSec: back.max, over60sec: back.stuck }, // 奥の壁ぎわのメダル：平均の枚数、同じメダルが居つづけた最長の秒数、60 秒をこえた枚数
  ship: sim.fleet.count, // 船団：配達の数、落とした枚数、満杯で配達をやめた回数とその枚数、途中で投入口へ回した枚数、当たりから止まるまでの秒数（合計と最長）
  coinsStart: coins0, coinsEnd: ph.coins.length, coinsMax: maxCoins, queueMax,
  windowMin, windows, windowMean: +mean.toFixed(1), windowSd: +sd.toFixed(1),
  odds: oddsSummary(), wallSec: Math.round((performance.now() - t0) / 1000),
}));
