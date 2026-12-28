import type { GameView, Hints, MoveStats } from './api'

export interface StrategyRecommendation {
  bestMove: MoveStats
  rankedMoves: MoveStats[]
  tag: string
  reason: string
  scoreMap: Record<number, number>
}

/**
 * Per-mode Win-First & Safety-First strategy re-ranker.
 * Enhances raw solver EV (mean) with variant-specific priorities on a dynamically
 * normalized scale so close decisions favor winning fast or avoiding deal-ins
 * without overriding clear, decisive EV advantages.
 */
export function rankMovesForVariant(
  hints: Hints,
  view: GameView,
): StrategyRecommendation | null {
  const moves = hints.solver?.moves
  if (!moves || moves.length === 0) return null

  const variant = view.rules.variant ?? 'hk'
  const wallRemaining = view.observation.wall_remaining
  const shanten = hints.progress?.shanten ?? 3
  const faanShanten = hints.progress?.faan_shanten ?? shanten
  const dangerTiles = hints.danger?.tiles ?? []
  const maxThreat = Math.max(0, ...(hints.danger?.threat ?? [0]))
  const discardByTile = new Map((hints.discards ?? []).map((d) => [d.tile, d]))

  const evSorted = [...moves].sort((a, b) => b.mean - a.mean)
  const topEvMove = evSorted[0]
  const lowestEvMove = evSorted[evSorted.length - 1]
  const evSpread = Math.max(
    4,
    Math.abs(topEvMove.mean - lowestEvMove.mean),
    Math.abs(topEvMove.mean) * 0.25,
  )
  // Auto-adapt adjustment scale across HK / Paomazai / Taiwan / Two-Player / Riichi point ranges
  const scaleFactor = Math.max(1, Math.min(250, evSpread / 6))

  let tag = '🎯 攻守兼備'
  const scoreMap: Record<number, number> = {}

  const isHkDefend = variant === 'hk' && (maxThreat >= 0.35 || wallRemaining <= 24) && faanShanten >= 2
  const isHkPush = variant === 'hk' && faanShanten <= 1

  const isPaoDefend =
    variant === 'paomazai' && (wallRemaining <= 20 || maxThreat >= 0.4) && shanten >= 2
  const isPaoEarly = variant === 'paomazai' && wallRemaining > 20

  const isTwDefend =
    variant === 'taiwan' && (wallRemaining <= 30 || maxThreat >= 0.35) && shanten >= 2
  const isTwEarly = variant === 'taiwan' && wallRemaining > 30

  const isRiichiDefend = variant === 'riichi' && maxThreat >= 0.28 && shanten >= 1
  const isRiichiPush = variant === 'riichi' && shanten === 0

  const is2pDefend =
    variant === 'two_player' && (wallRemaining <= 16 || maxThreat >= 0.35) && shanten >= 2
  const is2pPush = variant === 'two_player' && shanten <= 1

  if (variant === 'hk') {
    tag = isHkDefend ? '🛡️ 兜牌防銃' : isHkPush ? '⚡ 衝夠番食糊' : '🎯 攻守兼備'
  } else if (variant === 'paomazai') {
    tag = isPaoDefend ? '🛡️ 尾巡防銃' : isPaoEarly ? '🐴 極速搶聽' : '💥 碰槓衝自摸'
  } else if (variant === 'taiwan') {
    tag = isTwDefend ? '🛡️ 穩陣防銃' : isTwEarly ? '🏮 效率進張' : '🔥 搶聽食糊'
  } else if (variant === 'riichi') {
    tag = isRiichiDefend ? '🇯🇵 棄和防銃' : isRiichiPush ? '⚡ 聽牌對攻' : '🎯 牌效優先'
  } else if (variant === 'two_player') {
    tag = is2pDefend ? '🛡️ 單挑防大牌' : is2pPush ? '🔥 聽牌決戰' : '⚔️ 搶攻先聽'
  }

  for (const m of moves) {
    const isDiscardAction = m.action >= 0 && m.action < 34
    const tileDanger = isDiscardAction ? (dangerTiles[m.action] ?? 0) : 0
    const row = isDiscardAction ? discardByTile.get(m.action) : undefined
    let adj = 0

    if (variant === 'hk') {
      if (isHkDefend) {
        adj = -(m.deal_in_rate * 26 + tileDanger * 14)
      } else if (isHkPush && m.deal_in_rate <= 0.14) {
        adj = m.win_rate * 10 + (row ? Math.min(row.faan_ukeire, 16) * 0.12 : 0) - m.deal_in_rate * 6
      } else {
        adj = m.win_rate * 5 - m.deal_in_rate * 12
      }
    } else if (variant === 'paomazai') {
      if (isPaoDefend) {
        adj = -(m.deal_in_rate * 28 + tileDanger * 16)
      } else if (isPaoEarly) {
        adj =
          m.win_rate * 16 +
          (row ? Math.max(0, 4 - row.shanten) * 1.4 + Math.min(row.ukeire, 20) * 0.12 : 0) -
          m.deal_in_rate * 10
      } else {
        adj = m.win_rate * 12 - m.deal_in_rate * 14
      }
    } else if (variant === 'taiwan') {
      if (isTwDefend) {
        adj = -(m.deal_in_rate * 26 + tileDanger * 14)
      } else if (isTwEarly) {
        adj =
          m.win_rate * 12 +
          (row ? Math.min(row.ukeire, 24) * 0.14 - row.shanten * 1.1 : 0) -
          m.deal_in_rate * 9
      } else {
        adj = m.win_rate * 10 - m.deal_in_rate * 13
      }
    } else if (variant === 'riichi') {
      if (isRiichiDefend) {
        adj = -(m.deal_in_rate * 34 + tileDanger * 20)
      } else if (isRiichiPush) {
        adj = m.win_rate * 12 - m.deal_in_rate * 10
      } else {
        adj = m.win_rate * 8 - m.deal_in_rate * 16
      }
    } else {
      // two_player
      if (is2pDefend) {
        adj = -(m.deal_in_rate * 30 + tileDanger * 16)
      } else {
        adj = m.win_rate * 14 - m.deal_in_rate * 18
      }
    }

    scoreMap[m.action] = m.mean + adj * scaleFactor
  }

  // Never allow a strictly dominated move to outrank the top EV move
  const isStrictlyDominatedByTop = (m: MoveStats) =>
    m.action !== topEvMove.action &&
    m.mean < topEvMove.mean &&
    m.win_rate <= topEvMove.win_rate &&
    m.deal_in_rate >= topEvMove.deal_in_rate

  const rankedMoves = [...moves].sort((a, b) => {
    const aDom = isStrictlyDominatedByTop(a)
    const bDom = isStrictlyDominatedByTop(b)
    if (aDom !== bDom) return aDom ? 1 : -1
    const diff = (scoreMap[b.action] ?? b.mean) - (scoreMap[a.action] ?? a.mean)
    if (Math.abs(diff) > 1e-6) return diff
    return b.mean - a.mean
  })

  const bestMove = rankedMoves[0]
  const dealPct = Math.round(bestMove.deal_in_rate * 100)
  const winPct = Math.round(bestMove.win_rate * 100)

  let reason: string
  if (isHkDefend || isPaoDefend || isTwDefend || isRiichiDefend || is2pDefend) {
    reason = `出銃率約 ${dealPct}%，優先保命避銃防守`
  } else if (isPaoEarly || isTwEarly || isHkPush || isRiichiPush || is2pPush) {
    reason = `勝率 ${winPct}% · 優先推進搶聽／食糊`
  } else {
    reason = `兼顧勝率（${winPct}%）與低放銃風險（${dealPct}%）`
  }

  return {
    bestMove,
    rankedMoves,
    tag,
    reason,
    scoreMap,
  }
}
