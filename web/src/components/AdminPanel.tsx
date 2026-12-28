import { useEffect, useState } from 'react'
import {
  broadcastAdminRoomMessage,
  createAdminAnnouncement,
  createAdminPromoCode,
  deleteAdminAnnouncement,
  disbandAdminRoom,
  executeAdminBulkGrant,
  fetchAdminAnalytics,
  fetchAdminAnnouncements,
  fetchAdminAnomalies,
  fetchAdminAuditLogs,
  fetchAdminConfig,
  fetchAdminHealth,
  fetchAdminLeaderboard,
  fetchAdminPromoCodes,
  fetchAdminReports,
  fetchAdminSensitiveWords,
  fetchAdminUserDetail,
  fetchAdminUsers,
  kickAdminRoomSeat,
  previewAdminBulkGrant,
  settleAdminSeason,
  toggleAdminPromoCode,
  updateAdminConfig,
  updateAdminReport,
  updateAdminSensitiveWords,
} from '../adminApi'
import type {
  AdminAnalytics,
  AdminLeaderboardData,
  AdminUserDetail,
  AdminUserRow,
  AnnouncementItem,
  AuditLogEntry,
  PromoCodeItem,
  ReportItem,
  SecurityAnomalies,
  ServerHealthData,
  SystemConfig,
} from '../adminApi'
import { auth } from '../firebase'
import type { OnlineAdminStats } from '../online'
import { AdminFeedbackPanel } from './AdminFeedbackPanel'
import { AdminShopPricingTab } from './AdminShopPricingTab'
import { AdminSoundboard } from './AdminSoundboard'

type AdminSubTab = 'overview' | 'users' | 'rooms' | 'ops' | 'pricing' | 'feedback' | 'security'

const VARIANT_NAMES: Record<string, string> = {
  hk: '香港麻雀',
  paomazai: '跑馬仔',
  two_player: '二人麻雀',
  taiwan: '台灣 16 張',
  riichi: '日本麻雀',
  promo_event: '節日活動',
}

interface Props {
  adminStats: OnlineAdminStats | null
  adminLoading: boolean
  adminError: string | null
  adminActionMsg: string | null
  onRefreshStats: () => void
  onSpectateRoom: (code: string) => void
  onBanUser: (uid: string, banned: boolean, name: string) => void
  onBlockIp: (ip: string, blocked: boolean) => void
  onGrantCrystals: (uid: string, amount: number, name: string) => void
  onGrantTitle: (uid: string, title: string, name: string) => void
}

