import type { GameVariant } from './api'
import type { LanSession } from './lan'
import type { SlamFxSkin, WinFxSkin } from './shop'

/** Live Google Cloud Run URL for 我毒至打牌 Online (overridable via VITE_ONLINE_URL). */
export const ONLINE_SERVER_URL =
  (import.meta.env.VITE_ONLINE_URL as string | undefined) ||
  (typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.run.app') || window.location.hostname.endsWith('.cloud.run'))
    ? window.location.origin
    : 'https://ngodukzi-mj.cloud.run')

export function onlineWsUrl(baseUrl = ONLINE_SERVER_URL): string {
  const u = new URL(baseUrl)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.pathname = '/ws'
  return u.toString()
}

export type OnlineTitleId = '' | 'gm' | 'vip' | 'veteran' | 'champion' | 'patron'

export interface OnlineTitleStyle {
  id: Exclude<OnlineTitleId, ''>
  label: string
  bg: string
  color: string
  border: string
  glow: string
}

export const ONLINE_TITLES: Record<Exclude<OnlineTitleId, ''>, OnlineTitleStyle> = {
  gm: {
    id: 'gm',
    label: 'GM',
    bg: 'linear-gradient(135deg, #38bdf8, #0284c7)',
    color: '#ffffff',
    border: '#7dd3fc',
    glow: '0 0 10px rgba(56, 189, 248, 0.75)',
  },
  vip: {
    id: 'vip',
    label: 'VIP',
    bg: 'linear-gradient(135deg, #c084fc, #7e22ce)',
    color: '#ffffff',
    border: '#e9d5ff',
    glow: '0 0 10px rgba(168, 85, 247, 0.8)',
  },
  veteran: {
    id: 'veteran',
    label: '資深玩家',
    bg: 'linear-gradient(135deg, #fbbf24, #d97706)',
    color: '#1c1917',
    border: '#fde68a',
    glow: '0 0 10px rgba(251, 191, 36, 0.7)',
  },
  champion: {
    id: 'champion',
    label: '雀神',
    bg: 'linear-gradient(135deg, #f97316, #dc2626)',
    color: '#ffffff',
    border: '#fed7aa',
    glow: '0 0 10px rgba(239, 68, 68, 0.75)',
  },
  patron: {
    id: 'patron',
    label: '尊貴大佬',
    bg: 'linear-gradient(135deg, #34d399, #059669)',
    color: '#022c22',
    border: '#a7f3d0',
    glow: '0 0 10px rgba(16, 185, 129, 0.7)',
  },
}

export const VIP_TICKET_COST = 1000

export interface OnlineProfile {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
  lastCheckinMs: number
  role?: string
  title?: string
  vipUntilMs?: number
  isVip?: boolean
}

export interface OnlineSeatSummary {
  seat: number
  uid: string | null
  name: string
  title?: string
  isBot: boolean
  connected: boolean
  afk: boolean
  winFx: WinFxSkin
  slamFx: SlamFxSkin
}

export interface OnlineRoomSummary {
  code: string
  isPrivate: boolean
  hostUid: string
  variant: GameVariant
  stakeLabel: string
  turnTimeoutSec?: number
  maxPlayers: number
  started: boolean
  handNumber: number
  postHandPrompt?: 'quick_ready' | 'host_decide' | null
  readyDeadlineMs?: number | null
  readyUids?: string[]
  seats: OnlineSeatSummary[]
}

export interface OnlineLeaderboardRow {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
  title?: string
  vipUntilMs?: number
}

export interface OnlineAdminUserRow {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
  role: string
  title?: string
  vipUntilMs?: number
  banned?: boolean
  banReason?: string
  lastIp?: string
  updatedMs: number
}

