import type { GameVariant, Rules } from './api'
import { DEFAULT_RULES } from './api'

export type SeriesMode = 'single' | 'hands_4' | 'hands_8' | 'rounds_1' | 'rounds_4' | 'endless'

export interface SeriesOption {
  id: SeriesMode
  label: string
  /** Total hands in the series, or null for endless. */
  totalHands: number | null
  /** Rotate dealer/seat each hand & advance prevailing wind every 4 hands. */
  rotateWinds: boolean
}

export const SERIES_OPTIONS: SeriesOption[] = [
  { id: 'single', label: '單局', totalHands: 1, rotateWinds: false },
  { id: 'hands_4', label: '連打 4 局', totalHands: 4, rotateWinds: false },
  { id: 'hands_8', label: '連打 8 局', totalHands: 8, rotateWinds: false },
  { id: 'rounds_1', label: '1 圈（東圈 4 局）', totalHands: 4, rotateWinds: true },
  { id: 'rounds_4', label: '4 圈（1 雀 16 局）', totalHands: 16, rotateWinds: true },
  { id: 'endless', label: '無限連打', totalHands: null, rotateWinds: true },
]

export function getSeriesOption(id: SeriesMode): SeriesOption {
  return SERIES_OPTIONS.find((o) => o.id === id) ?? SERIES_OPTIONS[0]
}

export interface SavedGamePrefs {
  level: string
  seat: number | null
  rules: Rules
  series: SeriesMode
}

const KEY_PREFS = 'mahjong_newgame_prefs_v1'
const KEY_TAB = 'mahjong_app_tab_v1'
const KEY_LIVE_VARIANT = 'mahjong_live_variant_v1'

export function loadGamePrefs(): SavedGamePrefs {
  try {
    const raw = localStorage.getItem(KEY_PREFS)
    if (!raw) return { level: 'hard', seat: null, rules: { ...DEFAULT_RULES }, series: 'hands_4' }
    const parsed = JSON.parse(raw) as Partial<SavedGamePrefs>
    const validSeries = SERIES_OPTIONS.some((o) => o.id === parsed.series)
      ? (parsed.series as SeriesMode)
      : 'hands_4'
    return {
      level: typeof parsed.level === 'string' ? parsed.level : 'hard',
      seat: parsed.seat === null || (typeof parsed.seat === 'number' && parsed.seat >= 0 && parsed.seat <= 3) ? parsed.seat : null,
      rules: { ...DEFAULT_RULES, ...(parsed.rules ?? {}) },
      series: validSeries,
    }
  } catch {
    return { level: 'hard', seat: null, rules: { ...DEFAULT_RULES }, series: 'hands_4' }
  }
}

