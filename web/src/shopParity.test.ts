import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { DAILY_CHECKIN_REWARD } from './prefs'
import {
  GACHA_SINGLE_COST,
  GACHA_SSR_PITY_MAX,
  GACHA_TEN_COST,
  SHOP_ITEMS,
  getShopDupRefund,
} from './shop'

const require = createRequire(import.meta.url)
const serverCatalog = require('../../online-server/shopCatalog.js') as {
  GACHA_SINGLE_COST: number
  GACHA_TEN_COST: number
  GACHA_SSR_PITY_MAX: number
  SHOP_CATALOG: { id: string; category: string; price: number; rarity: string; gachaOnly?: boolean }[]
  getShopDupRefund: (item: { price: number; gachaOnly?: boolean }) => number
  rollServerGacha: (
    owned: string[],
    count: number,
    currentSsrPity?: number,
    overrides?: { gachaOnlyDupRefund?: number; pullUnitCost?: number } | null,
  ) => {
    nextOwned: string[]
    outcomes: { itemId: string; isSsrOrMythic: boolean; refund: number }[]
    totalRefund: number
    nextSsrPity: number
  }
}

describe('economy & shop catalog parity', () => {
  it('keeps frontend SHOP_ITEMS and server SHOP_CATALOG 100% synced', () => {
    expect(SHOP_ITEMS.length).toBe(serverCatalog.SHOP_CATALOG.length)
    const serverMap = new Map(serverCatalog.SHOP_CATALOG.map((i) => [i.id, i]))
    for (const item of SHOP_ITEMS) {
      const sItem = serverMap.get(item.id)
      expect(sItem, `missing ${item.id} on server`).toBeDefined()
      expect(item.price, `price mismatch for ${item.id}`).toBe(sItem!.price)
      expect(item.rarity, `rarity mismatch for ${item.id}`).toBe(sItem!.rarity)
      expect(item.category, `category mismatch for ${item.id}`).toBe(sItem!.category)
    }
  })

  it('matches rebalanced economy constants', () => {
    expect(DAILY_CHECKIN_REWARD).toBe(1200)
    expect(GACHA_SINGLE_COST).toBe(1200)
    expect(GACHA_TEN_COST).toBe(10800)
    expect(GACHA_SSR_PITY_MAX).toBe(50)
    expect(serverCatalog.GACHA_SINGLE_COST).toBe(1200)
    expect(serverCatalog.GACHA_TEN_COST).toBe(10800)
    expect(serverCatalog.GACHA_SSR_PITY_MAX).toBe(50)

    const xmas = SHOP_ITEMS.find((i) => i.id === 'theme_crystal_xmas')!
    expect(xmas.price).toBe(12800)
    const cosmic = SHOP_ITEMS.find((i) => i.id === 'fx_cosmic_burst')!
    expect(getShopDupRefund(cosmic)).toBe(2400)
    expect(serverCatalog.getShopDupRefund(cosmic)).toBe(2400)
    const santaSlam = SHOP_ITEMS.find((i) => i.id === 'slam_santa_sleigh')
    expect(santaSlam).toBeDefined()
    expect(santaSlam!.price).toBe(4200)
    expect(santaSlam!.rarity).toBe('ssr')
    const serverSantaSlam = serverCatalog.SHOP_CATALOG.find((i) => i.id === 'slam_santa_sleigh')
    expect(serverSantaSlam).toBeDefined()
    expect(serverSantaSlam!.price).toBe(4200)
    expect(serverSantaSlam!.rarity).toBe('ssr')
  })

  it('guarantees SSR/Mythic on pull #50 and resets pity counter', () => {
    const res = serverCatalog.rollServerGacha([], 1, 49)
    expect(res.outcomes.length).toBe(1)
    expect(res.outcomes[0].isSsrOrMythic).toBe(true)
    expect(res.nextSsrPity).toBe(0)
  })

  it('caps gacha duplicate refunds below cost to prevent positive-EV crystal minting', () => {
    const allIds = serverCatalog.SHOP_CATALOG.map((i) => i.id)
    const discountedCost = 1000
    const res = serverCatalog.rollServerGacha(allIds, 10, 0, {
      gachaOnlyDupRefund: 2400,
      pullUnitCost: discountedCost / 10,
    })
    expect(res.totalRefund).toBeLessThanOrEqual(Math.floor(discountedCost * 0.95))
    expect(res.totalRefund).toBeLessThan(discountedCost)
  })
})
