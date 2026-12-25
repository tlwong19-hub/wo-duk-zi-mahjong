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

export interface OnlineProfile {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
  lastCheckinMs: number
  role?: string
}

export interface OnlineSeatSummary {
  seat: number
  uid: string | null
  name: string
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
  maxPlayers: number
  started: boolean
  handNumber: number
  seats: OnlineSeatSummary[]
}

export interface OnlineLeaderboardRow {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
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
  recentUsers: {
    uid: string
    displayName: string
    crystals: number
    wins: number
    handsPlayed: number
    role: string
    updatedMs: number
  }[]
  serverTime: string
}

export interface OnlineEquippedPayload {
  winFx: string
  slamFx: string
  squeezeFx: string
  tileSkin: string
  tableTheme: string
}

export interface OnlineMatchSession extends LanSession {
  isOnline: true
  roomCode: string
  seatWinFx: WinFxSkin[]
  turnDeadlineMs: number | null
}

export const RENAME_TICKET_COST = 1000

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

export async function fetchOnlineLeaderboard(): Promise<OnlineLeaderboardRow[]> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/leaderboard`)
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

export function reportAppVisit(version = '3.1.0'): void {
  if (typeof window === 'undefined') return
  try {
    if (sessionStorage.getItem('wodukzi_visit_sent') === '1') return
    sessionStorage.setItem('wodukzi_visit_sent', '1')
    let clientId = localStorage.getItem('wodukzi_client_id')
    if (!clientId || clientId.length < 8) {
      clientId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
      localStorage.setItem('wodukzi_client_id', clientId)
    }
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