export interface OnlineAdminStats {
  live: {
    connectedSockets: number
    activeRooms: number
    queuedPlayers: number
  }
  totals: {
    uniqueVisitors: number
    totalVisits: number
    registeredUsers: number
    totalOnlineHands: number
    platformCounts: {
      web: number
      android: number
      ios: number
    }
  }
  daily: {
    date: string
    visits: number
    uniqueVisitors: number
    newVisitors: number
  }[]
  recentUsers: OnlineAdminUserRow[]
  blockedIps?: {
    ip: string
    reason: string
    blockedAtMs: number
  }[]
  activeRooms?: OnlineActiveRoomRow[]
  serverTime: string
}

export interface OnlineActiveRoomRow {
  code: string
  isPrivate: boolean
  variant: GameVariant
  stakeLabel: string
  started: boolean
  handNumber: number
  handFinished: boolean
  maxPlayers: number
  humanCount: number
  spectatorCount: number
  seats: {
    seat: number
    name: string
    isBot: boolean
    afk: boolean
    title: string
  }[]
}

export interface OnlineSpectateSeat {
  seat: number
  name: string
  isBot: boolean
  afk: boolean
  title: string
  hand: number[]
  melds: { kind: string; tiles: number[] }[]
  flowers: number[]
  river: number[]
}

export interface OnlineSpectateSnapshot {
  room: OnlineRoomSummary
  seatNames: string[]
  activeSeat: number | null
  wallLeft: number | null
  phase: string
  dealer: number
  prevailing: number
  seatHands: OnlineSpectateSeat[]
  result: {
    kind: string
    winners?: { seat: number; faan?: number; points?: number }[]
    deltas?: number[]
  } | null
  updatedAt: number
}

export interface OnlineEquippedPayload {
  winFx: string
  slamFx: string
  squeezeFx: string
  tileSkin: string
  tableTheme: string
}

export type OnlineConnStatus = 'connected' | 'reconnecting' | 'disconnected'

export interface OnlineMatchSession extends LanSession {
  isOnline: true
  roomCode: string
  myUid: string
  isSuperadmin?: boolean
  seatWinFx: WinFxSkin[]
  turnDeadlineMs: number | null
  sendReadyNext?: () => void
  sendHostNextDecision?: (mode: 'fill_ai' | 'wait_players') => void
  sendSuperadminAutoStep?: () => void
  sendCancelAfk?: () => void
  reconnectNow?: () => void
}

export const RENAME_TICKET_COST = 1000

export async function fetchPublicActiveRooms(): Promise<number | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/rooms-count`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = (await res.json()) as { activeRooms?: number }
    return typeof data.activeRooms === 'number' ? data.activeRooms : null
  } catch {
    return null
  }
}

export async function claimOnlineDailyCheckin(
  idToken: string,
): Promise<{ ok: boolean; reward?: number; crystals: number; waitMs?: number; lastCheckinMs?: number }> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/checkin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  })
  if (!res.ok) throw new Error(`簽到失敗 (${res.status})`)
  return res.json()
}

export async function buyOnlineRename(
  idToken: string,
  displayName: string,
): Promise<{ ok: boolean; displayName?: string; crystals?: number; cost?: number; error?: string }> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/rename`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ displayName }),
  })
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    displayName?: string
    crystals?: number
    cost?: number
    error?: string
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `改名失敗 (${res.status})`)
  }
  return { ok: true, displayName: data.displayName, crystals: data.crystals, cost: data.cost }
}

export async function buyOnlineVip(
  idToken: string,
): Promise<{ ok: boolean; crystals: number; vipUntilMs: number; title: string; cost: number }> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/vip/buy`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  })
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    crystals?: number
    vipUntilMs?: number
    title?: string
    cost?: number
    error?: string
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `購買 VIP 失敗 (${res.status})`)
  }
  return {
    ok: true,
    crystals: Number(data.crystals ?? 0),
    vipUntilMs: Number(data.vipUntilMs ?? 0),
    title: String(data.title ?? 'vip'),
    cost: Number(data.cost ?? VIP_TICKET_COST),
  }
}

export async function fetchOnlineLeaderboard(idToken: string): Promise<OnlineLeaderboardRow[]> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/leaderboard`, {
    headers: { Authorization: `Bearer ${idToken}` },
  })
  if (!res.ok) return []
  const data = (await res.json()) as { leaderboard?: OnlineLeaderboardRow[] }
  return data.leaderboard ?? []
}

