import { tileName } from '../tiles'
import {
  compareBestWithRunnerUp,
  describeSafetyTag,
  describeTileShapeInHand,
  finalizeMoveRanking,
  formatTargetRoute,
  seatRelationLabel,
  type AdvisorContext,
  type StrategyRecommendation,
} from './shared'

/**
 * Dedicated Taiwan 16-Tile (`taiwan` 台灣 16 張：5 搭 1 眼 17 張糊) Master Strategy & Coaching Advisor.
 * - Balances 5-meld compound-shape ukeire against **門清一摸三 (+3 台)** self-draw value.
 * - Factors in Dealer (`莊家連莊拉莊`) offensive urgency vs non-dealer defense against dealer.
 * - Uses real 16-tile river/meld danger (`現物` / `筋牌` / `壁牌` / 3+副露警戒).
 */
export function adviseTaiwan(ctx: AdvisorContext): StrategyRecommendation {
  const {
    hints,
    view,
    moves,
    topEvMove,
    scaleFactor,
    wallRemaining,
    shanten,
    dangerTiles,
    maxThreat,
    topThreatSeat,
    discardByTile,
  } = ctx

  const meta = hints.coach_meta
  const isMenzen = meta?.menzen ?? view.observation.melds[view.observation.seat]?.every((m) => m.concealed) ?? true
  const isDealer = meta?.is_dealer ?? view.observation.seat === 0
  const estTai = meta?.estimated_tai ?? hints.progress?.target?.faan ?? 1
  const routeName = meta?.route_name ?? (isMenzen ? '門清一摸三路線' : '五搭一眼速攻路線')

  const isDefend = (wallRemaining <= 30 || maxThreat >= 0.35) && shanten >= 2
  const isEarly = wallRemaining > 30

  const tag = isDefend
    ? '🛡️ 穩陣防銃'
    : meta?.menzen_call_warning?.breaks_menzen_tsumo
      ? '🏮 保門清一摸三'
      : isEarly
        ? '🏮 效率進張'
        : '🔥 搶聽食糊'

  const scoreMap: Record<number, number> = {}
  for (const m of moves) {
    const isDiscard = m.action >= 0 && m.action < 34
    const tileDanger = isDiscard ? (dangerTiles[m.action] ?? 0) : 0
    const row = isDiscard ? discardByTile.get(m.action) : undefined
    let adj = 0

    if (isDefend) {
      adj = -(m.deal_in_rate * 26 + tileDanger * 15)
    } else if (isEarly) {
      const dealerPush = isDealer ? 1.5 : 0
      adj =
        m.win_rate * (12 + dealerPush) +
        (row ? Math.min(row.ukeire, 28) * 0.14 - row.shanten * 1.1 : 0) -
        m.deal_in_rate * 9
    } else {
      adj = m.win_rate * 11 - m.deal_in_rate * 13
    }

    scoreMap[m.action] = m.mean + adj * scaleFactor
  }

  const rankedMoves = finalizeMoveRanking(moves, topEvMove, scoreMap)
  const bestMove = rankedMoves[0]
  const runnerUp = rankedMoves[1]
  const dealPct = Math.round(bestMove.deal_in_rate * 100)
  const winPct = Math.round(bestMove.win_rate * 100)
  const bestRow = bestMove.action < 34 ? discardByTile.get(bestMove.action) : undefined

  const warnings: string[] = []
  if (meta?.menzen_call_warning?.message) {
    warnings.push(`⚠️ ${meta.menzen_call_warning.message}`)
  }
  if (!isDealer && (hints.danger?.threat?.[0] ?? 0) >= 0.38) {
    warnings.push('🚨 莊家聽牌威脅高，放銃莊家要加付莊家／連莊台數，無聽牌宜優先切現物熟張！')
  }

  const shape =
    bestMove.action < 34
      ? describeTileShapeInHand(
          view.observation.hand,
          bestMove.action,
          view.observation.seat,
          view.rules.prevailing_wind,
        )
      : bestMove.label
  const safetyTag = bestMove.action < 34 ? meta?.safety_tags?.[bestMove.action] : undefined
  const safetyDesc =
    bestMove.action < 34 ? describeSafetyTag(safetyTag, bestMove.action) : '按 16 張台數期望值決策'

  let headline: string
  if (view.observation.phase === 'claim') {
    if (bestMove.action === 104) {
      headline = `17 張五搭一眼成胡，即刻食胡落袋！`
    } else if (bestMove.action === 103 && isMenzen) {
      headline = `揀「過」死守門前清，保留台麻王牌「門清一摸三」（+3 台）兼留長手牌防守`
    } else if (bestMove.action === 103) {
      headline = `揀「過」唔食低效搭，免暴露手牌兼留安全張`
    } else {
      headline = `果斷「${bestMove.label}」加速湊齊五搭入聽${isDealer ? '爭取連莊' : '截莊家胡牌'}！`
    }
  } else if (bestMove.action === 34) {
    headline = `${isMenzen ? '門清一摸三！' : ''}自摸胡牌通殺三家！`
  } else if (isDefend) {
    const who = seatRelationLabel(topThreatSeat, view.observation.seat)
    headline = `鐵八墩前剩 ${wallRemaining} 隻・${who}高危，先切${safetyDesc}穩陣防銃`
  } else if (bestRow?.shanten === 0) {
    headline = `打 ${tileName(bestMove.action)} 湊齊五搭一眼正式聽牌（勝率 ${winPct}%）！`
  } else {
    headline = `切低效${shape}保留 16 張複合好形搭，行${routeName}（預計約 ${estTai} 台）`
  }

  const efficiency =
    bestRow && bestMove.action < 34
      ? `16 張五搭向聽：${bestRow.shanten === 0 ? '已聽牌' : `${bestRow.shanten} 向聽`} · 有效進張 ${bestRow.ukeire} 隻（${isMenzen ? '門清狀態' : '已副露'}）`
      : `當前 ${shanten} 向聽 · 模擬期望得分 ${bestMove.mean >= 0 ? '+' : ''}${bestMove.mean.toFixed(1)}`

  const target = bestRow?.target ?? hints.progress?.target ?? null
  const route = `${routeName} · ${formatTargetRoute(target, 'taiwan', 0)}${isDealer ? ' · 莊家保連莊加權' : ''}`
  const threatText =
    topThreatSeat !== null && maxThreat >= 0.25
      ? `${seatRelationLabel(topThreatSeat, view.observation.seat)}聽牌威脅 ${Math.round(maxThreat * 100)}%`
      : `海底鐵八墩外尚餘 ${wallRemaining} 隻`
  const defense = `${threatText} · ${safetyDesc}（出銃率 ${dealPct}%）`
  const comparison = compareBestWithRunnerUp(bestMove, runnerUp, discardByTile, '分', false)

  const reason = isDefend
    ? `出銃率約 ${dealPct}%，優先保命避銃防守`
    : isEarly
      ? `勝率 ${winPct}% · 優先推進五搭進張`
      : `兼顧勝率（${winPct}%）與低放銃風險（${dealPct}%）`

  return {
    bestMove,
    rankedMoves,
    tag,
    reason,
    scoreMap,
    coach: {
      headline,
      efficiency,
      route,
      defense,
      comparison,
      warnings,
    },
  }
}
