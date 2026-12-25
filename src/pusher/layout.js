// 台の寸法（単位はすべて cm）。物理と見た目の両方がここを見る。
// 座標：x = 右、y = 上、z = 手前（席側）。下段テーブルの上面が y = 0。
export const L = {
  COIN_R: 1.25, // メダル半径（直径 25mm）
  COIN_H: 0.18, // メダルの厚み（1.8mm）
  BALL_R: 1.55, // 光る玉の半径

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
  WALL_TOP: 34,
};
L.TRAY_TOP = L.TRAY_GAP + L.TRAY_H;

// 押し板の前面の z 位置（t は物理の経過秒）
export function trayFrontZ(t) {
  return L.TRAY_MID + L.TRAY_AMP * Math.sin((t / L.TRAY_PERIOD) * Math.PI * 2);
}
