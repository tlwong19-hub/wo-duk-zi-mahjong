import { tileName, WINDS } from '../tiles'
import {
  compareBestWithRunnerUp,
  describeTileShapeInHand,
  finalizeMoveRanking,
  seatRelationLabel,
  type AdvisorContext,
  type StrategyRecommendation,
} from './shared'

const HORSE_RULE_BY_SEAT = [
  '東位馬（1・5・9・東）',
  '南位馬（2・6・南中發白）',
  '西位馬（3・7・西中發白）',
  '北位馬（4・8・北中發白）',
]

/**
 * Dedicated Paomazai (`paomazai` 跑馬仔／碰槓牌) Master Strategy & Coaching Advisor.
 * - 0-faan speed race with NO chows (`唔俾上`): pairs have 3x opponent-claim acceleration.
 * - Instant Kong Cash dynamics: 明槓 package penalty (-$60), 加槓 (+$60 / 被搶槓 -$120), 暗槓 (+$120).
 * - Seat-specific Prize Horse (`買馬`) self-draw EV + `self_draw_only` (`只限自摸`) branch.
 */
export function advisePaomazai(ctx: AdvisorContext): StrategyRecommendation {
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
  const selfDrawOnly = Boolean(view.rules.self_draw_only || meta?.self_draw_only)
  const kongFeedRisk = meta?.kong_feed_risk ?? []
  const horseSummary = view.horse_ev ?? meta?.horse_summary ?? null
  const pairCount = meta?.pair_count ?? 0

  const isDefend = !selfDrawOnly && (wallRemaining <= 20 || maxThreat >= 0.4) && shanten >= 2
  const isEarly = wallRemaining > 20

  const tag = isDefend
    ? '🛡️ 尾巡防銃'
    : selfDrawOnly
      ? shanten <= 1
        ? '🐴 衝自摸獎馬'
        : '💥 儲對碰槓自摸'
      : isEarly
        ? '🐴 極速搶聽'
        : '💥 碰槓衝自摸'

  const scoreMap: Record<number, number> = {}
  for (const m of moves) {
    const isDiscard = m.action >= 0 && m.action < 34
    const tileDanger = isDiscard ? (dangerTiles[m.action] ?? 0) : 0
    const kongRisk = isDiscard ? (kongFeedRisk[m.action] ?? 0) : 0
    const row = isDiscard ? discardByTile.get(m.action) : undefined
    let adj = 0

    if (isDefend) {
      adj = -(m.deal_in_rate * 28 + tileDanger * 16 + kongRisk * 22)
    } else if (selfDrawOnly) {
      // Zero Ron deal-in risk, maximize self-draw rate + weighted pung ukeire while avoiding 明槓 -$60!
      adj =
        m.win_rate * 18 +
        (row ? Math.max(0, 4 - row.shanten) * 1.3 + Math.min(row.faan_ukeire, 24) * 0.1 : 0) -
        kongRisk * 18
    } else if (isEarly) {
      adj =
        m.win_rate * 16 +
        (row ? Math.max(0, 4 - row.shanten) * 1.4 + Math.min(row.ukeire, 20) * 0.12 : 0) -
        m.deal_in_rate * 10 -
        kongRisk * 12
    } else {
      adj = m.win_rate * 12 - m.deal_in_rate * 14 - kongRisk * 16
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
  if (bestMove.action < 34 && (kongFeedRisk[bestMove.action] ?? 0) >= 0.12) {
    warnings.push(
      `💸 ${tileName(bestMove.action)}枱面未見（剩 3 隻未知），打出有約 ${Math.round((kongFeedRisk[bestMove.action] ?? 0) * 100)}% 機會放對手「明槓」即包賠 $60！`,
    )
  }
  if (!selfDrawOnly && bestMove.action >= 69 && bestMove.action < 103 && wallRemaining <= 28) {
    warnings.push('⚠️ 中尾巡加槓要小心對手聽呢隻牌「搶槓」反包賠 $120！')
  }
  if (selfDrawOnly) {
    warnings.push('🔒 本局為「只限自摸」模式：唔怕放銃食糊，但放人「明槓」一樣要即刻包賠 $60！')
  }

  const shape =
    bestMove.action < 34
      ? describeTileShapeInHand(view.observation.hand, bestMove.action, view.observation.seat, 0)
      : bestMove.label

  let headline: string
  if (bestMove.action === 34) {
    headline = `自摸收三家（連獎馬期望 $${bestMove.mean.toFixed(0)}）！`
  } else if (bestMove.action === 104) {
    headline = `0 番即食出銃袋 $40，截斷對手自摸買馬機會！`
  } else if (bestMove.action >= 35 && bestMove.action < 69) {
    headline = `即開暗槓穩袋三家共 $120 槓錢${view.rules.horse_mode === 'per_kong' ? '兼加多 1 隻獎馬' : ''}！`
  } else if (bestMove.action === 106) {
    headline = `果斷明槓即收放槓者 $60 兼補牌博槓上自摸！`
  } else if (bestMove.action === 105) {
    headline = `跑馬仔唔俾上牌，有碰必碰提速入聽搶自摸！`
  } else if (isDefend) {
    headline = `尾巡高危（風險 ${dealPct}%），切熟張${shape}避放銃 $40 同放明槓 $60`
  } else if (bestMove.action >= 27) {
    headline = `跑馬仔無順子可上，優先切走無用孤番${shape}，留對子等三家餵碰`
  } else {
    headline = `切${shape}搶最快聽牌（手握 ${pairCount} 對碰材 · 勝率 ${winPct}%）`
  }

  const efficiency =
    bestRow && bestMove.action < 34
      ? `${bestRow.shanten === 0 ? '已叫糊' : `${bestRow.shanten} 向聽`} · 真進張 ${bestRow.ukeire} 隻（對子碰牌 3 倍加權進張 ${bestRow.faan_ukeire}） · 手握 ${pairCount} 對碰材`
      : `當前 ${shanten} 向聽 · 模擬期望收益 ${bestMove.mean >= 0 ? `+$${bestMove.mean.toFixed(1)}` : `-$${Math.abs(bestMove.mean).toFixed(1)}`}`

  const seatIdx = view.observation.seat % 4
  const horseText =
    horseSummary && horseSummary.count > 0
      ? `${HORSE_RULE_BY_SEAT[seatIdx]} · ${horseSummary.count} 隻馬（中馬率 ${Math.round(horseSummary.hit_prob * 100)}%，自摸期望收 $${horseSummary.expected_self_draw.toFixed(0)}）`
      : `無買馬（自摸固定收三家共 $120）`
  const route = `${selfDrawOnly ? '只限自摸＋搶槓收錢路線' : '0 番碰槓速攻＋自摸買馬路線'} · ${horseText}`

  const kongPct =
    bestMove.action < 34 ? Math.round((kongFeedRisk[bestMove.action] ?? 0) * 100) : 0
  const threatWho =
    topThreatSeat !== null && maxThreat >= 0.2
      ? `${seatRelationLabel(topThreatSeat, view.observation.seat)}聽牌／副露威脅 ${Math.round(maxThreat * 100)}%`
      : `枱面剩餘 ${wallRemaining} 隻牌（${WINDS[seatIdx]}位）`
  const defense = selfDrawOnly
    ? `${threatWho} · 無出銃食糊，放明槓（-$60）風險約 ${kongPct}%`
    : `${threatWho} · 綜合放銃／放明槓風險約 ${dealPct}%（明槓風險 ${kongPct}%）`

  const comparison = compareBestWithRunnerUp(bestMove, runnerUp, discardByTile, '蚊', false)

  const reason = isDefend
    ? `出銃／放槓率約 ${dealPct}%，優先保命避銃防守`
    : `勝率 ${winPct}% · 優先推進搶聽／自摸獎馬`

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
