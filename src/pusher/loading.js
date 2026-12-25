// 読み込み画面：題字が％に合わせて左から灯る。index.html の #loading を動かす。
// 題字は動かさず、見せる範囲だけを変える。灯りと数字は同じ値から描くので、ずれない。
const $ = (id) => document.getElementById(id);
const box = $('loading'), lit = $('lit'), num = $('load-num'), text = $('load-text');
const DOWNLOAD = 0.3; // 全体のうち、ダウンロードの割合。残りは台の組み立てと最初の描画

let got = 0, built = 0; // ダウンロードと組み立ての、それぞれの進み（同時に進む）
let shown = 0, target = 0, last = 0, closed = false;
export const waiting = { worker: null, workerReady: null, mainRead: () => {} }; // 入口（boot.js）と本体（main.js）の待ち合わせ
export const marks = []; // 確認用：[名前, 時刻ms, 割合]

const write = () => { num.textContent = Math.floor(shown * 100 + 1e-6); lit.style.setProperty('--p', shown.toFixed(4)); };
function count(now) {
  if (closed) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  shown = Math.min(target, shown + Math.max(0.25, (target - shown) * 9) * dt);
  write();
  requestAnimationFrame(count);
}
requestAnimationFrame((t) => { last = t; count(t); });

function set(name) {
  if (closed) return;
  const p = DOWNLOAD * got + (1 - DOWNLOAD) * built;
  if (p > target) { target = Math.min(1, p); shown = Math.max(shown, target - 0.04); write(); } // 数字は、なめらかに追わせつつ、大きくは遅らせない
  if (name) marks.push([name, Math.round(performance.now()), +target.toFixed(3)]);
}
export const download = (k) => { got = k; set(); };

// シェーダーを並列で作れないブラウザ（Firefox など）では、時間の 7 割がシェーダー作り（0.26〜0.58）になる。数字が一定の速さで進むように、割り当てを変える
let serial = false;
export const setSerial = (on) => { serial = on; };
const pace = (k) => (!serial ? k : k < 0.26 ? k / 0.26 * 0.15 : k < 0.58 ? 0.15 + (k - 0.26) / 0.32 * 0.72 : 0.87 + (k - 0.58) / 0.42 * 0.13);

// 組み立ての区切り。k は組み立て全体の中での進み（0〜1）。画面が描き直されるのを待ってから、次へ進む
export function step(name, k) {
  built = Math.max(built, pace(k)); set(name);
  return new Promise((done) => {
    const t = setTimeout(done, 60); // 裏のタブでは描き直しが来ないので、待ちすぎない
    requestAnimationFrame(() => { clearTimeout(t); setTimeout(done, 0); });
  });
}
export function finish() {
  if (closed) return;
  got = built = 1; set('finish');
  closed = true; shown = 1; write();
  box.classList.add('done');
  setTimeout(() => box.remove(), 1500);
}
export function fail(err) {
  console.error(err);
  if (closed) return;
  closed = true;
  text.textContent = '読み込めませんでした。ページを再読み込みしてください';
}
