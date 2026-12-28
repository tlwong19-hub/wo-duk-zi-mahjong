import { describe, expect, it } from 'vitest'
import type { CoachMeta, GameVariant, GameView, Hints, LiveAnalysis, MoveStats } from './api'
import { summarizeRecordedSoloTurns, type SoloTurnRecord } from './crucialTurn'
import {
  buildLiveCoachAdvice,
  diagnoseChosenMoveMistake,
  rankMovesForVariant,
} from './strategyAdvisor'

function mkMove(action: number, mean: number, win_rate: number, deal_in_rate: number, label?: string): MoveStats {
  return {
    action,
    text: `d${action}`,
    label: label ?? (action < 34 ? `打 ${action}` : action === 103 ? '過' : action === 105 ? '碰' : `動作 ${action}`),
    n: 120,
    mean,
    ci95: 1.0,
    win_rate,
    deal_in_rate,
    draw_rate: Math.max(0, 1 - win_rate - deal_in_rate),
    diff: 0,
    diff_se: 0.5,
  }
}

function mkView(variant: GameVariant, wall_remaining: number, extraRules: Partial<GameView['rules']> = {}): GameView {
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
      flowers: variant !== 'paomazai' && variant !== 'riichi' && variant !== 'two_player',
      min_faan: variant === 'hk' || variant === 'two_player' ? 3 : variant === 'riichi' ? 1 : 0,
      faan_cap: 13,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: variant === 'hk',
      prevailing_wind: 0,
      ...extraRules,
    },
    observation: {
      seat: 0,
      phase: 'turn',
      current_player: 0,
      turn: 5,
      wall_remaining,
      hand: [0, 1, 2, 3, 4, 5, 9, 10, 18, 27, 28, 31, 31, 32],
      last_drawn: 32,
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
  coach_meta?: CoachMeta,
): Hints {
  return {
    solver: { seat: 0, samples: 150, elapsed_ms: 180, moves },
    danger: { tiles: dangerTiles, threat },
    progress: { shanten, faan_shanten, target: null },
    coach_meta,
  }
}

