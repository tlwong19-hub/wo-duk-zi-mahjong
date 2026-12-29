import { useCallback, useEffect, useRef, useState } from 'react'
import type { AchievementDef, AchievementStore } from './achievements'
import {
  ACHIEVEMENTS,
  loadAchievements,
  playAchievementSound,
  recordHandForAchievements,
  saveAchievements,
} from './achievements'
import type { BenchmarkProgress, GameView, Hints, Meta, Rules } from './api'
import { api } from './api'
import type { CrucialTurnSnapshot, SoloTurnRecord } from './crucialTurn'
import { diagnoseChosenMoveMistake, rankMovesForVariant } from './strategyAdvisor'
import { benchmarkButtonLabel, benchmarkHeader, isBenchmark } from './benchmark'
import { AchievementsModal } from './components/AchievementsModal'
import { ActionBar } from './components/ActionBar'
import type { ActiveFx, FxKind } from './components/ActionFx'
import { ActionFxOverlay } from './components/ActionFx'
import type { AnnouncementItem, SystemConfig } from './adminApi'
import { fetchActiveAnnouncements, fetchSystemConfig, redeemOnlinePromoCode } from './adminApi'
import { ContactAuthorModal } from './components/ContactAuthorModal'
import { FaanTableModal } from './components/FaanTableModal'
import type { OnlinePostHandState, SeriesSummary } from './components/GameOver'
import { GameOver } from './components/GameOver'
import { SantaSleighSlamCanvas, preloadSantaSleighSlam } from './components/SantaSleighSlamCanvas'
import { GodotSlamCanvas, isGodotSlam, preloadGodotSlam } from './components/GodotSlamCanvas'
import { isGodotWinFx, preloadGodotWinFx } from './components/GodotWinFxCanvas'
import { preloadGodotSqueeze } from './components/GodotSqueezeCanvas'
import { CRYSTAL_XMAS_SKIN, resolveCrystalWinTier } from './skins/registry'
import type { VfxQuality } from './skins/registry'
import type { ScoreVariant } from './scorekeeper'
import { Hand } from './components/Hand'
import { HorseGacha } from './components/HorseGacha'
import { LandingPage } from './components/LandingPage'
import { LanLobby } from './components/LanLobby'
import { LiveCalculator } from './components/LiveCalculator'
import type { LanSession, LanTableEvent, ThrowablePropId } from './lan'
import type { AppVersionInfo, OnlineConnStatus, OnlineMatchSession, OnlineRoomSummary } from './online'
import {
  CURRENT_APP_VERSION_CODE,
  buyOnlineShopItem,
  claimOnlineDailyCheckin,
  fetchAppVersion,
  fetchUserQuests,
  rollOnlineShopGacha,
  settleSoloMatchCrystals,
  syncCloudProfile,
} from './online'
import {
  SHOP_PRICING_EVENT,
  fetchShopPricing,
  getEffectiveItemPrice,
  loadCachedShopPricing,
  saveCachedShopPricing,
} from './shopPricing'
import type { ShopPricingConfig } from './shopPricing'
import { auth, onAuthStateChanged, type User as FirebaseUser } from './firebase'
import { personaForSeat, pickAiChatReply, pickAiSlamReply, pickAiWinTaunt } from './aiPersonas'
import { NewGameDialog } from './components/NewGameDialog'
import { OnlineLobby } from './components/OnlineLobby'
import { ProfileModal } from './components/ProfileModal'
import { QuestModal } from './components/QuestModal'
import type { ActivePropThrow } from './components/PropThrowCanvas'
import { PropThrowCanvas } from './components/PropThrowCanvas'
import { Scorekeeper } from './components/Scorekeeper'
import type { Position } from './components/Seat'
import { River, SeatEdge } from './components/Seat'
import { ShopModal } from './components/ShopModal'
import { ShuffleVortex } from './components/ShuffleVortex'
import { SlamFxCanvas } from './components/SlamFxCanvas'
import { SqueezeDrawModal } from './components/SqueezeDrawModal'
import type { QuizFeedback, StudyMode } from './components/StudyPanel'
import { StudyPanel } from './components/StudyPanel'
import { TableThemeCanvas } from './components/TableThemeCanvas'
import { Tile } from './components/Tile'
import { WaitBar } from './components/WaitBar'
import { Wall } from './components/Wall'
import type { PlayerStats } from './playerProfile'
import {
  loadPlayerStats,
  mergePlayerStats,
  recordHandInPlayerStats,
  savePlayerStats,
} from './playerProfile'
import type { BotSpeedMs, SeriesMode, TableTheme, UiPrefs } from './prefs'
import {
  TABLE_THEMES,
  getSeriesOption,
  loadAppTab,
  loadUiPrefs,
  saveAppTab,
  saveUiPrefs,
} from './prefs'
import type {
  BossAiId,
  GachaPullOutcome,
  ShopItem,
  ShopStore,
  SlamFxSkin,
  SqueezeFxSkin,
  TileFaceSkin,
  WinFxSkin,
} from './shop'
import {
  SHOP_ITEMS,
  loadShopStore,
  saveShopStore,
  unlockedVoicePackPhrases,
} from './shop'
import { soundEngine } from './soundEngine'
import {
  DEEP_MALE_VOICE,
  QUICK_CHAT_PHRASES,
  afterCurrentVoiceEnds,
  playPropThrowSound,
  playTableSlamSound,
  playTenpaiHeartbeat,
  speakCantonese,
} from './tableFx'
import { THEME_LABEL, useTheme, useTileScale } from './theme'
import { PASS, WINDS, isDiscard, relativeSeat, tileName } from './tiles'

const params = new URLSearchParams(window.location.search)
/** Optional URL override for bot delay (`?botDelay=0` for instant tests); otherwise uses `uiPrefs.botSpeedMs` (default 1500ms). */
const BOT_DELAY_OVERRIDE = params.has('botDelay') ? Number(params.get('botDelay')) : null
/** Solver thinking time for study hints (`?hintMs=`), balanced at 380ms for smooth master-depth PIMC. */
const HINT_MS = Number(params.get('hintMs') ?? 380)

interface SeriesState {
  level: string
  baseSeat: number | null
  baseRules: Rules
  mode: SeriesMode
  handNumber: number
  totals: [number, number, number, number]
}

const DIVINE_PATTERNS = new Set([17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33])

function loadMode(): StudyMode {
  try {
    const m = localStorage.getItem('studyMode')
    return m === 'off' || m === 'hints' || m === 'quiz' ? m : 'hints'
  } catch {
    return 'hints'
  }
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem('mahjong_fx_muted') === '1'
  } catch {
    return false
  }
}