function fmtTime(ms: number): string {
  if (!ms) return '—'
  try {
    return new Date(ms).toLocaleString('zh-HK', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  } catch {
    return '—'
  }
}

export function AdminPanel({
  adminStats,
  adminLoading,
  adminError,
  adminActionMsg,
  onRefreshStats,
  onSpectateRoom,
  onBanUser,
  onBlockIp,
  onGrantCrystals,
  onGrantTitle,
}: Props) {
  const [subTab, setSubTab] = useState<AdminSubTab>('overview')
  const [unreadFeedback, setUnreadFeedback] = useState(0)
  const [localMsg, setLocalMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // 1. Overview analytics
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null)

  // 2. Users + Detail + Leaderboard + Season settle
  const [userQuery, setUserQuery] = useState('')
  const [userSort, setUserSort] = useState<'crystals' | 'winRate' | 'handsPlayed' | 'lastSeen'>('crystals')
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [userTotal, setUserTotal] = useState(0)
  const [detailModal, setDetailModal] = useState<AdminUserDetail | null>(null)
  const [lbData, setLbData] = useState<AdminLeaderboardData | null>(null)
  const [showSettleModal, setShowSettleModal] = useState(false)
  const [seasonForm, setSeasonForm] = useState({
    seasonName: `S_${new Date().toISOString().slice(0, 7)}`,
    top1Crystals: 50000,
    top1Title: 'champion',
    top23Crystals: 30000,
    top410Crystals: 10000,
    resetScores: true,
  })

  // 3. Rooms controls
  const [roomNoticeDraft, setRoomNoticeDraft] = useState<Record<string, string>>({})

  // 4. Operations (Announcements, Promo Codes, Bulk Grant, Config/Flags)
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([])
  const [annForm, setAnnForm] = useState({ text: '', type: 'banner' as 'banner' | 'toast', pinned: true, durationMinutes: 60 })
  const [promoCodes, setPromoCodes] = useState<PromoCodeItem[]>([])
  const [promoForm, setPromoForm] = useState({
    code: '',
    crystals: 2000,
    vipDays: 0,
    title: '',
    maxUses: 100,
    expiresInHours: 168,
    note: '',
  })
  const [bulkForm, setBulkForm] = useState({ filter: 'all', title: '', amount: 2000, reason: '系統維護補償' })
  const [bulkPreview, setBulkPreview] = useState<{ estimatedCount: number; sampleNames: string[] } | null>(null)
  const [sysConfig, setSysConfig] = useState<SystemConfig | null>(null)

  // 6. Security & System
  const [anomalies, setAnomalies] = useState<SecurityAnomalies | null>(null)
  const [sensitiveWords, setSensitiveWords] = useState<string[]>([])
  const [newWord, setNewWord] = useState('')
  const [reports, setReports] = useState<ReportItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [health, setHealth] = useState<ServerHealthData | null>(null)

  const getToken = async () => (auth.currentUser ? auth.currentUser.getIdToken() : null)

  const loadOverview = async () => {
    const t = await getToken()
    if (!t) return
    const data = await fetchAdminAnalytics(t)
    if (data) setAnalytics(data)
  }

  const loadUsersAndLb = async (q = userQuery, sort = userSort) => {
    const t = await getToken()
    if (!t) return
    const [uData, lb] = await Promise.all([fetchAdminUsers(t, q, sort, 80), fetchAdminLeaderboard(t)])
    if (uData) {
      setUsers(uData.users)
      setUserTotal(uData.total)
    }
    if (lb) setLbData(lb)
  }

  const loadOps = async () => {
    const t = await getToken()
    if (!t) return
    const [a, p, c] = await Promise.all([
      fetchAdminAnnouncements(t),
      fetchAdminPromoCodes(t),
      fetchAdminConfig(t),
    ])
    if (a) setAnnouncements(a.items)
    if (p) setPromoCodes(p.items)
    if (c) setSysConfig(c.config)
  }

  const loadSecurity = async () => {
    const t = await getToken()
    if (!t) return
    const [an, sw, rp, al, hl] = await Promise.all([
      fetchAdminAnomalies(t),
      fetchAdminSensitiveWords(t),
      fetchAdminReports(t),
      fetchAdminAuditLogs(t),
      fetchAdminHealth(t),
    ])
    if (an) setAnomalies(an)
    if (sw) setSensitiveWords(sw.words)
    if (rp) setReports(rp.items)
    if (al) setAuditLogs(al.logs)
    if (hl) setHealth(hl)
  }

  useEffect(() => {
    if (subTab === 'overview') void loadOverview()
    else if (subTab === 'users') void loadUsersAndLb()
    else if (subTab === 'ops') void loadOps()
    else if (subTab === 'security') void loadSecurity()
  }, [subTab])

  const openUserDetail = async (uid: string) => {
    const t = await getToken()
    if (!t) return
    setBusy(true)
    try {
      const d = await fetchAdminUserDetail(t, uid)
      if (d) setDetailModal(d)
    } finally {
      setBusy(false)
    }
  }

  const refreshActiveTab = () => {
    onRefreshStats()
    if (subTab === 'overview') void loadOverview()
    else if (subTab === 'users') void loadUsersAndLb()
    else if (subTab === 'ops') void loadOps()
    else if (subTab === 'security') void loadSecurity()
  }

  const tabs: { id: AdminSubTab; label: string; badge?: number }[] = [
    { id: 'overview', label: '📊 總覽' },
    { id: 'users', label: '👥 玩家' },
    { id: 'rooms', label: '🀄 房間', badge: adminStats?.activeRooms?.length || 0 },
    { id: 'ops', label: '📢 營運' },
    { id: 'pricing', label: '🛒 商城定價' },
    { id: 'feedback', label: '📬 意見箱', badge: unreadFeedback },
    { id: 'security', label: '🛡️ 系統安全' },
  ]

  return (
    <div data-testid="online-admin-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '1rem' }}>👑 Superadmin 營運控制台</strong>
        <button type="button" className="small primary" disabled={adminLoading || busy} onClick={refreshActiveTab}>
          {adminLoading || busy ? '更新中…' : '🔄 刷新本頁'}
        </button>
      </div>

      {/* 6 Sub-Tabs Bar */}
      <div className="admin-subtabs" data-testid="admin-subtabs">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            className={subTab === tb.id ? 'admin-subtab on' : 'admin-subtab'}
            data-testid={`admin-tab-${tb.id}`}
            onClick={() => {
              setLocalMsg(null)
              setSubTab(tb.id)
            }}
          >
            {tb.label}
            {tb.badge ? <span className="admin-tab-badge">{tb.badge}</span> : null}
          </button>
        ))}
      </div>

      {adminError && <div className="error">{adminError}</div>}
      {(localMsg || adminActionMsg) && (
        <div className="small up" style={{ fontWeight: 700 }}>
          {localMsg || adminActionMsg}
        </div>
      )}

      {/* ==================== 1. OVERVIEW ==================== */}
      {subTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {adminStats && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 8 }}>
              <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                <div className="small muted">🟢 即時在線</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#4ade80' }}>
                  {adminStats.live.connectedSockets}
                </div>
                <div className="small muted">
                  開房 {adminStats.live.activeRooms} · 配對 {adminStats.live.queuedPlayers}
                </div>
              </div>
              <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                <div className="small muted">👥 累計訪客</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#38bdf8' }}>
                  {adminStats.totals.uniqueVisitors.toLocaleString()}
                </div>
                <div className="small muted">開啟 {adminStats.totals.totalVisits.toLocaleString()} 次</div>
              </div>
              <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                <div className="small muted">🪪 註冊會員</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#fde047' }}>
                  {adminStats.totals.registeredUsers.toLocaleString()}
                </div>
                <div className="small muted">總局數 {adminStats.totals.totalOnlineHands.toLocaleString()}</div>
              </div>
              <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                <div className="small muted">📱 平台分佈</div>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, marginTop: 6 }}>
                  🌐 {adminStats.totals.platformCounts.web} · 🤖 {adminStats.totals.platformCounts.android} · 🍎{' '}
                  {adminStats.totals.platformCounts.ios}
                </div>
                <div className="small muted">Web / Android / iOS</div>
              </div>
            </div>
          )}

          {analytics && (
            <>
              {/* Economy & Retention */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                <div className="online-subcard" style={{ padding: 10 }}>
                  <div className="small muted">💎 市場水晶流通總量</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fde047' }}>
                    {analytics.economy.totalCrystals.toLocaleString()}
                  </div>
                  <div className="small muted">人均 {analytics.economy.avgCrystals.toLocaleString()} 💎</div>
                </div>
                <div className="online-subcard" style={{ padding: 10 }}>
                  <div className="small muted">📈 次日留存率 (D1)</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#38bdf8' }}>
                    {analytics.retention.d1Rate}%
                  </div>
                  <div className="small muted">樣本 {analytics.retention.d1Eligible} 人</div>
                </div>
                <div className="online-subcard" style={{ padding: 10 }}>
                  <div className="small muted">🔥 7 日留存率 (D7)</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#a78bfa' }}>
                    {analytics.retention.d7Rate}%
                  </div>
                  <div className="small muted">樣本 {analytics.retention.d7Eligible} 人</div>
                </div>
              </div>

              {/* Daily Hands & Visits Bar Chart */}
              <div className="online-subcard" style={{ padding: 10 }}>
                <strong className="small">📅 近 14 日活躍趨勢（對局數 / 訪客）</strong>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 96, marginTop: 10 }}>
                  {analytics.dailySeries.length === 0 ? (
                    <div className="small muted">暫無每日紀錄</div>
                  ) : (
                    (() => {
                      const maxVal = Math.max(
                        1,
                        ...analytics.dailySeries.map((d) => Math.max(d.handsPlayed, d.visits)),
                      )
                      return analytics.dailySeries.map((d) => (
                        <div
                          key={d.date}
                          title={`${d.date}：對局 ${d.handsPlayed} · 訪客 ${d.visits}`}
                          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 72, width: '100%', justifyContent: 'center' }}>
                            <div
                              style={{
                                width: '44%',
                                height: `${Math.max(4, Math.round((d.handsPlayed / maxVal) * 70))}px`,
                                background: '#38bdf8',
                                borderRadius: '3px 3px 0 0',
                              }}
                            />
                            <div
                              style={{
                                width: '44%',
                                height: `${Math.max(4, Math.round((d.visits / maxVal) * 70))}px`,
                                background: '#f59e0b',
                                borderRadius: '3px 3px 0 0',
                              }}
                            />
                          </div>
                          <span style={{ fontSize: 9, opacity: 0.7 }}>{d.date.slice(5)}</span>
                        </div>
                      ))
                    })()
                  )}
                </div>
                <div className="small muted" style={{ marginTop: 4 }}>
                  🟦 對局數 · 🟧 訪客開啟次數
                </div>
              </div>

              {/* Variant Popularity Breakdown */}
              <div className="online-subcard" style={{ padding: 10 }}>
                <strong className="small">🀄 各遊戲模式熱度佔比</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {(() => {
                    const totalV = Object.values(analytics.variantTotals).reduce((a, b) => a + b, 0) || 1
                    return Object.entries(analytics.variantTotals).map(([v, cnt]) => {
                      const pct = Math.round((cnt / totalV) * 100)
                      return (
                        <div key={v} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="small" style={{ width: 78 }}>{VARIANT_NAMES[v] || v}</span>
                          <div style={{ flex: 1, height: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 4, overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #818cf8)' }} />
                          </div>
                          <span className="small muted" style={{ width: 64, textAlign: 'right' }}>{cnt} ({pct}%)</span>
                        </div>
                      )
                    })
                  })()}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== 2. USERS & LEADERBOARD ==================== */}
      {subTab === 'users' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Search & Sort Bar */}
          <div className="online-subcard" style={{ padding: 10, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadUsersAndLb(userQuery, userSort)
              }}
              placeholder="搜尋暱稱 / UID / IP…"
              style={{ flex: 1, minWidth: 150, fontSize: 12, padding: '5px 8px', borderRadius: 6 }}
            />
            <select
              value={userSort}
              onChange={(e) => {
                const s = e.target.value as typeof userSort
                setUserSort(s)
                void loadUsersAndLb(userQuery, s)
              }}
              style={{ fontSize: 12, padding: '5px 6px', borderRadius: 6 }}
            >
              <option value="crystals">按水晶排序</option>
              <option value="winRate">按勝率排序</option>
              <option value="handsPlayed">按局數排序</option>
              <option value="lastSeen">按最後上線</option>
            </select>
            <button type="button" className="small primary" onClick={() => void loadUsersAndLb(userQuery, userSort)}>
              🔍 搜尋 ({userTotal})
            </button>
          </div>

          {/* Users Table */}
          <div className="online-subcard" style={{ padding: 10, maxHeight: 320, overflowY: 'auto' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {users.map((u) => (
                <div
                  key={u.uid}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: u.banned ? 'rgba(239,68,68,0.14)' : 'rgba(15,23,42,0.55)',
                    border: '1px solid rgba(148,163,184,0.2)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>
                      {u.displayName} {u.title ? <span style={{ color: '#fde047' }}>[{u.title}]</span> : null}{' '}
                      {u.banned && <span style={{ color: '#f87171' }}>[已封禁]</span>}
                    </div>
                    <div className="small muted">
                      💎 {u.crystals.toLocaleString()} · 勝 {u.wins}/{u.handsPlayed} ({u.winRate}%) · IP: {u.lastIp || '—'} ·{' '}
                      {fmtTime(u.updatedAtMs)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    <button type="button" className="small" onClick={() => void openUserDetail(u.uid)}>
                      📋 詳情
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => {
                        const amt = Number(window.prompt(`派發水晶俾 ${u.displayName}（可輸入負數扣除）：`, '1000'))
                        if (Number.isFinite(amt) && amt !== 0) onGrantCrystals(u.uid, amt, u.displayName)
                      }}
                    >
                      💎 派獎
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => {
                        const title = window.prompt(
                          `設定稱號俾 ${u.displayName}（留空清除；可選 gm / vip / veteran / champion / patron）：`,
                          u.title || 'champion',
                        )
                        if (title !== null) onGrantTitle(u.uid, title.trim(), u.displayName)
                      }}
                    >
                      🏷️ 稱號
                    </button>
                    {u.role !== 'superadmin' && (
                      <button
                        type="button"
                        className="small"
                        style={{ color: u.banned ? '#4ade80' : '#f87171' }}
                        onClick={() => onBanUser(u.uid, !u.banned, u.displayName)}
                      >
                        {u.banned ? '解封' : '封禁'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Leaderboard + Manual Season Settlement */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong>🏆 排行榜管理 & 賽季結算</strong>
              <button type="button" className="small primary" onClick={() => setShowSettleModal(true)}>
                🏁 手動結算賽季
              </button>
            </div>
            {lbData && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflowY: 'auto' }}>
                {lbData.entries.slice(0, 10).map((e, idx) => (
                  <div key={e.uid} className="small" style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)' }}>
                    <span>
                      <strong>#{idx + 1}</strong> {e.displayName} {e.title ? `[${e.title}]` : ''}
                    </span>
                    <span>勝 {e.wins} · 局 {e.handsPlayed} · 💎 {e.crystals.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
            {lbData && lbData.snapshots.length > 0 && (
              <div className="small muted" style={{ marginTop: 6 }}>
                歷史快照：{lbData.snapshots.slice(0, 3).map((s) => `${s.seasonName} (${fmtTime(s.settledAtMs)})`).join(' · ')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 3. ROOMS CONTROL ==================== */}
      {subTab === 'rooms' && (
        <div className="online-subcard" data-testid="admin-active-rooms" style={{ padding: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>🔴 活躍遊戲房（{adminStats?.activeRooms?.length ?? 0} 間）</strong>
            <span className="small muted">觀戰 · 踢人 · 解散 · GM 提示</span>
          </div>
          {!adminStats?.activeRooms || adminStats.activeRooms.length === 0 ? (
            <div className="small muted">目前未有進行中或等候中嘅房間。</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {adminStats.activeRooms.map((rm) => (
                <div
                  key={rm.code}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(15, 23, 42, 0.72)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>
                        {rm.isPrivate ? '🔒 私人房' : '🌐 街場'} #{rm.code} · {VARIANT_NAMES[rm.variant] || rm.variant} ·{' '}
                        <span style={{ color: '#fde047' }}>{rm.stakeLabel}</span>
                      </div>
                      <div className="small muted">
                        {rm.started ? `🟢 第 ${rm.handNumber} 局` : '⏳ 等候開局'} · 真人 {rm.humanCount}/{rm.maxPlayers}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="small primary" onClick={() => onSpectateRoom(rm.code)}>
                        👁️ 觀戰
                      </button>
                      <button
                        type="button"
                        className="small"
                        style={{ color: '#f87171', borderColor: 'rgba(248,113,113,0.45)' }}
                        onClick={async () => {
                          if (!window.confirm(`確定要強制解散房間 #${rm.code}？`)) return
                          const t = await getToken()
                          if (!t) return
                          const res = await disbandAdminRoom(t, rm.code)
                          setLocalMsg(res.ok ? `✅ 已強制解散房間 #${rm.code}` : `❌ ${res.error}`)
                          onRefreshStats()
                        }}
                      >
                        💥 強制解散
                      </button>
                    </div>
                  </div>

                  {/* Seat list with Force Kick */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {rm.seats.map((s) => (
                      <span
                        key={s.seat}
                        className="small"
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.06)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        位{s.seat + 1}: {s.name} {s.isBot ? '[AI]' : ''}
                        {!s.isBot && (
                          <button
                            type="button"
                            className="small"
                            style={{ padding: '0 4px', fontSize: 10, color: '#f87171' }}
                            title="強制踢出此玩家"
                            onClick={async () => {
                              if (!window.confirm(`強制踢出 ${s.name}？`)) return
                              const t = await getToken()
                              if (!t) return
                              const res = await kickAdminRoomSeat(t, rm.code, s.seat)
                              setLocalMsg(res.ok ? `✅ 已踢出 ${s.name}` : `❌ ${res.error}`)
                              onRefreshStats()
                            }}
                          >
                            踢
                          </button>
                        )}
                      </span>
                    ))}
                  </div>

                  {/* Quick GM Room Notice */}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      value={roomNoticeDraft[rm.code] || ''}
                      onChange={(e) => setRoomNoticeDraft((p) => ({ ...p, [rm.code]: e.target.value }))}
                      placeholder="向此房發送 GM 系統提示…"
                      style={{ flex: 1, fontSize: 12, padding: '4px 8px', borderRadius: 6 }}
                    />
                    <button
                      type="button"
                      className="small"
                      disabled={!roomNoticeDraft[rm.code]?.trim()}
                      onClick={async () => {
                        const t = await getToken()
                        if (!t) return
                        const res = await broadcastAdminRoomMessage(t, rm.code, roomNoticeDraft[rm.code].trim())
                        if (res.ok) {
                          setRoomNoticeDraft((p) => ({ ...p, [rm.code]: '' }))
                          setLocalMsg(`📣 已向 #${rm.code} 發送 GM 提示`)
                        } else {
                          setLocalMsg(`❌ ${res.error}`)
                        }
                      }}
                    >
                      📣 發送
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. OPERATIONS ==================== */}
      {subTab === 'ops' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* 4A. Announcements */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>📢 全服跑馬燈 / 公告廣播</strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              <input
                type="text"
                value={annForm.text}
                onChange={(e) => setAnnForm((p) => ({ ...p, text: e.target.value }))}
                placeholder="輸入全服公告內容（大廳＋局內即時廣播）…"
                maxLength={240}
                style={{ fontSize: 12, padding: '6px 8px', borderRadius: 6 }}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  value={annForm.type}
                  onChange={(e) => setAnnForm((p) => ({ ...p, type: e.target.value as 'banner' | 'toast' }))}
                  style={{ fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                >
                  <option value="banner">頂部跑馬燈</option>
                  <option value="toast">彈出 Toast</option>
                </select>
                <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={annForm.pinned}
                    onChange={(e) => setAnnForm((p) => ({ ...p, pinned: e.target.checked }))}
                  />
                  置頂
                </label>
                <span className="small muted">時長(分，0=永久):</span>
                <input
                  type="number"
                  min={0}
                  max={43200}
                  value={annForm.durationMinutes}
                  onChange={(e) => setAnnForm((p) => ({ ...p, durationMinutes: Number(e.target.value || 0) }))}
                  style={{ width: 68, fontSize: 12, padding: '3px 6px', borderRadius: 6 }}
                />
                <button
                  type="button"
                  className="small primary"
                  disabled={!annForm.text.trim()}
                  onClick={async () => {
                    const t = await getToken()
                    if (!t) return
                    const res = await createAdminAnnouncement(t, annForm)
                    if (res.ok) {
                      setAnnForm((p) => ({ ...p, text: '' }))
                      setLocalMsg('📣 已廣播全服公告！')
                      void loadOps()
                    } else setLocalMsg(`❌ ${res.error}`)
                  }}
                >
                  🚀 立即廣播
                </button>
              </div>
              {announcements.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                  {announcements.slice(0, 6).map((a) => (
                    <div key={a.id} className="small" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.05)' }}>
                      <span>{a.pinned ? '📌 ' : ''}[{a.type}] {a.text}</span>
                      <button
                        type="button"
                        className="small"
                        style={{ color: '#f87171' }}
                        onClick={async () => {
                          const t = await getToken()
                          if (!t) return
                          await deleteAdminAnnouncement(t, a.id)
                          void loadOps()
                        }}
                      >
                        刪除
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4B. Promo Codes */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>🎁 兌換碼 / 禮包碼管理 (Promo Codes)</strong>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
              <input
                type="text"
                value={promoForm.code}
                onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="兌換碼 (如 XMAS2026)"
                style={{ width: 130, fontSize: 12, padding: '4px 8px', borderRadius: 6 }}
              />
              <input
                type="number"
                value={promoForm.crystals}
                onChange={(e) => setPromoForm((p) => ({ ...p, crystals: Number(e.target.value || 0) }))}
                placeholder="水晶"
                style={{ width: 78, fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                title="派發水晶"
              />
              <input
                type="number"
                value={promoForm.vipDays}
                onChange={(e) => setPromoForm((p) => ({ ...p, vipDays: Number(e.target.value || 0) }))}
                placeholder="VIP日"
                style={{ width: 64, fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                title="VIP 日數"
              />
              <select
                value={promoForm.title}
                onChange={(e) => setPromoForm((p) => ({ ...p, title: e.target.value }))}
                style={{ fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
              >
                <option value="">無稱號</option>
                <option value="vip">VIP</option>
                <option value="veteran">資深</option>
                <option value="champion">雀神</option>
                <option value="patron">大佬</option>
              </select>
              <input
                type="number"
                value={promoForm.maxUses}
                onChange={(e) => setPromoForm((p) => ({ ...p, maxUses: Number(e.target.value || 0) }))}
                placeholder="上限(0無限)"
                style={{ width: 72, fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                title="總領取次數上限（0=無限）"
              />
              <button
                type="button"
                className="small primary"
                disabled={!promoForm.code.trim()}
                onClick={async () => {
                  const t = await getToken()
                  if (!t) return
                  const res = await createAdminPromoCode(t, promoForm)
                  if (res.ok) {
                    setPromoForm((p) => ({ ...p, code: '' }))
                    setLocalMsg('✅ 已建立兌換碼！')
                    void loadOps()
                  } else setLocalMsg(`❌ ${res.error}`)
                }}
              >
                ➕ 建立
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8, maxHeight: 160, overflowY: 'auto' }}>
              {promoCodes.map((pc) => (
                <div key={pc.code} className="small" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.05)' }}>
                  <span>
                    <strong>{pc.code}</strong> · 💎{pc.crystals} {pc.vipDays ? `· VIP ${pc.vipDays}日` : ''}{' '}
                    {pc.title ? `· [${pc.title}]` : ''} · 已用 {pc.usedCount}/{pc.maxUses || '∞'}
                  </span>
                  <button
                    type="button"
                    className="small"
                    onClick={async () => {
                      const t = await getToken()
                      if (!t) return
                      await toggleAdminPromoCode(t, pc.code, !pc.active)
                      void loadOps()
                    }}
                  >
                    {pc.active ? '✅ 啟用中' : '⛔ 已停用'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 4C. Bulk Grant Compensation */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>💰 一鍵全服補償 / 批量派水晶</strong>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
              <select
                value={bulkForm.filter}
                onChange={(e) => {
                  setBulkForm((p) => ({ ...p, filter: e.target.value }))
                  setBulkPreview(null)
                }}
                style={{ fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
              >
                <option value="all">全部註冊玩家</option>
                <option value="active_7d">近 7 日活躍</option>
                <option value="active_30d">近 30 日活躍</option>
                <option value="vip">有效 VIP 玩家</option>
                <option value="title">指定稱號玩家</option>
              </select>
              {bulkForm.filter === 'title' && (
                <select
                  value={bulkForm.title}
                  onChange={(e) => setBulkForm((p) => ({ ...p, title: e.target.value }))}
                  style={{ fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                >
                  <option value="champion">雀神 (champion)</option>
                  <option value="veteran">資深 (veteran)</option>
                  <option value="patron">大佬 (patron)</option>
                  <option value="vip">VIP (vip)</option>
                </select>
              )}
              <input
                type="number"
                min={1}
                max={5000000}
                value={bulkForm.amount}
                onChange={(e) => setBulkForm((p) => ({ ...p, amount: Number(e.target.value || 0) }))}
                style={{ width: 90, fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
              />
              <input
                type="text"
                value={bulkForm.reason}
                onChange={(e) => setBulkForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="補償備註"
                style={{ flex: 1, minWidth: 110, fontSize: 12, padding: '4px 8px', borderRadius: 6 }}
              />
              <button
                type="button"
                className="small"
                onClick={async () => {
                  const t = await getToken()
                  if (!t) return
                  const res = await previewAdminBulkGrant(t, bulkForm.filter, bulkForm.title)
                  if (res.ok && res.data) setBulkPreview(res.data)
                }}
              >
                🔍 預覽人數
              </button>
            </div>
            {bulkPreview && (
              <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.4)' }}>
                <div className="small" style={{ fontWeight: 700, color: '#fde047' }}>
                  預計發放對象：{bulkPreview.estimatedCount} 人 · 每人 +{bulkForm.amount.toLocaleString()} 💎（總計{' '}
                  {(bulkPreview.estimatedCount * bulkForm.amount).toLocaleString()} 💎）
                </div>
                {bulkPreview.sampleNames.length > 0 && (
                  <div className="small muted">抽樣：{bulkPreview.sampleNames.join('、')}</div>
                )}
                <button
                  type="button"
                  className="small primary"
                  style={{ marginTop: 6 }}
                  disabled={busy || bulkPreview.estimatedCount === 0}
                  onClick={async () => {
                    if (!window.confirm(`二次確認：確定要向 ${bulkPreview.estimatedCount} 位玩家派發 +${bulkForm.amount.toLocaleString()} 💎？`)) return
                    const t = await getToken()
                    if (!t) return
                    setBusy(true)
                    try {
                      const res = await executeAdminBulkGrant(t, bulkForm.filter, bulkForm.amount, bulkForm.reason, bulkForm.title)
                      if (res.ok && res.data) {
                        setLocalMsg(`✅ 已成功向 ${res.data.affectedCount} 位玩家派發 +${res.data.amount.toLocaleString()} 💎`)
                        setBulkPreview(null)
                      } else setLocalMsg(`❌ ${res.error}`)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  ✅ 確認批量派發
                </button>
              </div>
            )}
          </div>

          {/* 4D. Maintenance Mode & Feature Flags */}
          {sysConfig && (
            <div className="online-subcard" style={{ padding: 10 }}>
              <strong>🛠️ 維護模式 & 遠端 Feature Flags（即時生效免 Redeploy）</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    checked={sysConfig.maintenanceMode}
                    onChange={(e) => setSysConfig({ ...sysConfig, maintenanceMode: e.target.checked })}
                  />
                  🚧 開啟維護模式（阻擋一般玩家開新局/配對，現有對局可繼續；Superadmin 可繞過）
                </label>
                <input
                  type="text"
                  value={sysConfig.maintenanceMessage}
                  onChange={(e) => setSysConfig({ ...sysConfig, maintenanceMessage: e.target.value })}
                  placeholder="維護提示訊息"
                  style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6 }}
                />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {Object.keys(VARIANT_NAMES).map((key) => {
                    const enabled = sysConfig.featureFlags[key] !== false
                    return (
                      <label key={key} className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.06)' }}>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            setSysConfig({
                              ...sysConfig,
                              featureFlags: { ...sysConfig.featureFlags, [key]: e.target.checked },
                            })
                          }
                        />
                        {VARIANT_NAMES[key]}
                      </label>
                    )
                  })}
                </div>
                <button
                  type="button"
                  className="small primary"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={async () => {
                    const t = await getToken()
                    if (!t) return
                    const res = await updateAdminConfig(t, {
                      maintenanceMode: sysConfig.maintenanceMode,
                      maintenanceMessage: sysConfig.maintenanceMessage,
                      featureFlags: sysConfig.featureFlags,
                    })
                    if (res.ok && res.data) {
                      setSysConfig(res.data.config)
                      setLocalMsg('✅ 系統設定已儲存並即時廣播至所有在線玩家！')
                    } else setLocalMsg(`❌ ${res.error}`)
                  }}
                >
                  💾 儲存並即時生效
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 5. FEEDBACK ==================== */}
      {subTab === 'pricing' && <AdminShopPricingTab onStatusMsg={setLocalMsg} />}

      {subTab === 'feedback' && <AdminFeedbackPanel onUnreadChange={setUnreadFeedback} />}

      {/* ==================== 6. SECURITY & SYSTEM ==================== */}
      {subTab === 'security' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* 6A. Anti-Cheat Anomalies */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>🚨 反作弊異常偵測</strong>
            <div className="small muted" style={{ marginTop: 4 }}>
              同 IP 多帳號：{anomalies?.sameIpGroups.length ?? 0} 組 · 24h 高勝率異常對戰（≥5局 & ≥80%）：
              {anomalies?.suspiciousPairs.length ?? 0} 組
            </div>
            {anomalies && anomalies.sameIpGroups.length > 0 && (
              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {anomalies.sameIpGroups.slice(0, 8).map((g) => (
                  <div key={g.ip} className="small" style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.12)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <span>
                      <strong>IP {g.ip}</strong> ({g.count} 帳號)：
                      {g.accounts.map((a) => `${a.displayName}${a.banned ? '[封]' : ''}`).join('、')}
                    </span>
                    <button type="button" className="small" style={{ color: '#f87171' }} onClick={() => onBlockIp(g.ip, true)}>
                      封鎖 IP
                    </button>
                  </div>
                ))}
              </div>
            )}
            {anomalies && anomalies.suspiciousPairs.length > 0 && (
              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {anomalies.suspiciousPairs.slice(0, 8).map((sp) => (
                  <div key={sp.id} className="small" style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(245,158,11,0.14)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <span>
                      ⚠️ {sp.nameA} ({sp.winsA}勝) vs {sp.nameB} ({sp.winsB}勝) · 24h共 {sp.hands24h} 局 ({sp.maxWinRate}%)
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" className="small" onClick={() => void openUserDetail(sp.uidA)}>查A</button>
                      <button type="button" className="small" onClick={() => void openUserDetail(sp.uidB)}>查B</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6B. Sensitive Words + Reports Queue */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>🤐 敏感詞庫（{sensitiveWords.length} 個）& 玩家舉報佇列（{reports.filter((r) => r.status === 'open').length} 未處理）</strong>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <input
                type="text"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                placeholder="新增敏感詞…"
                style={{ flex: 1, fontSize: 12, padding: '4px 8px', borderRadius: 6 }}
              />
              <button
                type="button"
                className="small primary"
                disabled={!newWord.trim()}
                onClick={async () => {
                  const next = Array.from(new Set([...sensitiveWords, newWord.trim()]))
                  const t = await getToken()
                  if (!t) return
                  const res = await updateAdminSensitiveWords(t, next)
                  if (res.ok) {
                    setSensitiveWords(next)
                    setNewWord('')
                  }
                }}
              >
                ➕ 新增
              </button>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
              {sensitiveWords.map((w) => (
                <span key={w} className="small" style={{ padding: '2px 7px', borderRadius: 999, background: 'rgba(255,255,255,0.08)' }}>
                  {w}{' '}
                  <button
                    type="button"
                    style={{ border: 'none', background: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}
                    onClick={async () => {
                      const next = sensitiveWords.filter((x) => x !== w)
                      const t = await getToken()
                      if (!t) return
                      const res = await updateAdminSensitiveWords(t, next)
                      if (res.ok) setSensitiveWords(next)
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            {reports.length > 0 && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 140, overflowY: 'auto' }}>
                {reports.slice(0, 15).map((r) => (
                  <div key={r.id} className="small" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.04)' }}>
                    <span>
                      [{r.status}] {r.reporterName} 舉報 <strong>{r.targetName}</strong>：{r.reason}
                    </span>
                    {r.status === 'open' && (
                      <button
                        type="button"
                        className="small"
                        onClick={async () => {
                          const t = await getToken()
                          if (!t) return
                          await updateAdminReport(t, r.id, 'resolved', 'GM 已處理')
                          void loadSecurity()
                        }}
                      >
                        ✅ 標記已處理
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6C. Server Health & Error Logs */}
          {health && (
            <div className="online-subcard" style={{ padding: 10 }}>
              <strong>🖥️ Server Health & Error Logs</strong>
              <div className="small muted" style={{ marginTop: 4 }}>
                Node {health.nodeVersion} · Uptime {Math.floor(health.uptimeSec / 60)} 分鐘 · RSS {health.memoryMb.rss} MB
                (Heap {health.memoryMb.heapUsed}/{health.memoryMb.heapTotal} MB) · WS {health.connectedSockets} · 房間{' '}
                {health.activeRooms}
              </div>
              {health.errorLogs.length === 0 ? (
                <div className="small up" style={{ marginTop: 4 }}>✅ 最近無伺服器錯誤紀錄</div>
              ) : (
                <div style={{ marginTop: 6, maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {health.errorLogs.slice(0, 15).map((e) => (
                    <div key={e.id} className="small" style={{ color: '#fca5a5' }}>
                      [{fmtTime(e.createdAtMs)}] ({e.context}) {e.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6D. Audit Logs */}
          <div className="online-subcard" style={{ padding: 10 }}>
            <strong>📜 操作審計日誌 (Audit Log)</strong>
            <div style={{ marginTop: 6, maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {auditLogs.length === 0 ? (
                <div className="small muted">暫無操作紀錄</div>
              ) : (
                auditLogs.slice(0, 30).map((lg) => (
                  <div key={lg.id} className="small" style={{ padding: '3px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)' }}>
                    <span className="muted">[{fmtTime(lg.createdAtMs)}]</span> <strong>{lg.actorName}</strong> ·{' '}
                    <span style={{ color: '#38bdf8' }}>{lg.action}</span> → {lg.target}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 6E. Admin Soundboard moved here */}
          <AdminSoundboard />
        </div>
      )}

      {/* ==================== MODAL: Player Detail ==================== */}
      {detailModal && (
        <div className="backdrop" style={{ zIndex: 2600 }} onClick={() => setDetailModal(null)}>
          <div className="settings-modal" style={{ width: 'min(94vw, 520px)', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>👤 玩家詳情：{detailModal.user.displayName}</h3>
              <button type="button" className="small" onClick={() => setDetailModal(null)}>✕</button>
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>
              UID: {detailModal.user.uid} · IP: {detailModal.user.lastIp || '—'} · 💎 {detailModal.user.crystals.toLocaleString()} · 勝{' '}
              {detailModal.user.wins}/{detailModal.user.handsPlayed}
            </div>
            <div style={{ marginTop: 10 }}>
              <strong className="small">🔗 同 IP 關聯帳號（{detailModal.sameIpAccounts.length}）</strong>
              {detailModal.sameIpAccounts.length === 0 ? (
                <div className="small muted">無同 IP 其他帳號</div>
              ) : (
                detailModal.sameIpAccounts.map((a) => (
                  <div key={a.uid} className="small">• {a.displayName} ({a.uid.slice(0, 8)}) · 💎 {a.crystals} {a.banned ? '[已封]' : ''}</div>
                ))
              )}
            </div>
            <div style={{ marginTop: 10 }}>
              <strong className="small">📜 相關 GM 操作紀錄（{detailModal.auditHistory.length}）</strong>
              {detailModal.auditHistory.length === 0 ? (
                <div className="small muted">無相關紀錄</div>
              ) : (
                detailModal.auditHistory.slice(0, 15).map((h) => (
                  <div key={h.id} className="small">• [{fmtTime(h.createdAtMs)}] {h.actorName}: {h.action}</div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: Manual Season Settlement ==================== */}
      {showSettleModal && (
        <div className="backdrop" style={{ zIndex: 2600 }} onClick={() => setShowSettleModal(false)}>
          <div className="settings-modal" style={{ width: 'min(94vw, 460px)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>🏁 手動結算賽季</h3>
              <button type="button" className="small" onClick={() => setShowSettleModal(false)}>✕</button>
            </div>
            <p className="small muted" style={{ margin: '6px 0' }}>
              系統會先將當前排行榜備份至 Firestore <code>season_snapshots</code>，再依下方規則自動派獎並可選重置勝場與局數。
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="small">
                賽季名稱：
                <input
                  type="text"
                  value={seasonForm.seasonName}
                  onChange={(e) => setSeasonForm((p) => ({ ...p, seasonName: e.target.value }))}
                  style={{ width: '100%', marginTop: 2 }}
                />
              </label>
              <label className="small">
                Top 1 水晶（預設 50,000 + champion 稱號）：
                <input
                  type="number"
                  value={seasonForm.top1Crystals}
                  onChange={(e) => setSeasonForm((p) => ({ ...p, top1Crystals: Number(e.target.value || 0) }))}
                  style={{ width: '100%', marginTop: 2 }}
                />
              </label>
              <label className="small">
                Top 2–3 水晶（預設 30,000）：
                <input
                  type="number"
                  value={seasonForm.top23Crystals}
                  onChange={(e) => setSeasonForm((p) => ({ ...p, top23Crystals: Number(e.target.value || 0) }))}
                  style={{ width: '100%', marginTop: 2 }}
                />
              </label>
              <label className="small">
                Top 4–10 水晶（預設 10,000）：
                <input
                  type="number"
                  value={seasonForm.top410Crystals}
                  onChange={(e) => setSeasonForm((p) => ({ ...p, top410Crystals: Number(e.target.value || 0) }))}
                  style={{ width: '100%', marginTop: 2 }}
                />
              </label>
              <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={seasonForm.resetScores}
                  onChange={(e) => setSeasonForm((p) => ({ ...p, resetScores: e.target.checked }))}
                />
                結算後重置排行榜勝場與對局數（新賽季由 0 開始）
              </label>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`確定要結算賽季「${seasonForm.seasonName}」並自動派發獎賞？`)) return
                  const t = await getToken()
                  if (!t) return
                  setBusy(true)
                  try {
                    const res = await settleAdminSeason(t, seasonForm)
                    if (res.ok) {
                      setShowSettleModal(false)
                      setLocalMsg(`🏆 賽季「${seasonForm.seasonName}」已成功結算並備份快照！`)
                      void loadUsersAndLb()
                    } else setLocalMsg(`❌ ${res.error}`)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? '結算中…' : '✅ 確認結算賽季'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
