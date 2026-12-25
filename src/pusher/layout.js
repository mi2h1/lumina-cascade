// 台の寸法（単位はすべて cm）。物理と見た目の両方がここを見る。
// 座標：x = 右、y = 上、z = 手前（席側）。下段テーブルの上面が y = 0。自分の席の中心が原点。
export const L = {
  COIN_R: 1.25, // メダル半径（直径 25mm）
  COIN_H: 0.18, // メダルの厚み（1.8mm）
  BALL_R: 1.55, // オーブの半径

  WALL_X: 18, // 側壁の内側（フィールド幅 36cm）
  BACK_Z: -13.5, // 奥の壁（押し板の上をこする壁）
  TABLE_BACK_Z: -30, // 下段テーブルの奥の端（押し板の下に隠れる）
  NOTCH_Z: 8.2, // ここから手前は、両脇がハズレの落ち口になる
  NOTCH_X: 15.1, // 手前側のテーブルの半幅
  FRONT_Z: 12, // 下段テーブルの手前の縁（ここから落ちたら獲得）
  GLASS_Z: 15.6, // 手前のガラス（落ち口の向こう側）

  TRAY_H: 3.2, // 押し板の厚み
  TRAY_GAP: 0.05, // 押し板と下段のすき間
  TRAY_LEN: 30, // 押し板の奥行き
  TRAY_MID: -2.4, // 押し板の前面の中心位置
  TRAY_AMP: 2.5, // 往復の振れ幅（片側）
  TRAY_PERIOD: 3.4, // 往復の周期（秒）

  SLOT_Y: 9.2, // 投入口の高さ
  SLOT_Z: -12.1,
  WALL_TOP: 42, // 庇の下面

  // チェッカー：押し板の前の縁にある 2 つの門。メダルがここを通って下段へ落ちると、スロットの抽選が始まる
  CHECKER_X: [-7.6, 7.6], // 門の中心
  CHECKER_W: 3.3, // 門の内のり（柱と柱のあいだ）
  POST_W: 0.5, POST_H: 0.9, POST_D: 1.2, // 門の柱（押し板と一緒に動く）
  CHECKER_SENSE_H: 0.75, // 通過を数える高さ（押し板の上面から。柱より低い所を通ったメダルだけ数える）

  // 六角形の筐体：6 席が中央の塔を囲む。隣の席は、塔の中心まわりに 60 度ずつ回した位置
  SEATS: 6,
  HEX_BACK: 33, // 塔の中心から、各席の奥の壁までの距離
  SILL_Z: 19, // 手前の枠の外面（六角形の辺）

  // オーブがたまる透明な筒（席の右隣、隣の席とのあいだの三角の台に立つ）
  TUBE_T: 55, // 塔の中心からの距離（隣の席との境の線上）
  TUBE_R: 1.95, // 筒の内のり半径
  TUBE_Y: 9.4, // いちばん下のオーブの中心の高さ
  DECK_Y: 6.3, // 三角の台と腰板の上面

  // 液晶
  LCD_W: 29, LCD_H: 14.5, LCD_Y: 20.0, // 幅・高さ・中心の高さ
};
L.TRAY_TOP = L.TRAY_GAP + L.TRAY_H;
L.CENTER_Z = L.BACK_Z - L.HEX_BACK; // 塔の中心（x = 0）
L.HEX_APOTHEM = L.SILL_Z - L.CENTER_Z; // 塔の中心から、六角形の辺まで
L.HEX_HALF_EDGE = L.HEX_APOTHEM * Math.tan(Math.PI / 6); // 辺の長さの半分
L.TUBE_X = Math.sin(Math.PI / 6) * L.TUBE_T;
L.TUBE_Z = L.CENTER_Z + Math.cos(Math.PI / 6) * L.TUBE_T;

// 押し板の前面の z 位置（t は物理の経過秒）
export function trayFrontZ(t) {
  return L.TRAY_MID + L.TRAY_AMP * Math.sin((t / L.TRAY_PERIOD) * Math.PI * 2);
}
