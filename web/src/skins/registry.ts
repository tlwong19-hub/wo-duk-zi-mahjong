export type VfxQuality = 'high' | 'balanced'
export type CrystalWinTier = 1 | 2 | 3

export interface FlagshipBundleConfig {
  id: 'crystal_xmas'
  name: string
  subtitle: string
  rarity: 'ssr'
  permanent: true
  price: number
  /** All shop item IDs unlocked together when purchasing this flagship suite. */
  bundleItemIds: readonly [string, string, string, string]
  palette: {
    feltOuter: string
    feltCenter: string
    crystalPrimary: string
    crystalRefraction: string
    champagneGold: string
    champagneHighlight: string
    tileFace: string
    enamelRed: string
    enamelGreen: string
    enamelBlue: string
  }
}

export const CRYSTAL_XMAS_SKIN: FlagshipBundleConfig = {
  id: 'crystal_xmas',
  name: '冰晶聖誕 · 奢華雪殿',
  subtitle: 'Swarovski 切面水晶 × 午夜天鵝絨旗艦全套',
  rarity: 'ssr',
  permanent: true,
  price: 18000,
  bundleItemIds: [
    'theme_crystal_xmas',
    'tile_crystal_xmas',
    'slam_crystal_xmas',
    'fx_crystal_xmas',
  ],
  palette: {
    feltOuter: '#0B162C',
    feltCenter: '#162C52',
    crystalPrimary: '#EEF7FF',
    crystalRefraction: '#AEE0FF',
    champagneGold: '#E6C67C',
    champagneHighlight: '#FFF1C4',
    tileFace: '#F5F8FC',
    enamelRed: '#9E2435',
    enamelGreen: '#1B6B52',
    enamelBlue: '#1C4B82',
  },
}

export const FLAGSHIP_SKINS: Record<FlagshipBundleConfig['id'], FlagshipBundleConfig> = {
  crystal_xmas: CRYSTAL_XMAS_SKIN,
}

export function getFlagshipBundleForItem(itemId: string): FlagshipBundleConfig | null {
  if ((CRYSTAL_XMAS_SKIN.bundleItemIds as readonly string[]).includes(itemId)) {
    return CRYSTAL_XMAS_SKIN
  }
  return null
}

/** Detect OS-level prefers-reduced-motion preference safely. */
export function getSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * Resolve 3-tier Winning Hand VFX intensity from variant, faan, limit flag, and pattern names:
 * - Tier 1: Small Hand (0–2 fan)
 * - Tier 2: Big Hand (3–7 fan)
 * - Tier 3: Limit Hand (8+ fan, limit, or yakuman/grand patterns)
 */
export function resolveCrystalWinTier(
  variant: string | undefined,
  faan: number,
  isLimit: boolean,
  patternNames: string[] = [],
): CrystalWinTier {
  if (isLimit) return 3
  const limitKeywords = [
    '清一色',
    '大三元',
    '小三元',
    '大四喜',
    '小四喜',
    '十三么',
    '九蓮',
    '字一色',
    '大花糊',
    '天糊',
    '地糊',
    '役満',
    '跳満',
    '倍満',
    '滿貫',
    '爆棚',
    '例牌',
  ]
  if (patternNames.some((n) => limitKeywords.some((kw) => n.includes(kw)))) return 3
  if (variant === 'riichi') {
    if (faan >= 6) return 3
    if (faan >= 3) return 2
    return 1
  }
  if (variant === 'taiwan') {
    if (faan >= 8) return 3
    if (faan >= 3) return 2
    return 1
  }
  if (faan >= 8) return 3
  if (faan >= 3) return 2
  return 1
}