export async function fetchAdminStats(idToken: string): Promise<OnlineAdminStats> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/admin/stats`, {
    headers: { Authorization: `Bearer ${idToken}` },
  })
  if (!res.ok) {
    throw new Error(res.status === 403 ? '權限不足（僅限 Superadmin）' : `讀取統計失敗 (${res.status})`)
  }
  return res.json()
}

async function adminPost<T>(idToken: string, path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${ONLINE_SERVER_URL}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T
  if (!res.ok) throw new Error(data.error || `管理操作失敗 (${res.status})`)
  return data
}

export function adminBanUser(idToken: string, uid: string, banned: boolean, reason = '') {
  return adminPost<{ ok: boolean; uid: string; banned: boolean }>(idToken, '/api/admin/ban', { uid, banned, reason })
}

export function adminBlockIp(idToken: string, ip: string, blocked: boolean, reason = '') {
  return adminPost<{ ok: boolean; ip: string; blocked: boolean }>(idToken, '/api/admin/block-ip', {
    ip,
    blocked,
    reason,
  })
}

export function adminGrantCrystals(idToken: string, uid: string, amount: number) {
  return adminPost<{ ok: boolean; uid: string; crystals: number; delta: number }>(idToken, '/api/admin/grant-crystals', {
    uid,
    amount,
  })
}

export function adminGrantTitle(idToken: string, uid: string, title: OnlineTitleId) {
  return adminPost<{ ok: boolean; uid: string; title: string; vipUntilMs: number }>(idToken, '/api/admin/grant-title', {
    uid,
    title,
  })
}

export function reportAppVisit(version = CURRENT_APP_VERSION_NAME): void {
  if (typeof window === 'undefined') return
  try {
    if (sessionStorage.getItem('ngodukzi_visit_sent') === '1') return
    sessionStorage.setItem('ngodukzi_visit_sent', '1')
    let clientId = localStorage.getItem('ngodukzi_client_id') || localStorage.getItem('wodukzi_client_id')
    if (!clientId || clientId.length < 8) {
      clientId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
    }
    localStorage.setItem('ngodukzi_client_id', clientId)
    const bridge = (window as unknown as { AndroidBridge?: { isNative?: () => boolean } }).AndroidBridge
    const ua = navigator.userAgent || ''
    const platform =
      bridge?.isNative?.() || window.location.hostname === 'appassets.local'
        ? 'android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'ios'
          : 'web'
    void fetch(`${ONLINE_SERVER_URL}/api/telemetry/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, platform, version }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Silent failure when offline
  }
}

export const CURRENT_APP_VERSION_NAME = '4.18.0'
export const CURRENT_APP_VERSION_CODE = 93

export interface AppVersionInfo {
  versionName: string
  versionCode: number
  releaseNotes: string
  apkUrl: string
  webUrl: string
}