export default function App() {
  const autoLan = params.get('lan') === '1'
  const rawJoinRoom = (params.get('joinRoom') || '').trim()
  const initialJoinRoom = /^\d{6}$/.test(rawJoinRoom) ? rawJoinRoom : null
  const rawPreviewSkin = (params.get('previewSkin') || '').trim()
  const rawSkinParam = (params.get('skin') || '').trim()
  const initialPreviewSkin =
    rawPreviewSkin === 'crystal_xmas' || rawSkinParam === 'crystal_xmas' ? 'crystal_xmas' : null
  const [previewSkinParam, setPreviewSkinParam] = useState<string | null>(initialPreviewSkin)
  const [pendingJoinRoom, setPendingJoinRoom] = useState<string | null>(initialJoinRoom)
  const [showLanding, setShowLanding] = useState(!autoLan && !initialJoinRoom && !initialPreviewSkin)
  const [showLanLobby, setShowLanLobby] = useState(autoLan)
  const [showOnlineLobby, setShowOnlineLobby] = useState(Boolean(initialJoinRoom))
  const [isOnlineMatch, setIsOnlineMatch] = useState(false)
  const [onlineCrystals, setOnlineCrystals] = useState(5000)
  const [onlineTitle, setOnlineTitle] = useState('')
  const [onlineDisplayName, setOnlineDisplayName] = useState('')
  const [onlineSeatWinFx, setOnlineSeatWinFx] = useState<WinFxSkin[]>([])
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSummary | null>(null)
  const [onlineSession, setOnlineSession] = useState<OnlineMatchSession | null>(null)
  const [onlineTurnDeadlineMs, setOnlineTurnDeadlineMs] = useState<number | null>(null)
  const [onlineConnStatus, setOnlineConnStatus] = useState<OnlineConnStatus>('disconnected')
  const [lanSession, setLanSession] = useState<LanSession | null>(null)
  const [lanSeatNames, setLanSeatNames] = useState<string[] | null>(null)
  const [appTab, setAppTabState] = useState<'live' | 'play' | 'score'>(loadAppTab)
  const setAppTab = (t: 'live' | 'play' | 'score') => {
    setAppTabState(t)
    saveAppTab(t)
  }
  const [muted, setMutedState] = useState<boolean>(loadMuted)
  const toggleMuted = () => {
    setMutedState((prev) => {
      const next = !prev
      try {
        localStorage.setItem('mahjong_fx_muted', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }
  const [fx, setFx] = useState<ActiveFx | null>(null)
  const [uiPrefs, setUiPrefsState] = useState<UiPrefs>(loadUiPrefs)
  const updateUiPrefs = (patch: Partial<UiPrefs>) => {
    setUiPrefsState((prev) => {
      const next = { ...prev, ...patch }
      saveUiPrefs(next)
      return next
    })
  }
  const [achStore, setAchStore] = useState<AchievementStore>(loadAchievements)
  const [showAchievements, setShowAchievements] = useState(false)
  const [achToasts, setAchToasts] = useState<AchievementDef[]>([])
  const equipTitle = (title: string | null) => {
    setAchStore((prev) => {
      const next = { ...prev, equippedTitle: title }
      saveAchievements(next)
      return next
    })
  }
  const [showSettings, setShowSettings] = useState(false)
  const [showGameMenu, setShowGameMenu] = useState(false)
  const [showContact, setShowContact] = useState(false)
  const [globalAnnouncements, setGlobalAnnouncements] = useState<AnnouncementItem[]>([])
  const [systemConfig, setSystemConfig] = useState<SystemConfig | null>(null)
  useEffect(() => {
    let alive = true
    const refreshPublicNotices = () => {
      fetchActiveAnnouncements().then((items) => {
        if (alive) setGlobalAnnouncements(items)
      })
      fetchSystemConfig().then((cfg) => {
        if (alive && cfg) setSystemConfig(cfg)
      })
    }
    refreshPublicNotices()
    const onAnn = (e: Event) => {
      const list = (e as CustomEvent<AnnouncementItem[]>).detail
      if (Array.isArray(list)) setGlobalAnnouncements(list)
    }
    const onBackOnline = () => refreshPublicNotices()
    window.addEventListener('ngodukzi:announcements', onAnn)
    window.addEventListener('online', onBackOnline)
    return () => {
      alive = false
      window.removeEventListener('ngodukzi:announcements', onAnn)
      window.removeEventListener('online', onBackOnline)
    }
  }, [])
  const [faanTableVariant, setFaanTableVariant] = useState<ScoreVariant | null>(null)
  const [shuffleSeq, setShuffleSeq] = useState(0)
  const [showHorseGacha, setShowHorseGacha] = useState(false)
  const fxSeq = useRef(1)
  const lastFxSig = useRef('')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [view, setView] = useState<GameView | null>(null)
  const [dialog, setDialog] = useState(true)
  const settledCrystalIds = useRef<Set<string>>(new Set())
  const [onlineCheckinMs, setOnlineCheckinMs] = useState<number>(0)
  const [soloCrystalReward, setSoloCrystalReward] = useState<{
    handId: string
    reward: number
    capped?: boolean
    dailyBonusAwarded?: number
    dailyHandsCount?: number
  } | null>(null)
  const handleOnlineDailyCheckin = async () => {
    if (!fbAuthUser) {
      setShowLanding(false)
      setShowOnlineLobby(true)
      return
    }
    try {
      const token = await fbAuthUser.getIdToken()
      const res = await claimOnlineDailyCheckin(token)
      if (typeof res.crystals === 'number') setOnlineCrystals(res.crystals)
      if (res.ok) {
        setOnlineCheckinMs(res.lastCheckinMs ?? Date.now())
        playAchievementSound(muted)
      } else if (typeof res.waitMs === 'number' && res.waitMs > 0) {
        setOnlineCheckinMs(Date.now() - (86_400_000 - res.waitMs))
      }
    } catch {
      // Ignore transient network errors
    }
  }
  const [tenpaiStampVisible, setTenpaiStampVisible] = useState(false)
  const tenpaiAnnouncedId = useRef<string | null>(null)
  const [tenpaiDrawPulse, setTenpaiDrawPulse] = useState(false)
  const lastPulseKey = useRef('')
  const [squeezedKey, setSqueezedKey] = useState('')
  const [shop, setShop] = useState<ShopStore>(loadShopStore)
  const [showShop, setShowShop] = useState(Boolean(initialPreviewSkin))
  const [shopPricing, setShopPricing] = useState<ShopPricingConfig>(loadCachedShopPricing)
  const [showQuests, setShowQuests] = useState(false)
  const [claimableQuestCount, setClaimableQuestCount] = useState(0)

  useEffect(() => {
    void fetchShopPricing().then((p) => {
      if (p) setShopPricing(p)
    })
    const onOnline = () => {
      void fetchShopPricing().then((p) => {
        if (p) setShopPricing(p)
      })
    }
    const onPricingEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<ShopPricingConfig>).detail
      if (detail) setShopPricing(detail)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener(SHOP_PRICING_EVENT, onPricingEvent)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener(SHOP_PRICING_EVENT, onPricingEvent)
    }
  }, [])

  useEffect(() => {
    if (showShop) {
      void fetchShopPricing().then((p) => {
        if (p) setShopPricing(p)
      })
    }
  }, [showShop])
  useEffect(() => {
    if (!previewSkinParam) return
    const nextUrl = new URL(window.location.href)
    const wantedSkin = nextUrl.searchParams.get('skin')
    const hadPreview = nextUrl.searchParams.has('previewSkin')
    nextUrl.searchParams.delete('previewSkin')
    nextUrl.searchParams.delete('skin')
    window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`)

    // Only auto-equip ?skin=crystal_xmas if already owned; otherwise downgrade strictly to read-only preview
    if (wantedSkin === 'crystal_xmas' && !hadPreview) {
      const ownsBundle =
        shop.owned.includes('theme_crystal_xmas') ||
        CRYSTAL_XMAS_SKIN.bundleItemIds.every((id) => shop.owned.includes(id))
      if (ownsBundle) {
        updateUiPrefs({ tableTheme: 'crystal_xmas' })
        setShop((prev) => {
          const next: ShopStore = {
            ...prev,
            equippedTileSkin: 'crystal_xmas',
            equippedSlamFx: 'crystal_xmas',
            equippedWinFx: 'crystal_xmas',
          }
          saveShopStore(next)
          return next
        })
        setShowShop(false)
        setPreviewSkinParam(null)
        return
      }
    }
    setShowShop(true)
  }, [])
  const equipShopItem = (item: ShopItem) => {
    const isFree =
      (!item.gachaOnly && !item.bundleRootId && item.price === 0) ||
      (item.category === 'theme' && !TABLE_THEMES.find((t) => t.id === item.value)?.shopItemId)
    const ownsItem =
      isFree ||
      shop.owned.includes(item.id) ||
      Boolean(item.bundleRootId && shop.owned.includes(item.bundleRootId))
    if (!ownsItem) return
    if (item.category === 'theme') {
      updateUiPrefs({ tableTheme: item.value as TableTheme })
      if (item.value === 'crystal_xmas') {
        // Only auto-link the 4 crystal_xmas components when the bundle is already owned (never mutate `owned`)
        setShop((prev) => {
          const ownsBundle =
            prev.owned.includes('theme_crystal_xmas') ||
            CRYSTAL_XMAS_SKIN.bundleItemIds.every((id) => prev.owned.includes(id))
          if (!ownsBundle) return prev
          const next: ShopStore = {
            ...prev,
            equippedTileSkin: 'crystal_xmas',
            equippedSlamFx: 'crystal_xmas',
            equippedWinFx: 'crystal_xmas',
          }
          saveShopStore(next)
          return next
        })
      }
    } else if (item.category === 'win_fx') {
      setShop((prev) => {
        const next: ShopStore = { ...prev, equippedWinFx: item.value as WinFxSkin }
        saveShopStore(next)
        return next
      })
    } else if (item.category === 'tile_skin') {
      setShop((prev) => {
        const next: ShopStore = { ...prev, equippedTileSkin: item.value as TileFaceSkin }
        saveShopStore(next)
        return next
      })
    } else if (item.category === 'slam_fx') {
      setShop((prev) => {
        const next: ShopStore = { ...prev, equippedSlamFx: item.value as SlamFxSkin }
        saveShopStore(next)
        return next
      })
    } else if (item.category === 'squeeze_fx') {
      setShop((prev) => {
        const next: ShopStore = { ...prev, equippedSqueezeFx: item.value as SqueezeFxSkin }
        saveShopStore(next)
        return next
      })
    } else if (item.category === 'boss_ai') {
      setShop((prev) => {
        const next: ShopStore = { ...prev, equippedBossAi: item.value as BossAiId }
        saveShopStore(next)
        return next
      })
    }
  }
  const buyShopItem = async (item: ShopItem): Promise<{ ok: boolean; error?: string }> => {
    if (item.gachaOnly || item.bundleRootId) return { ok: false, error: '此商品不支援直接購買' }
    if (shop.owned.includes(item.id)) return { ok: false, error: '你已經擁有呢件商品啦！' }
    if (!fbAuthUser) {
      return { ok: false, error: '請先登入 Online 帳號以使用 Online 水晶購買' }
    }
    const expectedPrice = getEffectiveItemPrice(item, shopPricing)
    if (onlineCrystals < expectedPrice) {
      return { ok: false, error: `Online 水晶不足！需要 ${expectedPrice.toLocaleString()} 💎` }
    }
    try {
      const token = await fbAuthUser.getIdToken()
      const res = await buyOnlineShopItem(token, item.id, expectedPrice)
      if (!res.ok) {
        if (res.priceChanged) {
          if (res.pricing) {
            saveCachedShopPricing(res.pricing)
            setShopPricing(res.pricing)
          } else {
            void fetchShopPricing().then((p) => {
              if (p) setShopPricing(p)
            })
          }
          return { ok: false, error: res.error || '商品價格剛剛已更新，已為你重新載入最新售價，請再確認。' }
        }
        return { ok: false, error: res.error || '購買失敗，請稍後再試' }
      }
      if (typeof res.crystals === 'number') setOnlineCrystals(res.crystals)
      void fetchUserQuests(token).then((q) => {
        if (q) setClaimableQuestCount(q.claimableCount)
      })
      const isCrystalBundle = item.id === 'theme_crystal_xmas'
      const nextOwned = Array.isArray(res.ownedCosmetics)
        ? res.ownedCosmetics
        : Array.from(new Set([...shop.owned, ...(isCrystalBundle ? [...CRYSTAL_XMAS_SKIN.bundleItemIds] : [item.id])]))
      setShop((prev) => {
        const next: ShopStore = {
          ...prev,
          owned: nextOwned,
          equippedWinFx: isCrystalBundle ? 'crystal_xmas' : item.category === 'win_fx' ? (item.value as WinFxSkin) : prev.equippedWinFx,
          equippedTileSkin: isCrystalBundle ? 'crystal_xmas' : item.category === 'tile_skin' ? (item.value as TileFaceSkin) : prev.equippedTileSkin,
          equippedSlamFx: isCrystalBundle ? 'crystal_xmas' : item.category === 'slam_fx' ? (item.value as SlamFxSkin) : prev.equippedSlamFx,
          equippedSqueezeFx: item.category === 'squeeze_fx' ? (item.value as SqueezeFxSkin) : prev.equippedSqueezeFx,
          equippedBossAi: item.category === 'boss_ai' ? (item.value as BossAiId) : prev.equippedBossAi,
        }
        saveShopStore(next)
        return next
      })
      if (item.category === 'theme') {
        updateUiPrefs({ tableTheme: item.value as TableTheme })
      }
      playAchievementSound(muted)
      return { ok: true }
    } catch {
      return { ok: false, error: '購買驗證失敗，請稍後再試' }
    }
  }
  const handleRedeemCode = async (raw: string) => {
    if (!fbAuthUser) {
      return {
        ok: false,
        message: '請先登入 Online 帳號以兌換禮品碼',
        usedCount: 0,
        totalCount: 1,
      }
    }
    try {
      const token = await fbAuthUser.getIdToken()
      const res = await redeemOnlinePromoCode(token, raw)
      if (res.ok) {
        if (typeof res.nextCrystals === 'number') setOnlineCrystals(res.nextCrystals)
        playAchievementSound(muted)
        const parts: string[] = []
        if (res.grantCrystals) parts.push(`+${res.grantCrystals.toLocaleString()} 💎`)
        if (res.vipDays) parts.push(`VIP ${res.vipDays} 日`)
        if (res.grantTitle) parts.push(`稱號 ${res.grantTitle}`)
        return {
          ok: true,
          message: `🎉 伺服器兌換成功！獲得 ${parts.join(' + ') || '官方獎勵'}`,
          usedCount: 0,
          totalCount: 1,
        }
      }
      return {
        ok: false,
        message: res.error || '兌換失敗，請檢查兌換碼',
        usedCount: 0,
        totalCount: 1,
      }
    } catch {
      return { ok: false, message: '無法連線到伺服器，請稍後再試', usedCount: 0, totalCount: 1 }
    }
  }
  const handleRollGacha = async (
    count: 1 | 10,
  ): Promise<{ outcomes: GachaPullOutcome[] | null; error?: string }> => {
    const cost = count === 10 ? shopPricing.economy.gachaTenCost : shopPricing.economy.gachaSingleCost
    if (!fbAuthUser) {
      return { outcomes: null, error: '請先登入 Online 帳號以使用 Online 水晶抽獎' }
    }
    if (onlineCrystals < cost) {
      return { outcomes: null, error: `Online 水晶不足！需要 ${cost.toLocaleString()} 💎` }
    }
    try {
      const token = await fbAuthUser.getIdToken()
      const res = await rollOnlineShopGacha(token, count, cost)
      if (!res.ok || !Array.isArray(res.outcomes)) {
        if (res.priceChanged) {
          if (res.pricing) {
            saveCachedShopPricing(res.pricing)
            setShopPricing(res.pricing)
          } else {
            void fetchShopPricing().then((p) => {
              if (p) setShopPricing(p)
            })
          }
          return { outcomes: null, error: res.error || '扭蛋價格剛剛已更新，已為你重新載入最新價格，請再試。' }
        }
        return { outcomes: null, error: res.error || '抽獎失敗，請稍後再試' }
      }
      if (typeof res.crystals === 'number') setOnlineCrystals(res.crystals)
      void fetchUserQuests(token).then((q) => {
        if (q) setClaimableQuestCount(q.claimableCount)
      })
      const itemMap = new Map(SHOP_ITEMS.map((i) => [i.id, i]))
      const mapped: GachaPullOutcome[] = []
      for (const o of res.outcomes) {
        const item = itemMap.get(o.itemId)
        if (!item) continue
        mapped.push({
          item,
          isDuplicate: o.isDuplicate,
          refund: o.refund,
          isSsrOrMythic: o.isSsrOrMythic,
        })
      }
      if (Array.isArray(res.ownedCosmetics)) {
        setShop((prev) => {
          const next: ShopStore = {
            ...prev,
            owned: res.ownedCosmetics!,
            gachaPity: typeof res.gachaSsrPity === 'number' ? res.gachaSsrPity : prev.gachaPity,
          }
          saveShopStore(next)
          return next
        })
      }
      playAchievementSound(muted)
      return { outcomes: mapped }
    } catch {
      return { outcomes: null, error: '無法連線到扭蛋伺服器，請稍後再試' }
    }
  }
  const [series, setSeries] = useState<SeriesState | null>(null)
  const scoredGameIds = useRef<Set<string>>(new Set())
  const [selected, setSelected] = useState<number | null>(null)
  const [mode, setModeState] = useState<StudyMode>(loadMode)
  const [hints, setHints] = useState<Hints | null>(null)
  const [hintsLoading, setHintsLoading] = useState(false)
  const [showDanger, setShowDanger] = useState(false)
  const [quiz, setQuiz] = useState<QuizFeedback | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showResult, setShowResult] = useState(false)
  const [progress, setProgress] = useState<BenchmarkProgress | null>(null)
  const hintKey = useRef('')
  const [fullAuto, setFullAuto] = useState(false)
  const [tenpaiAuto, setTenpaiAuto] = useState(false)
  const [tenpaiDismissedId, setTenpaiDismissedId] = useState<string | null>(null)
  const [afkAuto, setAfkAuto] = useState(false)
  const [lanCountdown, setLanCountdown] = useState<number | null>(null)
  const [showChatMenu, setShowChatMenu] = useState(false)
  const [chatBubble, setChatBubble] = useState<{ senderName: string; text: string; id: number } | null>(null)
  const [slamNotice, setSlamNotice] = useState<{ senderName: string; slamFx?: SlamFxSkin; id: number } | null>(null)
  const [slamCooldown, setSlamCooldown] = useState(0)
  const [activeProps, setActiveProps] = useState<ActivePropThrow[]>([])
  const [showPropMenu, setShowPropMenu] = useState(false)
  const [selectedProp, setSelectedProp] = useState<ThrowablePropId>('tomato')
  const [propCooldown, setPropCooldown] = useState(0)
  const [playerStats, setPlayerStats] = useState<PlayerStats>(() => loadPlayerStats())
  const [showProfile, setShowProfile] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<AppVersionInfo | null>(null)
  const [fbAuthUser, setFbAuthUser] = useState<FirebaseUser | null>(auth.currentUser)

  useEffect(() => {
    if (!fbAuthUser) {
      setClaimableQuestCount(0)
      return
    }
    void fbAuthUser
      .getIdToken()
      .then((t) => fetchUserQuests(t))
      .then((q) => {
        if (q) setClaimableQuestCount(q.claimableCount)
      })
      .catch(() => {})
  }, [fbAuthUser])

  useEffect(() => {
    if (shop.equippedSlamFx === 'santa_sleigh') {
      preloadSantaSleighSlam()
    } else if (isGodotSlam(shop.equippedSlamFx)) {
      preloadGodotSlam(shop.equippedSlamFx)
    }
    if (isGodotWinFx(shop.equippedWinFx)) {
      preloadGodotWinFx(shop.equippedWinFx)
    }
    preloadGodotSqueeze(shop.equippedSqueezeFx)
  }, [shop.equippedSlamFx, shop.equippedWinFx, shop.equippedSqueezeFx])
  const cloudSyncBootedRef = useRef<string | null>(null)
  const suppressCloudPushRef = useRef(false)
  const prevDiscardCountRef = useRef<{ handId: string; count: number }>({ handId: '', count: 0 })
  const prevDrawKeyRef = useRef<string>('')
  const onlineTurnSnapshotsRef = useRef<{ handId: string; list: CrucialTurnSnapshot[] }>({ handId: '', list: [] })
  const soloTurnRecordsRef = useRef<{ handId: string; list: SoloTurnRecord[] }>({ handId: '', list: [] })
  const statsRecordedIds = useRef<Set<string>>(new Set())
  const localEvSeq = useRef(10000)
  const [theme, cycleTheme] = useTheme()
  const tableRef = useRef<HTMLElement>(null)
  useTileScale(tableRef, view ? `${view.id}:${dialog}:${uiPrefs.fontSize}` : `${dialog}:${uiPrefs.fontSize}`)

  // Unlock & recover procedural WebAudio BGM on user gestures (incl. iOS Safari/WKWebView interrupted state)
  useEffect(() => {
    const onGesture = () => {
      soundEngine.unlock()
    }
    window.addEventListener('pointerdown', onGesture, { passive: true })
    window.addEventListener('touchend', onGesture, { passive: true })
    window.addEventListener('click', onGesture, { passive: true })
    window.addEventListener('keydown', onGesture)
    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('touchend', onGesture)
      window.removeEventListener('click', onGesture)
      window.removeEventListener('keydown', onGesture)
    }
  }, [])

  // Keep procedural theme BGM & independent volume controls synced
  useEffect(() => {
    soundEngine.setConfig({
      muted,
      bgmVolume: uiPrefs.bgmVolume,
      sfxVolume: uiPrefs.sfxVolume,
      voiceVolume: uiPrefs.voiceVolume,
      theme: uiPrefs.tableTheme,
    })
  }, [muted, uiPrefs.bgmVolume, uiPrefs.sfxVolume, uiPrefs.voiceVolume, uiPrefs.tableTheme])

  // Dynamic Tense BGM: speed up + add heartbeat pulse when player is Tenpai (聽牌) or wall <= 16 tiles
  useEffect(() => {
    if (!view || view.result) {
      soundEngine.setTense(false)
      return
    }
    const wallLow = view.observation.wall_remaining <= 16
    const isTenpai =
      (Array.isArray(view.waits) && view.waits.length > 0) ||
      hints?.progress?.shanten === 0
    soundEngine.setTense(wallLow || isTenpai)
  }, [view, hints?.progress?.shanten])

  // Realistic ceramic tile discard & draw SFX (suppressed during ShuffleVortex so fast mode never overlaps)
  useEffect(() => {
    if (!view) {
      prevDiscardCountRef.current = { handId: '', count: 0 }
      prevDrawKeyRef.current = ''
      return
    }
    const totalDiscards = view.observation.river.length
    if (prevDiscardCountRef.current.handId !== view.id) {
      prevDiscardCountRef.current = { handId: view.id, count: totalDiscards }
    } else if (totalDiscards > prevDiscardCountRef.current.count) {
      if (shuffleSeq === 0) soundEngine.playTileDiscard()
      prevDiscardCountRef.current = { handId: view.id, count: totalDiscards }
    }
    if (
      !view.result &&
      view.observation.phase === 'turn' &&
      view.observation.last_drawn !== null &&
      view.observation.current_player === view.observation.seat
    ) {
      const drawKey = `${view.id}:${view.observation.turn}:${view.observation.last_drawn}`
      if (prevDrawKeyRef.current && prevDrawKeyRef.current !== drawKey && shuffleSeq === 0) {
        soundEngine.playTileDraw()
      }
      prevDrawKeyRef.current = drawKey
    }
  }, [view, shuffleSeq])

  // Check Cloud Run /api/version on boot for gentle new-version update banner
  useEffect(() => {
    let alive = true
    fetchAppVersion().then((info) => {
      if (alive && info && info.versionCode > CURRENT_APP_VERSION_CODE) {
        setUpdateInfo(info)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  // Track Firebase login state for LandingPage lightweight status pill & bidirectional Cloud Save Sync
  useEffect(() => {
    const onName = (e: Event) => {
      const name = (e as CustomEvent<string>).detail
      if (typeof name === 'string' && name.trim()) setOnlineDisplayName(name.trim())
    }
    window.addEventListener('ngodukzi:profile-name', onName)
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbAuthUser(u)
      if (!u) {
        cloudSyncBootedRef.current = null
        setOnlineDisplayName('')
        setOnlineTitle('')
      }
    })
    return () => {
      unsub()
      window.removeEventListener('ngodukzi:profile-name', onName)
    }
  }, [])

  useEffect(() => {
    if (!fbAuthUser) return
    if (suppressCloudPushRef.current) {
      suppressCloudPushRef.current = false
      return
    }
    let cancelled = false
    const isInitialPull = cloudSyncBootedRef.current !== fbAuthUser.uid
    const timer = window.setTimeout(async () => {
      try {
        const token = await fbAuthUser.getIdToken()
        const res = await syncCloudProfile(token, {
          mode: isInitialPull ? 'pull' : 'push',
          ownedCosmetics: shop.owned,
          unlockedAchievements: Object.keys(achStore.unlocked),
          playerStats,
          equipped: {
            winFx: shop.equippedWinFx,
            slamFx: shop.equippedSlamFx,
            squeezeFx: shop.equippedSqueezeFx,
            tileSkin: shop.equippedTileSkin,
            tableTheme: uiPrefs.tableTheme,
          },
        })
        if (cancelled || !res?.ok) return
        let appliedCloudChanges = false

        if (typeof res.crystals === 'number' && Number.isFinite(res.crystals)) {
          setOnlineCrystals(res.crystals)
        }
        if (typeof res.lastCheckinMs === 'number' && Number.isFinite(res.lastCheckinMs)) {
          setOnlineCheckinMs(res.lastCheckinMs)
        }
        if (typeof res.displayName === 'string' && res.displayName.trim()) {
          setOnlineDisplayName(res.displayName.trim())
        }
        if (typeof res.title === 'string') {
          setOnlineTitle(res.title)
        }
        if (typeof res.gachaSsrPity === 'number' && Number.isFinite(res.gachaSsrPity)) {
          const pityVal = Math.max(0, Math.floor(res.gachaSsrPity))
          setShop((prev) => {
            if (prev.gachaPity === pityVal) return prev
            const next = { ...prev, gachaPity: pityVal }
            saveShopStore(next)
            return next
          })
        }

        const serverOwned = Array.isArray(res.ownedCosmetics) ? res.ownedCosmetics : []
        const ownedDiffers =
          serverOwned.length !== shop.owned.length ||
          serverOwned.some((id) => !shop.owned.includes(id)) ||
          shop.owned.some((id) => !serverOwned.includes(id))
        const cloudEq = res.equipped
        const eqDiffers = Boolean(
          cloudEq &&
            (isInitialPull ||
              cloudEq.winFx !== shop.equippedWinFx ||
              cloudEq.slamFx !== shop.equippedSlamFx ||
              cloudEq.squeezeFx !== shop.equippedSqueezeFx ||
              cloudEq.tileSkin !== shop.equippedTileSkin ||
              cloudEq.tableTheme !== uiPrefs.tableTheme),
        )
        if (ownedDiffers || eqDiffers) {
          appliedCloudChanges = true
          setShop((prev) => {
            const next = {
              ...prev,
              owned: serverOwned,
              ...(cloudEq?.winFx ? { equippedWinFx: (cloudEq.winFx === 'starlight_walnut' ? 'default' : cloudEq.winFx) as typeof prev.equippedWinFx } : {}),
              ...(cloudEq?.slamFx ? { equippedSlamFx: (cloudEq.slamFx === 'starlight_walnut' ? 'default' : cloudEq.slamFx) as typeof prev.equippedSlamFx } : {}),
              ...(cloudEq?.squeezeFx ? { equippedSqueezeFx: cloudEq.squeezeFx as typeof prev.equippedSqueezeFx } : {}),
              ...(cloudEq?.tileSkin ? { equippedTileSkin: cloudEq.tileSkin as typeof prev.equippedTileSkin } : {}),
            }
            saveShopStore(next)
            return next
          })
          if (cloudEq?.tableTheme && TABLE_THEMES.some((t) => t.id === cloudEq.tableTheme)) {
            updateUiPrefs({ tableTheme: cloudEq.tableTheme as TableTheme })
          }
        }

        const missingAch = res.unlockedAchievements.filter((id) => !achStore.unlocked[id])
        if (missingAch.length > 0) {
          appliedCloudChanges = true
          setAchStore((prev) => {
            const unlocked = { ...prev.unlocked }
            for (const id of missingAch) {
              if (!unlocked[id]) unlocked[id] = Date.now()
            }
            const next = { ...prev, unlocked }
            saveAchievements(next)
            return next
          })
        }

        const mergedStats = mergePlayerStats(playerStats, res.playerStats)
        if (JSON.stringify(mergedStats) !== JSON.stringify(playerStats)) {
          appliedCloudChanges = true
          setPlayerStats(mergedStats)
          savePlayerStats(mergedStats)
        }
        if (appliedCloudChanges) {
          suppressCloudPushRef.current = true
        }
        cloudSyncBootedRef.current = fbAuthUser.uid
      } catch {
        // Silent when offline
      }
    }, isInitialPull ? 300 : 1500)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    fbAuthUser,
    shop.owned,
    shop.equippedWinFx,
    shop.equippedSlamFx,
    shop.equippedSqueezeFx,
    shop.equippedTileSkin,
    uiPrefs.tableTheme,
    achStore.unlocked,
    playerStats,
  ])

  // Apply table felt, tile-face skin, font size & reduced motion to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-felt', uiPrefs.tableTheme)
    document.documentElement.setAttribute('data-font-size', uiPrefs.fontSize)
    document.documentElement.setAttribute('data-tile-skin', shop.equippedTileSkin)
    document.documentElement.setAttribute('data-reduced-motion', uiPrefs.reducedMotion ? '1' : '0')
  }, [uiPrefs.tableTheme, uiPrefs.fontSize, uiPrefs.reducedMotion, shop.equippedTileSkin])

  useEffect(() => {
    api.meta().then(setMeta).catch((e) => setError(String(e)))
  }, [])

  const setMode = (m: StudyMode) => {
    setModeState(m)
    try {
      localStorage.setItem('studyMode', m)
    } catch {
      // storage unavailable: the mode just is not remembered
    }
  }

  const benchmark = isBenchmark(view)
  const finished = !!view?.result

  // Accumulate deltas into series totals, settle player Crystals, record PlayerStats, & evaluate achievements once per finished hand.
  useEffect(() => {
    if (!view?.result || benchmark) return
    if (!statsRecordedIds.current.has(view.id)) {
      statsRecordedIds.current.add(view.id)
      const onlineOpps =
        isOnlineMatch && onlineRoom
          ? onlineRoom.seats
              .filter((s) => s && !s.isBot && s.uid && s.uid !== onlineSession?.myUid)
              .map((s) => ({
                uid: s.uid ?? undefined,
                name: s.name,
                title: s.title,
                variant: onlineRoom.variant,
              }))
          : undefined
      setPlayerStats((prev) => {
        const next = recordHandInPlayerStats(prev, view.result!, view.human, isOnlineMatch, onlineOpps)
        savePlayerStats(next)
        return next
      })
    }
    if (!isOnlineMatch && !settledCrystalIds.current.has(view.id)) {
      settledCrystalIds.current.add(view.id)
      const myDelta = Math.round(view.result.deltas[view.human] ?? 0)
      if (fbAuthUser) {
        const handId = view.id
        const variant = view.rules.variant
        const myWin = view.result.wins.find((w) => w.seat === view.human)
        const won = Boolean(myWin)
        const selfDrawn = Boolean(myWin?.self_drawn)
        const faan = myWin ? Math.max(0, Math.round(Number(myWin.score?.total ?? 0))) : 0
        fbAuthUser
          .getIdToken()
          .then((token) =>
            settleSoloMatchCrystals(token, { handId, delta: myDelta, variant, won, selfDrawn, faan }).then((res) => ({
              token,
              res,
            })),
          )
          .then(({ token, res }) => {
            if (res.ok && typeof res.crystals === 'number') {
              setOnlineCrystals(res.crystals)
            }
            if (res.ok) {
              setSoloCrystalReward({
                handId,
                reward: res.reward ?? 0,
                capped: res.capped,
                dailyBonusAwarded: res.dailyBonusAwarded ?? 0,
                dailyHandsCount: res.dailyHandsCount,
              })
              void fetchUserQuests(token).then((q) => {
                if (q) setClaimableQuestCount(q.claimableCount)
              })
            }
          })
          .catch(() => {})
      } else {
        setSoloCrystalReward(null)
      }
    }
    if (series && !scoredGameIds.current.has(view.id)) {
      scoredGameIds.current.add(view.id)
      const deltas = view.result.deltas
      setSeries((prev) => {
        if (!prev) return prev
        const next: [number, number, number, number] = [...prev.totals]
        for (let s = 0; s < 4; s++) {
          const rel = (s - view.human + 4) % 4
          next[rel] += deltas[s] ?? 0
        }
        return { ...prev, totals: next }
      })
    }
    setAchStore((prev) => {
      const { store, newlyUnlocked } = recordHandForAchievements(prev, view)
      if (newlyUnlocked.length > 0) {
        setAchToasts(newlyUnlocked)
        playAchievementSound(muted)
        setTimeout(() => setAchToasts([]), 4500)
      }
      return store
    })
  }, [view, benchmark, series, muted])

  // The benchmark count: on load, whenever the dialog opens, and after each benchmark hand.
  useEffect(() => {
    if (!dialog && !(benchmark && finished)) return
    api
      .benchmarkProgress()
      .then(setProgress)
      .catch(() => setProgress(null))
  }, [dialog, benchmark, finished])

  // Reset per-hand Tenpai auto-custody when a new hand starts
  useEffect(() => {
    if (!view?.id) return
    setTenpaiAuto(false)
    setTenpaiDismissedId(null)
    setTenpaiStampVisible(false)
    setSqueezedKey('')
  }, [view?.id])

  // Trigger brief "🎯 叫糊！" stamp + heartbeat when first entering live Tenpai, and soft heartbeat pulse on tense draws
  useEffect(() => {
    if (!view || view.result) {
      setTenpaiStampVisible(false)
      return
    }
    const obsCur = view.observation
    const canClaimWin = view.legal.some((l) => l.action === 34 || l.action === 104)
    if (obsCur.phase === 'claim' || obsCur.phase === 'rob' || canClaimWin) return
    const liveNow =
      Boolean(view.waits?.some((w) => w.left > 0)) ||
      (!view.bot_to_act &&
        obsCur.phase === 'turn' &&
        Boolean(view.discard_waits) &&
        Object.values(view.discard_waits ?? {}).some((list) => list.some((w) => w.left > 0)))

    if (liveNow && tenpaiAnnouncedId.current !== view.id) {
      tenpaiAnnouncedId.current = view.id
      setTenpaiStampVisible(true)
      playTenpaiHeartbeat(muted)
      const t = window.setTimeout(() => setTenpaiStampVisible(false), 1350)
      return () => window.clearTimeout(t)
    }
  }, [view, muted])

  useEffect(() => {
    if (!view || view.result || view.bot_to_act) return
    const obsCur = view.observation
    const hasLiveWaits = Boolean(view.waits?.some((w) => w.left > 0))
    const isSelfDrawWin = view.legal.some((l) => l.action === 34)
    const key = `${view.id}:${view.events.length}:${obsCur.last_drawn}`
    if (hasLiveWaits && obsCur.phase === 'turn' && obsCur.last_drawn !== null && !isSelfDrawWin && lastPulseKey.current !== key) {
      lastPulseKey.current = key
      setTenpaiDrawPulse(true)
      playTenpaiHeartbeat(muted)
      const t = window.setTimeout(() => setTenpaiDrawPulse(false), 680)
      return () => window.clearTimeout(t)
    }
  }, [view, muted])

  // Trigger pattern-specific visual & sound effects on 碰 / 明暗加槓 / 清一色 / 花糊 / 清一色對對糊 / 紫金天雷 / 搶槓截殺!
  useEffect(() => {
    if (!view) return
    const isPaomazai = view.rules.variant === 'paomazai'
    const seatLabel = (s: number) => (s === view.human ? '你' : `${WINDS[s]}家`)
    const unit = view.rules.variant === 'taiwan' ? '台' : view.rules.variant === 'riichi' ? '飜' : '番'

    let triggered: { kind: FxKind; label: string; sub?: string; duration: number } | null = null
    let sig = ''

    if (view.result) {
      setTenpaiStampVisible(false)
      sig = `${view.id}:result`
      if (lastFxSig.current !== sig) {
        lastFxSig.current = sig
        if (view.result.wins.length > 0) {
          const w = view.result.wins.find((x) => x.seat === view.human) ?? view.result.wins[0]
          const hasHorses = Boolean(view.result.horses && view.result.horses.tiles.length > 0)
          const patNames = w.score.patterns.map(([id]) => meta?.patterns[String(id)] ?? '')
          const hasPat = (kw: string) => patNames.some((n) => n.includes(kw))
          const isFlowerWin = hasPat('大花糊') || hasPat('花糊') || hasPat('八仙過海') || hasPat('七搶一')
          const isFullFlush = hasPat('清一色')
          const isHalfFlush = hasPat('混一色')
          const isAllPungs = hasPat('對對糊') || hasPat('碰碰胡')
          const isKongBloom = hasPat('槓上開花') || hasPat('槓上槓')
          const isLastTile = hasPat('海底撈月')
          const grandPat = patNames.find((n) =>
            /十三么|大四喜|小四喜|大三元|字一色|九子連環|坎坎糊|天糊|地糊|十八羅漢|役滿/.test(n),
          )
          const isDivine =
            !isPaomazai &&
            (Boolean(grandPat) ||
              w.score.limit ||
              (view.rules.variant === 'hk' &&
                (w.score.faan >= 6 || w.score.patterns.some(([p]) => DIVINE_PATTERNS.has(p)))) ||
              (view.rules.variant === 'taiwan' && w.score.faan >= 8))

          if (w.robbed) {
            triggered = {
              kind: 'rob_kong',
              label: '⚔️ 搶槓截殺！',
              sub: `${seatLabel(w.seat)}${isPaomazai ? ' 包收 +$120' : ` ${w.score.faan} ${unit}`}`,
              duration: 2950,
            }
          } else if (isFlowerWin) {
            triggered = {
              kind: 'flower_win',
              label: hasPat('大花糊') ? '🌸 大花糊！' : '🌸 花糊！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3150,
            }
          } else if (!isPaomazai && isFullFlush && isAllPungs) {
            triggered = {
              kind: 'flush_pung',
              label: '💎 清一色對對糊！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3250,
            }
          } else if (!isPaomazai && grandPat) {
            triggered = {
              kind: 'divine_win',
              label: `👑 ${grandPat}！`,
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3250,
            }
          } else if (!isPaomazai && isFullFlush) {
            triggered = {
              kind: 'full_flush',
              label: '🌊 清一色！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3100,
            }
          } else if (!isPaomazai && isKongBloom) {
            triggered = {
              kind: 'kong_bloom',
              label: hasPat('槓上槓') ? '⚡🌸 槓上槓！' : '⚡🌸 槓上開花！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3050,
            }
          } else if (isDivine) {
            triggered = {
              kind: 'divine_win',
              label: w.score.limit ? '⚡ 紫金天雷 · 爆棚！' : '⚡ 紫金天雷 · 大牌！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3100,
            }
          } else if (!isPaomazai && isHalfFlush && isAllPungs) {
            triggered = {
              kind: 'half_flush',
              label: '🌀🔥 混一色對對糊！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 3000,
            }
          } else if (!isPaomazai && isHalfFlush) {
            triggered = {
              kind: 'half_flush',
              label: '🌀 混一色！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 2950,
            }
          } else if (!isPaomazai && isAllPungs) {
            triggered = {
              kind: 'all_pungs',
              label: '🔥 對對糊！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 2950,
            }
          } else if (!isPaomazai && isLastTile) {
            triggered = {
              kind: 'last_tile',
              label: '🌙 海底撈月！',
              sub: `${seatLabel(w.seat)} ${w.score.faan} ${unit}`,
              duration: 2950,
            }
          } else {
            triggered = {
              kind: w.self_drawn ? 'self_draw' : 'win',
              label: w.self_drawn ? '⚡ 自摸！' : '⚡ 食糊！',
              sub: `${seatLabel(w.seat)}${isPaomazai ? ` +$${w.score.total}` : ` ${w.score.faan} ${unit}`}`,
              duration: 2850,
            }
          }
          setShowResult(false)
          setShowHorseGacha(false)
          const delayMs = isDivine || isFullFlush || isFlowerWin ? 2950 : 2650
          const resTimer = setTimeout(() => {
            if (hasHorses) {
              setShowHorseGacha(true)
            } else {
              setShowResult(true)
            }
          }, delayMs)
          const fxId = fxSeq.current++
          const aiWinPool: WinFxSkin[] = [
            'dragon_ascend',
            'nuke_table',
            'golden_rain',
            'shadow_monarch',
            'cosmic_burst',
            'bubble_pop',
            'sakura_magic',
            'neon_hk',
            'cyber_overload',
            'ink_taiji',
            'casino_jackpot',
            'lucky_cat',
          ]
          const humanWinFx: WinFxSkin =
            shop.equippedWinFx !== 'default'
              ? shop.equippedWinFx
              : uiPrefs.tableTheme === 'crystal_xmas' && shop.owned.includes('theme_crystal_xmas')
                ? 'crystal_xmas'
                : 'default'
          const resolvedSkin: WinFxSkin =
            w.seat === view.human
              ? humanWinFx
              : isOnlineMatch
                ? ((onlineSeatWinFx[w.seat] ?? 'default').replace('starlight_walnut', 'default') as WinFxSkin)
                : !lanSession && Math.random() < 0.75
                  ? aiWinPool[Math.floor(Math.random() * aiWinPool.length)]
                  : 'default'
          const winTier = resolveCrystalWinTier(view.rules.variant, w.score.faan, w.score.limit, patNames)
          setFx({
            id: fxId,
            kind: triggered.kind,
            label: triggered.label,
            sub: triggered.sub,
            skin: resolvedSkin,
            winTier,
          })
          // Interactive Shadow Monarch win dialogue: "唔好意思又賺一筆" -> AI deep male reply "叻啦叻啦，微臣董超先行告退！"
          if (w.seat === view.human && shop.equippedWinFx === 'shadow_monarch') {
            const myEvId = localEvSeq.current++
            setChatBubble({ senderName: '你', text: '唔好意思又賺一筆！', id: myEvId })
            speakCantonese('唔好意思又賺一筆', muted)
            afterCurrentVoiceEnds(
              1500,
              () => {
                const aiEvId = localEvSeq.current++
                setChatBubble({ senderName: '👑 大牌雀聖', text: '叻啦叻啦，微臣董超先行告退！', id: aiEvId })
                speakCantonese('叻啦叻啦，微臣董超先行告退！', muted, DEEP_MALE_VOICE)
                window.setTimeout(() => {
                  setChatBubble((cur) => (cur?.id === aiEvId ? null : cur))
                }, 4200)
              },
              3050,
            )
          } else if (!lanSession && w.seat !== view.human) {
            // In single-player, when an AI persona wins, drop a Cantonese voice victory taunt!
            const { persona, text, deepMale } = pickAiWinTaunt(
              w.seat,
              view.human,
              view.rules.variant === 'two_player',
              shop.equippedBossAi,
            )
            window.setTimeout(() => {
              const evId = localEvSeq.current++
              setChatBubble({ senderName: `${persona.icon} ${persona.name}`, text, id: evId })
              speakCantonese(text, muted, deepMale ? DEEP_MALE_VOICE : undefined)
              window.setTimeout(() => {
                setChatBubble((cur) => (cur?.id === evId ? null : cur))
              }, 4200)
            }, 950)
          }
          const clearFx = setTimeout(() => {
            setFx((cur) => (cur?.id === fxId ? null : cur))
          }, triggered.duration)
          return () => {
            clearTimeout(resTimer)
            clearTimeout(clearFx)
          }
        } else {
          setShowHorseGacha(false)
          setShowResult(true)
        }
      }
      return
    }

    const last = view.events[view.events.length - 1]
    if (!last) return
    const evType = String(last.type ?? '')
    const evSeat = typeof last.seat === 'number' ? last.seat : 0
    const meld = last.meld as { kind?: string } | undefined
    sig = `${view.id}:${view.observation.turn}:${view.observation.wall_remaining}:${evType}:${evSeat}:${meld?.kind ?? ''}:${String(last.tile ?? '')}`
    if (lastFxSig.current === sig) return
    lastFxSig.current = sig

    if (evType === 'claim' && meld?.kind === 'pung') {
      triggered = { kind: 'pung', label: '碰！', sub: seatLabel(evSeat), duration: 750 }
    } else if (evType === 'claim' && meld?.kind === 'kong') {
      triggered = {
        kind: 'kong',
        label: '⚡ 明槓！',
        sub: isPaomazai ? `${seatLabel(evSeat)} +$60` : seatLabel(evSeat),
        duration: 1000,
      }
    } else if (evType === 'concealed_kong') {
      triggered = {
        kind: 'ckong',
        label: '🌑 暗槓！',
        sub: isPaomazai ? `${seatLabel(evSeat)} +$120` : seatLabel(evSeat),
        duration: 1050,
      }
    } else if (evType === 'added_kong') {
      triggered = {
        kind: 'akong',
        label: '🔥 加槓！',
        sub: isPaomazai ? `${seatLabel(evSeat)} +$60` : seatLabel(evSeat),
        duration: 1000,
      }
    }

    if (triggered) {
      const fxId = fxSeq.current++
      setFx({ id: fxId, kind: triggered.kind, label: triggered.label, sub: triggered.sub })
      const t = setTimeout(() => {
        setFx((cur) => (cur?.id === fxId ? null : cur))
      }, triggered.duration)
      return () => clearTimeout(t)
    }
  }, [view, meta])

  const open = async (load: () => Promise<GameView>) => {
    setError(null)
    setDialog(false)
    setShowGameMenu(false)
    setHints(null)
    setQuiz(null)
    setSelected(null)
    setShowResult(false)
    setShowHorseGacha(false)
    setFx(null)
    try {
      setView(await load())
      setShuffleSeq((n) => n + 1)
    } catch (e) {
      setError(String(e))
    }
  }
  const start = (level: string, seat: number | null, rules: Rules, seriesMode: SeriesMode) => {
    if (lanSession) {
      lanSession.leave()
      setLanSession(null)
      setOnlineSession(null)
      setOnlineRoom(null)
      setOnlineTurnDeadlineMs(null)
      setIsOnlineMatch(false)
      setLanSeatNames(null)
    }
    if (view) scoredGameIds.current.add(view.id)
    setSeries({
      level,
      baseSeat: seat,
      baseRules: rules,
      mode: seriesMode,
      handNumber: 1,
      totals: [0, 0, 0, 0],
    })
    open(() => api.newGame(level, seat, rules))
  }
  const playNextHand = () => {
    if (lanSession) {
      if (lanSession.nextHand) {
        setShowResult(false)
        setShowHorseGacha(false)
        setSelected(null)
        setShuffleSeq((n) => n + 1)
        lanSession.nextHand().catch((e) => setError(String(e)))
      }
      return
    }
    if (!series) {
      setDialog(true)
      return
    }
    const opt = getSeriesOption(series.mode)
    const isFinished = opt.totalHands !== null && series.handNumber >= opt.totalHands
    const nextHandNumber = isFinished ? 1 : series.handNumber + 1
    const nextTotals: [number, number, number, number] = isFinished ? [0, 0, 0, 0] : series.totals
    const nextSeat =
      !isFinished && opt.rotateWinds && view
        ? (view.human + 3) % (series.baseRules.variant === 'two_player' ? 2 : 4)
        : series.baseSeat
    const nextPrevailingWind =
      opt.rotateWinds && series.baseRules.variant !== 'paomazai'
        ? (series.baseRules.prevailing_wind + Math.floor((nextHandNumber - 1) / 4)) % 4
        : series.baseRules.prevailing_wind
    const nextRules: Rules = { ...series.baseRules, prevailing_wind: nextPrevailingWind }
    if (view) scoredGameIds.current.add(view.id)
    setSeries({
      ...series,
      handNumber: nextHandNumber,
      totals: nextTotals,
    })
    open(() => api.newGame(series.level, nextSeat, nextRules))
  }
  /** The next of the owner's 400 benchmark hands (or the one under way). */
  const startBenchmark = () => {
    setSeries(null)
    open(api.benchmarkNext)
  }

  // Bots move one at a time, paced for readability (skipped in LAN mode where Host manages bots).
  useEffect(() => {
    if (!view || view.result || !view.bot_to_act || lanSession) return
    const delayMs = BOT_DELAY_OVERRIDE ?? uiPrefs.botSpeedMs
    const timer = setTimeout(async () => {
      try {
        setView(await api.step(view.id))
      } catch (e) {
        setError(String(e))
      }
    }, delayMs)
    return () => clearTimeout(timer)
  }, [view, lanSession, uiPrefs.botSpeedMs])

  const humanToAct = !!view && !view.result && !view.bot_to_act
  const adviceEnabled = !benchmark && !lanSession && !uiPrefs.disableAllAdvice
  const effectiveMode: StudyMode = adviceEnabled ? mode : 'off'
  const decisionKey = view ? `${view.id}:${view.events.length}:${view.observation.wall_remaining}:${view.observation.phase}` : ''

  // Study mode: ask the solver about each new decision (never in benchmark, LAN, or disabled-advice mode).
  useEffect(() => {
    if (!view || !humanToAct || effectiveMode === 'off' || hintKey.current === decisionKey) return
    hintKey.current = decisionKey
    setHints(null)
    setHintsLoading(true)
    api
      .hints(view.id, HINT_MS)
      .then((h) => {
        if (hintKey.current === decisionKey) setHints(h)
      })
      .catch((e) => setError(String(e)))
      .finally(() => setHintsLoading(false))
  }, [view, humanToAct, effectiveMode, decisionKey])

  const act = useCallback(
    async (action: number) => {
      if (!view || busy) return
      if (isOnlineMatch && !view.result && action >= 0 && action < 34) {
        if (onlineTurnSnapshotsRef.current.handId !== view.id) {
          onlineTurnSnapshotsRef.current = { handId: view.id, list: [] }
        }
        const obs = view.observation
        const seen: number[] = []
        const ownRiver: number[] = []
        for (const [rSeat, tile] of obs.river) {
          seen.push(tile)
          if (rSeat === obs.seat) ownRiver.push(tile)
        }
        for (const seatMelds of obs.melds) {
          for (const m of seatMelds) {
            for (const t of m.tiles) seen.push(t)
          }
        }
        const seatIdx = obs.seat
        const myFlowers = obs.bonus?.[seatIdx]?.length ?? 0
        if (onlineTurnSnapshotsRef.current.list.length < 24) {
          onlineTurnSnapshotsRef.current.list.push({
            turnIndex: onlineTurnSnapshotsRef.current.list.length + 1,
            hand: [...obs.hand],
            seen,
            chosenTile: action,
            variant: view.rules.variant ?? 'hk',
            minFaan: view.rules.min_faan,
            seatWind: seatIdx,
            prevailingWind: view.rules.prevailing_wind,
            flowers: myFlowers,
            horseMode: view.rules.horse_mode,
            selfDrawOnly: view.rules.self_draw_only,
            ownRiver,
            wallRemaining: obs.wall_remaining,
          })
        }
      }
      if (!isOnlineMatch && !lanSession && !benchmark && !view.result && hints) {
        const rec = rankMovesForVariant(hints, view)
        if (rec) {
          if (soloTurnRecordsRef.current.handId !== view.id) {
            soloTurnRecordsRef.current = { handId: view.id, list: [] }
          }
          const chosenStats = hints.solver.moves.find((m) => m.action === action) ?? null
          const chosenLabel = chosenStats?.label ?? view.legal.find((l) => l.action === action)?.label ?? ''
          const followed = action === rec.bestMove.action
          const critique = followed
            ? undefined
            : diagnoseChosenMoveMistake(action, chosenLabel, chosenStats, rec, hints, view)
          soloTurnRecordsRef.current.list.push({
            turnNumber: soloTurnRecordsRef.current.list.length + 1,
            chosenAction: action,
            chosenLabel,
            bestAction: rec.bestMove.action,
            bestLabel: rec.bestMove.label,
            bestMean: rec.bestMove.mean,
            chosenMean: chosenStats?.mean ?? null,
            bestDealIn: rec.bestMove.deal_in_rate,
            chosenDealIn: chosenStats?.deal_in_rate ?? null,
            bestWinRate: rec.bestMove.win_rate,
            chosenWinRate: chosenStats?.win_rate ?? null,
            ci95: rec.bestMove.ci95,
            strategyTag: rec.tag,
            followedAdvice: followed,
            coachCritique: critique,
            coachHeadline: rec.coach.headline,
          })
        }
      }
      setBusy(true)
      setError(null)
      if (effectiveMode === 'quiz' && hints) {
        const label = view.legal.find((l) => l.action === action)?.label ?? ''
        const rec = rankMovesForVariant(hints, view)
        const chosenStats = hints.solver.moves.find((m) => m.action === action) ?? null
        setQuiz({
          chosen: label,
          best: rec?.bestMove ?? hints.solver.moves[0],
          chosenStats,
          critique: rec ? diagnoseChosenMoveMistake(action, label, chosenStats, rec, hints, view) : undefined,
        })
      } else if (effectiveMode === 'quiz') {
        setQuiz(null)
      }
      try {
        if (lanSession) {
          await lanSession.sendAction(action)
        } else {
          setView(await api.act(view.id, action))
        }
        setSelected(null)
        setHints(null)
      } catch (e) {
        setError(String(e))
      } finally {
        setBusy(false)
      }
    },
    [view, busy, effectiveMode, hints, lanSession, isOnlineMatch, benchmark],
  )

  const onSelect = (t: number) => {
    if (selected === t) act(t)
    else setSelected(t)
  }

  // Handle synced LAN or local Quick Chat (with voice) & Table Slam (shake + SFX)
  const handleTableEvent = useCallback(
    (ev: LanTableEvent) => {
      if (ev.kind === 'chat') {
        setChatBubble({ senderName: ev.senderName, text: ev.text, id: ev.id })
        speakCantonese(ev.text, muted)
        window.setTimeout(() => {
          setChatBubble((cur) => (cur?.id === ev.id ? null : cur))
        }, 4200)
      } else if (ev.kind === 'slam') {
        const fxSkin: SlamFxSkin = (ev.slamFx as string) === 'starlight_walnut' ? 'default' : (ev.slamFx ?? 'default')
        setSlamNotice({ senderName: ev.senderName, slamFx: fxSkin, id: ev.id })
        playTableSlamSound(muted, fxSkin)
        window.setTimeout(() => {
          setSlamNotice((cur) => (cur?.id === ev.id ? null : cur))
        }, fxSkin === 'thor' || fxSkin === 'buddha_palm' || fxSkin === 'santa_sleigh' ? 1560 : isGodotSlam(fxSkin) ? 1480 : 1380)
      } else if (ev.kind === 'prop') {
        const mySeat = lanSession?.mySeat ?? view?.human ?? 0
        const isTwoP = view?.rules.variant === 'two_player'
        const toRelSeat = (s: number) => (isTwoP ? (s === mySeat ? 0 : 2) : (s - mySeat + 4) % 4)
        const item: ActivePropThrow = {
          id: ev.id,
          prop: ev.prop,
          fromRel: toRelSeat(ev.fromSeat),
          toRel: toRelSeat(ev.toSeat),
          senderName: ev.senderName,
          targetName: ev.targetName,
        }
        setActiveProps((prev) => [...prev, item])
        playPropThrowSound(muted, ev.prop)
        const propLabel =
          ev.prop === 'tomato'
            ? '🍅 掟咗隻大蕃茄俾'
            : ev.prop === 'rose'
              ? '🌹 送咗束玫瑰俾'
              : ev.prop === 'cash'
                ? '💸 撒咗疊銀紙俾'
                : '🧋 請咗杯凍檸茶俾'
        setChatBubble({ senderName: ev.senderName, text: `${propLabel} ${ev.targetName}！`, id: ev.id })
        window.setTimeout(() => {
          setActiveProps((prev) => prev.filter((p) => p.id !== ev.id))
          setChatBubble((cur) => (cur?.id === ev.id ? null : cur))
        }, 1800)
      }
    },
    [muted, lanSession, view],
  )

  const triggerQuickChat = (phrase: string) => {
    setShowChatMenu(false)
    if (lanSession) {
      lanSession.sendChat(phrase)
    } else {
      handleTableEvent({
        kind: 'chat',
        seat: view?.human ?? 0,
        senderName: '你',
        text: phrase,
        id: localEvSeq.current++,
      })
      // Reactive Cantonese AI persona comeback: wait until player's voice finishes + 1.5s!
      const { persona, text, deepMale } = pickAiChatReply(
        view?.human ?? 0,
        view?.rules.variant === 'two_player',
        phrase,
        shop.equippedBossAi,
      )
      afterCurrentVoiceEnds(
        1500,
        () => {
          const evId = localEvSeq.current++
          setChatBubble({ senderName: `${persona.icon} ${persona.name}`, text, id: evId })
          speakCantonese(text, muted, deepMale ? DEEP_MALE_VOICE : undefined)
          window.setTimeout(() => {
            setChatBubble((cur) => (cur?.id === evId ? null : cur))
          }, 4200)
        },
        3200,
      )
    }
  }

  const triggerTableSlam = () => {
    if (slamCooldown > 0) return
    setSlamCooldown(30)
    if (lanSession) {
      lanSession.sendSlam(shop.equippedSlamFx)
    } else {
      handleTableEvent({
        kind: 'slam',
        seat: view?.human ?? 0,
        senderName: '你',
        slamFx: shop.equippedSlamFx,
        id: localEvSeq.current++,
      })
      // Reactive Cantonese AI persona reaction to your table slam (+1.5s natural delay)
      const { persona, text, deepMale } = pickAiSlamReply(
        view?.rules.variant === 'two_player',
        shop.equippedBossAi,
      )
      window.setTimeout(() => {
        const evId = localEvSeq.current++
        setChatBubble({ senderName: `${persona.icon} ${persona.name}`, text, id: evId })
        speakCantonese(text, muted, deepMale ? DEEP_MALE_VOICE : undefined)
        window.setTimeout(() => {
          setChatBubble((cur) => (cur?.id === evId ? null : cur))
        }, 4200)
        if (Math.random() < 0.45) {
          const aiSlamPool: SlamFxSkin[] = [
            'duck',
            'bubble_heart',
            'fire',
            'thor',
            'parlor_bell',
            'emp_pulse',
            'buddha_palm',
            'gold_bars',
            'cha_chaan_teng',
            'santa_sleigh',
          ]
          const aiSlamSkin = aiSlamPool[Math.floor(Math.random() * aiSlamPool.length)]
          window.setTimeout(() => {
            handleTableEvent({
              kind: 'slam',
              seat: 1,
              senderName: `${persona.icon} ${persona.name}`,
              slamFx: aiSlamSkin,
              id: localEvSeq.current++,
            })
          }, 1500)
        }
      }, 2750)
    }
  }

  const triggerThrowProp = (prop: ThrowablePropId, targetSeat: number) => {
    if (propCooldown > 0) return
    if (isOnlineMatch && lanSession?.sendThrowProp) {
      if (onlineCrystals < 50) {
        setError('Online 水晶不足（掟道具需要 50 💎）')
        return
      }
      setPropCooldown(5)
      setShowPropMenu(false)
      lanSession.sendThrowProp(prop, targetSeat)
      return
    }
    if (!view) return
    setPropCooldown(5)
    setShowPropMenu(false)
    const targetPersona = personaForSeat(targetSeat, view.human, view.rules.variant === 'two_player', shop.equippedBossAi)
    const targetName = lanSession?.seatNames[targetSeat] ?? `${targetPersona.icon} ${targetPersona.name}`
    handleTableEvent({
      kind: 'prop',
      prop,
      fromSeat: view.human,
      toSeat: targetSeat,
      senderName: myDisplayName,
      targetName,
      id: localEvSeq.current++,
    })
    if (!lanSession && Math.random() < 0.45) {
      const counterProps: ThrowablePropId[] = ['tomato', 'rose', 'cash', 'lemon_tea']
      const replyProp = counterProps[Math.floor(Math.random() * counterProps.length)]
      const replyLines: Record<ThrowablePropId, string> = {
        tomato: '夠膽掟我？請你食番隻蕃茄！',
        rose: '嘩多謝哂～回敬你一枝玫瑰！',
        cash: '豪呀！撒返疊銀紙俾你！',
        lemon_tea: '多謝請飲嘢～回返杯凍檸茶你！',
      }
      window.setTimeout(() => {
        handleTableEvent({
          kind: 'prop',
          prop: replyProp,
          fromSeat: targetSeat,
          toSeat: view.human,
          senderName: `${targetPersona.icon} ${targetPersona.name}`,
          targetName: myDisplayName,
          id: localEvSeq.current++,
        })
        handleTableEvent({
          kind: 'chat',
          seat: targetSeat,
          text: replyLines[replyProp],
          senderName: `${targetPersona.icon} ${targetPersona.name}`,
          id: localEvSeq.current++,
        })
      }, 1800)
    }
  }

  // 30-second cooldown ticker for Table Slam
  useEffect(() => {
    if (slamCooldown <= 0) return
    const t = window.setTimeout(() => setSlamCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => window.clearTimeout(t)
  }, [slamCooldown])

  // 5-second cooldown ticker for Online Throwable Props
  useEffect(() => {
    if (propCooldown <= 0) return
    const t = window.setTimeout(() => setPropCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => window.clearTimeout(t)
  }, [propCooldown])

  // Server-authoritative countdown for Online matches; 10-second LAN countdown -> auto-enter AFK custody on timeout
  useEffect(() => {
    if (isOnlineMatch) {
      const mySeat =
        onlineRoom && onlineSession
          ? onlineRoom.seats.find((s) => s.uid === onlineSession.myUid) ?? onlineRoom.seats[onlineSession.mySeat]
          : null
      if (!humanToAct || mySeat?.afk || onlineTurnDeadlineMs === null) {
        setLanCountdown(null)
        return
      }
      const tick = () => setLanCountdown(Math.max(0, Math.ceil((onlineTurnDeadlineMs - Date.now()) / 1000)))
      tick()
      const iv = window.setInterval(tick, 250)
      return () => window.clearInterval(iv)
    }
    if (!lanSession || !humanToAct || afkAuto) {
      setLanCountdown(null)
      return
    }
    setLanCountdown(10)
    let rem = 10
    const iv = window.setInterval(() => {
      rem -= 1
      if (rem <= 0) {
        window.clearInterval(iv)
        setLanCountdown(0)
        setAfkAuto(true)
      } else {
        setLanCountdown(rem)
      }
    }, 1000)
    return () => window.clearInterval(iv)
  }, [isOnlineMatch, onlineRoom, onlineSession, onlineTurnDeadlineMs, lanSession, humanToAct, afkAuto, decisionKey])

  // Auto-play engine: Priority 1 = LAN AFK custody, Priority 2 = Tenpai Auto (all modes), Priority 3 = Full Auto (single-player)
  useEffect(() => {
    if (!view || !humanToAct || busy || view.legal.length === 0) return
    const obsCur = view.observation
    const winAct = view.legal.find((l) => l.action === 34 || l.action === 104)
    const canPass = view.legal.some((l) => l.action === PASS)

    if (afkAuto && !isOnlineMatch) {
      // LAN 掛機託管：有糊自動食，不碰不上不槓，只摸隨機打
      const t = window.setTimeout(() => {
        if (winAct) {
          act(winAct.action)
        } else if (obsCur.phase !== 'turn' && canPass) {
          act(PASS)
        } else {
          const discards = view.legal.filter((l) => isDiscard(l.action))
          if (discards.length > 0) {
            act(discards[Math.floor(Math.random() * discards.length)].action)
          } else {
            act(view.legal[0].action)
          }
        }
      }, 420)
      return () => window.clearTimeout(t)
    }

    if (tenpaiAuto) {
      // 叫糊託管（全部模式）：已叫糊時有糊即食、非食糊碰上自動過、摸牌唔食直接摸打
      const isAlreadyTenpai = (view.waits && view.waits.length > 0) || false
      const drawnKeepsTenpai =
        obsCur.phase === 'turn' &&
        obsCur.last_drawn !== null &&
        Boolean(view.discard_waits?.[String(obsCur.last_drawn)]?.length)
      if (isAlreadyTenpai || drawnKeepsTenpai) {
        const t = window.setTimeout(() => {
          if (winAct) {
            act(winAct.action)
          } else if (obsCur.phase !== 'turn' && canPass) {
            act(PASS)
          } else if (
            obsCur.phase === 'turn' &&
            obsCur.last_drawn !== null &&
            view.legal.some((l) => l.action === obsCur.last_drawn)
          ) {
            act(obsCur.last_drawn)
          }
        }, 420)
        return () => window.clearTimeout(t)
      }
    }

    if (fullAuto && isOnlineMatch && onlineSession?.isSuperadmin && onlineSession.sendSuperadminAutoStep) {
      // Superadmin 專屬 Online 全自動託管（由伺服器端 AI 引擎自動計算最優出牌）
      const t = window.setTimeout(() => {
        onlineSession.sendSuperadminAutoStep?.()
      }, 450)
      return () => window.clearTimeout(t)
    }

    if (fullAuto && !lanSession) {
      // 單人模式全自動託管：自動食糊，否則按 AI 最佳建議或安全棄牌自動打
      let cancelled = false
      const t = window.setTimeout(async () => {
        if (cancelled) return
        if (winAct) {
          act(winAct.action)
          return
        }
        try {
          const activeHints = hints ?? (await api.hints(view.id, 300))
          const best =
            rankMovesForVariant(activeHints, view)?.bestMove.action ??
            activeHints.solver.moves[0]?.action
          if (cancelled) return
          if (best !== undefined && view.legal.some((l) => l.action === best)) {
            act(best)
            return
          }
        } catch {
          // fallback below
        }
        if (cancelled) return
        if (obsCur.phase !== 'turn' && canPass) {
          act(PASS)
        } else if (obsCur.last_drawn !== null && view.legal.some((l) => l.action === obsCur.last_drawn)) {
          act(obsCur.last_drawn)
        } else {
          const discards = view.legal.filter((l) => isDiscard(l.action))
          act(discards[0]?.action ?? view.legal[0].action)
        }
      }, 450)
      return () => {
        cancelled = true
        window.clearTimeout(t)
      }
    }
  }, [view, humanToAct, busy, afkAuto, tenpaiAuto, fullAuto, lanSession, isOnlineMatch, onlineSession, hints, act, decisionKey])

  // Keys: Enter discards the selected tile, Esc clears, P passes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!view || !humanToAct) return
      if (e.key === 'Enter' && selected !== null && view.legal.some((l) => l.action === selected)) act(selected)
      if (e.key === 'Escape') setSelected(null)
      if ((e.key === 'p' || e.key === 'P') && view.legal.some((l) => l.action === PASS)) act(PASS)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, humanToAct, selected, act])

  // Esc closes modals.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowResult(false)
        setShowSettings(false)
        setShowAchievements(false)
        setShowGameMenu(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const leaveActiveMatch = (target: 'home' | 'online_lobby') => {
    if (lanSession) {
      try {
        lanSession.leave()
      } catch {
        // ignore
      }
    }
    setLanSession(null)
    setOnlineSession(null)
    setOnlineRoom(null)
    setOnlineTurnDeadlineMs(null)
    setIsOnlineMatch(false)
    setLanSeatNames(null)
    setShowResult(false)
    setShowHorseGacha(false)
    setFx(null)
    setFullAuto(false)
    setAfkAuto(false)
    setTenpaiAuto(false)
    setShowPropMenu(false)
    setShowChatMenu(false)
    setShowGameMenu(false)
    setShowLanLobby(false)
    if (target === 'online_lobby') {
      setShowLanding(false)
      setShowOnlineLobby(true)
    } else {
      setShowOnlineLobby(false)
      setShowLanding(true)
    }
  }

  const goHome = () => {
    leaveActiveMatch('home')
  }

  const unlockedCount = Object.keys(achStore.unlocked).length

  const gameMenuModal = showGameMenu ? (
    <div className="backdrop" onClick={() => setShowGameMenu(false)}>
      <div
        className="game-menu-modal"
        data-testid="game-menu-modal"
        role="dialog"
        aria-label="遊戲選單"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="關閉" onClick={() => setShowGameMenu(false)}>
          ✕
        </button>
        <h2>☰ 我毒至打牌 · 選單</h2>
        <div className="game-menu-grid">
          {(isOnlineMatch || lanSession) && (
            <button
              type="button"
              className="game-menu-item"
              style={{ background: 'rgba(220, 38, 38, 0.25)', borderColor: '#f87171', color: '#fecaca' }}
              onClick={() => leaveActiveMatch(isOnlineMatch ? 'online_lobby' : 'home')}
              data-testid="menu-leave-match"
            >
              <span>🚪 退出對戰（走場返回{isOnlineMatch ? 'Online大廳' : '主頁'}）</span>
              <span>›</span>
            </button>
          )}
          <button
            type="button"
            className="game-menu-item"
            onClick={goHome}
          >
            <span>🏠 返回主頁（封面）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setDialog(true)
            }}
          >
            <span>🔄 開新局／切換玩法</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setAppTab('score')
            }}
          >
            <span>🧮 麻雀計數機（真人記數）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setAppTab('live')
            }}
          >
            <span>📷 實戰計算器（相機掃牌）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setShowShop(true)
            }}
          >
            <span>
              🛒 水晶商城{fbAuthUser ? `（💎 ${onlineCrystals.toLocaleString()}）` : '（需登入 Online）'}
            </span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setShowProfile(true)
            }}
            data-testid="menu-open-profile"
          >
            <span>📊 個人雀神檔案（戰績＆牌風卡）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setShowAchievements(true)
            }}
          >
            <span>🏆 成就與稱號牆（{unlockedCount} 已解鎖）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            data-testid="menu-open-faan-table"
            onClick={() => {
              setShowGameMenu(false)
              const v = view?.rules.variant
              setFaanTableVariant(v === 'taiwan' || v === 'paomazai' || v === 'riichi' ? v : 'hk')
            }}
          >
            <span>📖 新手計番表（規則速查）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={() => {
              setShowGameMenu(false)
              setShowSettings(true)
            }}
          >
            <span>⚙️ 顯示、AI 建議與牌枱主題</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            data-testid="menu-open-contact"
            onClick={() => {
              setShowGameMenu(false)
              setShowContact(true)
            }}
          >
            <span>📬 聯絡作者（回報／建議）</span>
            <span>›</span>
          </button>
          <button
            type="button"
            className="game-menu-item"
            onClick={toggleMuted}
          >
            <span>{muted ? '🔇 音效：已靜音（按此開啟）' : '🔊 音效：開啟中（按此靜音）'}</span>
            <span>{muted ? 'OFF' : 'ON'}</span>
          </button>
          <a
            className="game-menu-item"
            href="#tiles"
            target="_blank"
            rel="noreferrer"
            onClick={() => setShowGameMenu(false)}
          >
            <span>🀄 查看麻雀牌樣圖鑑</span>
            <span>↗</span>
          </a>
        </div>
      </div>
    </div>
  ) : null

  const toastOverlay =
    achToasts.length > 0 ? (
      <div className="ach-toast-stack" data-testid="ach-toast">
        {achToasts.map((a) => (
          <div key={a.id} className="ach-toast" onClick={() => setShowAchievements(true)}>
            <span className="ach-toast-icon">{a.icon}</span>
            <div>
              <div className="ach-toast-title">🏆 解鎖成就：{a.name}</div>
              <div className="ach-toast-sub">獲得稱號「{a.title}」— {a.desc}</div>
            </div>
          </div>
        ))}
      </div>
    ) : null

  const achievementsModal = showAchievements ? (
    <AchievementsModal
      store={achStore}
      onEquipTitle={equipTitle}
      onClose={() => setShowAchievements(false)}
    />
  ) : null

  const shopModal = showShop ? (
    <ShopModal
      crystals={onlineCrystals}
      isOnlineAuthed={Boolean(fbAuthUser)}
      shop={shop}
      shopPricing={shopPricing}
      currentTheme={uiPrefs.tableTheme}
      muted={muted}
      quality={uiPrefs.vfxQuality}
      reducedMotion={uiPrefs.reducedMotion}
      initialPreviewSkin={previewSkinParam}
      onBuy={buyShopItem}
      onEquip={equipShopItem}
      onRollGacha={handleRollGacha}
      onRedeemCode={handleRedeemCode}
      onOpenOnlineLogin={() => {
        setShowShop(false)
        setShowLanding(false)
        setShowOnlineLobby(true)
      }}
      onClose={() => {
        setShowShop(false)
        setPreviewSkinParam(null)
      }}
    />
  ) : null

  const questModal = (
    <QuestModal
      open={showQuests}
      isLoggedIn={Boolean(fbAuthUser)}
      playerStats={playerStats}
      ownedCosmetics={shop.owned}
      hasCheckin={onlineCheckinMs > 0}
      onClose={() => setShowQuests(false)}
      onOnlineCrystalsUpdate={(nextCrystals) => setOnlineCrystals(nextCrystals)}
      onClaimableCountChange={(cnt) => setClaimableQuestCount(cnt)}
      onRequireLogin={() => {
        setShowQuests(false)
        setShowLanding(false)
        setShowOnlineLobby(true)
      }}
    />
  )

  const availableThemes = TABLE_THEMES.filter((t) => !t.shopItemId || shop.owned.includes(t.shopItemId))
  const currentThemeObj = availableThemes.find((t) => t.id === uiPrefs.tableTheme) ?? TABLE_THEMES[0]

  const profileModal = showProfile ? (
    <ProfileModal
      playerName={
        fbAuthUser?.displayName ||
        fbAuthUser?.email?.split('@')[0] ||
        '本地雀友'
      }
      onlineTitle={onlineTitle || undefined}
      stats={playerStats}
      onlineCrystals={fbAuthUser ? onlineCrystals : null}
      ownedCosmeticsCount={shop.owned.length}
      unlockedAchievements={unlockedCount}
      totalAchievements={ACHIEVEMENTS.length}
      isLoggedIn={Boolean(fbAuthUser)}
      onOpenOnlineLogin={() => {
        setShowProfile(false)
        setShowLanding(false)
        setShowOnlineLobby(true)
      }}
      onClose={() => setShowProfile(false)}
    />
  ) : null

  const settingsModal = showSettings ? (
    <div className="backdrop" onClick={() => setShowSettings(false)}>
      <div className="settings-modal" data-testid="settings-modal" role="dialog" aria-label="顯示設定" onClick={(e) => e.stopPropagation()}>
        <button className="close" aria-label="關閉" onClick={() => setShowSettings(false)}>
          ✕
        </button>
        <h2>⚙️ 顯示、音效、電腦速度與主題</h2>
        <div className="settings-list">
          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <strong>🤖 單機電腦出牌速度</strong>
            <div className="sk-seg">
              {([
                [600, '⚡ 快 (0.6秒)'],
                [1500, '🚶 正常 (1.5秒)'],
                [2000, '🐢 慢 (2.0秒)'],
              ] as [BotSpeedMs, string][]).map(([ms, lbl]) => (
                <button
                  key={ms}
                  type="button"
                  className={uiPrefs.botSpeedMs === ms ? 'on' : ''}
                  onClick={() => updateUiPrefs({ botSpeedMs: ms })}
                  data-testid={`settings-botspeed-${ms}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <strong>🎧 獨立音量控制（音樂／牌聲特效／廣東話語音）</strong>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span style={{ minWidth: 92 }}>🎵 背景音樂</span>
              <input
                type="range"
                min={0}
                max={100}
                value={uiPrefs.bgmVolume}
                onChange={(e) => updateUiPrefs({ bgmVolume: Number(e.target.value) })}
                style={{ flex: 1 }}
                data-testid="slider-bgm-vol"
              />
              <span style={{ minWidth: 36, textAlign: 'right' }}>{uiPrefs.bgmVolume}%</span>
            </label>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span style={{ minWidth: 92 }}>🔊 牌聲特效</span>
              <input
                type="range"
                min={0}
                max={100}
                value={uiPrefs.sfxVolume}
                onChange={(e) => updateUiPrefs({ sfxVolume: Number(e.target.value) })}
                style={{ flex: 1 }}
                data-testid="slider-sfx-vol"
              />
              <span style={{ minWidth: 36, textAlign: 'right' }}>{uiPrefs.sfxVolume}%</span>
            </label>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span style={{ minWidth: 92 }}>🗣️ 廣東話語音</span>
              <input
                type="range"
                min={0}
                max={100}
                value={uiPrefs.voiceVolume}
                onChange={(e) => updateUiPrefs({ voiceVolume: Number(e.target.value) })}
                style={{ flex: 1 }}
                data-testid="slider-voice-vol"
              />
              <span style={{ minWidth: 36, textAlign: 'right' }}>{uiPrefs.voiceVolume}%</span>
            </label>
          </div>

          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong>🎨 牌枱與麻雀主題（{availableThemes.length} 款已解鎖）</strong>
              <select
                data-testid="theme-dropdown"
                value={uiPrefs.tableTheme}
                onChange={(e) => {
                  const nextTheme = e.target.value as UiPrefs['tableTheme']
                  updateUiPrefs({ tableTheme: nextTheme })
                  if (nextTheme === 'crystal_xmas') {
                    setShop((prev) => {
                      const ownsBundle =
                        prev.owned.includes('theme_crystal_xmas') ||
                        CRYSTAL_XMAS_SKIN.bundleItemIds.every((id) => prev.owned.includes(id))
                      if (!ownsBundle) return prev
                      const next: ShopStore = {
                        ...prev,
                        equippedTileSkin: 'crystal_xmas',
                        equippedSlamFx: 'crystal_xmas',
                        equippedWinFx: 'crystal_xmas',
                      }
                      saveShopStore(next)
                      return next
                    })
                  }
                }}
              >
                {availableThemes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} — {t.desc}
                  </option>
                ))}
              </select>
            </label>
            <span className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="swatch-dot" style={{ background: currentThemeObj.swatch, width: 14, height: 14 }} />
              {currentThemeObj.desc}
            </span>
          </div>

          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <strong>🔤 字體大小（長輩大字模式）</strong>
            <div className="sk-seg">
              {([['sm', '細字'], ['md', '中字（預設）'], ['lg', '大字（長輩）']] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={uiPrefs.fontSize === id ? 'on' : ''}
                  onClick={() => updateUiPrefs({ fontSize: id })}
                  data-testid={`settings-font-${id}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <strong>⏱️ 完局自動下一局倒數</strong>
            <div className="sk-seg">
              {([0, 5, 10, 15, 30] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={uiPrefs.autoNextDelay === sec ? 'on' : ''}
                  onClick={() => updateUiPrefs({ autoNextDelay: sec })}
                  data-testid={`settings-autonext-${sec}`}
                >
                  {sec === 0 ? '關閉' : `${sec}秒`}
                </button>
              ))}
            </div>
          </div>

          <div className="sk-modal-field" style={{ marginBottom: 4 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong>🧠 AI 輔助模式（一次設定自動記住）</strong>
              <select
                value={uiPrefs.disableAllAdvice ? 'off' : mode}
                onChange={(e) => {
                  const v = e.target.value as StudyMode
                  if (v === 'off') {
                    updateUiPrefs({ disableAllAdvice: true })
                    setMode('off')
                  } else {
                    updateUiPrefs({ disableAllAdvice: false })
                    setMode(v)
                  }
                }}
              >
                <option value="hints">提示模式（即時計算最佳出牌）</option>
                <option value="quiz">測驗模式（出牌後評分）</option>
                <option value="off">完全關閉（純實戰，零 AI 提示）</option>
              </select>
            </label>
          </div>

          <label style={{ opacity: uiPrefs.disableAllAdvice ? 0.55 : 1 }}>
            <input
              type="checkbox"
              data-testid="toggle-disable-highlight"
              checked={uiPrefs.disableAllAdvice || uiPrefs.disableHighlight}
              disabled={uiPrefs.disableAllAdvice}
              onChange={(e) => updateUiPrefs({ disableHighlight: e.target.checked })}
            />
            <span>
              <strong>關閉手牌「建議」高亮與上方橫幅</strong>
              <br />
              <span className="muted small">唔會喺牌面標記黃色「建議」</span>
            </span>
          </label>
          <label style={{ opacity: uiPrefs.disableAllAdvice ? 0.55 : 1 }}>
            <input
              type="checkbox"
              data-testid="toggle-show-study-panel"
              checked={!uiPrefs.disableAllAdvice && uiPrefs.showStudyPanel}
              disabled={uiPrefs.disableAllAdvice}
              onChange={(e) => updateUiPrefs({ showStudyPanel: e.target.checked })}
            />
            <span>
              <strong>顯示詳細 AI 分析表（期望分／進張表）</strong>
              <br />
              <span className="muted small">預設關閉，等畫面更專注打牌</span>
            </span>
          </label>
          <label style={{ opacity: uiPrefs.disableAllAdvice ? 0.55 : 1 }}>
            <input
              type="checkbox"
              checked={!uiPrefs.disableAllAdvice && uiPrefs.showDanger}
              disabled={uiPrefs.disableAllAdvice}
              onChange={(e) => {
                updateUiPrefs({ showDanger: e.target.checked })
                setShowDanger(e.target.checked)
              }}
            />
            <span>
              <strong>顯示手牌危險度色條</strong>
              <br />
              <span className="muted small">綠低危／黃中危／紅高危出銃風險</span>
            </span>
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="toggle-disable-waits"
              checked={uiPrefs.disableWaits}
              onChange={(e) => updateUiPrefs({ disableWaits: e.target.checked })}
            />
            <span>
              <strong>關閉叫糊（聽牌）與剩餘張數提示</strong>
              <br />
              <span className="muted small">不顯示聽邊幾隻牌與剩餘活張</span>
            </span>
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="toggle-disable-table-anim"
              checked={uiPrefs.disableTableAnim}
              onChange={(e) => updateUiPrefs({ disableTableAnim: e.target.checked })}
            />
            <span>
              <strong>關閉動態牌枱背景動畫（省電／護眼）</strong>
              <br />
              <span className="muted small">關閉九龍霓虹雨、銀河流星及皇朝祥雲背景動態</span>
            </span>
          </label>
          <div className="settings-track-row" style={{ margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong className="small">❄️ 特效畫質（穩跑 60fps 粒子密度預設）</strong>
            <div className="sk-seg" data-testid="vfx-quality-switcher">
              {(
                [
                  { id: 'high', label: '高畫質 (High)' },
                  { id: 'balanced', label: '平衡省電 (Balanced)' },
                ] as { id: VfxQuality; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={uiPrefs.vfxQuality === opt.id ? 'on' : ''}
                  data-testid={`vfx-quality-${opt.id}`}
                  onClick={() => updateUiPrefs({ vfxQuality: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label>
            <input
              type="checkbox"
              data-testid="toggle-reduced-motion"
              checked={uiPrefs.reducedMotion}
              onChange={(e) => updateUiPrefs({ reducedMotion: e.target.checked })}
            />
            <span>
              <strong>減弱動態效果（Reduced Motion 護眼模式）</strong>
              <br />
              <span className="muted small">收斂拍枱震屏幅度與曝光閃光，保留優雅冰晶呈現</span>
            </span>
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="toggle-squeeze-enabled"
              checked={uiPrefs.squeezeEnabled}
              onChange={(e) => updateUiPrefs({ squeezeEnabled: e.target.checked })}
            />
            <span>
              <strong>🀄 自摸掹牌特效（瓷音滑動＋漸進震動）</strong>
              <br />
              <span className="muted small">自摸食糊時開啟手搓掀牌特效；關閉後將直接顯示食糊按鈕</span>
            </span>
          </label>
          <label>
            <input type="checkbox" checked={muted} onChange={toggleMuted} />
            <span>
              <strong>靜音模式</strong>
              <br />
              <span className="muted small">關閉洗牌、碰、槓、天雷、成就及獎馬神抽音效</span>
            </span>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong>🌓 介面深淺色模式</strong>
            <button type="button" onClick={cycleTheme}>
              目前：{THEME_LABEL[theme]}（切換）
            </button>
          </div>
        </div>
        <div className="buttons">
          <button className="primary" onClick={() => setShowSettings(false)}>
            完成
          </button>
        </div>
      </div>
    </div>
  ) : null

  const topTabs = (
    <nav className="top-tabs" aria-label="模式切換">
      <button
        className={showLanding && !showLanLobby && !showOnlineLobby ? 'tab active' : 'tab'}
        onClick={goHome}
        data-testid="home-btn"
      >
        🏠 主頁
      </button>
      <button
        className={!showLanding && !showLanLobby && !showOnlineLobby && appTab === 'play' ? 'tab active' : 'tab'}
        onClick={() => {
          setShowLanLobby(false)
          setShowOnlineLobby(false)
          setShowLanding(false)
          setAppTab('play')
        }}
      >
        🀄 對戰
      </button>
      <button
        className={!showLanding && !showLanLobby && !showOnlineLobby && appTab === 'score' ? 'tab active' : 'tab'}
        onClick={() => {
          setShowLanLobby(false)
          setShowOnlineLobby(false)
          setShowLanding(false)
          setAppTab('score')
        }}
      >
        🧮 計數
      </button>
      <button
        className={!showLanding && !showLanLobby && !showOnlineLobby && appTab === 'live' ? 'tab active' : 'tab'}
        onClick={() => {
          setShowLanLobby(false)
          setShowOnlineLobby(false)
          setShowLanding(false)
          setAppTab('live')
        }}
      >
        📷 實戰
      </button>
      <button
        className="tab-theme"
        onClick={() => setShowSettings(true)}
        title="顯示、主題與 AI 設定"
        data-testid="settings-btn"
      >
        ⚙️
      </button>
    </nav>
  )

  if (!meta) return <div className="loading">{error ?? '載入中…'}</div>
  const persistentOnlineLobby =
    showOnlineLobby || isOnlineMatch ? (
      <div
        className={showOnlineLobby ? 'app' : undefined}
        style={showOnlineLobby ? undefined : { display: 'none' }}
      >
        {showOnlineLobby && topTabs}
        {showOnlineLobby && toastOverlay}
        <OnlineLobby
          ownedCosmetics={shop.owned}
          equipped={{
            winFx: shop.equippedWinFx,
            slamFx: shop.equippedSlamFx,
            squeezeFx: shop.equippedSqueezeFx,
            tileSkin: shop.equippedTileSkin,
            tableTheme: uiPrefs.tableTheme,
          }}
          onStartOnlineMatch={(session, initialView, initialRoom) => {
            setLanSession(session)
            setOnlineSession(session)
            setOnlineTurnDeadlineMs(session.turnDeadlineMs)
            setOnlineRoom(initialRoom)
            setIsOnlineMatch(true)
            setLanSeatNames(session.seatNames)
            setOnlineSeatWinFx(session.seatWinFx)
            setFullAuto(false)
            setAfkAuto(false)
            setTenpaiAuto(false)
            setShowOnlineLobby(false)
            setShowLanLobby(false)
            setShowLanding(false)
            setAppTab('play')
            setDialog(false)
            setShowResult(false)
            setShowHorseGacha(false)
            setSelected(null)
            setView(initialView)
            setShuffleSeq((n) => n + 1)
          }}
          onReceiveOnlineView={(nextView, seatNames, seatWinFx, deadline, room) => {
            setLanSeatNames(seatNames)
            setOnlineSeatWinFx(seatWinFx)
            setOnlineRoom(room)
            setOnlineTurnDeadlineMs(deadline)
            setView(nextView)
            if (!nextView.result) {
              setShowResult(false)
            }
          }}
          onReceiveOnlineRoom={(room) => {
            setOnlineRoom(room)
            if (!room.started) {
              setShowResult(false)
              setShowOnlineLobby(true)
            }
          }}
          onConnectionStatusChange={setOnlineConnStatus}
          onTableEvent={handleTableEvent}
          onOnlineCrystalsUpdate={(c) => setOnlineCrystals(c)}
          onOnlineTitleUpdate={(t) => setOnlineTitle(t)}
          recentOpponents={playerStats.recentOpponents}
          initialJoinCode={pendingJoinRoom}
          onConsumedJoinCode={() => {
            setPendingJoinRoom(null)
            try {
              const u = new URL(window.location.href)
              if (u.searchParams.has('joinRoom')) {
                u.searchParams.delete('joinRoom')
                window.history.replaceState({}, '', u.pathname + u.search + u.hash)
              }
            } catch {
              // ignore
            }
          }}
          onBack={() => {
            setShowOnlineLobby(false)
            setShowLanding(true)
          }}
        />
        {showOnlineLobby && achievementsModal}
        {showOnlineLobby && questModal}
        {showOnlineLobby && settingsModal}
      </div>
    ) : null

  if (showOnlineLobby) {
    return <>{persistentOnlineLobby}</>
  }
  if (showLanLobby) {
    return (
      <div className="app">
        {topTabs}
        {toastOverlay}
        <LanLobby
          onStartLanMatch={(session, initialView) => {
            setLanSession(session)
            setIsOnlineMatch(false)
            setLanSeatNames(session.seatNames)
            setFullAuto(false)
            setAfkAuto(false)
            setShowLanLobby(false)
            setShowLanding(false)
            setAppTab('play')
            setDialog(false)
            setShowResult(false)
            setShowHorseGacha(false)
            setSelected(null)
            setView(initialView)
            setShuffleSeq((n) => n + 1)
          }}
          onReceiveLanView={(nextView, seatNames) => {
            setLanSeatNames(seatNames)
            setView(nextView)
          }}
          onTableEvent={handleTableEvent}
          onBack={() => {
            setShowLanLobby(false)
            setShowLanding(true)
          }}
        />
        {achievementsModal}
        {settingsModal}
      </div>
    )
  }
  if (showLanding) {
    return (
      <div className="app">
        {topTabs}
        {toastOverlay}
        <LandingPage
          hasActiveGame={Boolean(view && !view.result)}
          achStore={achStore}
          crystals={fbAuthUser ? onlineCrystals : null}
          lastCheckinMs={onlineCheckinMs}
          checkinReward={shopPricing.economy.checkinReward}
          claimableQuestCount={claimableQuestCount}
          onOpenQuests={() => setShowQuests(true)}
          onClaimCheckin={() => void handleOnlineDailyCheckin()}
          announcements={globalAnnouncements}
          maintenanceMode={systemConfig?.maintenanceMode}
          maintenanceMessage={systemConfig?.maintenanceMessage}
          fontSize={uiPrefs.fontSize}
          onChangeFontSize={(fontSize) => updateUiPrefs({ fontSize })}
          loggedInName={fbAuthUser ? (onlineDisplayName || '雀神玩家') : null}
          updateInfo={updateInfo}
          onDismissUpdate={() => setUpdateInfo(null)}
          onResumeGame={() => {
            setShowLanding(false)
            setAppTab('play')
            setDialog(false)
          }}
          onStartNewGame={() => {
            setShowLanding(false)
            setAppTab('play')
            setDialog(true)
          }}
          onOpenOnline={() => {
            setShowLanding(false)
            setShowLanLobby(false)
            setShowOnlineLobby(true)
          }}
          onOpenLan={() => {
            setShowLanding(false)
            setShowLanLobby(true)
          }}
          onOpenLive={() => {
            setShowLanding(false)
            setAppTab('live')
          }}
          onOpenScorekeeper={() => {
            setShowLanding(false)
            setAppTab('score')
          }}
          onOpenAchievements={() => setShowAchievements(true)}
          onOpenProfile={() => setShowProfile(true)}
          onOpenShop={() => setShowShop(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenFaanTable={() => setFaanTableVariant('hk')}
          onOpenContact={() => setShowContact(true)}
        />
        {achievementsModal}
        {profileModal}
        {shopModal}
      {questModal}
        {settingsModal}
        {showContact && (
          <ContactAuthorModal
            onClose={() => setShowContact(false)}
            onOpenOnlineLogin={() => {
              setShowLanding(false)
              setShowLanLobby(false)
              setShowOnlineLobby(true)
            }}
          />
        )}
        {faanTableVariant && (
          <FaanTableModal initialVariant={faanTableVariant} onClose={() => setFaanTableVariant(null)} />
        )}
      </div>
    )
  }
  if (appTab === 'score') {
    return (
      <div className="app">
        {topTabs}
        {toastOverlay}
        <Scorekeeper />
        {achievementsModal}
        {shopModal}
      {questModal}
        {settingsModal}
      </div>
    )
  }
  if (appTab === 'live') {
    return (
      <div className="app">
        {topTabs}
        {toastOverlay}
        <LiveCalculator />
        {achievementsModal}
        {shopModal}
      {questModal}
        {settingsModal}
      </div>
    )
  }
  if (dialog || !view)
    return (
      <div className="app">
        {topTabs}
        {toastOverlay}
        <NewGameDialog
          meta={meta}
          onStart={start}
          onCancel={view ? () => setDialog(false) : undefined}
          onBenchmark={startBenchmark}
          benchmarkLabel={benchmarkButtonLabel(progress)}
          benchmarkDone={progress?.next === null}
          uiPrefs={uiPrefs}
          onUpdateUiPrefs={updateUiPrefs}
          onOpenFaanTable={(v) =>
            setFaanTableVariant(v === 'taiwan' || v === 'paomazai' || v === 'riichi' ? v : 'hk')
          }
        />
        {achievementsModal}
        {shopModal}
      {questModal}
        {settingsModal}
        {faanTableVariant && (
          <FaanTableModal initialVariant={faanTableVariant} onClose={() => setFaanTableVariant(null)} />
        )}
      </div>
    )

  const obs = view.observation
  const myDisplayName = achStore.equippedTitle ? `你「${achStore.equippedTitle}」` : '你'
  const names = (s: number) => {
    if (lanSeatNames && lanSeatNames[s]) {
      return s === view.human ? `${lanSeatNames[s]}（你）` : lanSeatNames[s]
    }
    if (s === view.human) return myDisplayName
    const p = personaForSeat(s, view.human, view.rules.variant === 'two_player', shop.equippedBossAi)
    return `${p.icon} ${p.name}`
  }
  const canDiscard = humanToAct && view.legal.some((l) => isDiscard(l.action))
  const danger = adviceEnabled && (uiPrefs.showDanger || showDanger) ? hints?.danger?.tiles : undefined
  const showStudy = adviceEnabled && uiPrefs.showStudyPanel
  const showHighlightBanner = adviceEnabled && !uiPrefs.disableHighlight && effectiveMode === 'hints' && humanToAct
  const strategyRec = adviceEnabled && hints ? rankMovesForVariant(hints, view) : null
  const bestMove = showHighlightBanner ? (strategyRec?.bestMove ?? null) : null
  const recommendedTile = bestMove && isDiscard(bestMove.action) ? bestMove.action : null
  const claim = obs.claim
  // Only trigger Tenpai aura & Tenpai auto-custody prompt when at least 1 live winning tile remains (絕章唔彈出!)
  const hasLiveCurrentWaits = Boolean(view.waits?.some((w) => w.left > 0))
  const hasLiveDiscardWaits =
    humanToAct &&
    obs.phase === 'turn' &&
    Boolean(view.discard_waits) &&
    Object.values(view.discard_waits ?? {}).some((list) => list.some((w) => w.left > 0))
  const isTenpaiNow = !view.result && (hasLiveCurrentWaits || hasLiveDiscardWaits)
  const showTenpaiPrompt = !isOnlineMatch && isTenpaiNow && !tenpaiAuto && !afkAuto && tenpaiDismissedId !== view.id

  // Trigger manual "甩牌 / 搓牌" on BOTH self-draw winning tiles (34/104) AND live Tenpai draws (叫糊摸牌)!
  // On a draw turn (14 tiles / 17 in Taiwan), WASM sets view.waits = [] and puts pre-draw waits in discard_waits[last_drawn].
  const selfDrawWinAction = view.legal.find((l) => l.action === 34 || l.action === 104)?.action ?? null
  const preDrawWaits =
    obs.last_drawn !== null ? view.discard_waits?.[String(obs.last_drawn)] : undefined
  const wasTenpaiBeforeDraw = Boolean(preDrawWaits?.some((w) => w.left > 0))
  const canSelfDrawWin =
    !view.result &&
    humanToAct &&
    obs.phase === 'turn' &&
    obs.last_drawn !== null &&
    selfDrawWinAction !== null
  const canTenpaiSqueezeDraw =
    !view.result &&
    humanToAct &&
    obs.phase === 'turn' &&
    obs.last_drawn !== null &&
    (hasLiveCurrentWaits || wasTenpaiBeforeDraw)
  const myOnlineSeat =
    isOnlineMatch && onlineRoom && onlineSession
      ? onlineRoom.seats.find((s) => s.uid === onlineSession.myUid) ?? onlineRoom.seats[onlineSession.mySeat]
      : null
  const serverOnlineAfk = Boolean(isOnlineMatch && myOnlineSeat?.afk)
  const isAfkActive = isOnlineMatch ? serverOnlineAfk : afkAuto
  const showSqueezeModal =
    uiPrefs.squeezeEnabled &&
    (canSelfDrawWin || canTenpaiSqueezeDraw) &&
    !tenpaiAuto &&
    !fullAuto &&
    !isAfkActive &&
    squeezedKey !== decisionKey

  const tableShakeClass = [
    slamNotice
      ? slamNotice.slamFx === 'crystal_xmas' ||
        slamNotice.slamFx === 'santa_sleigh' ||
        isGodotSlam(slamNotice.slamFx)
        ? 'table'
        : slamNotice.slamFx === 'thor'
          ? 'table shake-slam-thor'
          : 'table shake-slam'
      : fx
        ? fx.kind === 'pung'
          ? 'table shake-sm'
          : fx.kind === 'kong' || fx.kind === 'ckong' || fx.kind === 'akong'
            ? 'table shake-md'
            : 'table shake-shatter'
        : 'table',
    isTenpaiNow ? `tenpai-aura sq-aura-${shop.equippedSqueezeFx}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const seatEdge = (s: number, pos: Position) => (
    <SeatEdge
      key={`e${s}`}
      obs={obs}
      seat={s}
      position={pos}
      name={names(s)}
      revealed={view.hands?.[s]}
      delta={view.result?.deltas[s]}
    />
  )
  return (
    <>
      {persistentOnlineLobby}
      <div className="app in-game">
      {toastOverlay}
      {error && <div className="error">{error}</div>}
      <main className={showStudy ? 'layout' : 'layout no-study'}>
        <section
          className={`${tableShakeClass}${!uiPrefs.reducedMotion && fx && fx.skin === 'crystal_xmas' && view.result ? ' crystal-win-lift' : ''}`}
          ref={tableRef}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || uiPrefs.tableTheme !== 'crystal_xmas' || uiPrefs.reducedMotion || !tableRef.current) return
            const rect = tableRef.current.getBoundingClientRect()
            if (rect.width <= 0 || rect.height <= 0) return
            const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2
            const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2
            tableRef.current.style.setProperty('--crystal-px', `${(nx * 2.2).toFixed(2)}px`)
            tableRef.current.style.setProperty('--crystal-py', `${(ny * 2.2).toFixed(2)}px`)
          }}
        >
          {!uiPrefs.disableTableAnim && (
            <TableThemeCanvas
              theme={uiPrefs.tableTheme}
              tableFrostIntensity={
                fx && view.result
                  ? fx.winTier === 3
                    ? 1
                    : fx.winTier === 2
                      ? 0.8
                      : 0.55
                  : isTenpaiNow
                    ? 0.55
                    : 0
              }
              activeSeat={
                view.observation.current_player === null || view.result
                  ? -1
                  : (view.observation.current_player - view.human + 4) % 4
              }
              quality={uiPrefs.vfxQuality}
              reducedMotion={uiPrefs.reducedMotion}
            />
          )}
          {shuffleSeq > 0 && (
            <ShuffleVortex seq={shuffleSeq} muted={muted} onDone={() => setShuffleSeq(0)} />
          )}
          <ActionFxOverlay
            fx={fx}
            muted={muted}
            quality={uiPrefs.vfxQuality}
            reducedMotion={uiPrefs.reducedMotion}
            onSkip={() => {
              setFx(null)
              if (view.result) {
                const hasHorses = Boolean(view.result.horses && view.result.horses.tiles.length > 0)
                if (hasHorses) {
                  setShowHorseGacha(true)
                } else {
                  setShowResult(true)
                }
              }
            }}
          />
          <PropThrowCanvas throws={activeProps} />
          {chatBubble && (
            <div className="chat-bubble-toast" data-testid="chat-bubble">
              <span className="chat-bubble-sender">💬 {chatBubble.senderName}：</span>
              <span>{chatBubble.text}</span>
            </div>
          )}
          {slamNotice && (
            <>
              {slamNotice.slamFx === 'santa_sleigh' ? (
                <SantaSleighSlamCanvas
                  key={slamNotice.id}
                  muted={muted}
                  quality={uiPrefs.vfxQuality}
                  reducedMotion={uiPrefs.reducedMotion}
                />
              ) : isGodotSlam(slamNotice.slamFx) ? (
                <GodotSlamCanvas
                  key={slamNotice.id}
                  skin={slamNotice.slamFx}
                  muted={muted}
                  quality={uiPrefs.vfxQuality}
                  reducedMotion={uiPrefs.reducedMotion}
                />
              ) : (
                <SlamFxCanvas key={slamNotice.id} skin={slamNotice.slamFx ?? 'default'} />
              )}
              <div
                className={`slam-banner-toast slam-${slamNotice.slamFx ?? 'default'}`}
                data-testid="slam-banner"
              >
                {slamNotice.slamFx === 'duck'
                  ? `🦆 ${slamNotice.senderName} 撳爆尖叫鴨！`
                  : slamNotice.slamFx === 'bubble_heart'
                    ? `🫧 ${slamNotice.senderName} 拍出泡泡心心！`
                    : slamNotice.slamFx === 'fire'
                      ? `🔥 ${slamNotice.senderName} 烈火翻枱！`
                      : slamNotice.slamFx === 'thor'
                        ? `⚡ ${slamNotice.senderName} 雷神劈枱！`
                        : slamNotice.slamFx === 'parlor_bell'
                          ? `🔔 ${slamNotice.senderName} 拍響麻雀館銅鐘！`
                          : slamNotice.slamFx === 'emp_pulse'
                            ? `📡 ${slamNotice.senderName} 釋放 EMP 震波！`
                            : slamNotice.slamFx === 'buddha_palm'
                              ? `🖐️ ${slamNotice.senderName} 使出如來神掌！`
                              : slamNotice.slamFx === 'gold_bars'
                                ? `🪙 ${slamNotice.senderName} All-In 砸金磚！`
                                : slamNotice.slamFx === 'cha_chaan_teng'
                                  ? `🧋 ${slamNotice.senderName} 飛出菠蘿油凍檸茶！`
                                  : slamNotice.slamFx === 'crystal_xmas'
                                    ? `❄️ ${slamNotice.senderName} 擊出冰晶寒霜震波！`
                                    : slamNotice.slamFx === 'santa_sleigh'
                                      ? `🎅 ${slamNotice.senderName} 騎馴鹿「啪！」撞爆麻雀枱！`
                                      : `💥 ${slamNotice.senderName} 狠狠拍枱！`}
              </div>
            </>
          )}
          {tenpaiStampVisible && (
            <div className="tenpai-entry-stamp" data-testid="tenpai-entry-stamp">
              🎯 叫糊！
            </div>
          )}
          <header className="table-head">
            <h1>
              {view.rules.variant === 'taiwan'
                ? '台灣16張'
                : view.rules.variant === 'paomazai'
                  ? '跑馬仔（碰槓）'
                  : view.rules.variant === 'two_player'
                    ? '二人麻雀（1v1）'
                    : view.rules.variant === 'riichi'
                      ? '日本麻雀（立直）'
                      : '香港麻雀'}
            </h1>
            <span className="info">
              <strong data-testid="table-crystals">
                {isOnlineMatch
                  ? `🌐 Online · 💎 ${onlineCrystals.toLocaleString()} · 零提示 · `
                  : fbAuthUser
                    ? `💎 ${onlineCrystals.toLocaleString()} · `
                    : '👤 訪客模式 · '}
              </strong>
              {benchmark && view.benchmark_index !== null && (
                <strong data-testid="benchmark-header">{benchmarkHeader(view.benchmark_index)} · </strong>
              )}
              {lanSession?.stakeLabel && (
                <strong>💰 {lanSession.stakeLabel} · </strong>
              )}
              {view.rules.variant === 'paomazai'
                ? lanSession?.stakeLabel
                  ? '無花 · 唔俾上'
                  : '二十蚊四十蚊 · 無花 · 唔俾上'
                : view.rules.variant === 'two_player'
                  ? `萬子＋番子64張 · 起糊 ${view.rules.min_faan} 番`
                  : view.rules.variant === 'riichi'
                    ? `${WINDS[view.rules.prevailing_wind]}場 · 1 飜起糊 · 無花`
                    : view.rules.variant === 'taiwan'
                      ? `${WINDS[view.rules.prevailing_wind]}圈 · 起胡 ${view.rules.min_faan} 台`
                      : `${WINDS[view.rules.prevailing_wind]}圈 · 起糊 ${view.rules.min_faan} 番`}{' '}
              · 你坐{WINDS[view.human]}
              {view.rules.variant === 'paomazai' && view.kong_deltas && view.kong_deltas[view.human] !== 0 && (
                <>
                  {' '}· 本局槓錢{' '}
                  {view.kong_deltas[view.human] > 0
                    ? `+$${view.kong_deltas[view.human]}`
                    : `-$${Math.abs(view.kong_deltas[view.human])}`}
                </>
              )}
              {view.rules.variant === 'paomazai' && view.rules.self_draw_only && <> · 只限自摸</>}
              {view.rules.variant === 'paomazai' && view.horse_ev && view.horse_ev.count > 0 && (
                <>
                  {' '}· 🐴{view.horse_ev.count}馬(中率{Math.round(view.horse_ev.hit_prob * 100)}% 自摸均收$
                  {Math.round(view.horse_ev.expected_self_draw)})
                </>
              )}
              {series && !benchmark && (getSeriesOption(series.mode).totalHands === null || (getSeriesOption(series.mode).totalHands ?? 1) > 1) && (
                <>
                  {' '}· 第 {series.handNumber}
                  {getSeriesOption(series.mode).totalHands !== null ? `/${getSeriesOption(series.mode).totalHands}` : ''} 局 · 總計{' '}
                  {view.rules.variant === 'paomazai'
                    ? `${series.totals[0] > 0 ? '+' : series.totals[0] < 0 ? '-' : ''}$${Math.abs(series.totals[0])}`
                    : `${series.totals[0] > 0 ? '+' : ''}${series.totals[0]}`}
                </>
              )}
            </span>
            <span className="header-buttons">
              {view.result && !showResult && <button onClick={() => setShowResult(true)}>結果</button>}
              {view.result && !benchmark && (
                <button className="primary" onClick={playNextHand}>
                  下一局
                </button>
              )}
              <button
                onClick={() => setShowSettings(true)}
                title="AI 建議與主題設定"
                data-testid="ingame-settings-btn"
              >
                ⚙️
              </button>
              <button
                className="all-in-one-btn"
                onClick={() => setShowGameMenu(true)}
                data-testid="game-menu-btn"
              >
                ☰ 選單
              </button>
            </span>
          </header>
          {(view.rules.variant === 'two_player' ? [0, 1] : [0, 1, 2, 3]).map((s) => {
            const pos: Position =
              view.rules.variant === 'two_player'
                ? s === view.human
                  ? 0
                  : 2
                : (relativeSeat(s, view.human) as Position)
            return pos === 0 ? null : seatEdge(s, pos)
          })}
          {(view.rules.variant === 'two_player' ? [0, 1] : [0, 1, 2, 3]).map((s) => {
            const pos: Position =
              view.rules.variant === 'two_player'
                ? s === view.human
                  ? 0
                  : 2
                : (relativeSeat(s, view.human) as Position)
            return <River key={`r${s}`} obs={obs} seat={s} position={pos} />
          })}
          <div className="center">
            <Wall left={obs.wall_remaining} />
            {/* Fixed slots: they keep their space when empty, so nothing moves. */}
            <div className={`claim${claim ? ' active' : ' empty'}`}>
              {claim ? (
                <>
                  <span className="claim-label">
                    {WINDS[claim[1]]}家{obs.phase === 'rob' ? '槓' : '打出'}
                  </span>
                  <span className="claim-tile-pop">
                    <Tile tile={claim[0]} size="lg" highlight />
                  </span>
                </>
              ) : (
                <Tile size="sm" faceDown />
              )}
            </div>
            <div
              className={
                !view.result && !humanToAct && obs.current_player !== null && (obs.phase === 'claim' || obs.phase === 'rob')
                  ? 'thinking thinking-claim'
                  : 'muted thinking'
              }
            >
              {!view.result && !humanToAct && obs.current_player !== null
                ? obs.phase === 'claim' || obs.phase === 'rob'
                  ? `⚡ ${names(obs.current_player)} 正在考慮 碰／槓／食糊…`
                  : `${names(obs.current_player)} 思考出牌中…`
                : '\u00a0'}
            </div>
          </div>
          <div className="mine">
            <div className="mine-overlay-stack mine-overlay-status">
              {isAfkActive && (
                <div className="afk-banner" data-testid="afk-banner">
                  <span>
                    {isOnlineMatch
                      ? '🤖 伺服器掛機託管中（直摸直打・有糊即食）'
                      : '🤖 掛機託管中（摸打・不碰不上・有糊即食）'}
                  </span>
                  <button
                    type="button"
                    data-testid="cancel-afk-btn"
                    onClick={() => {
                      setAfkAuto(false)
                      if (isOnlineMatch) {
                        onlineSession?.sendCancelAfk?.()
                      }
                    }}
                  >
                    取消託管
                  </button>
                </div>
              )}
              {showTenpaiPrompt && (
                <div className="tenpai-prompt-banner" data-testid="tenpai-prompt-banner">
                  <span>🎯 已叫糊！要唔要開啟叫糊託管？（有糊自動食・自動摸打）</span>
                  <span className="tenpai-prompt-btns">
                    <button type="button" className="accept" onClick={() => setTenpaiAuto(true)}>
                      ✅ 開啟託管
                    </button>
                    <button type="button" className="dismiss" onClick={() => setTenpaiDismissedId(view.id)}>
                      唔使
                    </button>
                  </span>
                </div>
              )}
            </div>
            {showChatMenu && (
              <div className="quick-chat-popover" data-testid="quick-chat-popover">
                <div className="quick-chat-head">
                  <strong>💬 快速語音聊天（⭐ 可置頂最多 6 句）</strong>
                  <button type="button" className="small" onClick={() => setShowChatMenu(false)}>
                    ✕
                  </button>
                </div>
                <div className="quick-chat-list">
                  {uiPrefs.pinnedQuickChats.length > 0 && (
                    <div className="quick-chat-pack-group" data-testid="pinned-quick-chats">
                      <div className="quick-chat-pack-head">⭐ 常用置頂（{uiPrefs.pinnedQuickChats.length}/6）</div>
                      {uiPrefs.pinnedQuickChats.map((phrase) => (
                        <div key={`pin-${phrase}`} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="quick-chat-item pack-phrase"
                            style={{ flex: 1 }}
                            onClick={() => triggerQuickChat(phrase)}
                          >
                            <span className="quick-chat-num">⭐</span> {phrase}
                          </button>
                          <button
                            type="button"
                            className="small"
                            title="取消置頂"
                            onClick={() =>
                              updateUiPrefs({
                                pinnedQuickChats: uiPrefs.pinnedQuickChats.filter((p) => p !== phrase),
                              })
                            }
                            style={{ padding: '4px 6px', fontSize: 11 }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {QUICK_CHAT_PHRASES.map((phrase, idx) => {
                    const isPinned = uiPrefs.pinnedQuickChats.includes(phrase)
                    const togglePin = () => {
                      if (isPinned) {
                        updateUiPrefs({ pinnedQuickChats: uiPrefs.pinnedQuickChats.filter((p) => p !== phrase) })
                      } else if (uiPrefs.pinnedQuickChats.length < 6) {
                        updateUiPrefs({ pinnedQuickChats: [...uiPrefs.pinnedQuickChats, phrase] })
                      }
                    }
                    return (
                      <div key={phrase} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <button
                          type="button"
                          className="quick-chat-item"
                          style={{ flex: 1 }}
                          onClick={() => triggerQuickChat(phrase)}
                        >
                          <span className="quick-chat-num">{idx + 1}.</span> {phrase}
                        </button>
                        <button
                          type="button"
                          className="small"
                          title={isPinned ? '已置頂（點擊取消）' : '置頂到常用欄（最多 6 句）'}
                          onClick={togglePin}
                          style={{
                            padding: '4px 6px',
                            fontSize: 12,
                            opacity: isPinned ? 1 : 0.55,
                            color: isPinned ? '#facc15' : undefined,
                          }}
                        >
                          {isPinned ? '★' : '☆'}
                        </button>
                      </div>
                    )
                  })}
                  {unlockedVoicePackPhrases(shop).map((pack) => (
                    <div key={pack.packName} className="quick-chat-pack-group">
                      <div className="quick-chat-pack-head">
                        {pack.icon} {pack.packName}
                      </div>
                      {pack.phrases.map((phrase, pIdx) => {
                        const isPinned = uiPrefs.pinnedQuickChats.includes(phrase)
                        const togglePin = () => {
                          if (isPinned) {
                            updateUiPrefs({ pinnedQuickChats: uiPrefs.pinnedQuickChats.filter((p) => p !== phrase) })
                          } else if (uiPrefs.pinnedQuickChats.length < 6) {
                            updateUiPrefs({ pinnedQuickChats: [...uiPrefs.pinnedQuickChats, phrase] })
                          }
                        }
                        return (
                          <div key={`${pack.packName}-${pIdx}`} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              className="quick-chat-item pack-phrase"
                              style={{ flex: 1 }}
                              onClick={() => triggerQuickChat(phrase)}
                            >
                              <span className="quick-chat-num">{pack.icon}</span> {phrase}
                            </button>
                            <button
                              type="button"
                              className="small"
                              title={isPinned ? '已置頂（點擊取消）' : '置頂到常用欄（最多 6 句）'}
                              onClick={togglePin}
                              style={{
                                padding: '4px 6px',
                                fontSize: 12,
                                opacity: isPinned ? 1 : 0.55,
                                color: isPinned ? '#facc15' : undefined,
                              }}
                            >
                              {isPinned ? '★' : '☆'}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mine-overlay-stack">
              {!benchmark && !isOnlineMatch && !uiPrefs.disableWaits && !view.result && (
                <WaitBar
                  variant={view.rules.variant ?? 'hk'}
                  waits={view.waits}
                  discardWaits={humanToAct && obs.phase === 'turn' ? view.discard_waits : undefined}
                  selectedTile={selected}
                />
              )}
              {showHighlightBanner && (
                <div className="rec-banner" data-testid="rec-banner">
                  {bestMove ? (
                    <>
                      <span className="rec-banner-text" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <strong>★ 建議：{bestMove.label}</strong>
                          {strategyRec?.tag && (
                            <span className="rec-strategy-tag">{strategyRec.tag}</span>
                          )}
                          <span className="rec-banner-stats">
                            {view.rules.variant === 'paomazai' ? (
                              <>
                                期望{' '}
                                {bestMove.mean >= 0
                                  ? `+$${bestMove.mean.toFixed(1)}`
                                  : `-$${Math.abs(bestMove.mean).toFixed(1)}`}
                                {view.horse_ev && view.horse_ev.count > 0 ? '（含馬）' : ''} · 勝{' '}
                                {Math.round(bestMove.win_rate * 100)}% · 銃/槓 {Math.round(bestMove.deal_in_rate * 100)}%
                              </>
                            ) : view.rules.variant === 'riichi' ? (
                              <>
                                期望 {bestMove.mean >= 0 ? `+${Math.round(bestMove.mean)}` : Math.round(bestMove.mean)}點 · 勝{' '}
                                {Math.round(bestMove.win_rate * 100)}% · 銃 {Math.round(bestMove.deal_in_rate * 100)}%
                              </>
                            ) : (
                              <>
                                期望 {bestMove.mean >= 0 ? `+${bestMove.mean.toFixed(1)}` : bestMove.mean.toFixed(1)} · 勝{' '}
                                {Math.round(bestMove.win_rate * 100)}% · 銃 {Math.round(bestMove.deal_in_rate * 100)}%
                              </>
                            )}
                          </span>
                        </span>
                        {strategyRec?.coach?.headline && (
                          <span
                            data-testid="rec-coach-headline"
                            style={{ fontSize: '0.84em', color: '#fef08a', opacity: 0.95, lineHeight: 1.35 }}
                          >
                            💡 {strategyRec.coach.headline}
                          </span>
                        )}
                        {strategyRec?.coach?.warnings?.[0] && (
                          <span
                            style={{ fontSize: '0.8em', color: '#fca5a5', lineHeight: 1.3 }}
                          >
                            {strategyRec.coach.warnings[0]}
                          </span>
                        )}
                      </span>
                      <button
                        className="rec-banner-btn"
                        disabled={busy}
                        onClick={() => act(bestMove.action)}
                      >
                        跟建議出
                      </button>
                    </>
                  ) : hintsLoading ? (
                    <span className="rec-banner-text">★ 教練深度模擬分析中…</span>
                  ) : null}
                </div>
              )}
            </div>
            <div className="table-tools-bar">
              {isOnlineMatch && (
                <>
                  <button
                    type="button"
                    className="auto-pill"
                    onClick={() => onlineSession?.reconnectNow?.()}
                    data-testid="online-ingame-reconnect"
                    title="查看連線狀態，點擊可立即手動重連並同步牌枱"
                    style={
                      onlineConnStatus === 'connected'
                        ? { background: 'rgba(34,197,94,0.18)', borderColor: '#4ade80', color: '#bbf7d0' }
                        : onlineConnStatus === 'reconnecting'
                          ? { background: 'rgba(245,158,11,0.25)', borderColor: '#fbbf24', color: '#fde68a' }
                          : { background: 'rgba(220,38,38,0.28)', borderColor: '#f87171', color: '#fecaca' }
                    }
                  >
                    {onlineConnStatus === 'connected'
                      ? '🟢 已連線 · 🔄重連'
                      : onlineConnStatus === 'reconnecting'
                        ? '🟡 重連中…'
                        : '🔴 已斷線 · 🔄重連'}
                  </button>
                  <button
                    type="button"
                    className="auto-pill"
                    onClick={() => leaveActiveMatch('online_lobby')}
                    data-testid="online-ingame-leave"
                    style={{ background: 'rgba(220,38,38,0.28)', borderColor: '#f87171', color: '#fecaca', fontWeight: 800 }}
                  >
                    🚪 走場
                  </button>
                </>
              )}
              {lanSession && humanToAct && lanCountdown !== null && !isAfkActive && (
                <span className={lanCountdown <= 3 ? 'lan-timer-pill urgent' : 'lan-timer-pill'}>
                  ⏱️ {lanCountdown}s
                </span>
              )}
              {(!lanSession || (isOnlineMatch && onlineSession?.isSuperadmin)) && (
                <button
                  type="button"
                  className={fullAuto ? 'auto-pill on' : 'auto-pill'}
                  onClick={() => setFullAuto((v) => !v)}
                  data-testid="toggle-full-auto"
                >
                  🤖 {fullAuto ? '全自動中' : isOnlineMatch ? '👑 全自動' : '全自動'}
                </button>
              )}
              {(tenpaiAuto || (isTenpaiNow && tenpaiDismissedId === view.id)) && (
                <button
                  type="button"
                  className={tenpaiAuto ? 'auto-pill on' : 'auto-pill'}
                  onClick={() => setTenpaiAuto((v) => !v)}
                  data-testid="toggle-tenpai-auto"
                >
                  🎯 {tenpaiAuto ? '叫糊託管中' : '叫糊託管'}
                </button>
              )}
              <button
                type="button"
                className={showChatMenu ? 'auto-pill on' : 'auto-pill'}
                onClick={() => setShowChatMenu((v) => !v)}
                data-testid="open-quick-chat"
              >
                💬 語音
              </button>
              <button
                type="button"
                className="auto-pill slam-btn"
                disabled={slamCooldown > 0}
                onClick={triggerTableSlam}
                data-testid="table-slam-btn"
              >
                💥 {slamCooldown > 0 ? `拍枱 (${slamCooldown}s)` : '拍枱'}
              </button>
              <button
                type="button"
                className={showPropMenu ? 'auto-pill on' : 'auto-pill'}
                disabled={propCooldown > 0}
                onClick={() => {
                  setShowChatMenu(false)
                  setShowPropMenu((v) => !v)
                }}
                data-testid="open-prop-picker"
              >
                🎯 {propCooldown > 0 ? `掟道具 (${propCooldown}s)` : isOnlineMatch ? '掟道具 50💎' : '掟道具'}
              </button>
            </div>
            {showPropMenu && (
              <div className="prop-picker-popover" data-testid="prop-picker-popover">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13, color: '#fde047' }}>🎯 牌枱互動道具（每次 50 💎）</strong>
                  <button type="button" className="small" onClick={() => setShowPropMenu(false)}>
                    ✕
                  </button>
                </div>
                <div className="prop-picker-grid">
                  {(
                    [
                      { id: 'tomato', label: '🍅 掟蕃茄' },
                      { id: 'rose', label: '🌹 送玫瑰' },
                      { id: 'cash', label: '💸 撒銀紙' },
                      { id: 'lemon_tea', label: '🧋 凍檸茶' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`prop-pick-btn ${selectedProp === p.id ? 'active' : ''}`}
                      onClick={() => setSelectedProp(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="small muted" style={{ marginTop: 8 }}>
                  {isOnlineMatch
                    ? `揀目標對手即時掟出（剩餘 Online 💎 ${onlineCrystals.toLocaleString()}）：`
                    : '揀目標對手即時掟出（單人免費互動）：'}
                </div>
                <div className="prop-seat-row">
                  {(view.rules.variant === 'two_player' ? [2] : [1, 2, 3]).map((rel) => {
                    const seatCount = view.rules.variant === 'two_player' ? 2 : 4
                    const targetSeat =
                      view.rules.variant === 'two_player'
                        ? (view.human + 1) % 2
                        : (view.human + rel) % seatCount
                    const relLabel = rel === 1 ? '下家' : rel === 2 ? '對家' : '上家'
                    const name = (isOnlineMatch ? lanSession?.seatNames[targetSeat] : names(targetSeat)) ?? relLabel
                    const canAfford = isOnlineMatch ? onlineCrystals >= 50 : true
                    return (
                      <button
                        key={targetSeat}
                        type="button"
                        className="prop-seat-btn"
                        disabled={!canAfford || propCooldown > 0}
                        onClick={() => triggerThrowProp(selectedProp, targetSeat)}
                      >
                        {relLabel} · {name.slice(0, 8)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div className="act-row">
              <div className="prompt" data-testid={humanToAct ? 'prompt' : undefined}>
                {!humanToAct && '\u00a0'}
                {humanToAct && obs.phase === 'turn' && '輪到你：揀一隻牌打出'}
                {humanToAct && obs.phase === 'claim' && claim && `${WINDS[claim[1]]}家打出${tileName(claim[0])}：要唔要？`}
                {humanToAct && obs.phase === 'rob' && claim && `${WINDS[claim[1]]}家槓${tileName(claim[0])}：搶槓？`}
                {humanToAct && obs.phase === 'flower' && '七隻花：食花糊，定係補花繼續打？'}
              </div>
              <div className="action-slot">
                {humanToAct && <ActionBar legal={view.legal} selected={selected} onAct={act} busy={busy} />}
              </div>
            </div>
            <div className="mine-row">
              {seatEdge(view.human, 0)}
              <div className={tenpaiDrawPulse ? 'hand-row tenpai-draw-pulse' : 'hand-row'}>
                <Hand
                  hand={obs.hand}
                  lastDrawn={obs.last_drawn}
                  canDiscard={canDiscard}
                  selected={selected}
                  onSelect={onSelect}
                  danger={danger}
                  recommendedTile={recommendedTile}
                />
                <div className="my-melds">
                  {obs.melds[view.human].map((m, i) => (
                    <span key={i} className="meld">
                      {m.tiles.map((t, j) => (
                        <Tile key={j} tile={t} size="md" faceDown={m.concealed && (j === 0 || j === 3)} />
                      ))}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
        {/* Detailed AI StudyPanel is controlled via top-right ⚙️ Settings (off by default for clean focus). */}
        {showStudy && (
          <StudyPanel
            mode={mode}
            setMode={setMode}
            hints={hints}
            loading={hintsLoading}
            variant={view.rules.variant ?? 'hk'}
            recommendedAction={strategyRec?.bestMove.action ?? null}
            strategyTag={strategyRec?.tag ?? null}
            coach={strategyRec?.coach ?? null}
            showDanger={uiPrefs.showDanger}
            setShowDanger={(b) => {
              setShowDanger(b)
              updateUiPrefs({ showDanger: b })
            }}
            quizFeedback={quiz}
            onPick={(a) => (isDiscard(a) ? setSelected(a) : act(a))}
          />
        )}
      </main>
      {showSqueezeModal && obs.last_drawn !== null && (
        <SqueezeDrawModal
          key={decisionKey}
          tile={obs.last_drawn}
          isLan={Boolean(lanSession)}
          muted={muted}
          skin={shop.equippedSqueezeFx}
          quality={uiPrefs.vfxQuality}
          reducedMotion={uiPrefs.reducedMotion}
          isWin={canSelfDrawWin}
          onRevealWin={() => {
            setSqueezedKey(decisionKey)
            if (canSelfDrawWin && selfDrawWinAction !== null) {
              act(selfDrawWinAction)
            }
          }}
        />
      )}
      {view.result?.horses && view.result.horses.tiles.length > 0 && showHorseGacha && (
        <HorseGacha
          horses={view.result.horses}
          muted={muted}
          autoNextDelay={uiPrefs.autoNextDelay}
          onDone={() => {
            setShowHorseGacha(false)
            setShowResult(true)
          }}
        />
      )}
      {view.result && showResult && (
        <GameOver
          view={view}
          meta={meta}
          onNewGame={() => setDialog(true)}
          onNextHand={playNextHand}
          seriesInfo={
            series
              ? ({
                  handNumber: series.handNumber,
                  totalHands: getSeriesOption(series.mode).totalHands,
                  totals: series.totals,
                  modeLabel: getSeriesOption(series.mode).label,
                  finished:
                    getSeriesOption(series.mode).totalHands !== null &&
                    series.handNumber >= (getSeriesOption(series.mode).totalHands as number),
                } satisfies SeriesSummary)
              : null
          }
          onLeaveMatch={
            isOnlineMatch || lanSession
              ? () => leaveActiveMatch(isOnlineMatch ? 'online_lobby' : 'home')
              : undefined
          }
          onClose={() => setShowResult(false)}
          onNextBenchmark={benchmark && progress?.next !== null ? startBenchmark : undefined}
          benchmarkLabel={benchmark ? benchmarkButtonLabel(progress) : undefined}
          onReplayHorses={
            view.result.horses && view.result.horses.tiles.length > 0
              ? () => {
                  setShowResult(false)
                  setShowHorseGacha(true)
                }
              : undefined
          }
          autoNextDelay={uiPrefs.autoNextDelay}
          onChangeAutoNextDelay={(autoNextDelay) => updateUiPrefs({ autoNextDelay })}
          crystals={fbAuthUser ? onlineCrystals : undefined}
          soloReward={soloCrystalReward?.handId === view.id ? soloCrystalReward : null}
          isOnlineAuthed={Boolean(fbAuthUser)}
          onOpenOnlineLogin={() => {
            setShowResult(false)
            setShowLanding(false)
            setShowOnlineLobby(true)
          }}
          onlinePostHand={
            isOnlineMatch && onlineRoom && onlineSession
              ? ({
                  postHandPrompt: onlineRoom.postHandPrompt ?? null,
                  readyDeadlineMs: onlineRoom.readyDeadlineMs ?? null,
                  readyCount: (onlineRoom.readyUids ?? []).length,
                  totalHumans: onlineRoom.seats.filter((s) => s.uid && !s.isBot).length,
                  isReady: (onlineRoom.readyUids ?? []).includes(onlineSession.myUid),
                  isHost: onlineRoom.hostUid === onlineSession.myUid,
                  onReadyNext: () => onlineSession.sendReadyNext?.(),
                  onHostFillAi: () => onlineSession.sendHostNextDecision?.('fill_ai'),
                  onHostWaitPlayers: () => onlineSession.sendHostNextDecision?.('wait_players'),
                } satisfies OnlinePostHandState)
              : null
          }
          soloTurnRecords={
            !isOnlineMatch && soloTurnRecordsRef.current.handId === view.id
              ? soloTurnRecordsRef.current.list
              : undefined
          }
          onlineSnapshots={
            isOnlineMatch && onlineTurnSnapshotsRef.current.handId === view.id
              ? onlineTurnSnapshotsRef.current.list
              : undefined
          }
        />
      )}
      {gameMenuModal}
      {achievementsModal}
      {profileModal}
      {shopModal}
      {questModal}
      {settingsModal}
      {showContact && (
        <ContactAuthorModal
          onClose={() => setShowContact(false)}
          onOpenOnlineLogin={() => {
            setShowLanding(false)
            setShowLanLobby(false)
            setShowOnlineLobby(true)
          }}
        />
      )}
      {faanTableVariant && (
        <FaanTableModal initialVariant={faanTableVariant} onClose={() => setFaanTableVariant(null)} />
      )}
    </div>
    </>
  )
}
