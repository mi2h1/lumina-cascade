// 抽選の確率と払い出し枚数は、すべてここで決める（ここだけ直せば、画面・音・測定の道具に反映される）。
// 払い出し率は tools/rtp.mjs で、実際の物理と一緒に回して測る。値を変えたら測り直すこと。

// 図柄（絵は symbols.js）。並びの番号がそのまま図柄の番号になる
export const SYMBOLS = ['seven', 'prism', 'orb', 'bell', 'bar', 'drop'];

// 3 本のリールの帯（見た目の並び）。当たりの確率は下の表で決まり、帯の枚数には左右されない
const S = { seven: 0, prism: 1, orb: 2, bell: 3, bar: 4, drop: 5 };
export const STRIPS = [
  [S.seven, S.drop, S.bar, S.bell, S.prism, S.drop, S.bar, S.orb, S.bell, S.drop, S.bar, S.bell],
  [S.seven, S.bar, S.drop, S.orb, S.bell, S.bar, S.prism, S.drop, S.bell, S.bar, S.drop, S.bell],
  [S.seven, S.bell, S.drop, S.bar, S.orb, S.drop, S.bell, S.prism, S.bar, S.drop, S.bell, S.bar],
];

export const ODDS = {
  HOLD_MAX: 4, // 回転中にチェッカーを通った分は、ここまで保留する

  // 当たり（3 つそろい）。p = 1 回転あたりの確率、pay = 払い出し枚数、orb = オーブが 1 個出る確率
  // tier：1 = 小、2 = 中、3 = 大（演出と音が変わる）
  WINS: [
    { symbol: 'seven', tier: 3, p: 1 / 300, pay: 80, orb: 1 },
    { symbol: 'prism', tier: 2, p: 1 / 100, pay: 35, orb: 0.5 },
    { symbol: 'orb', tier: 1, p: 1 / 50, pay: 5, orb: 1 },
    { symbol: 'bell', tier: 1, p: 1 / 32, pay: 10, orb: 0 },
    { symbol: 'bar', tier: 1, p: 1 / 28, pay: 7, orb: 0 },
    { symbol: 'drop', tier: 1, p: 1 / 20, pay: 5, orb: 0 },
  ],
  // 外れのうち、2 つそろって（リーチになって）から外れる割合
  REACH_MISS: 0.1,

  // オーブの筒：この数たまると払い出して空になる（次回、ここを中央の塔のボール抽選に差し替える）
  TUBE_SIZE: 5,
  TUBE_PAY: 30,
  ORBS_ON_FIELD_MAX: 6, // フィールドに同時に出せるオーブの上限（超えた分は、メダル ORB_FALLBACK_PAY 枚で払う）
  ORB_FALLBACK_PAY: 5,

  // 進行の時間（秒）
  TIME: {
    stop1: 0.85, // 左が止まる
    stop2: 1.4, // 右が止まる
    stop3: 1.95, // 中が止まる（リーチでないとき）
    reach: [2.2, 2.2, 3.4, 4.4], // リーチのとき、右が止まってから中が止まるまで（外れ、小、中、大）
    rest: 0.35, // 外れのあと、次の回転まで
    fast: 0.6, // 保留がたまっているとき、外れの回転にかける時間の倍率（早送り）
    celebrate: [0, 1.5, 3.2, 5.5], // 当たりの演出の長さ（小・中・大）
    tubeFull: 3.8, // 筒がいっぱいになってから、空になるまで
    tubeDelay: 1.5, // 最後のオーブを落としてから、筒が光って払い出しが始まるまで
    payoutEvery: 0.11, // 払い出しのメダルが出てくる間隔
  },
};

// 1 回転あたりの平均払い出し枚数（オーブ分は除く）と、当たりの出る割合
export function oddsSummary(o = ODDS) {
  let pay = 0, hit = 0, orbs = 0;
  for (const w of o.WINS) { pay += w.p * w.pay; hit += w.p; orbs += w.p * w.orb; }
  return { payPerSpin: pay, hitRate: hit, orbsPerSpin: orbs };
}
