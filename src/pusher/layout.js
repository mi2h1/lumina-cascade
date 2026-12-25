// 台の寸法（単位はすべて cm）。物理と見た目の両方がここを見る。
// 座標：x = 右、y = 上、z = 手前（席側）。下段テーブルの上面が y = 0。自分の席の中心が原点。
export const L = {
  COIN_R: 1.25, // メダル半径（直径 25mm）
  COIN_H: 0.18, // メダルの厚み（1.8mm）
  BALL_R: 1.55, // オーブの半径

  WALL_X: 18, // 側壁の内側（フィールド幅 36cm）
  BACK_Z: -13.5, // 奥の壁（押し板の上をこする壁）
  BACK_FACE: 0.3, // 上段の奥の帯（かき出しの桟と表示器）の前面が、奥の壁から出ている量。メダルはこの面で止まる（見た目の部品も、ここより前に出さない）
  TABLE_BACK_Z: -30, // 下段テーブルの奥の端（押し板の下に隠れる）
  NOTCH_Z: 11.2, // ここから手前は、両脇がハズレの落ち口になる
  NOTCH_X: 14.6, // 手前側のテーブルの半幅
  FRONT_Z: 15, // 下段テーブルの手前の縁（ここから落ちたら獲得）
  GLASS_Z: 18.6, // 手前のガラス（落ち口の向こう側）

  TRAY_H: 3.2, // 押し板の厚み
  TRAY_GAP: 0.05, // 押し板と下段のすき間
  TRAY_LEN: 30, // 押し板の奥行き
  TRAY_MID: -2.4, // 押し板の前面の中心位置
  TRAY_AMP: 2.5, // 往復の振れ幅（片側）
  TRAY_PERIOD: 3.4, // 往復の周期（秒）

  // 上段の前の縁の、中央の半円のへこみ（ここにメダルタワーが立つ）
  BAY_R: 4.7, // 半円の半径。両脇のチェッカーの窓（枠の内側の端は x = 5.9）のあいだに納まる
  TOWER_BACK: -8.2, // タワーのとき、上段の前の縁が止まる位置（いつもの往復のいちばん奥より、さらに引く）
  TOWER_AIM: 0, // タワーのあいだ、投入レーンが狙える中央側の限り（これより中央へ振ると、塔に当たる）

  SLOT_Y: 9.2, // 奥の壁の帯（むかしの払い出し口。いまは化粧帯でふさいである）の高さ。その上のひさしに、返しの台が載る
  SLOT_Z: -12.1,
  WALL_TOP: 42, // 庇の下面

  // チェッカー：押し板の前面にある 4 つの窓（左右に 2 つずつ）。上段から落ちるメダルが、窓の前を上から下へ通ると、スロットの抽選が始まる。
  // 上段にいたメダルだけを、1 回だけ数える（下段で立ったメダルや、窓の前に居座ったメダルには反応しない）
  CHECKER_X: [-13.2, -7.6, 7.6, 13.2], // 窓の中心
  CHECKER_W: 2.6, // 窓の幅。メダルの中心がこの幅に入っていれば（＝半分以上が掛かっていれば）数える
  CHECKER_Y: 2.6, // メダルの中心が、この高さを下へ横切ったときに数える（下段に積もったメダルに乗って止まっても、数えもれない高さ）
  CHECKER_REACH: 2.6, // 押し板の前面から、ここまでの近さを通ったものだけ数える

  // 六角形の筐体：6 席が中央の塔を囲む。隣の席は、塔の中心まわりに 60 度ずつ回した位置
  SEATS: 6,
  SEAT_NO: 3, // 自分の席の番号（左隣が 1 つ小さい）。確認用に、main.js が ?seat= で差し替える
  HEX_BACK: 33, // 塔の中心から、各席の奥の壁までの距離
  SILL_Z: 22, // 手前の枠の外面（六角形の辺）

  // 小クルーンの皿と、オーブがたまる透明な筒（席の右隣、隣の席とのあいだの三角の台。どちらも、隣の席との境の線上に並ぶ）
  CROON_T: 61.5, // 皿の中心の、塔の中心からの距離
  TUBE_T: 47.5, // 筒の中心の、塔の中心からの距離（皿の 14cm 奥）
  TUBE_R: 1.95, // 筒の内のり半径
  TUBE_Y: 9.4, // いちばん下のオーブの中心の高さ
  DECK_Y: 6.3, // 三角の台と腰板の上面

  // オーブの供給（左の奥のすみ）：いつも満タンの透明な筒。下から 1 個押し込まれると、いちばん上の玉が口からあふれてレールへ出る
  SUPPLY_X: -16.0, SUPPLY_Z: -11.5, // 筒の中心
  SUPPLY_N: 4, // 筒に見えている玉の数
  SUPPLY_Y: 12.0, // いちばん下の玉の中心の高さ
  SUPPLY_STEP: 3.14, // 玉と玉の間隔（押し上げる高さ）
  SUPPLY_R: 1.72, // 筒の内のり半径
  SUPPLY_LIFT: 0.75, // 押し上げにかかる秒数

  // オーブのレール：筒の口から壁ぎわを下り、らせんで 1 回転と 1/4 まわって、フィールドの中央へ向けて下段へ放り出す（当て板は無い）
  RAIL_X: -16.0, // 直線部の中心（玉の中心が通る線）
  RAIL_Z1: 0.2, // ここまで直線。ここかららせんに入る
  RAIL_SLOPE: 0.51, // 直線部の下り勾配
  RAIL_LOOP_R: 3.2, // らせんの半径
  RAIL_LOOP_DROP: 7.9, // らせん（1 と 1/4 周）で下がる高さ。出口を高めに保ち、左の投入レーン（メダルの上の端が y = 7.45）が、らせんの下をすき間をあけてくぐれるようにしてある
  RAIL_TAIL: 7.9, // らせんのあとの直線の長さ。左の投入レーンが中央いっぱいに振れた所より右まで伸ばし、玉がレーンの振れる範囲の外で落ちるようにする
  RAIL_TAIL_SLOPE: 0.07, // その勾配（ゆるくして、横へ飛び出させる）
  RAIL_DRAG: 4, // レールの上での速さの抑え（1/秒）。丸棒の転がり抵抗のぶん
  RAIL_GAUGE: 2.0, // 2 本の丸棒の中心の間隔
  RAIL_ROD_R: 0.15, // 丸棒の半径

  // 液晶
  LCD_W: 29, LCD_H: 14.5, LCD_Y: 20.0, // 幅・高さ・中心の高さ

  // 液晶は、下の縁を軸に、上の端が奥へ下がる向きに倒してある。手前に透明な保護板があり、荷舟の落としたメダルがその表面を滑り落ちる
  LCD_TILT: (17 * Math.PI) / 180, // 倒す角度
  LCD_PIVOT_Y: 11.95, // 倒す軸の高さ（枠の下の縁）
  LCD_GLASS: 0.84, // 保護板の表面が、軸の高さで奥の壁からどれだけ前にあるか
  LCD_TOP_Y: 28.45, // 保護板の上の端の高さ（枠の上面）
  LCD_HALF_W: 15.4, // 液晶を収めるくぼみの半幅
  FALL_RIB_X: 13.7, // 保護板の両脇の透明な囲い（細い立ち上がり）の位置
  FALL_RIB_H: 1.5, // その高さ（板の面から）
  // 返し：保護板の下の縁の小さな棚（前下がり）と、その前に立つ透明な当て板。滑ってきたメダルは棚で下向きの勢いを、当て板で前向きの勢いを失い、
  // 棚と当て板のあいだから、奥の帯のひさしの前を上段へ落ちる
  FALL_SHELF_LEN: 1.4, FALL_SHELF_DROP: (30 * Math.PI) / 180, // 棚の長さと、前下がりの角度
  FALL_STOP_Z: -8.2, // 当て板の面（奥側）
  FALL_STOP_Y: [8.4, 12.7], // 当て板の下の端と上の端
  FALL_END_Y: 10.0, // 当て板の両端をふさぐ板の下の端（射出口から出るメダルは、この下を通る）
  FALL_HALF_W: 13.9, // 棚と当て板の半幅（左は、供給の筒の手前まで）

  // 宝船と荷舟の船団：液晶の上の高さを、六角の塔に沿ってひとまわりする全席共通のレール（2 本の丸棒）に載って回る。
  // 走路は角を丸めた六角形。当たった席の液晶の上で止まり、荷舟の底が開いて、メダルは保護板の上の端へ落ちる
  SHIP_A: 30.1, // 走路の中心線の、塔の中心からの距離（六角形の辺まで）
  SHIP_CORNER_R: 9, // 角の丸みの半径（長さ 9cm の荷舟が、連結したまま無理なく曲がれる大きさ）
  SHIP_Y: 31.0, // 荷舟の底（開く床）の高さ
  SHIP_LEN: 5.8, // 宝船の長さ
  BOAT_LEN: 9.0, BOAT_W: 2.8, // 荷舟の長さと幅（進む向きに長い。メダルは、この長さいっぱいに広がって落ちる）
  BOAT_BOX_H: 3.0, // 荷舟に載せた透明な箱の上の縁の高さ（底から）。箱の内のりは 8.4 × 2.52 × 2.1cm ≒ 44 立方 cm。メダルの山は下の木の舟の中から積むので、35 枚でも箱の上に出ない
  BOAT_PITCH: 9.3, // 荷舟どうしの間隔（中心から中心）
  SHIP_TOW: 7.9, // 宝船の中心から、1 艘目の荷舟の中心まで
  SHIP_STATION_X: 0, // 荷舟が止まって底を開く位置（自分の席の x）。液晶の中央。荷を積んだ舟が、1 艘ずつここへ来る
  REFILL_SEAT: 2, REFILL_X: 10.6, REFILL_HALF: 3.0, // 荷舟にメダルを補充する樋：ある席の番号、その席の中央から右への距離、メダルが入りはじめてから満杯になるまでに進む道のりの半分
  SHIP_STRUTS: [-11.2, -5.9, 5.9, 11.2], // レールを受ける腕の位置（辺の中央からの距離。中央で止まった荷舟の、開いた底板と落ちるメダルに当たらない所）
  SHIP_RAIL_R: 0.12, // レールの丸棒の半径
  SHIP_GAUGE: [-1.6, 1.6], // 車輪の位置（船の中心線から。内側・外側）
  SHIP_SPAWN_DY: -0.3, // 物理のメダルを出す高さ（底からの差）
};
L.TRAY_TOP = L.TRAY_GAP + L.TRAY_H;
L.CENTER_Z = L.BACK_Z - L.HEX_BACK; // 塔の中心（x = 0）
L.HEX_APOTHEM = L.SILL_Z - L.CENTER_Z; // 塔の中心から、六角形の辺まで
L.HEX_HALF_EDGE = L.HEX_APOTHEM * Math.tan(Math.PI / 6); // 辺の長さの半分
L.TUBE_X = Math.sin(Math.PI / 6) * L.TUBE_T;
L.TUBE_Z = L.CENTER_Z + Math.cos(Math.PI / 6) * L.TUBE_T;
L.CROON_X = Math.sin(Math.PI / 6) * L.CROON_T;
L.CROON_Z = L.CENTER_Z + Math.cos(Math.PI / 6) * L.CROON_T;
// 丸棒は、玉の中心からこれだけ下にある（玉が 2 本の上に載る高さ）
L.RAIL_DROP = Math.sqrt((L.BALL_R + L.RAIL_ROD_R) ** 2 - (L.RAIL_GAUGE / 2) ** 2);
L.RAIL_GUARD = L.BALL_R + L.RAIL_ROD_R + 0.12; // 外れ止めの丸棒の、中心線からの距離

