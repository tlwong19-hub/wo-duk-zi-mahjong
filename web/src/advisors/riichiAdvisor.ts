import { planName, tileName } from '../tiles'
import {
  compareBestWithRunnerUp,
  describeSafetyTag,
  describeTileShapeInHand,
  finalizeMoveRanking,
  seatRelationLabel,
  type AdvisorContext,
  type StrategyRecommendation,
} from './shared'

/**
 * Dedicated Japanese Riichi Mahjong (`riichi` 日本立直麻雀) Master Strategy & Coaching Advisor.
 * - Enforces Yaku validity (`無役不能和・寶牌唔算役`), Menzen Riichi/Pinfu/Tanyao efficiency, and Dora value.
 * - Surfaces Furiten (`振聽`) warnings before and during Tenpai.
 * - Applies authentic Japanese Betaori (`ベタオリ`) defense hierarchy:
 *   現物 (Genbutsu) > 四枚壁 (No-Chance) / 兩枚切字牌 > 兩筋 / 19筋牌 (Suji) > One-Chance > 無筋中張.
 */
export function adviseRiichi(ctx: AdvisorContext): StrategyRecommendation {
  const {
    hints,
    view,
    moves,
    topEvMove,
    scaleFactor,
    shanten,
    dangerTiles,
    maxThreat,
    topThreatSeat,
    discardByTile,
  } = ctx

  const meta = hints.coach_meta
  const isMenzen = meta?.menzen ?? view.observation.melds[view.observation.seat]?.every((m) => m.concealed) ?? true
  const doraLabel = meta?.dora_label ?? null
  const doraCount = meta?.dora_count ?? 0
  const doraTile = meta?.dora_tile ?? -1
  const isFuritenNow = Boolean(meta?.is_furiten)
  const furitenDiscards = new Set(meta?.furiten_discards ?? [])
  const yakuLessRisk = Boolean(meta?.yaku_warning?.yaku_less_risk)

  const isDefend = maxThreat >= 0.28 && shanten >= 1
  const isPush = shanten === 0

  const tag = isDefend
    ? '🇯🇵 棄和防銃'
    : yakuLessRisk
      ? '🚫 防副露無役'
      : isPush
        ? isFuritenNow
          ? '⚠️ 振聽博自摸'
          : '⚡ 聽牌對攻'
        : '🎯 牌效優先'

  const scoreMap: Record<number, number> = {}
  for (const m of moves) {
    const isDiscard = m.action >= 0 && m.action < 34
    const tileDanger = isDiscard ? (dangerTiles[m.action] ?? 0) : 0
    const entersFuriten = isDiscard && furitenDiscards.has(m.action)
    let adj = 0

    if (isDefend) {
      adj = -(m.deal_in_rate * 34 + tileDanger * 22)
    } else if (isPush) {
      adj = m.win_rate * 12 - m.deal_in_rate * 10 - (entersFuriten ? 8 : 0)
    } else {
      adj = m.win_rate * 8 - m.deal_in_rate * 16 - (entersFuriten ? 6 : 0)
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
  if (isFuritenNow) {
    warnings.push('⚠️ 目前處於「振聽（Furiten）」狀態（自己牌河打過叫糊牌），規則上禁止食出銃，只能靠自摸和牌！')
  } else if (bestMove.action < 34 && furitenDiscards.has(bestMove.action)) {
    warnings.push(`⚠️ 打出 ${tileName(bestMove.action)} 後會進入「振聽」聽牌，只能自摸無法榮和！`)
  }
  if (meta?.yaku_warning?.message) {
    warnings.push(`🚫 ${meta.yaku_warning.message}`)
  } else if (!isMenzen && meta?.open_yaku_ok === false) {
    warnings.push('🚫 警告：目前已副露破門清但未見明確役種，務必轉做「役牌／斷么九／混一色／對對和」，否則無役不能食糊！')
  }
  if (bestMove.action === doraTile && !isDefend) {
    warnings.push(`💎 注意：${doraLabel} 為本局ドラ寶牌，除非為保好形入聽或棄和，切出前小心被對手碰牌加飜！`)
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
  const defTag = bestMove.action < 34 ? meta?.defense_tags?.[bestMove.action] : undefined
  const safetyDesc =
    bestMove.action < 34 ? describeSafetyTag(defTag, bestMove.action) : '按日麻打點期望值（點數）決策'

  let headline: string
  if (view.observation.phase === 'claim') {
    if (bestMove.action === 104) {
      headline = `有役確認，即刻榮和收點！`
    } else if (bestMove.action === 103 && yakuLessRisk) {
      headline = `揀「過」嚴守門前清！胡亂吃碰會陷入日麻「無役死牌」（寶牌唔算役）`
    } else if (bestMove.action === 103) {
      headline = `揀「過」保留門清立直／門清自摸權利與安全守備力`
    } else {
      headline = `確定有役（${meta?.open_yaku_route ?? '役牌／食斷'}），果斷「${bestMove.label}」提速搶和！`
    }
  } else if (bestMove.action === 34) {
    headline = `ツモ（自摸和牌）${isMenzen ? '＋門前清自摸和 1 飜' : ''}！`
  } else if (isDefend) {
    const who = seatRelationLabel(topThreatSeat, view.observation.seat)
    headline = `${who}威脅高・執行日麻「ベタオリ棄和」：切${safetyDesc}（銃率 ${dealPct}%）`
  } else if (bestRow?.shanten === 0) {
    headline = furitenDiscards.has(bestMove.action)
      ? `打 ${tileName(bestMove.action)} 入聽（振聽自摸限定 · 勝率 ${winPct}%）`
      : `打 ${tileName(bestMove.action)} 無振聽好形聽牌對攻（勝率 ${winPct}%${doraCount > 0 ? ` · 持ドラ×${doraCount}` : ''}）！`
  } else {
    headline = `最大牌效切${shape}，推進${isMenzen ? '門清立直／斷么平和' : (meta?.open_yaku_route ?? '副露有役')}路線`
  }

  const efficiency =
    bestRow && bestMove.action < 34
      ? `${bestRow.shanten === 0 ? '已聽牌（テンパイ）' : `${bestRow.shanten} 向聽`} · 有效進張 ${bestRow.ukeire} 隻 · ${isMenzen ? '門前清（可立直／門清自摸）' : `副露手（${meta?.open_yaku_route ?? '需確認役種'}）`}`
      : `當前 ${shanten} 向聽 · 期望點數 ${bestMove.mean >= 0 ? '+' : ''}${bestMove.mean.toFixed(0)} 點`

  const doraBadge = doraLabel ? `本局寶牌：${doraLabel}（手握 ${doraCount} 枚）` : '1 飜起糊（滿貫 8000 點制）'
  const yakuPlan = isMenzen
    ? `門清立直／斷么九／平和${target && target.plan !== 'mixed' ? ` · ${planName(target)}` : ''}`
    : (meta?.open_yaku_route ?? '役牌／食斷速攻')
  const route = `${yakuPlan} · ${doraBadge}`

  const threatWho =
    topThreatSeat !== null && maxThreat >= 0.2
      ? `${seatRelationLabel(topThreatSeat, view.observation.seat)}聽牌警戒 ${Math.round(maxThreat * 100)}%`
      : '場況平穩可專注牌效推進'
  const defense = `${threatWho} · ${safetyDesc}（放銃率 ${dealPct}%）`
  const comparison = compareBestWithRunnerUp(bestMove, runnerUp, discardByTile, '點', false)

  const reason = isDefend
    ? `出銃率約 ${dealPct}%，優先現物／筋壁棄和避銃`
    : isPush
      ? `勝率 ${winPct}% · 聽牌對攻爭取高打點`
      : `兼顧牌效勝率（${winPct}%）與日麻防守（銃率 ${dealPct}%）`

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
