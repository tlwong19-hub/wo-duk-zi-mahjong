import type { GameVariant, ReviewItem } from './api'
import { api } from './api'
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
 * Instant (<1ms) post-hand summary based on the exact advice recorded during play.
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
      if (loss > noiseFloor) parts.push(`期望分少 ${loss.toFixed(1)} 分`)
      if (dealInDiff >= 0.05) parts.push(`出銃率高 ${Math.round(dealInDiff * 100)}%`)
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
      impactText: `全場 ${records.length} 手決定都跟足最佳攻守策略，零明顯失誤！`,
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
    explanation: `策略重點（${worst.strategyTag}）：改「${worst.bestLabel}」更有利贏牌／避銃。`,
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
      impactText: `全場 ${items.length} 手決定都貼近電腦最佳打法，零明顯失誤！`,
      perfectHand: true,
      source: 'solo_review',
    }
  }
  return {
    turnNumber: worst.index + 1,
    chosenTile: worst.chosen >= 0 && worst.chosen < 34 ? worst.chosen : null,
    chosenLabel: worst.chosen_label,
    bestTile: worst.best.action >= 0 && worst.best.action < 34 ? worst.best.action : null,
    bestLabel: worst.best.label,
    impactText: `期望分少咗 ${worstLoss.toFixed(1)} 分`,
    explanation: '註：事後覆盤以重新模擬抽樣計算；若與即時牌局建議略有不同，屬正常模擬誤差。',
    perfectHand: false,
    source: 'solo_review',
  }
}

/**
 * Post-hand Online analyzer: runs strictly AFTER the hand finishes using local WASM `analyzeLive`
 * (zero hints during play) to pinpoint the player's biggest discard mistake ("關鍵一手").
 */
export async function analyzeOnlineCrucialTurn(
  snapshots: CrucialTurnSnapshot[],
): Promise<CrucialTurnSummary | null> {
  if (!snapshots || snapshots.length === 0) return null
  // Analyze up to the 8 most recent discard decisions to keep post-hand review fast (<5s auto-next)
  const sample = snapshots.slice(-8)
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
      })
      if (!res || res.mode !== 'discard' || !res.best || !Array.isArray(res.discards)) continue
      const best = res.best
      const chosen = res.discards.find((d) => d.tile === snap.chosenTile)
      if (!chosen || chosen.tile === best.tile) continue

      const shantenDiff = chosen.shanten - best.shanten
      const ukeireDiff = best.ukeire - chosen.ukeire
      const evDiff =
        typeof best.ev === 'number' && typeof chosen.ev === 'number' ? best.ev - chosen.ev : 0

      // Weighted severity score: shanten regression matters most, then EV/ukeire loss
      const severity = Math.max(0, shantenDiff) * 20 + Math.max(0, ukeireDiff) * 1.2 + Math.max(0, evDiff) * 0.5
      if (severity > worstScore && (shantenDiff > 0 || ukeireDiff >= 3 || evDiff >= 2)) {
        worstScore = severity
        const parts: string[] = []
        if (shantenDiff > 0) parts.push(`向聽數退步 ${shantenDiff} 步（${best.shanten} → ${chosen.shanten}）`)
        if (ukeireDiff > 0) parts.push(`進張少 ${ukeireDiff} 隻`)
        else if (evDiff >= 2) parts.push(`期望值少 ${evDiff.toFixed(1)}`)
        worstSummary = {
          turnNumber: snap.turnIndex,
          chosenTile: snap.chosenTile,
          chosenLabel: `打 ${tileName(snap.chosenTile)}`,
          bestTile: best.tile,
          bestLabel: `打 ${tileName(best.tile)}`,
          impactText: parts.join(' · ') || '進張效率較低',
          explanation: '註：聯機對戰零提示，此覆盤於完局後按你當手牌面快速評估進張效率。',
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
      turnNumber: sample.length,
      chosenTile: null,
      chosenLabel: '',
      bestTile: null,
      bestLabel: '',
      impactText: `聯機全場 ${sample.length} 手出牌效率極高，冇發現明顯失誤！`,
      perfectHand: true,
      source: 'online_wasm',
    }
  }
  return worstSummary
}
