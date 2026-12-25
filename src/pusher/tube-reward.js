// オーブの筒がいっぱいになったときのごほうび。
// いまは決まった枚数を払い出すだけ。次回、ここを「中央の塔でのボール抽選」に差し替える。
// 返すもの：{ coins: 払い出し枚数, duration: 筒が光っている秒数 }
export function resolveTubeFull(odds /* , rnd */) {
  return { coins: odds.TUBE_PAY, duration: odds.TIME.tubeFull };
}
