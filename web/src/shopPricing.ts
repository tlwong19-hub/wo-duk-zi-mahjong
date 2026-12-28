import { GACHA_SINGLE_COST, GACHA_TEN_COST, GACHA_SSR_PITY_MAX } from './shop'
import type { ShopItem } from './shop'
import { ONLINE_SERVER_URL } from './online'

export interface ShopEconomyConfig {
  gachaSingleCost: number
  gachaTenCost: number
  gachaOnlyDupRefund: number
  gachaSsrPityMax: number
  checkinReward: number
  dailyActiveTarget: number
  dailyActiveBonus: number
}

export interface ShopPricingConfig {
  economy: ShopEconomyConfig
  itemPrices: Record<string, number>
  updatedAtMs: number
  updatedBy?: string
}

export const DEFAULT_SHOP_ECONOMY: ShopEconomyConfig = {
  gachaSingleCost: GACHA_SINGLE_COST,
  gachaTenCost: GACHA_TEN_COST,
  gachaOnlyDupRefund: 2400,
  gachaSsrPityMax: GACHA_SSR_PITY_MAX,
  checkinReward: 1200,
  dailyActiveTarget: 3,
  dailyActiveBonus: 300,
}

const KEY_SHOP_PRICING_CACHE = 'ngodukzi_shop_pricing_v1'
export const SHOP_PRICING_EVENT = 'ngodukzi:shop-pricing'

export function getDefaultShopPricing(): ShopPricingConfig {
  return {
    economy: { ...DEFAULT_SHOP_ECONOMY },
    itemPrices: {},
    updatedAtMs: 0,
  }
}

export function normalizeShopPricing(raw: unknown): ShopPricingConfig {
  const def = getDefaultShopPricing()
  if (!raw || typeof raw !== 'object') return def
  const r = raw as Partial<ShopPricingConfig>
  const econ = (r.economy && typeof r.economy === 'object' ? r.economy : {}) as Partial<ShopEconomyConfig>
  const numOr = (v: unknown, fallback: number, min: number) => {
    const n = Number(v)
    return Number.isFinite(n) && n >= min ? Math.round(n) : fallback
  }
  const itemPrices: Record<string, number> = {}
  if (r.itemPrices && typeof r.itemPrices === 'object') {
    for (const [k, v] of Object.entries(r.itemPrices)) {
      const n = Number(v)
      if (typeof k === 'string' && Number.isFinite(n) && n > 0) {
        itemPrices[k] = Math.round(n)
      }
    }
  }
  return {
    economy: {
      gachaSingleCost: numOr(econ.gachaSingleCost, def.economy.gachaSingleCost, 100),
      gachaTenCost: numOr(econ.gachaTenCost, def.economy.gachaTenCost, 500),
      gachaOnlyDupRefund: numOr(econ.gachaOnlyDupRefund, def.economy.gachaOnlyDupRefund, 0),
      gachaSsrPityMax: numOr(econ.gachaSsrPityMax, def.economy.gachaSsrPityMax, 5),
      checkinReward: numOr(econ.checkinReward, def.economy.checkinReward, 0),
      dailyActiveTarget: numOr(econ.dailyActiveTarget, def.economy.dailyActiveTarget, 1),
      dailyActiveBonus: numOr(econ.dailyActiveBonus, def.economy.dailyActiveBonus, 0),
    },
    itemPrices,
    updatedAtMs: Number(r.updatedAtMs || 0),
    updatedBy: typeof r.updatedBy === 'string' ? r.updatedBy : undefined,
  }
}

export function loadCachedShopPricing(): ShopPricingConfig {
  try {
    const raw = localStorage.getItem(KEY_SHOP_PRICING_CACHE)
    if (!raw) return getDefaultShopPricing()
    return normalizeShopPricing(JSON.parse(raw))
  } catch {
    return getDefaultShopPricing()
  }
}

export function saveCachedShopPricing(pricing: ShopPricingConfig): void {
  try {
    const normalized = normalizeShopPricing(pricing)
    localStorage.setItem(KEY_SHOP_PRICING_CACHE, JSON.stringify(normalized))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SHOP_PRICING_EVENT, { detail: normalized }))
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchShopPricing(): Promise<ShopPricingConfig | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/shop/pricing`)
    if (!res.ok) return null
    const data = (await res.json()) as { ok?: boolean; pricing?: unknown }
    if (!data.ok || !data.pricing) return null
    const normalized = normalizeShopPricing(data.pricing)
    saveCachedShopPricing(normalized)
    return normalized
  } catch {
    return null
  }
}

export function isEditableShopPriceItem(item: ShopItem): boolean {
  return Boolean(item && !item.gachaOnly && !item.bundleRootId && item.price > 0)
}

export function getEffectiveItemPrice(item: ShopItem, pricing?: ShopPricingConfig | null): number {
  if (!isEditableShopPriceItem(item)) return item.price
  const custom = pricing?.itemPrices?.[item.id]
  return typeof custom === 'number' && custom > 0 ? Math.round(custom) : item.price
}