export async function fetchAppVersion(): Promise<AppVersionInfo | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/version`)
    if (!res.ok) return null
    return (await res.json()) as AppVersionInfo
  } catch {
    return null
  }
}

export interface CloudSyncPayload {
  mode?: 'pull' | 'push'
  ownedCosmetics: string[]
  unlockedAchievements: string[]
  playerStats: import('./playerProfile').PlayerStats
  equipped: OnlineEquippedPayload
}

export interface CloudSyncResult {
  ok: boolean
  crystals?: number
  lastCheckinMs?: number
  displayName?: string
  title?: string
  gachaSsrPity?: number
  ownedCosmetics: string[]
  unlockedAchievements: string[]
  playerStats: import('./playerProfile').PlayerStats
  equipped: OnlineEquippedPayload | null
}

export async function buyOnlineShopItem(
  idToken: string,
  itemId: string,
  expectedPrice?: number,
): Promise<{
  ok: boolean
  crystals?: number
  ownedCosmetics?: string[]
  unlockedIds?: string[]
  priceChanged?: boolean
  latestPrice?: number
  pricing?: import('./shopPricing').ShopPricingConfig
  error?: string
}> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/shop/buy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(expectedPrice !== undefined ? { itemId, expectedPrice } : { itemId }),
    })
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      crystals?: number
      ownedCosmetics?: string[]
      unlockedIds?: string[]
      priceChanged?: boolean
      latestPrice?: number
      pricing?: import('./shopPricing').ShopPricingConfig
      error?: string
    }
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        priceChanged: res.status === 409 || Boolean(data.priceChanged),
        latestPrice: data.latestPrice,
        pricing: data.pricing,
        error: data.error || `購買失敗 (${res.status})`,
      }
    }
    return {
      ok: true,
      crystals: data.crystals,
      ownedCosmetics: data.ownedCosmetics,
      unlockedIds: data.unlockedIds,
    }
  } catch {
    return { ok: false, error: '無法連線到商城伺服器，請稍後再試' }
  }
}

export async function rollOnlineShopGacha(
  idToken: string,
  count: 1 | 10,
  expectedCost?: number,
): Promise<{
  ok: boolean
  crystals?: number
  ownedCosmetics?: string[]
  outcomes?: { itemId: string; isDuplicate: boolean; refund: number; isSsrOrMythic: boolean }[]
  totalRefund?: number
  gachaSsrPity?: number
  priceChanged?: boolean
  latestCost?: number
  pricing?: import('./shopPricing').ShopPricingConfig
  error?: string
}> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/shop/gacha`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(expectedCost !== undefined ? { count, expectedCost } : { count }),
    })
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      crystals?: number
      ownedCosmetics?: string[]
      outcomes?: { itemId: string; isDuplicate: boolean; refund: number; isSsrOrMythic: boolean }[]
      totalRefund?: number
      gachaSsrPity?: number
      priceChanged?: boolean
      latestCost?: number
      pricing?: import('./shopPricing').ShopPricingConfig
      error?: string
    }
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        priceChanged: res.status === 409 || Boolean(data.priceChanged),
        latestCost: data.latestCost,
        pricing: data.pricing,
        error: data.error || `抽獎失敗 (${res.status})`,
      }
    }
    return {
      ok: true,
      crystals: data.crystals,
      ownedCosmetics: data.ownedCosmetics,
      outcomes: data.outcomes,
      totalRefund: data.totalRefund,
      gachaSsrPity: data.gachaSsrPity,
    }
  } catch {
    return { ok: false, error: '無法連線到扭蛋伺服器，請稍後再試' }
  }
}

export async function syncCloudProfile(idToken: string, payload: CloudSyncPayload): Promise<CloudSyncResult | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/profile/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    })
    if (!res.ok) return null
    return (await res.json()) as CloudSyncResult
  } catch {
    return null
  }
}

export interface SoloSettleResult {
  ok: boolean
  reward?: number
  dailyBonusAwarded?: number
  dailyHandsCount?: number
  crystals?: number
  capped?: boolean
  duplicate?: boolean
  error?: string
}

export async function settleSoloMatchCrystals(
  idToken: string,
  payload: { handId: string; delta: number; variant?: string; won?: boolean; selfDrawn?: boolean; faan?: number },
): Promise<SoloSettleResult> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/solo/settle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    })
    const data = (await res.json().catch(() => ({}))) as SoloSettleResult
    if (!res.ok || !data.ok) {
      return { ok: false, crystals: data.crystals, error: data.error || `結算失敗 (${res.status})` }
    }
    return data
  } catch {
    return { ok: false, error: '無法連線到伺服器，請稍後再試' }
  }
}

export type FeedbackCategory = 'bug' | 'suggestion' | 'crystal' | 'other'
export type FeedbackStatus = 'unread' | 'in_progress' | 'resolved'

export interface FeedbackItem {
  id: string
  uid?: string
  nickname?: string
  category: FeedbackCategory
  message: string
  status: FeedbackStatus
  reply: string
  repliedAtMs: number
  deviceInfo?: { versionName?: string; platform?: string; screen?: string }
  createdAtMs: number
}

