import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { QUEST_CATALOG, QUEST_TIERS, QUEST_TOTAL_POOL, countPaidCosmeticsLocal } from './quests'

const require = createRequire(import.meta.url)
const serverCatalog = require('../../online-server/questCatalog.js') as {
  QUEST_TOTAL_POOL: number
  QUEST_TIERS: { id: number; key: string; label: string; shortLabel: string; pool: number }[]
  QUEST_CATALOG: { id: string; tier: number; title: string; desc: string; metric: string; target: number; reward: number }[]
  countPaidCosmetics: (ownedCosmetics: string[]) => number
  resolveClaimableQuests: (
    userDoc: Record<string, unknown>,
    opts?: { questId?: string; claimAll?: boolean },
  ) => { toClaim: { id: string; reward: number }[]; nextClaimed: string[]; totalReward: number }
}

describe('quest catalog parity & rules', () => {
  it('matches online-server/questCatalog.js 100% and sums to exactly 30,000', () => {
    expect(QUEST_TOTAL_POOL).toBe(30000)
    expect(serverCatalog.QUEST_TOTAL_POOL).toBe(30000)
    expect(QUEST_CATALOG).toHaveLength(30)
    expect(serverCatalog.QUEST_CATALOG).toHaveLength(30)

    const frontendSum = QUEST_CATALOG.reduce((s, q) => s + q.reward, 0)
    const serverSum = serverCatalog.QUEST_CATALOG.reduce((s, q) => s + q.reward, 0)
    expect(frontendSum).toBe(30000)
    expect(serverSum).toBe(30000)

    for (let i = 0; i < QUEST_CATALOG.length; i++) {
      expect(QUEST_CATALOG[i]).toEqual(serverCatalog.QUEST_CATALOG[i])
    }

    for (const tier of QUEST_TIERS) {
      const tierSum = QUEST_CATALOG.filter((q) => q.tier === tier.id).reduce((s, q) => s + q.reward, 0)
      expect(tierSum).toBe(tier.pool)
    }
    expect(QUEST_TIERS).toEqual(serverCatalog.QUEST_TIERS)
  })

  it('counts theme_crystal_xmas bundle as 1 paid cosmetic and ignores DEFAULT_OWNED', () => {
    const owned = [
      'fx_default',
      'tile_default',
      'slam_default',
      'sq_default',
      'boss_default',
      'theme_emerald',
      'theme_crystal_xmas',
      'tile_crystal_xmas',
      'slam_crystal_xmas',
      'fx_crystal_xmas',
    ]
    expect(countPaidCosmeticsLocal(owned)).toBe(1)
    expect(serverCatalog.countPaidCosmetics(owned)).toBe(1)

    const withAnother = [...owned, 'slam_duck']
    expect(countPaidCosmeticsLocal(withAnother)).toBe(2)
    expect(serverCatalog.countPaidCosmetics(withAnother)).toBe(2)
  })

  it('is idempotent on single claim and includes q30_master_all in claimAll batch', () => {
    const fullUser = {
      lastCheckinMs: Date.now(),
      handsPlayed: 300,
      wins: 100,
      ownedCosmetics: [
        'theme_crystal_xmas',
        'slam_duck',
        'slam_fire',
        'slam_thor',
        'fx_dragon_ascend',
      ],
      questStats: {
        totalHands: 300,
        wins: 100,
        selfDraws: 50,
        highestFaan: 10,
        winStreak: 5,
        bestWinStreak: 5,
        onlineHands: 300,
        onlineWins: 100,
      },
      claimedQuests: [] as string[],
    }

    // Single claim idempotency
    const first = serverCatalog.resolveClaimableQuests(fullUser, { questId: 'q01_first_hand' })
    expect(first.toClaim.map((q) => q.id)).toEqual(['q01_first_hand'])
    expect(first.totalReward).toBe(300)

    const second = serverCatalog.resolveClaimableQuests(
      { ...fullUser, claimedQuests: first.nextClaimed },
      { questId: 'q01_first_hand' },
    )
    expect(second.toClaim).toHaveLength(0)
    expect(second.totalReward).toBe(0)

    // claimAll should claim remaining 28 + q30_master_all in the same batch!
    const all = serverCatalog.resolveClaimableQuests(
      { ...fullUser, claimedQuests: first.nextClaimed },
      { claimAll: true },
    )
    expect(all.nextClaimed).toHaveLength(30)
    expect(all.toClaim.some((q) => q.id === 'q30_master_all')).toBe(true)
    expect(first.totalReward + all.totalReward).toBe(30000)

    // Calling claimAll again returns nothing
    const again = serverCatalog.resolveClaimableQuests(
      { ...fullUser, claimedQuests: all.nextClaimed },
      { claimAll: true },
    )
    expect(again.toClaim).toHaveLength(0)
    expect(again.totalReward).toBe(0)
  })
})
