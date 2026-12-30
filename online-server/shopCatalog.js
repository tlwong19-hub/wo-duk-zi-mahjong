'use strict'

const crypto = require('crypto')

const GACHA_SINGLE_COST = 1200
const GACHA_TEN_COST = 10800
const GACHA_SSR_PITY_MAX = 50

const DEFAULT_SHOP_ECONOMY = {
  gachaSingleCost: GACHA_SINGLE_COST,
  gachaTenCost: GACHA_TEN_COST,
  gachaOnlyDupRefund: 2400,
  gachaSsrPityMax: GACHA_SSR_PITY_MAX,
  checkinReward: 1200,
  dailyActiveTarget: 3,
  dailyActiveBonus: 300,
}

function isEditablePriceItem(item) {
  return Boolean(item && !item.gachaOnly && !item.bundleRootId && item.price > 0)
}

const DEFAULT_OWNED = [
  'fx_default',
  'tile_default',
  'slam_default',
  'sq_default',
  'boss_default',
  'theme_emerald',
]

const FREE_TABLE_THEMES = new Set([
  'emerald',
  'void',
  'fire',
  'water',
  'thunder',
  'ingot',
  'coin',
  'ocean',
  'wood',
  'neon',
])

const CRYSTAL_XMAS_BUNDLE_IDS = [
  'theme_crystal_xmas',
  'tile_crystal_xmas',
  'slam_crystal_xmas',
  'fx_crystal_xmas',
]

/**
 * Canonical server-authoritative cosmetic catalog (must stay in sync with web/src/shop.ts).
 * All Online shop purchases, gacha pulls, and equip ownership checks validate against this list.
 */
