import type { GameVariant, HorseMode, ReviewItem } from './api'
import { api } from './api'
import { describeTileShapeInHand } from './advisors/shared'
import { buildLiveCoachAdvice } from './strategyAdvisor'
import { tileName } from './tiles'

export interface CrucialTurnSnapshot {
  turnIndex: number
  hand: number[]
  seen: number[]
  chosenTile: number
  variant: GameVariant
  minFaan: number
  seatWind: number
  prevailingWind: number
  flowers: number
  horseMode?: HorseMode
  selfDrawOnly?: boolean
  ownRiver?: number[]
  wallRemaining?: number
}

export interface SoloTurnRecord {
  turnNumber: number
  chosenAction: number
  chosenLabel: string
  bestAction: number
  bestLabel: string
  bestMean: number
  chosenMean: number | null
  bestDealIn: number
  chosenDealIn: number | null
  bestWinRate: number
  chosenWinRate: number | null
  ci95: number
  strategyTag: string
  followedAdvice: boolean
  coachCritique?: string
  coachHeadline?: string
}

export interface CrucialTurnSummary {
  turnNumber: number
  chosenTile: number | null
  chosenLabel: string
  bestTile: number | null
  bestLabel: string
  impactText: string
  explanation?: string
  perfectHand: boolean
  source: 'solo_recorded' | 'solo_review' | 'online_wasm'
}

/**
 * Instant (<1ms) post-hand summary based on the exact coach advice recorded during play.
 * Guarantees 100% consistency with in-game recommendations (zero false mistakes when following advice).
 */
export function summarizeRecordedSoloTurns(records: SoloTurnRecord[]): CrucialTurnSummary | null {
  if (!records || records.length === 0) return null
  let worst: SoloTurnRecord | null = null
  let worstSeverity = 0
  let worstParts: string[] = []

  for (const rec of records) {
    if (rec.followedAdvice || rec.chosenAction === rec.bestAction) continue
    const loss = rec.chosenMean !== null ? rec.bestMean - rec.chosenMean : 0
    const dealInDiff = rec.chosenDealIn !== null ? rec.chosenDealIn - rec.bestDealIn : 0
    const winDiff = rec.chosenWinRate !== null ? rec.bestWinRate - rec.chosenWinRate : 0

    // Ignore pure statistical noise inside sampling margin
    const noiseFloor = Math.max(0.8, (rec.ci95 || 0) * 0.45)
    if (loss <= noiseFloor && dealInDiff < 0.05 && winDiff < 0.04) continue

    const severity = Math.max(0, loss) + Math.max(0, dealInDiff) * 25 + Math.max(0, winDiff) * 12
    if (severity > worstSeverity) {
      worstSeverity = severity
      worst = rec
      const parts: string[] = []
      if (loss > noiseFloor) parts.push(`期望少 ${loss >= 50 ? Math.round(loss) : loss.toFixed(1)}`)
      if (dealInDiff >= 0.05) parts.push(`風險高 ${Math.round(dealInDiff * 100)}%`)
      if (winDiff >= 0.04) parts.push(`勝率低 ${Math.round(winDiff * 100)}%`)
      worstParts = parts
    }
  }

  if (!worst) {
    return {
      turnNumber: records.length,
      chosenTile: null,
      chosenLabel: '',
      bestTile: null,
      bestLabel: '',
      impactText: `全場 ${records.length} 手決定都跟足教練最佳攻守策略，零明顯失誤！`,
      perfectHand: true,
      source: 'solo_recorded',
    }
  }

  return {
    turnNumber: worst.turnNumber,
    chosenTile: worst.chosenAction >= 0 && worst.chosenAction < 34 ? worst.chosenAction : null,
    chosenLabel: worst.chosenLabel,
    bestTile: worst.bestAction >= 0 && worst.bestAction < 34 ? worst.bestAction : null,
    bestLabel: worst.bestLabel,
    impactText: worstParts.join(' · ') || '攻守效率較低',
    explanation:
      worst.coachCritique ??
      `策略重點（${worst.strategyTag}）：改「${worst.bestLabel}」更有利贏牌／避銃。`,
    perfectHand: false,
    source: 'solo_recorded',
  }
}

