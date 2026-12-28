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
 * Dedicated Two-Player 64-Tile (`two_player` 二人麻雀：萬子 1–9 ＋ 番子 = 64 張) Master Advisor.
 * - Zero-sum 1v1 duel: every deal-in or opponent self-draw swings the full pot directly!
 * - Reads opponent's 64-tile archetype (`萬子清一色` vs `字一色／大三元／大四喜爆棚` vs `混一色對對糊`).
 * - Strictly `min_faan`-aware (default 3 番起糊、13 番爆棚).
 */
export function adviseTwoPlayer(ctx: AdvisorContext): StrategyRecommendation {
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
    discardByTile,
  } = ctx

  const meta = hints.coach_meta
  const minFaan = view.rules.min_faan ?? 3
  const oppSeat = 1 - Math.min(1, view.observation.seat)
  const oppArchetype = meta?.opponent_archetype ?? '混一色／對對糊速攻警戒'

  const isDefend = (wallRemaining <= 16 || maxThreat >= 0.42) && faanShanten >= 2
  const isPush = faanShanten <= 1

  const tag = isDefend ? '🛡️ 單挑防大牌' : isPush ? '🔥 聽牌決戰' : '⚔️ 搶攻先聽'

  const scoreMap: Record<number, number> = {}
  for (const m of moves) {
    const isDiscard = m.action >= 0 && m.action < 34
    const tileDanger = isDiscard ? (dangerTiles[m.action] ?? 0) : 0
    const row = isDiscard ? discardByTile.get(m.action) : undefined
    let adj = 0

    if (isDefend) {
      adj = -(m.deal_in_rate * 32 + tileDanger * 18)
    } else {
      adj =
        m.win_rate * 15 +
        (row ? Math.min(row.faan_ukeire, 16) * 0.14 : 0) -
        m.deal_in_rate * 18 -
        tileDanger * 6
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

  const warnings: string[] = []
  if (oppArchetype.includes('爆棚') && maxThreat >= 0.25) {
    warnings.push(`🚨 單挑讀牌：對手牌河與副露呈「${oppArchetype}」，生張三元牌／風牌切出前務必三思！`)
  } else if (oppArchetype.includes('萬子清一色') && maxThreat >= 0.3) {
    warnings.push(`🚨 單挑讀牌：對手早切番子呈「${oppArchetype}」，萬子無筋中張極易放爆棚大銃！`)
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
    bestMove.action < 34 ? describeSafetyTag(safetyTag, bestMove.action) : '按 64 張單挑期望值決策'

  let headline: string
  if (view.observation.phase === 'claim') {
    if (bestMove.action === 104) {
      headline = `單挑直擊對手食糊！`
    } else if (bestMove.action === 103) {
      headline = `揀「過」唔暴露牌路，保留自摸 3 倍收分與清一色／字一色大番空間`
    } else {
      headline = `果斷「${bestMove.label}」搶快入聽，壓制對手（${oppArchetype}）！`
    }
  } else if (bestMove.action === 34) {
    headline = `單挑自摸（3 倍收分）直接重創對手！`
  } else if (isDefend) {
    headline = `牌山僅剩 ${wallRemaining} 隻・防對手${oppArchetype}，切${safetyDesc}封死大牌`
  } else if (bestRow?.faan_shanten === 0) {
    headline = `打 ${tileName(bestMove.action)} 夠番聽牌正面對決（勝率 ${winPct}% · 目標${target ? planName(target) : '大番'}）！`
  } else {
    headline = `64 張單挑切${shape}，全速衝${target ? planName(target) : `夠 ${minFaan} 番大牌`}（勝率 ${winPct}%）`
  }

  const efficiency =
    bestRow && bestMove.action < 34
      ? `64 張牌庫 · 基本 ${bestRow.shanten === 0 ? '已叫糊' : `${bestRow.shanten} 向聽`} · ${minFaan}番向聽 ${bestRow.faan_shanten} 步（夠番進張 ${bestRow.faan_ukeire} 隻）`
      : `當前 ${shanten} 向聽（${minFaan}番向聽 ${faanShanten} 步） · 期望分 ${bestMove.mean >= 0 ? '+' : ''}${bestMove.mean.toFixed(1)}`

  const route = formatTargetRoute(target, 'two_player', minFaan)
  const oppTitle = seatRelationLabel(oppSeat, view.observation.seat, true)
  const defense = `${oppTitle}動向：${oppArchetype}（威脅 ${Math.round(maxThreat * 100)}%） · ${safetyDesc}（銃率 ${dealPct}%）`
  const comparison = compareBestWithRunnerUp(bestMove, runnerUp, discardByTile, '分', true)

  const reason = isDefend
    ? `出銃率約 ${dealPct}%，單挑優先扣死對手大牌`
    : `勝率 ${winPct}% · 64 張單挑搶聽衝大番`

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