const SHOP_CATALOG = [
  // 1. Win FX
  { id: 'fx_default', category: 'win_fx', price: 0, rarity: 'common', value: 'default' },
  { id: 'fx_dragon_ascend', category: 'win_fx', price: 1200, rarity: 'common', value: 'dragon_ascend' },
  { id: 'fx_golden_rain', category: 'win_fx', price: 1500, rarity: 'common', value: 'golden_rain' },
  { id: 'fx_nuke_table', category: 'win_fx', price: 2200, rarity: 'epic', value: 'nuke_table' },
  { id: 'fx_shadow_monarch', category: 'win_fx', price: 2500, rarity: 'epic', value: 'shadow_monarch' },
  { id: 'fx_bubble_pop', category: 'win_fx', price: 1600, rarity: 'common', value: 'bubble_pop' },
  { id: 'fx_sakura_magic', category: 'win_fx', price: 3200, rarity: 'epic', value: 'sakura_magic' },
  { id: 'fx_cosmic_burst', category: 'win_fx', price: 0, rarity: 'ssr', value: 'cosmic_burst', gachaOnly: true },
  { id: 'fx_neon_hk', category: 'win_fx', price: 5800, rarity: 'ssr', value: 'neon_hk' },
  { id: 'fx_cyber_overload', category: 'win_fx', price: 6800, rarity: 'ssr', value: 'cyber_overload' },
  { id: 'fx_ink_taiji', category: 'win_fx', price: 7800, rarity: 'ssr', value: 'ink_taiji' },
  { id: 'fx_casino_jackpot', category: 'win_fx', price: 7800, rarity: 'ssr', value: 'casino_jackpot' },
  { id: 'fx_lucky_cat', category: 'win_fx', price: 8800, rarity: 'ssr', value: 'lucky_cat' },
  { id: 'fx_crystal_xmas', category: 'win_fx', price: 0, rarity: 'ssr', value: 'crystal_xmas', bundleRootId: 'theme_crystal_xmas' },

  // 2. Voice Packs
  { id: 'vp_hk_classic', category: 'voice_pack', price: 1200, rarity: 'common', value: 'vp_hk_classic' },
  { id: 'vp_rich', category: 'voice_pack', price: 1500, rarity: 'common', value: 'vp_rich' },
  { id: 'vp_sweet_princess', category: 'voice_pack', price: 1500, rarity: 'common', value: 'vp_sweet_princess' },
  { id: 'vp_shadow', category: 'voice_pack', price: 2200, rarity: 'epic', value: 'vp_shadow' },
  { id: 'vp_hk_parlor', category: 'voice_pack', price: 3000, rarity: 'epic', value: 'voice_hk_parlor' },
  { id: 'vp_cha_chaan', category: 'voice_pack', price: 2600, rarity: 'epic', value: 'voice_cha_chaan' },
  { id: 'vp_crystal_xmas', category: 'voice_pack', price: 1500, rarity: 'epic', value: 'vp_crystal_xmas' },

  // 3. Slam FX
  { id: 'slam_default', category: 'slam_fx', price: 0, rarity: 'common', value: 'default' },
  { id: 'slam_duck', category: 'slam_fx', price: 900, rarity: 'common', value: 'duck' },
  { id: 'slam_bubble_heart', category: 'slam_fx', price: 1400, rarity: 'common', value: 'bubble_heart' },
  { id: 'slam_fire', category: 'slam_fx', price: 2400, rarity: 'epic', value: 'fire' },
  { id: 'slam_thor', category: 'slam_fx', price: 3800, rarity: 'mythic', value: 'thor' },
  { id: 'slam_parlor_bell', category: 'slam_fx', price: 3200, rarity: 'epic', value: 'parlor_bell' },
  { id: 'slam_emp_pulse', category: 'slam_fx', price: 3500, rarity: 'epic', value: 'emp_pulse' },
  { id: 'slam_buddha_palm', category: 'slam_fx', price: 5200, rarity: 'ssr', value: 'buddha_palm' },
  { id: 'slam_gold_bars', category: 'slam_fx', price: 2600, rarity: 'epic', value: 'gold_bars' },
  { id: 'slam_cha_chaan_teng', category: 'slam_fx', price: 2800, rarity: 'epic', value: 'cha_chaan_teng' },
  { id: 'slam_crystal_xmas', category: 'slam_fx', price: 0, rarity: 'ssr', value: 'crystal_xmas', bundleRootId: 'theme_crystal_xmas' },
  { id: 'slam_santa_sleigh', category: 'slam_fx', price: 4200, rarity: 'ssr', value: 'santa_sleigh' },

  // 4. Squeeze FX
  { id: 'sq_default', category: 'squeeze_fx', price: 0, rarity: 'common', value: 'default' },
  { id: 'sq_flame', category: 'squeeze_fx', price: 1400, rarity: 'common', value: 'flame' },
  { id: 'sq_blackhole', category: 'squeeze_fx', price: 2800, rarity: 'epic', value: 'blackhole' },
  { id: 'sq_dragon', category: 'squeeze_fx', price: 4200, rarity: 'mythic', value: 'dragon' },
  { id: 'sq_sword_qi', category: 'squeeze_fx', price: 3600, rarity: 'epic', value: 'sword_qi' },

  // 5. Boss AI
  { id: 'boss_default', category: 'boss_ai', price: 0, rarity: 'common', value: 'default' },
  { id: 'boss_landlady', category: 'boss_ai', price: 1800, rarity: 'common', value: 'landlady' },
  { id: 'boss_assassin', category: 'boss_ai', price: 3200, rarity: 'epic', value: 'assassin' },
  { id: 'boss_god', category: 'boss_ai', price: 4800, rarity: 'mythic', value: 'god' },

  // 6. Table Themes
  { id: 'theme_emerald', category: 'theme', price: 0, rarity: 'common', value: 'emerald' },
  { id: 'theme_cyber_hk', category: 'theme', price: 1000, rarity: 'common', value: 'cyber_hk' },
  { id: 'theme_starry_galaxy', category: 'theme', price: 1400, rarity: 'common', value: 'starry_galaxy' },
  { id: 'theme_imperial_gold', category: 'theme', price: 2000, rarity: 'epic', value: 'imperial_gold' },
  { id: 'theme_royal_violet', category: 'theme', price: 2400, rarity: 'epic', value: 'royal_violet' },
  { id: 'theme_neon_rain_hk', category: 'theme', price: 2800, rarity: 'epic', value: 'neon_rain_hk' },
  { id: 'theme_cyber_matrix', category: 'theme', price: 3200, rarity: 'epic', value: 'cyber_matrix' },
  { id: 'theme_macau_vip', category: 'theme', price: 3500, rarity: 'epic', value: 'macau_vip' },
  { id: 'theme_crystal_xmas', category: 'theme', price: 12800, rarity: 'ssr', value: 'crystal_xmas' },

  // 7. Tile Face Skins
  { id: 'tile_default', category: 'tile_skin', price: 0, rarity: 'common', value: 'default' },
  { id: 'tile_sakura_pearl', category: 'tile_skin', price: 1100, rarity: 'common', value: 'sakura_pearl' },
  { id: 'tile_imperial_jade', category: 'tile_skin', price: 1400, rarity: 'common', value: 'imperial_jade' },
  { id: 'tile_obsidian_gold', category: 'tile_skin', price: 2600, rarity: 'epic', value: 'obsidian_gold' },
  { id: 'tile_crystal_xmas', category: 'tile_skin', price: 0, rarity: 'ssr', value: 'crystal_xmas', bundleRootId: 'theme_crystal_xmas' },
]

