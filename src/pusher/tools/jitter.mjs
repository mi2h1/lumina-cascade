// 震えの確認：押し板を動かした状態と止めた状態で、「ほぼ止まっているのに回っている」メダルを数える
// 使い方：node src/pusher/tools/jitter.mjs '{"iter":8}'
globalThis.__physOpt = JSON.parse(process.argv[2] || '{}');
const RAPIER = (await import('@dimforge/rapier3d-simd-compat')).default;
const { readFileSync } = await import('node:fs');
const { PusherPhysics, SUBSTEP } = await import('../physics.js');
await RAPIER.init();
const snap = JSON.parse(readFileSync(new URL('../initial-state.json', import.meta.url)));
const ph = new PusherPhysics(RAPIER);
ph.restore(snap);
const out = [];
const measure = (sec) => {
  const n = Math.round(sec / SUBSTEP);
  let acc3 = 0, acc1 = 0, angSum = 0, samples = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    ph.step(out);
    if (i % 12 === 0) {
      samples++;
      for (const { body } of ph.coins) {
        const v = body.linvel(), a = body.angvel();
        const sp = Math.hypot(v.x, v.y, v.z), an = Math.hypot(a.x, a.z); // 水平軸まわり = がたつき
        if (sp < 6 && an > 3) acc3++;
        if (sp < 6 && an > 1) acc1++;
        angSum += an;
      }
    }
  }
  return { rock3: +(acc3 / samples).toFixed(2), rock1: +(acc1 / samples).toFixed(2), meanAng: +(angSum / samples / ph.coins.length).toFixed(3), ms: +((performance.now() - t0) / n).toFixed(2) };
};
measure(4);
const moving = measure(10);
ph.frozen = true;
measure(2);
const still = measure(4);
// 流れの確認：投入口から入れ続けて、入れた分が出ていくか
ph.frozen = false;
const { L } = await import('../layout.js');
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const o0 = out.length; let fed = 0;
const every = Math.round(0.4 / SUBSTEP), nn = Math.round(60 / SUBSTEP);
for (let i = 0; i < nn; i++) { if (i % every === 0 && ph.addCoin((rnd() - 0.5) * 30, L.SLOT_Y, L.SLOT_Z, undefined, { x: 0, y: 2, z: 34 })) fed++; ph.step(out); }
console.log('  流れ：60 秒で 入 ' + fed + ' / 出 ' + (out.length - o0) + '（獲得 ' + out.slice(o0).filter((e) => e.win).length + '）');
let minY = 9; const ys = []; for (const { body } of ph.coins) { const p = body.translation(); minY = Math.min(minY, p.y); if (p.z > ph.trayZ + 1.5 && p.y < 0.4) ys.push(p.y); }
ys.sort((a, b) => a - b); console.log('  下段のいちばん下の層の高さ（めり込みが無ければ 0.090）: 5%=' + ys[Math.floor(ys.length * 0.05)].toFixed(3) + ' 中央=' + ys[Math.floor(ys.length * 0.3)].toFixed(3) + ' n=' + ys.length);
console.log(JSON.stringify(globalThis.__physOpt), 'moving', JSON.stringify(moving), 'still', JSON.stringify(still), 'coins', ph.coins.length, 'minY', minY.toFixed(3));