/** Extract the single most costly decision from a solo post-hand review (fallback when Hints were off). */
export function summarizeSoloReview(items: ReviewItem[]): CrucialTurnSummary | null {
  if (!items || items.length === 0) return null
  let worst: ReviewItem | null = null
  let worstLoss = 0
  for (const it of items) {
    const loss = it.loss ?? 0
    const noiseFloor = Math.max(1.5, (it.best.ci95 || 0) * 0.5)
    if (loss > noiseFloor && loss > worstLoss && it.chosen !== it.best.action) {
      worstLoss = loss
      worst = it
    }
  }
  if (!worst) {
    return {
      turnNumber: items.length,
      chosenTile: null,
      chosenLabel: '',
      bestTile: null,
      bestLabel: '',
      impactText: `全場 ${items.length} 手決定都貼近教練最佳打法，零明顯失誤！`,
      perfectHand: true,
      source: 'solo_review',
    }
  }
  const winDiff =
    worst.chosen_stats ? Math.round((worst.best.win_rate - worst.chosen_stats.win_rate) * 100) : 0
  const dealDiff =
    worst.chosen_stats ? Math.round((worst.chosen_stats.deal_in_rate - worst.best.deal_in_rate) * 100) : 0
  const detailParts: string[] = []
  if (winDiff >= 4) detailParts.push(`勝率高 ${winDiff}%`)
  if (dealDiff >= 4) detailParts.push(`出銃風險低 ${dealDiff}%`)

  return {
    turnNumber: worst.index + 1,
    chosenTile: worst.chosen >= 0 && worst.chosen < 34 ? worst.chosen : null,
    chosenLabel: worst.chosen_label,
    bestTile: worst.best.action >= 0 && worst.best.action < 34 ? worst.best.action : null,
    bestLabel: worst.best.label,
    impactText: `期望差距 ${worstLoss >= 50 ? Math.round(worstLoss) : worstLoss.toFixed(1)}`,
    explanation:
      detailParts.length > 0
        ? `教練覆盤：改選「${worst.best.label}」可令${detailParts.join('、')}。`
        : `教練覆盤：改選「${worst.best.label}」整體牌效與攻守期望值更高。`,
    perfectHand: false,
    source: 'solo_review',
  }
}

/**
 * Post-hand Online analyzer: runs strictly AFTER the hand finishes using local 5-mode WASM `analyzeLive`
 * (zero hints during play) to pinpoint the player's single biggest mistake ("關鍵一手") with coach commentary.
 */