export function detectClientPlatform(): string {
  if (typeof window === 'undefined') return 'Web'
  if ((window as unknown as { AndroidBridge?: unknown }).AndroidBridge) return 'Android App'
  if ((window as unknown as { webkit?: { messageHandlers?: { iosBridge?: unknown } } }).webkit?.messageHandlers?.iosBridge)
    return 'iOS App'
  if (/Android/i.test(navigator.userAgent)) return 'Android Web'
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return 'iOS Web'
  return 'Desktop Web'
}

export async function submitFeedback(
  idToken: string,
  payload: { category: FeedbackCategory; message: string },
): Promise<{ ok: boolean; item?: FeedbackItem; error?: string }> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        category: payload.category,
        message: payload.message,
        deviceInfo: {
          versionName: CURRENT_APP_VERSION_NAME,
          platform: detectClientPlatform(),
          screen: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
        },
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: String(data?.error || `提交失敗 (${res.status})`) }
    return { ok: true, item: data.item as FeedbackItem }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
}

export async function fetchMyFeedback(idToken: string): Promise<FeedbackItem[]> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/feedback/mine`, {
      headers: { Authorization: `Bearer ${idToken}` },
    })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data?.items) ? (data.items as FeedbackItem[]) : []
  } catch {
    return []
  }
}

export async function fetchAdminFeedback(
  idToken: string,
): Promise<{ unreadCount: number; items: FeedbackItem[] } | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/admin/feedback`, {
      headers: { Authorization: `Bearer ${idToken}` },
    })
    if (!res.ok) return null
    const data = await res.json()
    return {
      unreadCount: Number(data?.unreadCount || 0),
      items: Array.isArray(data?.items) ? (data.items as FeedbackItem[]) : [],
    }
  } catch {
    return null
  }
}

export async function updateAdminFeedback(
  idToken: string,
  payload: { id: string; status: FeedbackStatus; reply: string; grantCrystals?: number },
): Promise<{ ok: boolean; error?: string; reply?: string; grantCrystals?: number }> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/admin/feedback/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: String(data?.error || `更新失敗 (${res.status})`) }
    return { ok: true, reply: data.reply, grantCrystals: data.grantCrystals }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
}

export async function fetchUserQuests(idToken: string): Promise<import('./quests').QuestsResponse | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/quests`, {
      headers: { Authorization: `Bearer ${idToken}` },
    })
    if (!res.ok) return null
    const data = (await res.json()) as import('./quests').QuestsResponse
    return data && data.ok ? data : null
  } catch {
    return null
  }
}

export async function claimUserQuests(
  idToken: string,
  body: { questId?: string; claimAll?: boolean },
): Promise<{
  ok: boolean
  claimedIds?: string[]
  totalReward?: number
  crystals?: number
  quests?: import('./quests').QuestsResponse
  error?: string
}> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/quests/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      claimedIds?: string[]
      reward?: number
      totalReward?: number
      crystals?: number
      quests?: import('./quests').QuestStatusRow[]
      claimedQuests?: string[]
      totalClaimedReward?: number
      claimableCount?: number
      totalPool?: number
      error?: string
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `領取失敗 (${res.status})` }
    }
    const totalReward = typeof data.reward === 'number' ? data.reward : Number(data.totalReward || 0)
    const questsPayload: import('./quests').QuestsResponse | undefined = Array.isArray(data.quests)
      ? {
          ok: true,
          quests: data.quests,
          claimedQuests: Array.isArray(data.claimedQuests) ? data.claimedQuests : [],
          totalClaimedReward: Number(data.totalClaimedReward || 0),
          claimableCount: Number(data.claimableCount || 0),
          totalPool: Number(data.totalPool || 30000),
        }
      : undefined
    return {
      ok: true,
      claimedIds: data.claimedIds,
      totalReward,
      crystals: data.crystals,
      quests: questsPayload,
    }
  } catch {
    return { ok: false, error: '無法連線到任務伺服器，請稍後再試' }
  }
}



