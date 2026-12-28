import { planName, tileName } from '../tiles'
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
 * Dedicated Hong Kong 13-Tile (`hk`) Master Strategy & Coaching Advisor.
 * - Dual-track Faan routing (`min_faan` 3番起糊 vs 0番/5番 + `faan_cap` 爆棚權衡).
 * - Twelve-Tile Liability (`包十二張`) emergency guard against 3-meld opponents.
 * - Call Discipline (`上／碰／槓` 取捨：防破門清／平糊跌入唔夠番雞糊死胡同).
 */
export function adviseHk(ctx: AdvisorContext): StrategyRecommendation {
  const {
    hints,
    view,
    moves,
    topEvMove,
    scaleFactor,
    wallRemaining,
    shanten,
    faanShanten,
    dangerTiles,
    maxThreat,
    topThreatSeat,
    discardByTile,
  } = ctx

  const meta = hints.coach_meta
  const minFaan = view.rules.min_faan ?? 3
  const liabilityRisk = meta?.liability_risk ?? []
  const liabilityAlerts = meta?.liability_alerts ?? []
  const hasHighLiability = liabilityAlerts.some((a) => a.melds >= 3)

  const isDefend = (maxThreat >= 0.35 || wallRemaining <= 24) && faanShanten >= 2
  const isPush = faanShanten <= 1 && !hasHighLiability
  const isChickenTrap = Boolean(meta?.call_diagnosis?.chicken_trap)

  const tag = isDefend
    ? '🛡️ 兜牌防銃'
    : hasHighLiability
      ? '🚨 防包十二張'
      : isChickenTrap
        ? '🚫 忌貪食變雞糊'
        : isPush
          ? '⚡ 衝夠番食糊'
          : '🎯 攻守兼備'

  const scoreMap: Record<number, number> = {}
  for (const m of moves) {
    const isDiscard = m.action >= 0 && m.action < 34
    const tileDanger = isDiscard ? (dangerTiles[m.action] ?? 0) : 0
    const liab = isDiscard ? (liabilityRisk[m.action] ?? 0) : 0
    const row = isDiscard ? discardByTile.get(m.action) : undefined
    let adj = 0

    if (isDefend) {
      adj = -(m.deal_in_rate * 26 + tileDanger * 14 + liab * 24)
    } else if (isPush && m.deal_in_rate <= 0.14 && liab < 0.6) {
      adj =
        m.win_rate * 10 +
        (row ? Math.min(row.faan_ukeire, 16) * 0.14 : 0) -
        m.deal_in_rate * 6 -
        liab * 18
    } else {
      adj = m.win_rate * 5 - m.deal_in_rate * 12 - liab * 20
    }

    scoreMap[m.action] = m.mean + adj * scaleFactor
  }

  const rankedMoves = finalizeMoveRanking(moves, topEvMove, scoreMap)
  const bestMove = rankedMoves[0]
  const runnerUp = rankedMoves[1]
  const dealPct = Math.round(bestMove.deal_in_rate * 100)
  const winPct = Math.round(bestMove.win_rate * 100)

  const bestRow = bestMove.action < 34 ? discardByTile.get(bestMove.action) : undefined
  const target = bestRow?.target ?? hints.progress?.target ?? null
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
    bestMove.action < 34 ? describeSafetyTag(safetyTag, bestMove.action) : '按牌局期望值決策'

  const warnings: string[] = []
  for (const al of liabilityAlerts) {
    const who = seatRelationLabel(al.seat, view.observation.seat)
    warnings.push(`🚨 ${who}已開 ${al.melds} 副露（${al.pattern}），切忌打出同色生張以免包賠十二張！`)
  }
  if (meta?.call_diagnosis?.warning) {
    warnings.push(`⚠️ ${meta.call_diagnosis.warning}`)
  }
  if (minFaan >= 3 && shanten === 0 && faanShanten > 0) {
    warnings.push(`⚠️ 手牌雖已基本叫糊，但未夠 ${minFaan} 番（番數尚欠 ${faanShanten} 步），要靠轉牌或自摸／花番補夠番！`)
  }

  let headline: string
  if (view.observation.phase === 'claim') {
    if (bestMove.action === 104) {
      headline = `夠 ${minFaan} 番即刻食糊落袋！`
    } else if (bestMove.action === 103 && isChickenTrap) {
      headline = `揀「過」保門清／番種路線，避免亂上碰跌入唔夠 ${minFaan} 番死胡同`
    } else if (bestMove.action === 103) {
      headline = `揀「過」保留門前手牌彈性與防守力，唔急於暴露做牌方向`
    } else {
      headline = `果斷「${bestMove.label}」加速番數向聽，直衝${target ? planName(target) : `夠 ${minFaan} 番叫糊`}`
    }
  } else if (bestMove.action === 34) {
    headline = `自摸食糊收三家！`
  } else if (isDefend) {
    const who = seatRelationLabel(topThreatSeat, view.observation.seat)
    headline = `${who}聽牌氣息濃（銃率僅 ${dealPct}%），先切${safetyDesc}兜牌保命`
  } else if (target?.plan.startsWith('half_flush') && bestMove.action < 27) {
    headline = `先清雜色${shape}，集中火力做${planName(target)}並保留番子對搭`
  } else if (isPush && faanShanten === 0) {
    headline = `打 ${tileName(bestMove.action)} 正式夠 ${minFaan} 番叫糊（勝率 ${winPct}%）！`
  } else {
    headline = `切${shape}推進${target ? planName(target) : '夠番路線'}（勝率 ${winPct}% · 銃率 ${dealPct}%）`
  }

  const efficiency =
    bestRow && bestMove.action < 34
      ? `基本 ${bestRow.shanten === 0 ? '已叫糊' : `${bestRow.shanten} 向聽`}（進張 ${bestRow.ukeire} 隻） · ${minFaan}番向聽 ${bestRow.faan_shanten >= 20 ? '未成形' : bestRow.faan_shanten === 0 ? '已夠番聽牌' : `${bestRow.faan_shanten} 步`}（夠番有效張 ${bestRow.faan_ukeire} 隻）`
      : `當前 ${shanten} 向聽（${minFaan}番向聽 ${faanShanten} 步） · 動作期望分 ${bestMove.mean >= 0 ? '+' : ''}${bestMove.mean.toFixed(1)}`

  const route = formatTargetRoute(target, 'hk', minFaan)
  const threatSeatText =
    topThreatSeat !== null && maxThreat >= 0.22
      ? `${seatRelationLabel(topThreatSeat, view.observation.seat)}威脅度 ${Math.round(maxThreat * 100)}%`
      : '三家暫無明顯大牌聽牌警訊'
  const defense = `${threatSeatText} · ${safetyDesc}（模擬出銃率 ${dealPct}%）`
  const comparison = compareBestWithRunnerUp(bestMove, runnerUp, discardByTile, '分', minFaan >= 3)

  const reason = isDefend
    ? `出銃率約 ${dealPct}%，優先保命避銃防守`
    : isPush
      ? `勝率 ${winPct}% · 優先推進搶聽／食糊`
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
