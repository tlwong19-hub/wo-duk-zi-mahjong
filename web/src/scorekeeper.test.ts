import { describe, expect, it } from 'vitest'
import {
  applyWin,
  computeSettlement,
  computeTotalsAndStats,
  createPresetRules,
  substitutePlayer,
  swapSeats,
  type ScoreSession,
} from './scorekeeper'

function makeSession(variant: 'paomazai' | 'hk' = 'paomazai'): ScoreSession {
  return {
    rules: createPresetRules(variant, 4),
    players: ['阿東', '阿南', '阿西', '阿北'],
    seatPlayerIds: ['p0', 'p1', 'p2', 'p3'],
    retiredPlayers: [],
    dealerIdx: 0,
    roundWind: 0,
    handInRound: 1,
    dealerStreak: 0,
    jackpot: 0,
    logs: [],
  }
}

describe('scorekeeper v1.3 features', () => {
  it('paomazai: winner becomes dealer on ron/self-draw, discarder becomes dealer on multi-ron', () => {
    let s = makeSession('paomazai')
    // 西家 (idx 2) wins off 南家 (idx 1) -> 西家 becomes dealer
    s = applyWin(s, { mode: 'ron', winners: [{ idx: 2, faan: 0 }], loserIdx: 1, baoIdx: null, horsesHit: 0 })
    expect(s.dealerIdx).toBe(2)

    // 一炮兩響: 東家 (0) & 北家 (3) win off 南家 (1) -> 出銃者 南家 (1) becomes dealer!
    s = applyWin(s, {
      mode: 'multi_ron',
      winners: [
        { idx: 0, faan: 0 },
        { idx: 3, faan: 0 },
      ],
      loserIdx: 1,
      baoIdx: null,
      horsesHit: 0,
    })
    expect(s.dealerIdx).toBe(1)
  })

  it('swapSeats preserves each person net money at their new seat', () => {
    let s = makeSession('paomazai')
    // 阿東 (seat 0) wins +$10 from 阿南 (seat 1)
    s = applyWin(s, { mode: 'ron', winners: [{ idx: 0, faan: 0 }], loserIdx: 1, baoIdx: null, horsesHit: 0 })
    // Swap seat 0 (阿東) with seat 2 (阿西)
    s = swapSeats(s, 0, 2)
    expect(s.players[2]).toBe('阿東')
    expect(s.players[0]).toBe('阿西')
    const st = computeTotalsAndStats(s)
    expect(st[2].name).toBe('阿東')
    expect(st[2].net).toBe(10)
    expect(st[0].name).toBe('阿西')
    expect(st[0].net).toBe(0)
    expect(st[1].net).toBe(-10)
  })

  it('substitutePlayer resets new player to $0 and includes retired player in settlement', () => {
    let s = makeSession('paomazai')
    // 阿東 (0) self-draws: +$30, others -$10 each
    s = applyWin(s, { mode: 'self_draw', winners: [{ idx: 0, faan: 0 }], loserIdx: null, baoIdx: null, horsesHit: 0 })
    // 阿南 (1, currently -$10) leaves; 新仔 takes over seat 1 at $0
    s = substitutePlayer(s, 1, '新仔')
    const active = computeTotalsAndStats(s)
    expect(active[1].name).toBe('新仔')
    expect(active[1].net).toBe(0)

    // Settlement should include 阿南 (-$10), 阿西 (-$10), 阿北 (-$10) paying 阿東 (+$30)
    const settle = computeSettlement(s)
    const totalPaid = settle.transfers.reduce((acc, t) => acc + t.amount, 0)
    expect(totalPaid).toBe(30)
    expect(settle.transfers.some((t) => t.fromName === '阿南' && t.fromRetired && t.toName === '阿東' && t.amount === 10)).toBe(true)
  })
})
