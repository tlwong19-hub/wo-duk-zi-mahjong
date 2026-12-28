import { ONLINE_SERVER_URL } from './online'

// ===== Shared System & Player-facing Types =====

export interface SystemConfig {
  maintenanceMode: boolean
  maintenanceMessage: string
  featureFlags: Record<string, boolean>
  updatedAtMs: number
  updatedBy: string
}

export interface AnnouncementItem {
  id: string
  text: string
  type: 'banner' | 'toast'
  pinned: boolean
  active: boolean
  expiresAtMs: number
  createdAtMs: number
  createdBy: string
}

export interface PromoCodeItem {
  code: string
  crystals: number
  vipDays: number
  title: string
  maxUses: number
  usedCount: number
  expiresAtMs: number
  active: boolean
  note: string
  createdAtMs: number
}

export interface AdminUserRow {
  uid: string
  displayName: string
  crystals: number
  wins: number
  handsPlayed: number
  winRate: number
  role: string
  title: string
  vipUntilMs: number
  banned: boolean
  banReason: string
  lastIp: string
  updatedAtMs: number
}

export interface AdminUserDetail {
  user: AdminUserRow & { ownedCosmetics: string[]; createdAtMs: number }
  sameIpAccounts: { uid: string; displayName: string; crystals: number; banned: boolean }[]
  auditHistory: AuditLogEntry[]
}

export interface AdminAnalytics {
  economy: { totalCrystals: number; avgCrystals: number; userCount: number }
  retention: { d1Rate: number; d7Rate: number; d1Eligible: number; d7Eligible: number }
  dailySeries: { date: string; visits: number; handsPlayed: number }[]
  variantTotals: Record<string, number>
}

export interface AdminLeaderboardData {
  entries: { uid: string; displayName: string; crystals: number; wins: number; handsPlayed: number; title: string }[]
  snapshots: { id: string; seasonName: string; settledAtMs: number; settledBy: string; topCount: number }[]
}

export interface SecurityAnomalies {
  sameIpGroups: {
    ip: string
    count: number
    accounts: { uid: string; displayName: string; crystals: number; banned: boolean }[]
  }[]
  suspiciousPairs: {
    id: string
    uidA: string
    uidB: string
    nameA: string
    nameB: string
    hands24h: number
    winsA: number
    winsB: number
    maxWinRate: number
    lastMatchMs: number
  }[]
}

export interface ReportItem {
  id: string
  reporterUid: string
  reporterName: string
  targetUid: string
  targetName: string
  reason: string
  status: 'open' | 'resolved' | 'dismissed'
  note: string
  createdAtMs: number
}

export interface AuditLogEntry {
  id: string
  actorUid: string
  actorName: string
  action: string
  target: string
  details?: Record<string, unknown>
  createdAtMs: number
}

export interface ServerHealthData {
  uptimeSec: number
  nodeVersion: string
  memoryMb: { rss: number; heapUsed: number; heapTotal: number }
  connectedSockets: number
  activeRooms: number
  queuedPlayers: number
  errorLogs: { id: string; context: string; message: string; stack?: string; createdAtMs: number }[]
}

async function adminGet<T>(path: string, idToken: string): Promise<T | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}${path}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function adminPost<T = Record<string, unknown>>(
  path: string,
  idToken: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string; data?: T }> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: String(data?.error || `請求失敗 (${res.status})`) }
    return { ok: true, data: data as T }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
}

// ===== Player-facing =====