const CATALOG_BY_ID = new Map(SHOP_CATALOG.map((item) => [item.id, item]))

const SSR_POOL = SHOP_CATALOG.filter(
  (i) => (i.rarity === 'ssr' || i.rarity === 'mythic') && !i.bundleRootId && i.id !== 'theme_crystal_xmas',
)
const EPIC_POOL = SHOP_CATALOG.filter((i) => i.rarity === 'epic')
const COMMON_POOL = SHOP_CATALOG.filter((i) => i.rarity === 'common' && i.price > 0)

function normalizeOwnedCosmetics(arr) {
  const set = new Set(DEFAULT_OWNED)
  if (Array.isArray(arr)) {
    for (const id of arr) {
      if (typeof id === 'string' && CATALOG_BY_ID.has(id)) {
        set.add(id)
      }
    }
  }
  if (set.has('theme_crystal_xmas')) {
    for (const bid of CRYSTAL_XMAS_BUNDLE_IDS) set.add(bid)
  }
  return Array.from(set)
}

function isOwnedValue(category, val, ownedSet) {
  if (typeof val !== 'string' || !val) return false
  if (category === 'theme' && FREE_TABLE_THEMES.has(val)) return true
  if (val === 'default' && category !== 'theme') return true
  for (const item of SHOP_CATALOG) {
    if (item.category !== category || item.value !== val) continue
    if (!item.gachaOnly && !item.bundleRootId && item.price === 0) return true
    if (ownedSet.has(item.id)) return true
    if (item.bundleRootId && ownedSet.has(item.bundleRootId)) return true
  }
  return false
}

function sanitizeOwnedEquipped(raw, fallbackObj, ownedList) {
  const ownedSet = new Set(normalizeOwnedCosmetics(ownedList))
  const fb = fallbackObj && typeof fallbackObj === 'object' ? fallbackObj : {}
  const pick = (category, candidate, fallbackVal, hardDefault) => {
    const c = typeof candidate === 'string' ? candidate.trim() : ''
    if (isOwnedValue(category, c, ownedSet)) return c
    const f = typeof fallbackVal === 'string' ? fallbackVal.trim() : ''
    if (isOwnedValue(category, f, ownedSet)) return f
    return hardDefault
  }
  return {
    winFx: pick('win_fx', raw?.winFx, fb.winFx, 'default'),
    slamFx: pick('slam_fx', raw?.slamFx, fb.slamFx, 'default'),
    squeezeFx: pick('squeeze_fx', raw?.squeezeFx, fb.squeezeFx, 'default'),
    tileSkin: pick('tile_skin', raw?.tileSkin, fb.tileSkin, 'default'),
    tableTheme: pick('theme', raw?.tableTheme, fb.tableTheme, 'void'),
  }
}