export function saveGamePrefs(prefs: SavedGamePrefs): void {
  try {
    localStorage.setItem(KEY_PREFS, JSON.stringify(prefs))
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function loadAppTab(): 'live' | 'play' | 'score' {
  try {
    const t = localStorage.getItem(KEY_TAB)
    return t === 'play' || t === 'live' || t === 'score' ? t : 'live'
  } catch {
    return 'live'
  }
}

export function saveAppTab(tab: 'live' | 'play' | 'score'): void {
  try {
    localStorage.setItem(KEY_TAB, tab)
  } catch {
    // ignore
  }
}

export function loadLiveVariant(): GameVariant {
  try {
    const v = localStorage.getItem(KEY_LIVE_VARIANT)
    return v === 'hk' || v === 'paomazai' || v === 'taiwan' ? v : 'hk'
  } catch {
    return 'hk'
  }
}

export function saveLiveVariant(v: GameVariant): void {
  try {
    localStorage.setItem(KEY_LIVE_VARIANT, v)
  } catch {
    // ignore
  }
}

export type TableTheme =
  | 'emerald'
  | 'ocean'
  | 'wood'
  | 'neon'
  | 'void'
  | 'fire'
  | 'water'
  | 'thunder'
  | 'ingot'
  | 'coin'
  | 'cyber_hk'
  | 'starry_galaxy'
  | 'imperial_gold'
  | 'royal_violet'
  | 'neon_rain_hk'
  | 'cyber_matrix'
  | 'macau_vip'
  | 'crystal_xmas'

export const TABLE_THEMES: { id: TableTheme; label: string; desc: string; swatch: string; shopItemId?: string }[] = [
  { id: 'emerald', label: '🟩 經典墨綠', desc: '傳統港式麻雀絨布綠＋翠綠牌背', swatch: '#1d5c43' },
  { id: 'void', label: '🕳️ 虛空暗影', desc: '深淵黑紫星雲枱面＋虛空裂縫紫光牌背', swatch: '#160c28' },
  { id: 'fire', label: '🔥 烈火焚天', desc: '熾熱熔岩暗紅枱面＋赤焰紅金牌背', swatch: '#7a1c12' },
  { id: 'water', label: '🌊 碧波滄海', desc: '深海碧青波紋枱面＋琉璃水藍牌背', swatch: '#0e4f66' },
  { id: 'thunder', label: '⚡ 紫電狂雷', desc: '雷雲深靛電光枱面＋電青雷紋牌背', swatch: '#1d1e54' },
  { id: 'ingot', label: '🧈 金元寶庫', desc: '富貴酒紅金紋枱面＋黃金元寶色牌背', swatch: '#6e1d26' },
  { id: 'coin', label: '🪙 古銅錢莊', desc: '古韻青銅墨金枱面＋古銅錢褐金牌背', swatch: '#4f4024' },
  { id: 'ocean', label: '💎 賭場深藍', desc: '皇家午夜藍絨布＋寶石藍牌背', swatch: '#163b63' },
  { id: 'wood', label: '🪵 日系木紋', desc: '溫潤檜木茶色枱面＋琥珀竹黃牌背', swatch: '#6d4c2f' },
  { id: 'neon', label: '👾 暗黑霓虹', desc: '黑曜石紫黑枱面＋霓虹紫青牌背', swatch: '#23143c' },
  { id: 'cyber_hk', label: '🌃 九龍賽博霓虹（商城）', desc: '香港雨夜紫粉霓虹招牌光暈枱面＋賽博電路牌背', swatch: '#3b0764', shopItemId: 'theme_cyber_hk' },
  { id: 'starry_galaxy', label: '🌌 銀河星海（商城）', desc: '深空星塵藍紫星雲枱面＋星辰琉璃牌背', swatch: '#172554', shopItemId: 'theme_starry_galaxy' },
  { id: 'imperial_gold', label: '🏯 紫禁皇朝金殿（商城）', desc: '皇室深紅絲絨＋鎏金祥雲枱面＋龍紋金背', swatch: '#7f1d1d', shopItemId: 'theme_imperial_gold' },
  { id: 'royal_violet', label: '💜 紫晶皇室玫瑰（商城）', desc: '高貴深紫絲絨＋飄浮紫水晶碎片＋紫金星塵微光', swatch: '#4c1d95', shopItemId: 'theme_royal_violet' },
  { id: 'neon_rain_hk', label: '🏮 九龍霓虹夜雨枱（商城）', desc: '旺角霓虹燈倒影＋動態雨絲水波紋枱面', swatch: '#1e1b4b', shopItemId: 'theme_neon_rain_hk' },
  { id: 'cyber_matrix', label: '🤖 賽博電路矩陣枱（商城）', desc: '深黑青紫高科脈衝電路網格＋數據流光束', swatch: '#082f49', shopItemId: 'theme_cyber_matrix' },
  { id: 'macau_vip', label: '🎰 澳門 VIP 翡翠金邊枱（商城）', desc: '豪門翡翠絨面＋流動金箔射燈＋賭神氣派', swatch: '#064e3b', shopItemId: 'theme_macau_vip' },
  { id: 'crystal_xmas', label: '❄️ 冰晶聖誕 · 奢華雪殿（SSR 旗艦）', desc: '午夜天鵝絨＋拉絲香檳金邊框＋切面藍寶石水晶牌背與 3 級雪花食糊', swatch: '#162C52', shopItemId: 'theme_crystal_xmas' },
]

const VALID_THEMES = new Set<TableTheme>(TABLE_THEMES.map((t) => t.id))

export type FontSizeScale = 'sm' | 'md' | 'lg'
export type AutoNextDelay = 0 | 5 | 10 | 15 | 30
export type BotSpeedMs = 600 | 1500 | 2000

export interface UiPrefs {
  /** Disable all AI advice (hides banner, tile highlight, danger badges, and StudyPanel; skips solver). */
  disableAllAdvice: boolean
  /** Disable only the recommended tile highlight & top recommendation banner. */
  disableHighlight: boolean
  /** Disable the Tenpai waiting tiles & remaining live tile count indicator. */
  disableWaits: boolean
  /** Show the detailed AI analysis table panel beside/below the table (off by default for clean focus). */
  showStudyPanel: boolean
  /** Show deal-in danger bars under hand tiles. */
  showDanger: boolean
  /** Table felt & tile-back visual theme. */
  tableTheme: TableTheme
  /** Global UI font size ('sm' 細字 / 'md' 中字 / 'lg' 大字長輩模式). */
  fontSize: FontSizeScale
  /** Auto-start next hand countdown in seconds (0 = off, or 5 / 10 / 15 / 30). */
  autoNextDelay: AutoNextDelay
  /** Disable animated Canvas table theme background (battery-saver / distraction-free mode). */
  disableTableAnim: boolean
  /** Independent BGM volume 0..100 (default 35). */
  bgmVolume: number
  /** Independent mahjong tile & FX sound volume 0..100 (default 85). */
  sfxVolume: number
  /** Independent Cantonese voice pack volume 0..100 (default 100). */
  voiceVolume: number
  /** Single-player AI thinking/discard delay in ms (default 1500ms = comfortable pacing). */
  botSpeedMs: BotSpeedMs
  /** Enable interactive Squeeze Draw (掹牌) animation on self-draw win (default true). */
  squeezeEnabled: boolean
  /** Player-customized pinned quick-chat phrases (4–6 favourites shown first in quick-chat bar). */
  pinnedQuickChats: string[]
  /** VFX particle & canvas quality preset ('high' 高畫質 / 'balanced' 平衡). */
  vfxQuality: 'high' | 'balanced'
  /** Comfort toggle to dial back camera shake & impact flash brightness (respects OS prefers-reduced-motion by default). */
  reducedMotion: boolean
}

const KEY_UI_PREFS = 'mahjong_ui_prefs_v1'
const VALID_AUTO_NEXT = new Set<number>([0, 5, 10, 15, 30])
const VALID_BOT_SPEED = new Set<number>([600, 1500, 2000])

const clampVol = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : fallback

function detectSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function loadUiPrefs(): UiPrefs {
  const sysReduced = detectSystemReducedMotion()
  const defaults: UiPrefs = {
    disableAllAdvice: false,
    disableHighlight: false,
    disableWaits: false,
    showStudyPanel: false,
    showDanger: false,
    tableTheme: 'emerald',
    fontSize: 'md',
    autoNextDelay: 0,
    disableTableAnim: false,
    bgmVolume: 35,
    sfxVolume: 85,
    voiceVolume: 100,
    botSpeedMs: 1500,
    squeezeEnabled: true,
    pinnedQuickChats: [],
    vfxQuality: 'high',
    reducedMotion: sysReduced,
  }
  try {
    const raw = localStorage.getItem(KEY_UI_PREFS)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<UiPrefs>
    const validTheme: TableTheme =
      typeof parsed.tableTheme === 'string' && VALID_THEMES.has(parsed.tableTheme as TableTheme)
        ? (parsed.tableTheme as TableTheme)
        : 'emerald'
    const validFont: FontSizeScale =
      parsed.fontSize === 'sm' || parsed.fontSize === 'md' || parsed.fontSize === 'lg'
        ? parsed.fontSize
        : 'md'
    const validAutoNext: AutoNextDelay =
      typeof parsed.autoNextDelay === 'number' && VALID_AUTO_NEXT.has(parsed.autoNextDelay)
        ? (parsed.autoNextDelay as AutoNextDelay)
        : 0
    const validBotSpeed: BotSpeedMs =
      typeof parsed.botSpeedMs === 'number' && VALID_BOT_SPEED.has(parsed.botSpeedMs)
        ? (parsed.botSpeedMs as BotSpeedMs)
        : 1500
    const pinnedQuickChats = Array.isArray(parsed.pinnedQuickChats)
      ? parsed.pinnedQuickChats.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
      : []
    const validQuality: 'high' | 'balanced' = parsed.vfxQuality === 'balanced' ? 'balanced' : 'high'
    const validReduced = typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : sysReduced
    return {
      disableAllAdvice: Boolean(parsed.disableAllAdvice),
      disableHighlight: Boolean(parsed.disableHighlight),
      disableWaits: Boolean(parsed.disableWaits),
      showStudyPanel: Boolean(parsed.showStudyPanel),
      showDanger: Boolean(parsed.showDanger),
      tableTheme: validTheme,
      fontSize: validFont,
      autoNextDelay: validAutoNext,
      disableTableAnim: Boolean(parsed.disableTableAnim),
      bgmVolume: clampVol(parsed.bgmVolume, 35),
      sfxVolume: clampVol(parsed.sfxVolume, 85),
      voiceVolume: clampVol(parsed.voiceVolume, 100),
      botSpeedMs: validBotSpeed,
      squeezeEnabled: parsed.squeezeEnabled !== false,
      pinnedQuickChats,
      vfxQuality: validQuality,
      reducedMotion: validReduced,
    }
  } catch {
    return defaults
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  try {
    localStorage.setItem(KEY_UI_PREFS, JSON.stringify(prefs))
  } catch {
    // ignore
  }
}

export const INITIAL_CRYSTALS = 5000
const KEY_CRYSTALS = 'wo_duk_zi_crystals_v1'

export function loadCrystals(): number {
  try {
    const raw = localStorage.getItem(KEY_CRYSTALS)
    if (raw === null) return INITIAL_CRYSTALS
    const n = Number(raw)
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : INITIAL_CRYSTALS
  } catch {
    return INITIAL_CRYSTALS
  }
}

export function saveCrystals(amount: number): void {
  try {
    localStorage.setItem(KEY_CRYSTALS, String(Math.max(0, Math.round(amount))))
  } catch {
    // ignore
  }
}

export const DAILY_CHECKIN_REWARD = 1000
export const CHECKIN_COOLDOWN_MS = 24 * 60 * 60 * 1000
const KEY_CHECKIN = 'wo_duk_zi_checkin_v1'

export interface CheckinState {
  lastClaimMs: number
  /** Android SystemClock.elapsedRealtime() at claim time (immune to manual clock changes). */
  lastClaimElapsedMs?: number
  /** Highest wall-clock timestamp ever observed (prevents clock rollback abuse). */
  maxSeenWallMs?: number
  streak: number
}

export function getNativeMonotonicMs(): number | null {
  try {
    const ab = (window as unknown as { AndroidBridge?: { getMonotonicMs?: () => number } }).AndroidBridge
    if (ab && typeof ab.getMonotonicMs === 'function') {
      const v = ab.getMonotonicMs()
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v
    }
  } catch {
    // ignore
  }
  return null
}

export function loadCheckinState(): CheckinState {
  try {
    const raw = localStorage.getItem(KEY_CHECKIN)
    if (!raw) return { lastClaimMs: 0, streak: 0 }
    const p = JSON.parse(raw) as Partial<CheckinState>
    const now = Date.now()
    const maxSeen = Math.max(now, typeof p.maxSeenWallMs === 'number' ? p.maxSeenWallMs : 0)
    return {
      lastClaimMs: typeof p.lastClaimMs === 'number' && Number.isFinite(p.lastClaimMs) ? p.lastClaimMs : 0,
      lastClaimElapsedMs:
        typeof p.lastClaimElapsedMs === 'number' && Number.isFinite(p.lastClaimElapsedMs)
          ? p.lastClaimElapsedMs
          : undefined,
      maxSeenWallMs: maxSeen,
      streak: typeof p.streak === 'number' && Number.isFinite(p.streak) ? Math.max(0, Math.floor(p.streak)) : 0,
    }
  } catch {
    return { lastClaimMs: 0, streak: 0 }
  }
}

export function saveCheckinState(st: CheckinState): void {
  try {
    localStorage.setItem(KEY_CHECKIN, JSON.stringify(st))
  } catch {
    // ignore
  }
}

export function msUntilNextCheckin(st: CheckinState, now = Date.now()): number {
  if (st.lastClaimMs <= 0) return 0
  // 1) If Android monotonic clock is active and device has not rebooted since last claim,
  //    enforce true 24h monotonic elapsed time (100% immune to changing phone date/time!).
  const curMono = getNativeMonotonicMs()
  if (curMono !== null && typeof st.lastClaimElapsedMs === 'number' && curMono >= st.lastClaimElapsedMs) {
    return Math.max(0, CHECKIN_COOLDOWN_MS - (curMono - st.lastClaimElapsedMs))
  }
  // 2) Fallback (after reboot or in web browser): compare against max(now, maxSeenWallMs)
  const effectiveNow = Math.max(now, st.maxSeenWallMs ?? 0)
  return Math.max(0, st.lastClaimMs + CHECKIN_COOLDOWN_MS - effectiveNow)
}

export function formatCountdownHms(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}

export const RELIEF_REWARD = 1000
export const RELIEF_THRESHOLD = 200
export const RELIEF_COOLDOWN_MS = 12 * 60 * 60 * 1000
const KEY_RELIEF = 'wo_duk_zi_relief_v1'

export interface ReliefState {
  lastClaimMs: number
  lastClaimElapsedMs?: number
  maxSeenWallMs?: number
}

export function loadReliefState(): ReliefState {
  try {
    const raw = localStorage.getItem(KEY_RELIEF)
    if (!raw) return { lastClaimMs: 0 }
    const p = JSON.parse(raw) as Partial<ReliefState>
    const now = Date.now()
    return {
      lastClaimMs: typeof p.lastClaimMs === 'number' && Number.isFinite(p.lastClaimMs) ? p.lastClaimMs : 0,
      lastClaimElapsedMs:
        typeof p.lastClaimElapsedMs === 'number' && Number.isFinite(p.lastClaimElapsedMs)
          ? p.lastClaimElapsedMs
          : undefined,
      maxSeenWallMs: Math.max(now, typeof p.maxSeenWallMs === 'number' ? p.maxSeenWallMs : 0),
    }
  } catch {
    return { lastClaimMs: 0 }
  }
}

export function saveReliefState(st: ReliefState): void {
  try {
    localStorage.setItem(KEY_RELIEF, JSON.stringify(st))
  } catch {
    // ignore
  }
}

export function msUntilNextRelief(st: ReliefState, now = Date.now()): number {
  if (st.lastClaimMs <= 0) return 0
  const curMono = getNativeMonotonicMs()
  if (curMono !== null && typeof st.lastClaimElapsedMs === 'number' && curMono >= st.lastClaimElapsedMs) {
    return Math.max(0, RELIEF_COOLDOWN_MS - (curMono - st.lastClaimElapsedMs))
  }
  const effectiveNow = Math.max(now, st.maxSeenWallMs ?? 0)
  return Math.max(0, st.lastClaimMs + RELIEF_COOLDOWN_MS - effectiveNow)
}