export async function fetchSystemConfig(): Promise<SystemConfig | null> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/system/config`)
    if (!res.ok) return null
    const data = await res.json()
    return (data?.config as SystemConfig) ?? null
  } catch {
    return null
  }
}

export async function fetchActiveAnnouncements(): Promise<AnnouncementItem[]> {
  try {
    const res = await fetch(`${ONLINE_SERVER_URL}/api/announcements/active`)
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data?.items) ? (data.items as AnnouncementItem[]) : []
  } catch {
    return []
  }
}

export async function redeemOnlinePromoCode(
  idToken: string,
  code: string,
): Promise<{
  ok: boolean
  error?: string
  grantCrystals?: number
  vipDays?: number
  grantTitle?: string
  nextCrystals?: number
}> {
  const res = await adminPost<{
    grantCrystals: number
    vipDays: number
    grantTitle: string
    nextCrystals: number
  }>('/api/promo-codes/redeem', idToken, { code })
  if (!res.ok) return { ok: false, error: res.error }
  return { ok: true, ...res.data }
}

// ===== Superadmin Endpoints =====

export const fetchAdminAnalytics = (t: string) => adminGet<AdminAnalytics>('/api/admin/analytics', t)

export const fetchAdminUsers = (t: string, q = '', sort = 'crystals', limit = 80) =>
  adminGet<{ total: number; users: AdminUserRow[] }>(
    `/api/admin/users?q=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}&limit=${limit}`,
    t,
  )

export const fetchAdminUserDetail = (t: string, uid: string) =>
  adminGet<AdminUserDetail>(`/api/admin/users/detail?uid=${encodeURIComponent(uid)}`, t)

export const fetchAdminLeaderboard = (t: string) => adminGet<AdminLeaderboardData>('/api/admin/leaderboard', t)

export const settleAdminSeason = (
  t: string,
  payload: {
    seasonName: string
    top1Crystals: number
    top1Title: string
    top23Crystals: number
    top410Crystals: number
    resetScores: boolean
  },
) => adminPost('/api/admin/season/settle', t, payload)

export const disbandAdminRoom = (t: string, code: string, reason?: string) =>
  adminPost('/api/admin/rooms/disband', t, { code, reason })

export const kickAdminRoomSeat = (t: string, code: string, seat: number, reason?: string) =>
  adminPost('/api/admin/rooms/kick', t, { code, seat, reason })

export const broadcastAdminRoomMessage = (t: string, code: string, text: string) =>
  adminPost('/api/admin/rooms/broadcast', t, { code, text })

export const fetchAdminAnnouncements = (t: string) =>
  adminGet<{ items: AnnouncementItem[] }>('/api/admin/announcements', t)

export const createAdminAnnouncement = (
  t: string,
  payload: { text: string; type: 'banner' | 'toast'; pinned: boolean; durationMinutes: number },
) => adminPost('/api/admin/announcements', t, payload)

export const deleteAdminAnnouncement = (t: string, id: string) =>
  adminPost('/api/admin/announcements/delete', t, { id })

export const fetchAdminPromoCodes = (t: string) =>
  adminGet<{ items: PromoCodeItem[] }>('/api/admin/promo-codes', t)

export const createAdminPromoCode = (
  t: string,
  payload: {
    code: string
    crystals: number
    vipDays: number
    title: string
    maxUses: number
    expiresInHours: number
    note: string
  },
) => adminPost('/api/admin/promo-codes', t, payload)

export const toggleAdminPromoCode = (t: string, code: string, active: boolean) =>
  adminPost('/api/admin/promo-codes/toggle', t, { code, active })

export const previewAdminBulkGrant = (t: string, filter: string, title = '') =>
  adminPost<{ estimatedCount: number; sampleNames: string[] }>('/api/admin/bulk-grant/preview', t, { filter, title })

export const executeAdminBulkGrant = (t: string, filter: string, amount: number, reason: string, title = '') =>
  adminPost<{ affectedCount: number; amount: number }>('/api/admin/bulk-grant/execute', t, {
    filter,
    amount,
    reason,
    title,
  })

export const fetchAdminConfig = (t: string) => adminGet<{ config: SystemConfig }>('/api/admin/config', t)

export const updateAdminConfig = (
  t: string,
  payload: { maintenanceMode?: boolean; maintenanceMessage?: string; featureFlags?: Record<string, boolean> },
) => adminPost<{ config: SystemConfig }>('/api/admin/config', t, payload)

export const fetchAdminAnomalies = (t: string) => adminGet<SecurityAnomalies>('/api/admin/security/anomalies', t)

export const fetchAdminSensitiveWords = (t: string) => adminGet<{ words: string[] }>('/api/admin/sensitive-words', t)

export const updateAdminSensitiveWords = (t: string, words: string[]) =>
  adminPost('/api/admin/sensitive-words', t, { words })

export const fetchAdminReports = (t: string) => adminGet<{ items: ReportItem[] }>('/api/admin/reports', t)

export const updateAdminReport = (t: string, id: string, status: 'open' | 'resolved' | 'dismissed', note = '') =>
  adminPost('/api/admin/reports/update', t, { id, status, note })

export const fetchAdminAuditLogs = (t: string) => adminGet<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs', t)

export const fetchAdminHealth = (t: string) => adminGet<ServerHealthData>('/api/admin/health', t)

export const fetchAdminShopPricing = (t: string) =>
  adminGet<{ pricing: import('./shopPricing').ShopPricingConfig }>('/api/admin/shop-pricing', t)

export const updateAdminShopPricing = (
  t: string,
  payload: { economy: Partial<import('./shopPricing').ShopEconomyConfig>; itemPrices: Record<string, number> },
) => adminPost<{ pricing: import('./shopPricing').ShopPricingConfig }>('/api/admin/shop-pricing', t, payload)