function getShopDupRefund(item, overrides = null) {
  if (item.gachaOnly) {
    const customRefund = overrides && typeof overrides.gachaOnlyDupRefund === 'number' ? overrides.gachaOnlyDupRefund : null
    return customRefund !== null ? Math.max(0, Math.round(customRefund)) : 2400
  }
  const effectivePrice =
    overrides && overrides.itemPrices && typeof overrides.itemPrices[item.id] === 'number'
      ? overrides.itemPrices[item.id]
      : item.price
  const rawRefund = Math.max(400, Math.round(effectivePrice * 0.5))
  if (overrides && typeof overrides.pullUnitCost === 'number' && Number.isFinite(overrides.pullUnitCost)) {
    return Math.min(rawRefund, Math.max(0, Math.floor(overrides.pullUnitCost * 0.85)))
  }
  return rawRefund
}

function cryptoPickOne(arr) {
  return arr[crypto.randomInt(0, arr.length)]
}

/**
 * Cryptographically fair server-side Gacha roller (12% SSR/Mythic, 38% Epic, 50% Common;
 * 10-pull guarantees >= 1 Epic+; cross-pull hard pity guarantees SSR/Mythic; 50% dup refund).
 */
function rollServerGacha(currentOwned, count, currentSsrPity = 0, overrides = null) {
  const pityMax =
    overrides && typeof overrides.gachaSsrPityMax === 'number' && overrides.gachaSsrPityMax >= 5
      ? Math.floor(overrides.gachaSsrPityMax)
      : GACHA_SSR_PITY_MAX
  const ownedSet = new Set(normalizeOwnedCosmetics(currentOwned))
  const outcomes = []
  let totalRefund = 0
  let hitEpicPlus = false
  let ssrPity = Math.max(0, Math.min(pityMax - 1, Math.floor(Number(currentSsrPity) || 0)))

  for (let k = 0; k < count; k++) {
    let item
    ssrPity += 1
    const isSsrHardPity = ssrPity >= pityMax
    const isPitySlot = count === 10 && k === 9 && !hitEpicPlus
    const r = crypto.randomInt(0, 10000) // 0..9999
    if (isSsrHardPity || r < 1200) {
      item = cryptoPickOne(SSR_POOL)
      ssrPity = 0
      hitEpicPlus = true
    } else if (isPitySlot || r < 5000) {
      item = cryptoPickOne(EPIC_POOL)
      hitEpicPlus = true
    } else {
      item = cryptoPickOne(COMMON_POOL)
    }

    const isDuplicate = ownedSet.has(item.id)
    const refund = isDuplicate ? getShopDupRefund(item, overrides) : 0
    if (isDuplicate) {
      totalRefund += refund
    } else {
      ownedSet.add(item.id)
    }
    outcomes.push({
      itemId: item.id,
      isDuplicate,
      refund,
      isSsrOrMythic: item.rarity === 'ssr' || item.rarity === 'mythic',
    })
  }

  if (overrides && typeof overrides.pullUnitCost === 'number' && Number.isFinite(overrides.pullUnitCost)) {
    const maxBatchRefund = Math.max(0, Math.floor(overrides.pullUnitCost * count * 0.95))
    totalRefund = Math.min(totalRefund, maxBatchRefund)
  }

  return {
    nextOwned: Array.from(ownedSet),
    outcomes,
    totalRefund,
    nextSsrPity: ssrPity,
  }
}

module.exports = {
  GACHA_SINGLE_COST,
  GACHA_TEN_COST,
  GACHA_SSR_PITY_MAX,
  DEFAULT_SHOP_ECONOMY,
  isEditablePriceItem,
  DEFAULT_OWNED,
  FREE_TABLE_THEMES,
  CRYSTAL_XMAS_BUNDLE_IDS,
  SHOP_CATALOG,
  CATALOG_BY_ID,
  normalizeOwnedCosmetics,
  isOwnedValue,
  sanitizeOwnedEquipped,
  getShopDupRefund,
  rollServerGacha,
}