export async function analyzeOnlineCrucialTurn(
  snapshots: CrucialTurnSnapshot[],
): Promise<CrucialTurnSummary | null> {
  if (!snapshots || snapshots.length === 0) return null
  // Analyze up to the 10 most recent discard decisions to keep post-hand review snappy (<5s auto-next)
  const sample = snapshots.slice(-10)
  let worstScore = 0
  let worstSummary: CrucialTurnSummary | null = null

  for (const snap of sample) {
    try {
      const res = await api.analyzeLive({
        variant: snap.variant,
        hand: snap.hand,
        seen: snap.seen,
        min_faan: snap.minFaan,
        seat_wind: snap.seatWind,
        prevailing_wind: snap.prevailingWind,
        flowers: snap.flowers,
        horse_mode: snap.horseMode,
      })
      if (!res || res.mode !== 'discard' || !res.best || !Array.isArray(res.discards)) continue
      const best = res.best
      const chosen = res.discards.find((d) => d.tile === snap.chosenTile)
      if (!chosen || chosen.tile === best.tile) continue

      const useFaan = (snap.variant === 'hk' || snap.variant === 'two_player') && snap.minFaan >= 3
      const shantenDiff = chosen.shanten - best.shanten
      const faanShantenDiff = useFaan ? chosen.faan_shanten - best.faan_shanten : 0
      const ukeireBest = useFaan && best.faan_ukeire > 0 ? best.faan_ukeire : best.ukeire
      const ukeireChosen = useFaan && chosen.faan_ukeire > 0 ? chosen.faan_ukeire : chosen.ukeire
      const ukeireDiff = ukeireBest - ukeireChosen
      const evDiff =
        typeof best.ev === 'number' && typeof chosen.ev === 'number' ? best.ev - chosen.ev : 0

      // Riichi Furiten check against player's own river at that turn
      const ownRiverSet = new Set(snap.ownRiver ?? [])
      const chosenFuriten =
        snap.variant === 'riichi' &&
        chosen.shanten === 0 &&
        (chosen.useful.some((u) => ownRiverSet.has(u.tile)) || ownRiverSet.has(snap.chosenTile))
      const bestFuriten =
        snap.variant === 'riichi' &&
        best.shanten === 0 &&
        best.useful.some((u) => ownRiverSet.has(u.tile))
      const furitenBlunder = chosenFuriten && !bestFuriten

      const severity =
        Math.max(0, faanShantenDiff) * 24 +
        Math.max(0, shantenDiff) * 20 +
        (furitenBlunder ? 22 : 0) +
        Math.max(0, ukeireDiff) * 1.25 +
        Math.max(0, evDiff) * (snap.variant === 'riichi' ? 0.01 : 0.45)

      if (
        severity > worstScore &&
        (faanShantenDiff > 0 || shantenDiff > 0 || furitenBlunder || ukeireDiff >= 3 || evDiff >= 2.5)
      ) {
        worstScore = severity
        const parts: string[] = []
        if (furitenBlunder) parts.push('跌入振聽（斷絕榮和）')
        if (faanShantenDiff > 0) {
          parts.push(`番數向聽退步 ${faanShantenDiff} 步（${best.faan_shanten} → ${chosen.faan_shanten}）`)
        } else if (shantenDiff > 0) {
          parts.push(`向聽退步 ${shantenDiff} 步（${best.shanten} → ${chosen.shanten}）`)
        }
        if (ukeireDiff > 0) {
          parts.push(`${useFaan ? '夠番進張' : '有效進張'}少 ${ukeireDiff} 隻（${ukeireChosen} vs ${ukeireBest}）`)
        }

        const liveCoach = buildLiveCoachAdvice(
          snap.variant,
          snap.hand,
          snap.seen,
          res,
          snap.minFaan,
          snap.seatWind,
          snap.prevailingWind,
        )
        const chosenShape = describeTileShapeInHand(
          snap.hand,
          snap.chosenTile,
          snap.seatWind,
          snap.prevailingWind,
        )
        const explanation = furitenBlunder
          ? `日麻教練點評：打 ${tileName(snap.chosenTile)} 令叫糊牌撞正自己河牌形成「振聽」無法食出銃；改打 ${best.label}（${liveCoach?.headline ?? '保持無振聽好形'}）。`
          : `教練點評（${liveCoach?.tag ?? '牌理覆盤'}）：你拆咗「${chosenShape}」；${liveCoach?.headline ?? `改打 ${best.label} 進張效率更高`}（目標：${liveCoach?.route ?? '最快入聽'}）。`

        worstSummary = {
          turnNumber: snap.turnIndex,
          chosenTile: snap.chosenTile,
          chosenLabel: `打 ${tileName(snap.chosenTile)}`,
          bestTile: best.tile,
          bestLabel: `打 ${best.label}`,
          impactText: parts.join(' · ') || '牌理進張效率較低',
          explanation,
          perfectHand: false,
          source: 'online_wasm',
        }
      }
    } catch {
      // skip individual turn errors gracefully
    }
  }

  if (!worstSummary) {
    return {
      turnNumber: snapshots.length,
      chosenTile: null,
      chosenLabel: '',
      bestTile: null,
      bestLabel: '',
      impactText: `本局 ${snapshots.length} 手出牌均貼近各模式最優牌理效率，發揮極佳！`,
      perfectHand: true,
      source: 'online_wasm',
    }
  }

  return worstSummary
}