// 押し板の前面の z 位置（t は物理の経過秒）
export function trayFrontZ(t) {
  return L.TRAY_MID + L.TRAY_AMP * Math.sin((t / L.TRAY_PERIOD) * Math.PI * 2);
}

// オーブのレールの道筋（玉の中心が通る線）。物理と見た目が同じ点を使う。
// 返すもの：{ pts: [{ x, y, z, tx, tz }]（tx, tz = 水平の進む向き）, iLoop: らせんが始まる点の番号, end: レールの端 }
// らせんの内側は、進む向きに対して (tz, -tx) の側。外側（壁側）はその反対
export function orbRailPath() {
  const pts = [], R = L.RAIL_LOOP_R, x0 = L.RAIL_X, cx = x0 + R, cz = L.RAIL_Z1;
  let y = L.SUPPLY_Y + L.SUPPLY_N * L.SUPPLY_STEP;
  // 直線（奥 → 手前）
  const n1 = 8, len1 = L.RAIL_Z1 - L.SUPPLY_Z;
  for (let i = 0; i <= n1; i++) pts.push({ x: x0, y: y - (len1 * i / n1) * L.RAIL_SLOPE, z: L.SUPPLY_Z + (len1 * i) / n1, tx: 0, tz: 1 });
  y = pts[n1].y;
  const iLoop = n1;
  // らせん：手前 → 右 → 奥 → 左 → 手前 → 右。出入りの勾配がなめらかにつながるように、下がり方を配る
  const n2 = 50, turn = Math.PI * 2.5, arc = (turn * R) / n2, mean = L.RAIL_LOOP_DROP / (turn * R);
  const w = Array.from({ length: n2 }, (_, i) => {
    const u = (i + 0.5) / n2;
    return u < 0.12 ? L.RAIL_SLOPE + (mean - L.RAIL_SLOPE) * (u / 0.12) : u > 0.88 ? mean + (L.RAIL_TAIL_SLOPE - mean) * ((u - 0.88) / 0.12) : mean;
  });
  const k = L.RAIL_LOOP_DROP / (w.reduce((a, b) => a + b, 0) * arc);
  for (let i = 1; i <= n2; i++) {
    const a = turn * (i / n2);
    y -= arc * w[i - 1] * k;
    pts.push({ x: cx - Math.cos(a) * R, y, z: cz + Math.sin(a) * R, tx: Math.sin(a), tz: Math.cos(a) });
  }
  // 放り出す直線（右向き）
  const n3 = 3;
  for (let i = 1; i <= n3; i++) { y -= (L.RAIL_TAIL / n3) * L.RAIL_TAIL_SLOPE; pts.push({ x: cx + (L.RAIL_TAIL * i) / n3, y, z: cz + R, tx: 1, tz: 0 }); }
  return { pts, iLoop, end: pts[pts.length - 1] };
}

