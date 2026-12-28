import { describe, expect, it } from 'vitest'
import type { GameVariant, GameView, Hints, MoveStats } from './api'
import { summarizeRecordedSoloTurns, type SoloTurnRecord } from './crucialTurn'
import { rankMovesForVariant } from './strategyAdvisor'

function mkMove(action: number, mean: number, win_rate: number, deal_in_rate: number): MoveStats {
  return {
    action,
    text: `d${action}`,
    label: `打 ${action}`,
    n: 100,
    mean,
    ci95: 1.0,
    win_rate,
    deal_in_rate,
    draw_rate: Math.max(0, 1 - win_rate - deal_in_rate),
    diff: 0,
    diff_se: 0.5,
  }
}

function mkView(variant: GameVariant, wall_remaining: number): GameView {
  return {
    id: 'test-hand',
    seed: 1,
    level: 'mid',
    human: 0,
    tag: null,
    opponents: 'mid',
    benchmark_index: null,
    rules: {
      variant,
      flowers: variant !== 'paomazai' && variant !== 'riichi',
      min_faan: variant === 'hk' ? 3 : 0,
      faan_cap: 10,
      payout: 'full',
      multiple_winners: 'first',
      twelve_tile_liability: true,
      prevailing_wind: 0,
    },
    observation: {
      seat: 0,
      phase: 'turn',
      current_player: 0,
      turn: 5,
      wall_remaining,
      hand: [],
      last_drawn: null,
      melds: [[], [], [], []],
      bonus: [[], [], [], []],
      concealed_counts: [13, 13, 13, 13],
      river: [],
      claim: null,
      liable: [null, null, null, null],
      legal: [],
      unseen: [],
    },
    legal: [],
    bot_to_act: false,
    events: [],
    result: null,
  }
}

function mkHints(
  moves: MoveStats[],
  shanten: number,
  faan_shanten: number,
  threat: number[],
  dangerTiles: number[] = new Array<number>(34).fill(0),
): Hints {
  return {
    solver: { seat: 0, samples: 100, elapsed_ms: 50, moves },
    danger: { tiles: dangerTiles, threat },
    progress: { shanten, faan_shanten, target: null },
  }
}

describe('strategyAdvisor', () => {
  it('folds to safe tile in Riichi when threatened and far from tenpai', () => {
    const view = mkView('riichi', 40)
    const danger = Array.from({ length: 34 }, () => 0.05)
    danger[1] = 0.01 // safe
    danger[5] = 0.35 // dangerous
    const hints = mkHints(
      [mkMove(5, 2.0, 0.25, 0.28), mkMove(1, 1.5, 0.12, 0.02)],
      2,
      2,
      [0, 0.4, 0, 0],
      danger,
    )
    const rec = rankMovesForVariant(hints, view)
    expect(rec).not.toBeNull()
    expect(rec!.bestMove.action).toBe(1)
    expect(rec!.tag).toBe('🇯🇵 棄和防銃')
  })

  it('prioritizes fast winning in Paomazai early game', () => {
    const view = mkView('paomazai', 50)
    const hints = mkHints(
      [mkMove(2, 1.0, 0.18, 0.05), mkMove(8, 0.8, 0.45, 0.07)],
      2,
      2,
      [0, 0.1, 0, 0],
    )
    const rec = rankMovesForVariant(hints, view)
    expect(rec).not.toBeNull()
    expect(rec!.bestMove.action).toBe(8)
    expect(rec!.tag).toBe('🐴 極速搶聽')
  })

  it('defends in HK 3-faan when threatened and far from qualifying', () => {
    const view = mkView('hk', 20)
    const danger = Array.from({ length: 34 }, () => 0.04)
    danger[3] = 0.32
    danger[9] = 0.01
    const hints = mkHints(
      [mkMove(3, 1.2, 0.22, 0.25), mkMove(9, 0.6, 0.10, 0.02)],
      1,
      3,
      [0, 0.5, 0, 0],
      danger,
    )
    const rec = rankMovesForVariant(hints, view)
    expect(rec).not.toBeNull()
    expect(rec!.bestMove.action).toBe(9)
    expect(rec!.tag).toBe('🛡️ 兜牌防銃')
  })
})

describe('summarizeRecordedSoloTurns', () => {
  it('returns perfectHand when all advice was followed', () => {
    const records: SoloTurnRecord[] = [
      {
        turnNumber: 1,
        chosenAction: 2,
        chosenLabel: '打 3萬',
        bestAction: 2,
        bestLabel: '打 3萬',
        bestMean: 5.2,
        chosenMean: 5.2,
        bestDealIn: 0.04,
        chosenDealIn: 0.04,
        bestWinRate: 0.3,
        chosenWinRate: 0.3,
        ci95: 1.0,
        strategyTag: '🎯 攻守兼備',
        followedAdvice: true,
      },
    ]
    const sum = summarizeRecordedSoloTurns(records)
    expect(sum).not.toBeNull()
    expect(sum!.perfectHand).toBe(true)
    expect(sum!.source).toBe('solo_recorded')
  })

  it('flags a real unfollowed mistake with strategy explanation', () => {
    const records: SoloTurnRecord[] = [
      {
        turnNumber: 4,
        chosenAction: 5,
        chosenLabel: '打 6萬',
        bestAction: 1,
        bestLabel: '打 2萬',
        bestMean: 6.0,
        chosenMean: 1.2,
        bestDealIn: 0.03,
        chosenDealIn: 0.16,
        bestWinRate: 0.32,
        chosenWinRate: 0.18,
        ci95: 1.0,
        strategyTag: '🛡️ 兜牌防銃',
        followedAdvice: false,
      },
    ]
    const sum = summarizeRecordedSoloTurns(records)
    expect(sum).not.toBeNull()
    expect(sum!.perfectHand).toBe(false)
    expect(sum!.turnNumber).toBe(4)
    expect(sum!.explanation).toContain('🛡️ 兜牌防銃')
  })
})