describe('5-Mode Master Strategy & Coaching Advisors', () => {
  it('Riichi: folds to safe Genbutsu tile when threatened and surfaces Betaori coach explanation', () => {
    const view = mkView('riichi', 40)
    const danger = Array.from({ length: 34 }, () => 0.05)
    danger[1] = 0.01 // Genbutsu safe
    danger[5] = 0.35 // Musuji middle dangerous
    const defenseTags = Array.from({ length: 34 }, () => 'musuji_middle')
    defenseTags[1] = 'genbutsu'
    const hints = mkHints(
      [mkMove(5, 2.0, 0.25, 0.28), mkMove(1, 1.5, 0.12, 0.02)],
      2,
      2,
      [0, 0.4, 0, 0],
      danger,
      {
        variant: 'riichi',
        menzen: true,
        dora_tile: 5,
        dora_label: '六萬',
        dora_count: 1,
        defense_tags: defenseTags,
      },
    )
    const rec = rankMovesForVariant(hints, view)
    expect(rec).not.toBeNull()
    expect(rec!.bestMove.action).toBe(1)
    expect(rec!.tag).toBe('🇯🇵 棄和防銃')
    expect(rec!.coach.headline).toContain('現物')
    expect(rec!.coach.route).toContain('六萬')
  })

  it('Riichi: warns on Furiten and Yaku-less open call traps in mistake diagnosis', () => {
    const view = mkView('riichi', 48)
    view.observation.phase = 'claim'
    const hints = mkHints(
      [mkMove(103, 450, 0.26, 0.06, '過'), mkMove(105, -1100, 0.08, 0.14, '碰')],
      2,
      2,
      [0, 0.1, 0, 0],
      new Array<number>(34).fill(0.03),
      {
        variant: 'riichi',
        menzen: true,
        yaku_warning: {
          yaku_less_risk: true,
          breaks_menzen: true,
          route: '副露後無役高危',
          message: '日麻必須有「役」先可以食糊（寶牌唔算役）！',
        },
      },
    )
    const rec = rankMovesForVariant(hints, view)!
    expect(rec.bestMove.action).toBe(103)
    expect(rec.tag).toBe('🚫 防副露無役')
    const critique = diagnoseChosenMoveMistake(105, '碰', hints.solver.moves[1], rec, hints, view)
    expect(critique).toContain('無役')
  })

  it('Paomazai: prioritizes fast winning early and adapts to self_draw_only + Kong-feed risk', () => {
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

    // Self-draw-only branch with high 明槓 feed risk on tile 27
    const sdView = mkView('paomazai', 16, { self_draw_only: true })
    const kongRisk = new Array<number>(34).fill(0)
    kongRisk[27] = 0.25
    const sdHints = mkHints(
      [mkMove(27, 14.0, 0.30, 0.22, '打 東'), mkMove(28, 13.5, 0.30, 0.0, '打 南')],
      2,
      2,
      [0, 0.5, 0, 0],
      new Array<number>(34).fill(0),
      {
        variant: 'paomazai',
        self_draw_only: true,
        kong_feed_risk: kongRisk,
        pair_count: 3,
      },
    )
    const sdRec = rankMovesForVariant(sdHints, sdView)!
    expect(sdRec.bestMove.action).toBe(28)
    expect(sdRec.coach.warnings.some((w) => w.includes('只限自摸'))).toBe(true)
  })

  it('HK 13-Tile: defends when threatened/far from 3-faan and guards against 12-tile liability', () => {
    const view = mkView('hk', 20)
    const danger = Array.from({ length: 34 }, () => 0.04)
    danger[3] = 0.32
    danger[9] = 0.01
    const liab = new Array<number>(34).fill(0)
    liab[3] = 0.85
    const hints = mkHints(
      [mkMove(3, 1.2, 0.22, 0.25), mkMove(9, 0.6, 0.10, 0.02)],
      1,
      3,
      [0, 0.5, 0, 0],
      danger,
      {
        variant: 'hk',
        liability_risk: liab,
        liability_alerts: [{ seat: 1, pattern: '三副露萬子清一色包十二張警戒', melds: 3, danger_suit: 'm' }],
      },
    )
    const rec = rankMovesForVariant(hints, view)
    expect(rec).not.toBeNull()
    expect(rec!.bestMove.action).toBe(9)
    expect(rec!.tag).toBe('🛡️ 兜牌防銃')
    expect(rec!.coach.warnings.some((w) => w.includes('包十二張'))).toBe(true)
  })

  it('Taiwan 16-Tile: preserves Menzen-Tsumo (+3 Tai) and coaches 5-meld efficiency', () => {
    const view = mkView('taiwan', 52)
    view.observation.phase = 'claim'
    const hints = mkHints(
      [mkMove(103, 12.5, 0.34, 0.08, '過'), mkMove(108, 9.0, 0.30, 0.13, '上 二三四萬')],
      2,
      2,
      [0, 0.12, 0.1, 0.1],
      new Array<number>(34).fill(0.04),
      {
        variant: 'taiwan',
        menzen: true,
        is_dealer: true,
        estimated_tai: 5,
        route_name: '門清一摸三（保門清搶五搭一眼）',
        menzen_call_warning: {
          breaks_menzen_tsumo: true,
          message: '台麻「門清一摸三」自摸多計 3 台！',
        },
      },
    )
    const rec = rankMovesForVariant(hints, view)!
    expect(rec.bestMove.action).toBe(103)
    expect(rec.tag).toBe('🏮 保門清一摸三')
    expect(rec.coach.headline).toContain('門清一摸三')
  })

  it('Two-Player 64-Tile: locks down opponent Yakuman threat in 1v1 duel', () => {
    const view = mkView('two_player', 14)
    const danger = new Array<number>(34).fill(0)
    danger[33] = 0.92 // Live Red Dragon into 2 dragon melds!
    danger[0] = 0.02 // Genbutsu 1m
    const hints = mkHints(
      [mkMove(33, 4.0, 0.25, 0.42, '打 中'), mkMove(0, 3.2, 0.20, 0.03, '打 一萬')],
      2,
      2,
      [0, 0.65, 0, 0],
      danger,
      {
        variant: 'two_player',
        opponent_archetype: '大三元／字一色爆棚警戒',
        safety_tags: Array.from({ length: 34 }, (_, i) => (i === 0 ? 'genbutsu' : 'live_honour')),
      },
    )
    const rec = rankMovesForVariant(hints, view)!
    expect(rec.bestMove.action).toBe(0)
    expect(rec.tag).toBe('🛡️ 單挑防大牌')
    expect(rec.coach.warnings.some((w) => w.includes('大三元'))).toBe(true)
  })

  it('LiveCalculator coach supports Two-Player and all modes cleanly', () => {
    const mockAnalysis: LiveAnalysis = {
      mode: 'discard',
      shanten: 1,
      faan_shanten: 1,
      target: { plan: 'half_flush_m', structure: 'any', pungs: [31], faan: 4, limit: false },
      seen_count: 4,
      best: {
        tile: 28,
        label: '南',
        shanten: 1,
        ukeire: 12,
        faan_shanten: 1,
        faan_ukeire: 12,
        ev: 48,
        target: { plan: 'half_flush_m', structure: 'any', pungs: [31], faan: 4, limit: false },
        useful: [{ tile: 2, label: '三萬', left: 4 }],
      },
      discards: [
        {
          tile: 28,
          label: '南',
          shanten: 1,
          ukeire: 12,
          faan_shanten: 1,
          faan_ukeire: 12,
          target: null,
          useful: [],
        },
        {
          tile: 0,
          label: '一萬',
          shanten: 1,
          ukeire: 8,
          faan_shanten: 1,
          faan_ukeire: 8,
          target: null,
          useful: [],
        },
      ],
    }
    const advice = buildLiveCoachAdvice(
      'two_player',
      [0, 1, 2, 3, 4, 5, 6, 7, 28, 31, 31, 31, 32, 32],
      [28, 28],
      mockAnalysis,
      3,
      0,
      0,
    )
    expect(advice).not.toBeNull()
    expect(advice!.comparison).toContain('多 4 隻')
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

  it('flags a real unfollowed mistake with coach critique when available', () => {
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
        coachCritique: '教練點評（🛡️ 兜牌防銃）：防守失誤，出銃風險高 13%。',
      },
    ]
    const sum = summarizeRecordedSoloTurns(records)
    expect(sum).not.toBeNull()
    expect(sum!.perfectHand).toBe(false)
    expect(sum!.turnNumber).toBe(4)
    expect(sum!.explanation).toContain('🛡️ 兜牌防銃')
  })
})