// 液晶の保護板の面。t = 下の縁から面に沿って上へ測った距離、n = 面から手前へ離れる距離。返すもの：{ y, z }
export function lcdPlate() {
  const a = L.LCD_TILT, y0 = L.LCD_PIVOT_Y, z0 = L.BACK_Z + L.LCD_GLASS, c = Math.cos(a), sn = Math.sin(a);
  return { a, y0, z0, len: (L.LCD_TOP_Y - y0) / c, at: (t, n = 0) => ({ y: y0 + t * c + n * sn, z: z0 - t * sn + n * c }) };
}

// 船団の走路。船や荷舟の位置は「道のり s（cm）」で数え、ここが s を台の中の位置と向きに直す（船の造形と進行は、ここだけを見る）。
// 走路は、塔の中心を囲む、角を丸めた六角形（1 周 loop cm）。s = 0 が自分の席の辺の中央で、s が増えると左（-x）へ進み、左隣の席 → 奥の席 → 右隣の席とまわって戻る。
// 走路の場所や形を変えるときは、この関数と上の SHIP_* を差し替える。
//   at(s)   … その道のりの点の位置 { x, y, z } と、進む向き yaw（y 軸まわり。0 のとき、へさきが -x を向く）。y は荷舟の底の高さ
//   pose(s, half) … 前後の車軸（中心から ± half）を走路に載せたときの、車体の中心と向き（角を曲がるとき、車体が走路に沿う）
//   drop(s, along, across) … 荷舟の中心から、進む向きに along・横（外側）に across だけずれた所の、メダルを落とし始める位置
//   stationS … 自分の席の落とし位置（L.SHIP_STATION_X）の道のり
export function shipRoute() {
  const A = L.SHIP_A, R = L.SHIP_CORNER_R, T30 = Math.tan(Math.PI / 6);
  const straight = 2 * A * T30 - 2 * R * T30, arc = (R * Math.PI) / 3, cell = straight + arc, loop = cell * 6;
  const at = (s) => {
    const k = Math.floor((s + straight / 2) / cell), u = s - k * cell;
    let x, z, phi = 0;
    if (u <= straight / 2) { x = -u; z = A; } else { phi = (u - straight / 2) / R; x = -straight / 2 - R * Math.sin(phi); z = A - R + R * Math.cos(phi); }
    // k 番目の辺へ回す（塔の中心まわりに、1 辺ごとに -60 度）
    const th = (-k * Math.PI) / 3, c = Math.cos(th), n = Math.sin(th);
    return { x: x * c + z * n, y: L.SHIP_Y, z: L.CENTER_Z - x * n + z * c, yaw: th - phi };
  };
  const pose = (s, half) => {
    const f = at(s + half), b = at(s - half);
    return { x: (f.x + b.x) / 2, y: f.y, z: (f.z + b.z) / 2, yaw: Math.atan2(f.z - b.z, -(f.x - b.x)) };
  };
  return {
    loop, straight, tow: L.SHIP_TOW, pitch: L.BOAT_PITCH, at, pose,
    stationS: -L.SHIP_STATION_X, // 落とし位置の道のり
    get refillS() { return cell * ((L.SEAT_NO - L.REFILL_SEAT + L.SEATS) % L.SEATS) - L.REFILL_X; }, // 補充の樋の道のり（塔のどの席から見るかで変わる）
    drop(s, along = 0, across = 0) {
      const p = at(s), c = Math.cos(p.yaw), n = Math.sin(p.yaw);
      return { x: p.x - c * along + n * across, y: p.y + L.SHIP_SPAWN_DY, z: p.z + n * along + c * across };
    },
  };
}

