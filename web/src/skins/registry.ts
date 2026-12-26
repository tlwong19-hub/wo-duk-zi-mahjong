export type RenderTrackMode = 'auto' | 'x' | 'y'
export type ActiveRenderTrack = 'x' | 'y'
export type WinFxTier = 'normal' | 'grand'

export interface FlagshipSkinConfig {
  id: 'starlight_walnut'
  name: string
  rarity: 'ssr'
  permanent: true
  price: number
  palette: {
    tileFace: string
    champagneGold: string
    feltBase: string
    frameObsidian: string
    auroraCyan: string
    velvetWine: string
  }
  uiGlow: {
    accent: string
    border: string
    toastBg: string
  }
  assets: {
    feltBg25d: string
    tileBackTex: string
    turntableBrass: string
    iceCrackTex: string
    sleighSilhouette: string
    envMatcap: string
  }
  turntable: {
    idleRpm: number
    winBurstRpm: number
  }
  sfx: {
    slamThudId: string
    slamChimeId: string
    winNormalId: string
    winGrandId: string
  }
  fxTiers: {
    normal: { hitStopMs: number; shakeAmp: number; crystalCount: number }
    grand: { hitStopMs: number; shakeAmp: number; auroraRift: true; sleighFlyover: true }
  }
}

export const FLAGSHIP_SKINS: Record<FlagshipSkinConfig['id'], FlagshipSkinConfig> = {
  starlight_walnut: {
    id: 'starlight_walnut',
    name: '星夜工坊 · 冰晶胡桃',
    rarity: 'ssr',
    permanent: true,
    price: 18800,
    palette: {
      tileFace: '#F6F2EA',
      champagneGold: '#D6B46C',
      feltBase: '#0F1F38',
      frameObsidian: '#141820',
      auroraCyan: '#7CE7FF',
      velvetWine: '#6E1624',
    },
    uiGlow: {
      accent: '#7CE7FF',
      border: '#D6B46C',
      toastBg: 'linear-gradient(135deg, rgba(15,31,56,0.96), rgba(110,22,36,0.92))',
    },
    assets: {
      feltBg25d: './skins/starlight_walnut/felt_ortho_bg.webp',
      tileBackTex: './skins/starlight_walnut/tile_back_sapphire.webp',
      turntableBrass: './skins/starlight_walnut/turntable_brass.webp',
      iceCrackTex: './skins/starlight_walnut/fx_ice_crack.webp',
      sleighSilhouette: './skins/starlight_walnut/fx_sleigh_silhouette.webp',
      envMatcap: './skins/starlight_walnut/env_starlight_matcap.webp',
    },
    turntable: {
      idleRpm: 2.2,
      winBurstRpm: 28,
    },
    sfx: {
      slamThudId: 'starlight_slam_thud',
      slamChimeId: 'starlight_slam_chime',
      winNormalId: 'starlight_win_normal',
      winGrandId: 'starlight_win_grand',
    },
    fxTiers: {
      normal: { hitStopMs: 80, shakeAmp: 6, crystalCount: 28 },
      grand: { hitStopMs: 140, shakeAmp: 14, auroraRift: true, sleighFlyover: true },
    },
  },
}

export function getFlagshipSkin(id: string | undefined | null): FlagshipSkinConfig | null {
  if (!id) return null
  return (FLAGSHIP_SKINS as Record<string, FlagshipSkinConfig>)[id] ?? null
}

/** Detect whether the current device can smoothly run Route Y (real-time 3D WebGL2). */
export function canRun3DFlagship(disableTableAnim = false): boolean {
  if (disableTableAnim) return false
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4
  if (cores < 4) return false
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    return Boolean(gl)
  } catch {
    return false
  }
}

export function resolveRenderTrack(
  mode: RenderTrackMode,
  disableTableAnim = false,
  forcedFallbackToX = false,
): ActiveRenderTrack {
  if (forcedFallbackToX || disableTableAnim) return 'x'
  if (mode === 'x') return 'x'
  if (mode === 'y') return 'y'
  return canRun3DFlagship(disableTableAnim) ? 'y' : 'x'
}

export function isGrandWinTier(
  variant: string | undefined,
  faan: number,
  isLimit: boolean,
  patternNames: string[] = [],
): WinFxTier {
  if (isLimit) return 'grand'
  const grandKeywords = ['清一色', '大三元', '小三元', '大四喜', '小四喜', '十三么', '九蓮', '字一色', '大花糊', '天糊', '地糊', '役満', '跳満', '倍満']
  if (patternNames.some((n) => grandKeywords.some((kw) => n.includes(kw)))) return 'grand'
  if (variant === 'taiwan' && faan >= 8) return 'grand'
  if (variant === 'riichi' && faan >= 6) return 'grand'
  if (faan >= 8) return 'grand'
  return 'normal'
}
