// 抽選の確率と払い出し枚数は、すべてここで決める（ここだけ直せば、画面・音・測定の道具に反映される）。
// 払い出し率は tools/rtp.mjs で、実際の物理と一緒に回して測る。値を変えたら測り直すこと。

// 図柄（絵は symbols.js）。並びの番号がそのまま図柄の番号になる
// seven = 7、lantern = 提灯、orb = 玉（オーブ）、cherry = チェリー、fan = うちわ、bell = 鈴（よく出る小さい当たりほど後ろ）
export const SYMBOLS = ['seven', 'lantern', 'orb', 'cherry', 'fan', 'bell'];

// 3 本のリールの帯（見た目の並び）。当たりの確率は下の表で決まり、帯の枚数には左右されない
const S = { seven: 0, lantern: 1, orb: 2, cherry: 3, fan: 4, bell: 5 };
export const STRIPS = [
  [S.seven, S.bell, S.fan, S.cherry, S.lantern, S.bell, S.fan, S.orb, S.cherry, S.bell, S.fan, S.cherry],
  [S.seven, S.fan, S.bell, S.orb, S.cherry, S.fan, S.lantern, S.bell, S.cherry, S.fan, S.bell, S.cherry],
  [S.seven, S.cherry, S.bell, S.fan, S.orb, S.bell, S.cherry, S.lantern, S.fan, S.bell, S.cherry, S.fan],
];