// メダルの投入レーン（左右に 1 本ずつ、ハの字）。手前のガラスの所に立つ黒い軸を支点に、外側（席側）にメダルを立てて並べる受け皿、内側に奥へ伸びる溝が付き、
// ひとつながりで左右に振れる。溝は、背の低い 2 枚の薄い金属板。メダルは立ったまま、縁で転がる。
// 軸を抜けたメダルは、手前の背の高い所で坂を下り（ここで速さが付く）、そのあとは、ほぼ水平の低い溝を奥へ転がって、先端から立ったまま飛び出し、
// 返しの当て板の下をくぐって、上段のいちばん奥の壁へ向かう（yaw = 0 がまっすぐ奥、正で台の中央へ向く）。
// 低い溝は、オーブのレールのらせんと出口の直線の下をくぐる（立体交差）。溝の中のメダルの上の端は 7.45 より低く、レールの金物と玉の下とのあいだに 0.8cm ほどのすき間が残る。
// 玉は、左のレーンが中央いっぱいに振れた所より右で、レールの端から落ちる
L.LANE = {
  PIVOT_X: 15.6, PIVOT_Z: 20.3, // 支点の軸（左は x を反転）。手前のガラスの面
  LEN: 27.9, // 支点から先端まで（まっすぐ奥へ向けたとき、先端は当て板のすぐ手前）
  RAMP: [1.6, 9.6], // 坂の始まりと終わり（支点からの距離）。終わりは、どの向きでも、らせんの下に入る前
  Y_IN: 10.0, Y0: 4.9, Y1: 4.6, // 溝の底の高さ：口（受け皿と同じ高さ）、坂の下、先端
  V0: 45, // 口に入った時の速さ（cm/秒。指で押しこまれた勢い）。あとは、下った高さのぶんだけ速くなる（転がる円板：v² = v0² + 4/3·g·h）
  TARGET: [-15.6, 2.0], // 左のレーンが狙える範囲（奥の壁での x）。右は反転。中央は 4cm 重なる
  TURN: 2.6, TURN_K: 140, TURN_C: 22, // 首振り：速さの上限（rad/秒）と、ばね・減衰（なめらかに動き出し、行き過ぎずに止まる）
  DRIFT: 3.0, // 斜めに出たメダルが、壁に当たったあと横へ流れるぶんの見込み（sin(yaw) × この cm だけ、手前を狙う）
};
// 溝の底の高さ（s = 支点からの距離）
export function laneFloor(s) {
  const A = L.LANE, [r0, r1] = A.RAMP;
  if (s <= r0) return A.Y_IN;
  if (s < r1) { const u = (s - r0) / (r1 - r0); return A.Y_IN + (A.Y0 - A.Y_IN) * (u * u * (3 - 2 * u) * 0.35 + u * 0.65); } // 坂：入りと出を少し丸める
  return A.Y0 + ((A.Y1 - A.Y0) * (s - r1)) / (A.LEN - r1);
}
// 溝の中を転がるメダルの速さ（その場所まで下った高さから）
export function laneSpeed(s) { const A = L.LANE; return Math.sqrt(A.V0 * A.V0 + (4 / 3) * 981 * (A.Y_IN - laneFloor(s))); }
// 奥の壁での狙い x から、首の角度を求める（side = -1 左 / +1 右）。メダルは先端を出たあとも同じ向きへ進むので、支点から壁の x へ引いた線の向き
export function laneYaw(side, x) {
  const A = L.LANE, t = Math.max(A.TARGET[0], Math.min(A.TARGET[1], -side * x)), dz = A.PIVOT_Z - (L.BACK_Z + L.COIN_R);
  const y0 = Math.atan2(t + A.PIVOT_X, dz);
  return Math.max(0, Math.atan2(t - A.DRIFT * Math.sin(y0) + A.PIVOT_X, dz));
}
// 溝の上の点：s = 支点からの距離。返すもの：{ x, y（溝の底）, z, dx, dz }（dx, dz = 進む向き）
export function lanePoint(side, yaw, s) {
  const A = L.LANE, dx = -side * Math.sin(yaw), dz = -Math.cos(yaw);
  return { x: side * A.PIVOT_X + dx * s, y: laneFloor(Math.min(s, A.LEN)), z: A.PIVOT_Z + dz * s, dx, dz };
}

