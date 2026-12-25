// 入口。読み込み画面を動かしながら、物理（いちばん大きい）と本体を並べて読む。
// 本体は読み終わると自分で組み立てを始める。物理は、届きしだい別スレッドで起動しておく。
import workerUrl from './worker.js?worker&url';
import { download, fail, waiting } from './loading.js';

const WORKER_BYTES = 4.68e6; // 物理の、圧縮を解いた大きさの目安。圧縮で届くときは全体の大きさが分からないので、これで割る
const got = { worker: 0, main: 0 };
const update = () => download(got.worker * 0.8 + got.main * 0.2);

async function readWorker() {
  const res = await fetch(workerUrl);
  if (!res.ok) throw new Error(`物理を読めません（${res.status}）`);
  const total = !res.headers.get('content-encoding') && +res.headers.get('content-length') || WORKER_BYTES;
  const reader = res.body.getReader();
  for (let n = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length; got.worker = Math.min(0.99, n / total); update();
  }
  got.worker = 1; update();
  return new Worker(workerUrl, { type: 'module' }); // ブラウザに残った分を使うので、もう一度ダウンロードはしない
}

waiting.worker = readWorker();
waiting.workerReady = waiting.worker.then((w) => new Promise((done) => { w.addEventListener('message', done, { once: true }); w.addEventListener('error', fail); })); // 最初の知らせは「起動した」だけ
waiting.mainRead = () => { got.main = 1; update(); };
waiting.workerReady.catch(fail);
import('./main.js').catch(fail);
