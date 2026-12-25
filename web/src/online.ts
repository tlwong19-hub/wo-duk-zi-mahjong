import type { GameVariant } from './api'
import type { LanSession } from './lan'
import type { SlamFxSkin, WinFxSkin } from './shop'

/** Live Google Cloud Run URL for 我毒至打牌 Online (overridable via VITE_ONLINE_URL). */
export const ONLINE_SERVER_URL =
  (import.meta.env.VITE_ONLINE_URL as string | undefined) ||
  (typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.run.app') || window.location.hostname.endsWith('.cloud.run'))
    ? window.location.origin
    : 'https://wo-duk-zi-online-810976341927.asia-east1.run.app')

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

export async function fetchOnlineLeaderboard(): Promise<OnlineLeaderboardRow[]> {
  const res = await fetch(`${ONLINE_SERVER_URL}/api/leaderboard`)
  if (!res.ok) return []
  const data = (await res.json()) as { leaderboard?: OnlineLeaderboardRow[] }
  return data.leaderboard ?? []
}
