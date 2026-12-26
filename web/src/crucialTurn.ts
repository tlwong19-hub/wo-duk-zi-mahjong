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

export interface CrucialTurnSummary {
  turnNumber: number
  chosenTile: number | null
  chosenLabel: string
  bestTile: number | null
  bestLabel: string
  impactText: string
  perfectHand: boolean
  source: 'solo_review' | 'online_wasm'
}

/** Extract the single most costly decision from a solo post-hand review. */
export function summarizeSoloReview(items: ReviewItem[]): CrucialTurnSummary | null {
  if (!items || items.length === 0) return null
  let worst: ReviewItem | null = null
  let worstLoss = 0
  for (const it of items) {
    const loss = it.loss ?? 0
    if (loss > worstLoss && it.chosen !== it.best.action) {
      worstLoss = loss
      worst = it
    }
  }
  if (!worst || worstLoss <= 0.5) {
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
  // Analyze up to 14 discard decisions (most recent 14 if longer) to keep post-hand analysis snappy
  const sample = snapshots.slice(-14)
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