// メダルの射出口（左右の壁に 1 つずつ）。スロットなどの小さい払い出しを、上段の上へ、台の中央へ向けて左右交互に 1 枚ずつ飛ばす（進行は ejectors.js）。
// 壁から出た金属の箱で、内側の面に横長の口があく。メダルは寝たまま、ほぼ水平に飛び出して、上段のメダルの上へ落ちる。
// 場所の決め方：
//   高さ … 箱の底は、まっすぐ奥へ向けた投入レーン（板の上の縁 6.4、溝の中のメダルの上の端 7.45、先端から山に乗り上げて出るメダルの上の端 8.03）より上。
//           箱の屋根と矢印の札は、オーブのレールのらせん（いちばん低い所で、外れ止めが 13.5、玉の下が 13.0）と、その奥の柱（下の端 12.4）より下
//   前後 … 飛び出したメダル（直径 2.5cm）が、奥は返しの当て板（z = -8.0 より奥）に、手前は押し板の前の縁（いちばん下がった所で z = -4.9）に掛からない所
//   左右 … 壁から 2.7cm だけ。押し板の前の縁の中央（あとでタワーの出るへこみを作る所）には届かない
// 左右は同じ形を反転して置く（side = -1 左 / +1 右。下の数値は、x を反転する前のもの）
L.EJECT = {
  X: 15.3, // 口のある面（箱の内側の面）。壁（18）から 2.7cm
  Y: 8.95, Z: -6.1, // 口の中心
  MOUTH_W: 2.9, MOUTH_H: 0.56, // 口の幅（前後）と高さ
  BOX_Y: [8.45, 10.55], // 箱の底と、内側の面の上の端
  ROOF_Y: 11.9, // 屋根の、壁ぎわの高さ（屋根は中央へ向けて下がる。上に載ったメダルが滑り落ちる）
  BOX_Z: [-7.95, -4.25], // 箱の奥の端と手前の端（口は、その中央）
  TIP: 1.3, // 口の面から、物理のメダルを出す位置まで（メダルが、口をちょうど出たところ）
  UP: 2, // 飛び出すときの、上向きの速さ（cm/秒）
  VZ: [-11, -4], // 飛び出すときの、前後の速さ（cm/秒。負が奥向き）。少し奥へ向けて、押し板がいちばん下がったときも、前の縁から離れた所に落とす。
  // 奥には返しの当て板（下の端 8.4）があるので、メダルの奥の縁がそこへ届く前（0.05 秒）に、当て板の下へ下がっている速さまで
  SPEED: [56, 74], // 飛び出す速さ（cm/秒）。口から 6〜9cm 先に落ちる
  SPEED_LIMIT: [42, 98], // 落ちる所に投入レーンが来ているときは、この範囲で速さを変える（手前に落とす／レーンを飛び越す）
  SPEED_LAST: 28, // 左右どちらの口も、その範囲ではレーンと重なるときに限って、ここまで遅くしてよい（口のすぐ先に、ぽとりと落とす）
  LANE_Y: [4.0, 6.75], // 飛んでいるメダルの中心がこの高さにあるあいだは、投入レーンの板（下の縁 4.28、上の縁 6.45）と同じ高さにいる（メダルの傾きのぶんを含む）
};
// 射出したメダルが、投入レーンと同じ高さを通るあいだに進む範囲（口の面から、中央へ向かって測った距離の [始まり, 終わり]。メダルの半径ぶんを含む）
export function ejectWindow(v) {
  const E = L.EJECT, g = 981, t = (y) => (E.UP + Math.sqrt(E.UP * E.UP + 2 * g * (E.Y - y))) / g;
  return [E.TIP + v * t(E.LANE_Y[1]) - L.COIN_R, E.TIP + v * t(E.LANE_Y[0]) + L.COIN_R];
}
// 投入レーン（side の側、首の角度 yaw）が、射出したメダルの通る帯（口の前後の幅）の中で占める範囲（口の面から、中央へ向かって測った距離の [始まり, 終わり]）。
// 帯に届いていなければ null
export function laneInEjectBand(yaw) {
  const A = L.LANE, E = L.EJECT, c = Math.cos(yaw), sn = Math.sin(yaw), half = L.COIN_R + 0.25;
  const s0 = (A.PIVOT_Z - (E.Z + half)) / c, s1 = Math.min((A.PIVOT_Z - (E.Z - half - 1.2)) / c, A.LEN + 0.15); // 奥へ流れるぶん（1.2cm）だけ、帯を奥へ広げる
  if (s0 > s1) return null;
  return [E.X - A.PIVOT_X + sn * s0 - 0.45, E.X - A.PIVOT_X + sn * s1 + 0.45];
}
