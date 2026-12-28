import type { GameView, Hints } from './api'
import { adviseHk } from './advisors/hkAdvisor'
import { advisePaomazai } from './advisors/paomazaiAdvisor'
import { adviseRiichi } from './advisors/riichiAdvisor'
import {
  buildAdvisorContext,
  buildLiveCoachAdvice,
  diagnoseChosenMoveMistake,
  type CoachBreakdown,
  type LiveCoachAdvice,
  type StrategyRecommendation,
} from './advisors/shared'
import { adviseTaiwan } from './advisors/taiwanAdvisor'
import { adviseTwoPlayer } from './advisors/twoPlayerAdvisor'

export { buildLiveCoachAdvice, diagnoseChosenMoveMistake }
export type { CoachBreakdown, LiveCoachAdvice, StrategyRecommendation }

/**
 * Unified Master Strategy & Coaching Router across all 5 Mahjong variants:
 * - `hk`: 香港麻雀 13 張 (`advisors/hkAdvisor.ts`)
 * - `paomazai`: 跑馬仔／碰槓牌 (`advisors/paomazaiAdvisor.ts`)
 * - `taiwan`: 台灣麻雀 16 張 (`advisors/taiwanAdvisor.ts`)
 * - `two_player`: 二人麻雀 64 張單挑 (`advisors/twoPlayerAdvisor.ts`)
 * - `riichi`: 日本立直麻雀 (`advisors/riichiAdvisor.ts`)
 */
export function rankMovesForVariant(
  hints: Hints,
  view: GameView,
): StrategyRecommendation | null {
  const ctx = buildAdvisorContext(hints, view)
  if (!ctx) return null

  const variant = view.rules.variant ?? 'hk'
  switch (variant) {
    case 'paomazai':
      return advisePaomazai(ctx)
    case 'taiwan':
      return adviseTaiwan(ctx)
    case 'two_player':
      return adviseTwoPlayer(ctx)
    case 'riichi':
      return adviseRiichi(ctx)
    case 'hk':
    default:
      return adviseHk(ctx)
  }
}