export const ODDS = {
  HOLD_MAX: 4, // 回転中にチェッカーを通った分は、ここまで保留する

  // 当たり（3 つそろい）。p = 1 回転あたりの確率、pay = 払い出し枚数、orb = オーブが 1 個出る確率
  // tier：1 = 小、2 = 中、3 = 大（演出と音が変わる）
  WINS: [
    { symbol: 'seven', tier: 3, p: 1 / 600, pay: 80, orb: 1 },
    { symbol: 'lantern', tier: 2, p: 1 / 220, pay: 35, orb: 0.5 },
    { symbol: 'orb', tier: 1, p: 1 / 66, pay: 2, orb: 1 },
    { symbol: 'cherry', tier: 1, p: 1 / 90, pay: 8, orb: 0 },
    { symbol: 'fan', tier: 1, p: 1 / 36, pay: 3, orb: 0 },
    { symbol: 'bell', tier: 1, p: 1 / 18, pay: 2, orb: 0 },
  ],
  // 外れのうち、2 つそろって（リーチになって）から外れる割合
  REACH_MISS: 0.1,

  // オーブの筒：この数たまると、いちばん上の玉が小クルーンへ飛び込み、筒は空になる
  TUBE_SIZE: 5,

  // 小クルーン：6 つの穴は、どれも同じ確率（1/6）。並びは、皿をまわる順（kind = 種類、coins = 枚数）
  // tower = 塔を伸ばす抽選。足す枚数は、1 段（7 枚）の倍数にする
  CROON: {
    base: [{ kind: 'medal', coins: 30 }, { kind: 'tower', coins: 56 }, { kind: 'medal', coins: 50 }, { kind: 'ship', coins: 100 }, { kind: 'medal', coins: 30 }, { kind: 'jp', coins: 0 }],
    tower: [{ kind: 'add', coins: 14 }, { kind: 'add', coins: 28 }, { kind: 'end', coins: 0 }, { kind: 'add', coins: 21 }, { kind: 'add', coins: 14 }, { kind: 'add', coins: 42 }],
    // 大塔：塔の穴に入ったとき、この確率で、ずっと高く伸びる塔になる（液晶の前まで届く）
    TALL_P: 1 / 8, TALL_START: 112,
    tall: [{ kind: 'add', coins: 42 }, { kind: 'add', coins: 84 }, { kind: 'end', coins: 0 }, { kind: 'add', coins: 63 }, { kind: 'add', coins: 42 }, { kind: 'add', coins: 126 }],
    ENTRY: -2.2, // 玉が皿へ入る所の角度
    TIME: { first: 2.2, next: 1.4, show: 1.8, total: 1.7, close: 0.4 }, // 筒から皿へ入るまで、次の玉を投げるまで、入った穴を見せる時間、終わりに合計を見せる時間、液晶がスロットの絵へ戻るまで（秒）
  },
  // 中央の巨大クルーン（進行は center.js）。穴は 8 つで、中身は挑戦ごとに並べ直す
  CENTER: {
    SJP: { start: 2000, step: 250, max: 5000 }, // SJP の枚数：はじめ、はずれるたびに増えるぶん、上限
    JPS: [{ n: 1, p: 0.8 }, { n: 2, p: 0.17 }, { n: 3, p: 0.03 }], // SJP の穴の数と、その割合
    PRIZES: [300, 200], MISS: 50, // 中くらいの当たりと、はずれの枚数
    FALLS_MIN: 150, // これ以上の払い出しは、大滝で落とす
    ENTRY: -Math.PI / 2, // 玉が皿へ入る所の角度（奥）
    TIME: { intro: 6, show: { sjp: 7, coin: 3.5, miss: 3.2 } }, // はじまりから玉が入るまで、入った穴を見せる時間（秒）
  },
  // 大滝（進行は falls.js）：押し板の速さの倍率、1 秒に流す枚数、流れを止める盤面の枚数、重力の傾き（度）と、傾けはじめる枚数・いっぱいに傾くまでの枚数、
  // はじまりの字を見せる時間、水門が開くまで、流し終えてから待つ最短と最長（秒）
  FALLS: { TRAY: 2.4, RATE: 80, HIGH: 600, TILT: 9, BASE: 380, SPAN: 80, READY: 2.5, OPEN: 0.9, REST: 2.5, DRAIN: 10 },
  // 宵祭り（スロットの AT。進行は yoi.js）。リールが自動で回り、1 夜 = SPINS 回転で、およそ 45 枚増える
  YOI: {
    ENTRY: { seven: 1, lantern: 0.12 }, // その図柄がそろったとき、宵祭りに入る確率
    CEILING: 800, // 入らないままこの回数まわすと、必ず入る（天井）
    SPINS: 20, KEEP: 0.6, // 1 夜の回転数と、次の夜へ続く確率
    // 宵祭りのあいだの当たり。lantern = 灯籠が 1 つ灯る（メダルは出ない）
    WINS: [
      { symbol: 'seven', tier: 3, p: 0.004, pay: 80, orb: 1 }, // その夜は必ず続く
      { symbol: 'lantern', tier: 1, p: 0.06, pay: 0, orb: 0, lantern: true },
      { symbol: 'orb', tier: 1, p: 0.015, pay: 5, orb: 1 },
      { symbol: 'cherry', tier: 1, p: 0.05, pay: 8, orb: 0 },
      { symbol: 'fan', tier: 1, p: 0.1, pay: 5, orb: 0 },
      { symbol: 'bell', tier: 1, p: 0.2, pay: 3, orb: 0 },
    ],
    REACH_MISS: 0.05,
    ADD_P: 1 / 20, ADD: [{ spins: 3, p: 0.7 }, { spins: 5, p: 0.25 }, { spins: 10, p: 0.05 }], // チェッカー 1 回ごとの上乗せの確率と、その中身
    LANTERNS: 10, // 灯籠がこの数そろうと、中央クルーンへ挑戦できる
    // 秒。intro = はじまり、stops = 左・中・右が止まる時刻、rest / win = 外れ・小当たりのあと、judge = 続くかの演出（reveal で結果が出る）、end = おわり
    TIME: { intro: 5, stops: [0.5, 1.05, 0.8], rest: 0.25, win: 0.6, judge: 4.4, reveal: 2.6, end: 5 },
  },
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

  // 宝船の船団：1 回の当たりの払い出しがこの枚数以上のとき、射出口からではなく、荷舟が運んで液晶の上から落とす
  SHIP: {
    MIN_PAY: 35, // これ以上の払い出しを船で運ぶ
    BOAT_CAP: 35, // 荷舟 1 艘に積める枚数（35 枚 = 1 艘、80 枚 = 3 艘から 35・35・10）。舟の透明な箱に、実寸で収まる枚数
    BOATS_MAX: 3, // 荷舟の数。積みきれない分は、射出口から出す
    lead: [0, 0, 1.6, 2.9], // 当たりが決まってから、船が着いてよい時刻まで（小・中・大）。液晶の演出の字が出そろうのを待つ
    cruise: 5, // ふだん巡る速さ（cm/秒。1 周 204cm を約 40 秒）
    refillSpeed: 2.4, // 補充の樋の下をくぐるあいだの速さ（1 艘に約 2.5 秒）
    rushBase: 1.0, rushSpeed: 50, // 急ぐ時間 = rushBase + 道のり ÷ rushSpeed（1 周ぶん離れていても、約 5 秒で着く）
    rushMin: 12, // これより近いときは、止まりきれないので、もうひとまわりする
    settle: 0.35, // 止まってから、底が開くまで
    spill: 0.12, spillCoins: 2, // 底が開いてすぐは、2 枚だけ先にこぼれる
    pourEvery: 0.008, // そのあと、塊で落ちる（列ごとに、前のメダルが下がりしだい次を出す。その確かめの間隔）
    gap: 0.3, // 1 艘が空になってから、次の舟を送りはじめるまで
    shift: 0.95, // 次の舟を中央へ送る時間（舟 1 艘ぶん 9.3cm を、重く動かす）
    linger: 0.7, // 最後の 1 艘が空になってから、また巡りはじめるまで
    fullWait: 8, // フィールドがメダルでいっぱいのとき、配達を待つ長さ。過ぎたら、射出口からの払い出しに切り替える
  },
};

// 1 回転あたりの平均払い出し枚数（オーブ分は除く）と、当たりの出る割合
export function oddsSummary(o = ODDS) {
  let pay = 0, hit = 0, orbs = 0;
  for (const w of o.WINS) { pay += w.p * w.pay; hit += w.p; orbs += w.p * w.orb; }
  return { payPerSpin: pay, hitRate: hit, orbsPerSpin: orbs };
}
