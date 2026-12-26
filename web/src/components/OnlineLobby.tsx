import { useEffect, useRef, useState } from 'react'
import type { GameVariant, GameView } from '../api'
import {
  auth,
  isEmbeddedMobileApp,
  onAuthStateChanged,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signInWithGoogleCredential,
  signOutUser,
  type User,
} from '../firebase'
import type { LanTableEvent } from '../lan'
import { variantChineseName } from '../lan'
import { AdminFeedbackPanel } from './AdminFeedbackPanel'
import type {
  OnlineAdminStats,
  OnlineConnStatus,
  OnlineEquippedPayload,
  OnlineLeaderboardRow,
  OnlineMatchSession,
  OnlineProfile,
  OnlineRoomSummary,
  OnlineSpectateSnapshot,
  OnlineTitleId,
} from '../online'
import {
  ONLINE_SERVER_URL,
  ONLINE_TITLES,
  RENAME_TICKET_COST,
  VIP_TICKET_COST,
  adminBanUser,
  adminBlockIp,
  adminGrantCrystals,
  adminGrantTitle,
  buyOnlineRename,
  buyOnlineVip,
  claimOnlineDailyCheckin,
  fetchAdminStats,
  fetchOnlineLeaderboard,
  fetchPublicActiveRooms,
  onlineWsUrl,
} from '../online'
import type { SlamFxSkin, WinFxSkin } from '../shop'
import { AdminSoundboard } from './AdminSoundboard'
import { AdminSpectateModal } from './AdminSpectateModal'
import { DisclaimerModal } from './DisclaimerModal'

function TitleBadge({ title }: { title?: string }) {
  if (!title || !(title in ONLINE_TITLES)) return null
  const cfg = ONLINE_TITLES[title as keyof typeof ONLINE_TITLES]
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
        boxShadow: cfg.glow,
        fontSize: '0.68rem',
        padding: '1px 7px',
        borderRadius: 999,
        fontWeight: 900,
        letterSpacing: '0.04em',
        lineHeight: 1.35,
      }}
    >
      {cfg.label}
    </span>
  )
}

interface Props {
  ownedCosmetics: string[]
  equipped: OnlineEquippedPayload
  onStartOnlineMatch: (session: OnlineMatchSession, initialView: GameView, initialRoom: OnlineRoomSummary) => void
  onReceiveOnlineView: (
    nextView: GameView,
    seatNames: string[],
    seatWinFx: WinFxSkin[],
    turnDeadlineMs: number | null,
    room: OnlineRoomSummary,
  ) => void
  onReceiveOnlineRoom?: (room: OnlineRoomSummary) => void
  onConnectionStatusChange?: (status: OnlineConnStatus) => void
  onTableEvent: (ev: LanTableEvent) => void
  onOnlineCrystalsUpdate: (crystals: number) => void
  onOnlineTitleUpdate?: (title: string) => void
  recentOpponents?: import('../playerProfile').RecentOpponent[]
  initialJoinCode?: string | null
  onConsumedJoinCode?: () => void
  onBack: () => void
}

type LobbyTab = 'quick' | 'private' | 'rank' | 'admin'

const QUICK_VARIANTS: { id: GameVariant; icon: string; name: string; sub: string }[] = [
  { id: 'hk', icon: '🇭🇰', name: '香港 3 番', sub: '13 番封頂 · 4 人場' },
  { id: 'paomazai', icon: '🐎', name: '跑馬仔', sub: '$20/$40 · 4 馬 · 4 人場' },
  { id: 'two_player', icon: '⚔️', name: '二人麻雀', sub: '1v1 速決 · 2 人即開' },
  { id: 'taiwan', icon: '🇹🇼', name: '台灣 16 張', sub: '底 100 / 20 · 4 人場' },
]

interface PrivateStakePreset {
  id: string
  label: string
  mult: number
  minFaan?: number
  faanCap?: number
}

const PRIVATE_STAKE_PRESETS: Record<GameVariant, PrivateStakePreset[]> = {
  hk: [
    { id: 'hk_8_64', label: '8番64', mult: 1, minFaan: 3, faanCap: 8 },
    { id: 'hk_10_128', label: '10番128', mult: 1, minFaan: 3, faanCap: 13 },
    { id: 'hk_10_256', label: '10番256', mult: 2, minFaan: 3, faanCap: 13 },
    { id: 'hk_10_512', label: '10番512', mult: 4, minFaan: 3, faanCap: 13 },
    { id: 'hk_10_1024', label: '10番1024', mult: 8, minFaan: 3, faanCap: 13 },
  ],
  two_player: [
    { id: 'tp_8_64', label: '8番64', mult: 1, minFaan: 1, faanCap: 8 },
    { id: 'tp_10_128', label: '10番128', mult: 1, minFaan: 1, faanCap: 13 },
    { id: 'tp_10_256', label: '10番256', mult: 2, minFaan: 1, faanCap: 13 },
    { id: 'tp_10_512', label: '10番512', mult: 4, minFaan: 1, faanCap: 13 },
  ],
  paomazai: [
    { id: 'pm_5_10', label: '$5 / $10', mult: 0.25 },
    { id: 'pm_10_20', label: '$10 / $20', mult: 0.5 },
    { id: 'pm_20_40', label: '$20 / $40', mult: 1 },
    { id: 'pm_50_100', label: '$50 / $100', mult: 2.5 },
    { id: 'pm_100_200', label: '$100 / $200', mult: 5 },
  ],
  taiwan: [
    { id: 'tw_50_10', label: '50 / 10', mult: 0.5 },
    { id: 'tw_100_20', label: '100 / 20', mult: 1 },
    { id: 'tw_200_50', label: '200 / 50', mult: 2 },
    { id: 'tw_500_100', label: '500 / 100', mult: 5 },
  ],
  riichi: [
    { id: 'jp_3', label: '點3 (千點$3)', mult: 0.6 },
    { id: 'jp_5', label: '點5 (千點$5)', mult: 1 },
    { id: 'jp_10', label: '點10 (千點$10)', mult: 2 },
    { id: 'jp_20', label: '點20 (千點$20)', mult: 4 },
  ],
}

export function OnlineLobby({
  ownedCosmetics,
  equipped,
  onStartOnlineMatch,
  onReceiveOnlineView,
  onReceiveOnlineRoom,
  onConnectionStatusChange,
  onTableEvent,
  onOnlineCrystalsUpdate,
  onOnlineTitleUpdate,
  recentOpponents = [],
  initialJoinCode = null,
  onConsumedJoinCode,
  onBack,
}: Props) {
  const [fbUser, setFbUser] = useState<User | null>(auth.currentUser)
  const [incomingInvite, setIncomingInvite] = useState<{
    code: string
    fromName: string
    variant: GameVariant
    stakeLabel: string
  } | null>(null)
  const [inviteToast, setInviteToast] = useState<string | null>(null)
  const pendingInviteTargetRef = useRef<{ uid?: string; name: string } | null>(null)
  const consumedInitialJoinRef = useRef<string | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem('online_nickname') || ''
    } catch {
      return ''
    }
  })
  const [authBusy, setAuthBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [popupFallback, setPopupFallback] = useState(false)

  // Connected Online WS state
  const [wsConnected, setWsConnected] = useState(false)
  const [wsReconnectKey, setWsReconnectKey] = useState(0)
  const [publicActiveRooms, setPublicActiveRooms] = useState<number | null>(null)
  const [lobbyStats, setLobbyStats] = useState<{
    onlineCount: number
    activeRooms: number
    queues: Record<string, number>
  } | null>(null)
  const [profile, setProfile] = useState<OnlineProfile | null>(null)
  const [tab, setTab] = useState<LobbyTab>('quick')
  const [quickVariant, setQuickVariant] = useState<GameVariant>('hk')
  const [queueInfo, setQueueInfo] = useState<{ variant: GameVariant; waiting: number; needed: number } | null>(null)
  const [queueSeconds, setQueueSeconds] = useState(0)

  const [privateVariant, setPrivateVariant] = useState<GameVariant>('hk')
  const [privateStakeId, setPrivateStakeId] = useState<string>('hk_10_128')
  const [customTenFaan, setCustomTenFaan] = useState<string>('256')
  const [customMinFaan, setCustomMinFaan] = useState<number>(3)
  const [customFaanCap, setCustomFaanCap] = useState<number>(13)
  const [customPmWin, setCustomPmWin] = useState<string>('40')
  const [customMult, setCustomMult] = useState<string>('2')
  const [joinCode, setJoinCode] = useState('')
  const [room, setRoom] = useState<OnlineRoomSummary | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  const [leaderboard, setLeaderboard] = useState<OnlineLeaderboardRow[]>([])
  const [adminStats, setAdminStats] = useState<OnlineAdminStats | null>(null)
  const [adminLoading, setAdminLoading] = useState(false)
  const [adminError, setAdminError] = useState<string | null>(null)
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameBusy, setRenameBusy] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [vipBusy, setVipBusy] = useState(false)
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null)
  const [adminIpInput, setAdminIpInput] = useState('')
  const [adminGrantUid, setAdminGrantUid] = useState<string | null>(null)
  const [adminGrantAmount, setAdminGrantAmount] = useState('5000')
  const [spectateSnapshot, setSpectateSnapshot] = useState<OnlineSpectateSnapshot | null>(null)
  const [spectateEndedReason, setSpectateEndedReason] = useState<string | null>(null)
  const [showDisclaimer, setShowDisclaimer] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)

  const startAdminSpectate = (code: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setAdminActionMsg('⚠️ 連線未就緒，請稍候再試觀戰')
      return
    }
    setSpectateEndedReason(null)
    wsRef.current.send(JSON.stringify({ type: 'admin_spectate', code }))
  }

  const stopAdminSpectate = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'admin_stop_spectate' }))
    }
    setSpectateSnapshot(null)
    setSpectateEndedReason(null)
  }
  const matchStartedRef = useRef(false)
  const leavingUntilMsRef = useRef(0)
  const activeRoomRef = useRef<OnlineRoomSummary | null>(null)
  const mySeatRef = useRef<number>(0)
  const profileRoleRef = useRef<string>('player')

  const handleBuyVip = async () => {
    if (!fbUser || vipBusy) return
    setVipBusy(true)
    setError(null)
    setCheckinMsg(null)
    try {
      const token = await fbUser.getIdToken()
      const res = await buyOnlineVip(token)
      setProfile((prev) =>
        prev
          ? { ...prev, crystals: res.crystals, vipUntilMs: res.vipUntilMs, title: res.title, isVip: true }
          : prev,
      )
      onOnlineCrystalsUpdate(res.crystals)
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'refresh_profile' }))
      }
      const daysLeft = Math.max(1, Math.ceil((res.vipUntilMs - Date.now()) / (24 * 60 * 60 * 1000)))
      setCheckinMsg(`👑 購買 VIP 成功！已獲得紫色 VIP 稱號＋房主踢人特權（剩餘 ${daysLeft} 日，已扣 1,000 💎）`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setVipBusy(false)
    }
  }

  const handleBuyRename = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fbUser) return
    const clean = renameDraft.trim().slice(0, 20)
    if (!clean) {
      setRenameError('請輸入新暱稱（1–20 字）')
      return
    }
    setRenameBusy(true)
    setRenameError(null)
    try {
      const token = await fbUser.getIdToken()
      const res = await buyOnlineRename(token, clean)
      const nextName = res.displayName ?? clean
      const nextCrystals = typeof res.crystals === 'number' ? res.crystals : Math.max(0, (profile?.crystals ?? 0) - RENAME_TICKET_COST)
      setProfile((prev) => (prev ? { ...prev, displayName: nextName, crystals: nextCrystals } : prev))
      setNickname(nextName)
      try {
        localStorage.setItem('online_nickname', nextName)
      } catch {
        // ignore
      }
      onOnlineCrystalsUpdate(nextCrystals)
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'refresh_profile' }))
      }
      setRenameOpen(false)
      setRenameDraft('')
      setCheckinMsg(`🎫 改名成功！新暱稱：${nextName}（已扣除 ${RENAME_TICKET_COST.toLocaleString()} 💎）`)
    } catch (err: unknown) {
      setRenameError(err instanceof Error ? err.message : String(err))
    } finally {
      setRenameBusy(false)
    }
  }

  const loadAdminStats = async () => {
    if (!fbUser || profile?.role !== 'superadmin') return
    setAdminLoading(true)
    setAdminError(null)
    try {
      const token = await fbUser.getIdToken()
      const data = await fetchAdminStats(token)
      setAdminStats(data)
    } catch (e: unknown) {
      setAdminError(e instanceof Error ? e.message : String(e))
    } finally {
      setAdminLoading(false)
    }
  }

  const runAdminAction = async (fn: (token: string) => Promise<string>) => {
    if (!fbUser || profile?.role !== 'superadmin') return
    setAdminError(null)
    setAdminActionMsg(null)
    try {
      const token = await fbUser.getIdToken()
      const msg = await fn(token)
      setAdminActionMsg(msg)
      await loadAdminStats()
    } catch (e: unknown) {
      setAdminError(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u)
      setAuthReady(true)
      if (u?.displayName && !nickname) {
        setNickname(u.displayName)
      }
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    if (fbUser) return
    let active = true
    void fetchPublicActiveRooms().then((count) => {
      if (active) setPublicActiveRooms(count)
    })
    return () => {
      active = false
    }
  }, [fbUser])

  // Receive Google OAuth credential returned from system browser deep link (`wodukzi://auth-callback`)
  useEffect(() => {
    const applyNativeAuth = async (rawJson: string) => {
      if (!rawJson) return
      setAuthBusy(true)
      setError(null)
      try {
        const data = JSON.parse(rawJson) as { idToken?: string; accessToken?: string }
        await signInWithGoogleCredential(data.idToken ?? null, data.accessToken ?? null)
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        setError(`Google 登入失敗：${msg}`)
      } finally {
        setAuthBusy(false)
      }
    }

    const win = window as unknown as {
      __onNativeGoogleAuth?: (json: string) => void
      AndroidBridge?: { consumePendingGoogleAuth?: () => string }
    }
    win.__onNativeGoogleAuth = (json: string) => {
      void applyNativeAuth(json)
    }
    const pending = win.AndroidBridge?.consumePendingGoogleAuth?.()
    if (pending) {
      void applyNativeAuth(pending)
    }
    return () => {
      delete win.__onNativeGoogleAuth
    }
  }, [])

  // Queue wait timer (after 20s, enable "補 AI 即開枱"!)
  useEffect(() => {
    if (!queueInfo) {
      setQueueSeconds(0)
      return
    }
    const iv = window.setInterval(() => setQueueSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(iv)
  }, [queueInfo])

  // Load leaderboard when Rank tab opens, or admin stats when Admin tab opens
  useEffect(() => {
    if (tab === 'rank' && fbUser) {
      fbUser
        .getIdToken()
        .then((token) => fetchOnlineLeaderboard(token))
        .then(setLeaderboard)
        .catch(() => {})
    } else if (tab === 'admin' && profile?.role === 'superadmin') {
      void loadAdminStats()
    }
  }, [tab, profile?.role, fbUser])

  // Auto-connect WebSocket to Cloud Run when Firebase user is signed in (with auto-reconnect)
  useEffect(() => {
    if (!fbUser) {
      wsRef.current?.close()
      wsRef.current = null
      setWsConnected(false)
      setProfile(null)
      return
    }

    let cancelled = false
    let pingIv: number | null = null
    let reconnectTimer: number | null = null
    let retryCount = 0

    const clearTimers = () => {
      if (pingIv) {
        window.clearInterval(pingIv)
        pingIv = null
      }
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
    }

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer) return
      const delay = Math.min(5000, 1200 + retryCount * 1000)
      retryCount += 1
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        if (!cancelled) void connect()
      }, delay)
    }

    const connect = async () => {
      if (cancelled) return
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return
      }
      onConnectionStatusChange?.('reconnecting')
      try {
        const idToken = await fbUser.getIdToken()
        if (cancelled) return
        const ws = new WebSocket(onlineWsUrl())
        wsRef.current = ws

        ws.onopen = () => {
          if (cancelled) return
          retryCount = 0
          const chosenName = (nickname || fbUser.displayName || fbUser.email?.split('@')[0] || '雀神玩家').trim()
          ws.send(
            JSON.stringify({
              type: 'auth',
              idToken,
              displayName: chosenName,
              ownedCosmetics,
              equipped,
            }),
          )
          if (pingIv) window.clearInterval(pingIv)
          pingIv = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }))
          }, 15000)
        }

        ws.onmessage = (ev) => {
          let msg: Record<string, unknown>
          try {
            msg = JSON.parse(String(ev.data))
          } catch {
            return
          }
          if (msg.type === 'authed') {
            setWsConnected(true)
            onConnectionStatusChange?.('connected')
            setError(null)
            const p = msg.profile as OnlineProfile
            profileRoleRef.current = p.role ?? 'player'
            setProfile(p)
            onOnlineCrystalsUpdate(p.crystals)
          } else if (msg.type === 'crystals_update') {
            const nextC = Number(msg.crystals ?? 0)
            setProfile((prev) => (prev ? { ...prev, crystals: nextC } : prev))
            onOnlineCrystalsUpdate(nextC)
          } else if (msg.type === 'profile_update') {
            setProfile((prev) =>
              prev
                ? {
                    ...prev,
                    displayName: typeof msg.displayName === 'string' ? msg.displayName : prev.displayName,
                    crystals: typeof msg.crystals === 'number' ? msg.crystals : prev.crystals,
                    title: typeof msg.title === 'string' ? msg.title : prev.title,
                    vipUntilMs: typeof msg.vipUntilMs === 'number' ? msg.vipUntilMs : prev.vipUntilMs,
                    isVip: typeof msg.isVip === 'boolean' ? msg.isVip : prev.isVip,
                  }
                : prev,
            )
            if (typeof msg.crystals === 'number') onOnlineCrystalsUpdate(msg.crystals)
          } else if (msg.type === 'lobby_stats') {
            setLobbyStats({
              onlineCount: Number(msg.onlineCount ?? 0),
              activeRooms: Number(msg.activeRooms ?? 0),
              queues: (msg.queues as Record<string, number>) ?? {},
            })
          } else if (msg.type === 'queue_status') {
            setQueueInfo({
              variant: msg.variant as GameVariant,
              waiting: Number(msg.waiting ?? 1),
              needed: Number(msg.needed ?? 4),
            })
          } else if (msg.type === 'queue_cancelled') {
            setQueueInfo(null)
          } else if (msg.type === 'room') {
            const r = msg.room as OnlineRoomSummary
            activeRoomRef.current = r
            if (!r.started) matchStartedRef.current = false
            setRoom(r)
            setQueueInfo(null)
            onReceiveOnlineRoom?.(r)
            const target = pendingInviteTargetRef.current
            if (target && r.isPrivate && !r.started) {
              pendingInviteTargetRef.current = null
              const inviteUrl = `${ONLINE_SERVER_URL}/?joinRoom=${r.code}`
              const text = `🀄 喂 ${target.name}！嚟「我毒至打牌」開枱啦！\n房號：${r.code}（${variantChineseName(r.variant)}）\n一鍵入房：${inviteUrl}`
              navigator.clipboard?.writeText(text).catch(() => {})
              setInviteToast(`✅ 已為 ${target.name} 開私人房 #${r.code} 並複製 WhatsApp 約戰連結！`)
              if (target.uid && wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'invite_player', targetUid: target.uid }))
              }
            }
          } else if (msg.type === 'room_invite') {
            const code = String(msg.code || '')
            if (code) {
              setIncomingInvite({
                code,
                fromName: String(msg.fromName || '雀友'),
                variant: (msg.variant as GameVariant) || 'hk',
                stakeLabel: String(msg.stakeLabel || ''),
              })
            }
          } else if (msg.type === 'invite_result') {
            if (msg.delivered) {
              setInviteToast(`🔔 對方剛好在線，已即時彈出約戰通知（房號 #${String(msg.code || '')}），同時已複製 WhatsApp 連結！`)
            }
          } else if (msg.type === 'left_room') {
            activeRoomRef.current = null
            setRoom(null)
            setQueueInfo(null)
            matchStartedRef.current = false
          } else if (msg.type === 'view') {
            if (Date.now() < leavingUntilMsRef.current) {
              // Ignore stray in-flight server view updates right after explicit leave_room!
              return
            }
            const r = msg.room as OnlineRoomSummary
            const seat = Number(msg.seat ?? 0)
            const seatNames = (msg.seatNames as string[]) ?? []
            const seatWinFx = (msg.seatWinFx as WinFxSkin[]) ?? []
            const turnDeadlineMs = (msg.turnDeadlineMs as number | null) ?? null
            const view = msg.view as GameView
            activeRoomRef.current = r
            mySeatRef.current = seat
            setRoom(r)
            setQueueInfo(null)

            if (!matchStartedRef.current) {
              matchStartedRef.current = true
              const session: OnlineMatchSession = {
                isOnline: true,
                role: r.hostUid === fbUser.uid ? 'host' : 'guest',
                mySeat: seat,
                myUid: fbUser.uid,
                isSuperadmin: profileRoleRef.current === 'superadmin',
                roomName: r.isPrivate ? `私人局 #${r.code}` : `街場 · ${variantChineseName(r.variant)}`,
                roomCode: r.code,
                stakeLabel: r.stakeLabel,
                seatNames,
                seatWinFx,
                turnDeadlineMs,
                sendAction: async (action: number) => {
                  wsRef.current?.send(JSON.stringify({ type: 'action', action }))
                },
                sendChat: (text: string) => {
                  wsRef.current?.send(JSON.stringify({ type: 'chat', text }))
                },
                sendSlam: (slamFx?: SlamFxSkin) => {
                  wsRef.current?.send(JSON.stringify({ type: 'slam', slamFx: slamFx ?? equipped.slamFx }))
                },
                sendThrowProp: (prop, targetSeat) => {
                  wsRef.current?.send(JSON.stringify({ type: 'throw_prop', prop, targetSeat }))
                },
                nextHand: async () => {
                  wsRef.current?.send(JSON.stringify({ type: 'next_hand' }))
                },
                sendReadyNext: () => {
                  wsRef.current?.send(JSON.stringify({ type: 'ready_next' }))
                },
                sendHostNextDecision: (mode: 'fill_ai' | 'wait_players') => {
                  wsRef.current?.send(JSON.stringify({ type: 'host_next_decision', mode }))
                },
                sendSuperadminAutoStep: () => {
                  wsRef.current?.send(JSON.stringify({ type: 'superadmin_auto_step' }))
                },
                reconnectNow: () => {
                  onConnectionStatusChange?.('reconnecting')
                  setWsConnected(false)
                  try {
                    wsRef.current?.close()
                  } catch {
                    // ignore
                  }
                  wsRef.current = null
                  setWsReconnectKey((k) => k + 1)
                },
                leave: () => {
                  leavingUntilMsRef.current = Date.now() + 2500
                  matchStartedRef.current = false
                  activeRoomRef.current = null
                  setRoom(null)
                  setQueueInfo(null)
                  try {
                    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                      wsRef.current.send(JSON.stringify({ type: 'leave_room' }))
                    }
                  } catch {
                    // ignore
                  }
                },
              }
              onStartOnlineMatch(session, view, r)
            } else {
              onReceiveOnlineView(view, seatNames, seatWinFx, turnDeadlineMs, r)
            }
          } else if (msg.type === 'table_event') {
            onTableEvent(msg.event as LanTableEvent)
          } else if (msg.type === 'spectate_view' && msg.snapshot) {
            setSpectateEndedReason(null)
            setSpectateSnapshot(msg.snapshot as OnlineSpectateSnapshot)
          } else if (msg.type === 'spectate_ended') {
            setSpectateEndedReason(String(msg.reason || '該局房間已結束'))
          } else if (msg.type === 'error') {
            setError(String(msg.message ?? '連線發生錯誤'))
          }
        }

        ws.onerror = () => {
          if (!cancelled) onConnectionStatusChange?.('disconnected')
        }
        ws.onclose = () => {
          if (pingIv) {
            window.clearInterval(pingIv)
            pingIv = null
          }
          if (wsRef.current === ws) wsRef.current = null
          if (!cancelled) {
            setWsConnected(false)
            onConnectionStatusChange?.('reconnecting')
            scheduleReconnect()
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError(String(e))
          onConnectionStatusChange?.('disconnected')
          scheduleReconnect()
        }
      }
    }

    const onResume = () => {
      if (cancelled || document.visibilityState === 'hidden') return
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        retryCount = 0
        void connect()
      }
    }
    window.addEventListener('online', onResume)
    document.addEventListener('visibilitychange', onResume)

    void connect()
    return () => {
      cancelled = true
      clearTimers()
      window.removeEventListener('online', onResume)
      document.removeEventListener('visibilitychange', onResume)
      // Do NOT close active match WebSocket if match already handed off to App!
      if (!matchStartedRef.current) {
        wsRef.current?.close()
        wsRef.current = null
      }
    }
  }, [fbUser, wsReconnectKey])

  const handleGoogleLogin = async () => {
    setError(null)
    if (isEmbeddedMobileApp()) {
      const bridge = (window as unknown as { AndroidBridge?: { openExternalUrl?: (u: string) => void } }).AndroidBridge
      const authUrl = `${ONLINE_SERVER_URL}/?mobile_auth=1`
      if (bridge?.openExternalUrl) {
        bridge.openExternalUrl(authUrl)
        return
      }
    }
    setAuthBusy(true)
    try {
      await signInWithGoogle()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (/popup|unauthorized-domain|cancelled/i.test(msg)) {
        setPopupFallback(true)
        setError('Google 彈窗登入被限制，請改用下方帳號／Email 登入，或點擊下方連結於瀏覽器登入。')
      } else {
        setError(`登入失敗：${msg}`)
      }
    } finally {
      setAuthBusy(false)
    }
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setAuthBusy(true)
    try {
      if (nickname.trim()) {
        try {
          localStorage.setItem('online_nickname', nickname.trim())
        } catch {
          // ignore
        }
      }
      if (authMode === 'register') {
        await registerWithEmail(email, password, nickname || email.split('@')[0])
      } else {
        await signInWithEmail(email, password)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(`驗證失敗：${msg}`)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleCloudCheckin = async () => {
    if (!fbUser) return
    setCheckinMsg(null)
    try {
      const token = await fbUser.getIdToken()
      const res = await claimOnlineDailyCheckin(token)
      if (res.ok) {
        setProfile((prev) =>
          prev ? { ...prev, crystals: res.crystals, lastCheckinMs: res.lastCheckinMs ?? Date.now() } : prev,
        )
        onOnlineCrystalsUpdate(res.crystals)
        setCheckinMsg(`🎉 雲端簽到成功！+${res.reward?.toLocaleString()} 💎`)
      } else {
        const hrs = Math.ceil((res.waitMs ?? 0) / 3600000)
        setCheckinMsg(`⏳ 今日已簽到，約 ${hrs} 小時後可再領取！`)
      }
    } catch (e) {
      setCheckinMsg(String(e))
    }
  }

  useEffect(() => {
    if (profile?.title !== undefined) {
      onOnlineTitleUpdate?.(profile.title || '')
    }
  }, [profile?.title, onOnlineTitleUpdate])

  useEffect(() => {
    if (!initialJoinCode || !wsConnected || !profile) return
    if (consumedInitialJoinRef.current === initialJoinCode) return
    consumedInitialJoinRef.current = initialJoinCode
    setTab('private')
    setJoinCode(initialJoinCode)
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      leavingUntilMsRef.current = 0
      wsRef.current.send(JSON.stringify({ type: 'join_private', code: initialJoinCode }))
    }
    onConsumedJoinCode?.()
  }, [initialJoinCode, wsConnected, profile, onConsumedJoinCode])

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      if (
        payload.type === 'quick_match' ||
        payload.type === 'fill_bots' ||
        payload.type === 'create_private' ||
        payload.type === 'join_private' ||
        payload.type === 'start_private'
      ) {
        leavingUntilMsRef.current = 0
      }
      setError(null)
      wsRef.current.send(JSON.stringify(payload))
    } else {
      setError('尚未連上雲端伺服器，請稍候重試。')
    }
  }

  const copyInvite = () => {
    if (!room) return
    const inviteUrl = `${ONLINE_SERVER_URL}/?joinRoom=${room.code}`
    const text = `🀄 來「我毒至打牌 Online」開枱！房號：${room.code}（${variantChineseName(room.variant)}）\n一鍵入房：${inviteUrl}`
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 2000)
  }

  // ===== 1. LOGIN SCREEN (Required before Online Play) =====
  if (!authReady) {
    return (
      <div className="lan-wrap">
        <div className="lan-card">
          <h2>🌐 連線雲端帳號中…</h2>
        </div>
      </div>
    )
  }

  if (!fbUser) {
    return (
      <div className="lan-wrap" data-testid="online-login">
        <div className="lan-card online-card">
          <div className="online-head-row">
            <h2>🌐 線上對戰 · 會員登入</h2>
            <button type="button" className="small" onClick={onBack}>
              ← 返回
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 0 }}>
            Online 模式採用<strong>完全零 AI 提示</strong>＋<strong>防透視雲端派牌</strong>。登入後會自動繼承你單機商城已解鎖嘅全部食糊／拍枱／甩牌／牌枱特效！
          </p>

          {publicActiveRooms !== null && (
            <div className="online-active-rooms-pill" data-testid="online-login-rooms-badge">
              <span>🟢</span>
              <span>目前活躍房數：<strong>{publicActiveRooms}</strong> 間</span>
            </div>
          )}

          {error && <div className="error" style={{ marginBottom: 10 }}>{error}</div>}

          <button
            type="button"
            className="primary online-google-btn"
            disabled={authBusy}
            onClick={handleGoogleLogin}
            data-testid="online-google-btn"
          >
            🔐 使用 Google 帳號一鍵登入
          </button>

          {popupFallback && (
            <div className="small" style={{ marginTop: 8, textAlign: 'center' }}>
              <a href={ONLINE_SERVER_URL} target="_blank" rel="noopener noreferrer">
                ↗ Open in Browser to Sign In（於瀏覽器開啟網頁版登入）
              </a>
            </div>
          )}

          <div className="online-divider">
            <span>或使用帳號名稱／Email 登入</span>
          </div>

          <div className="sk-seg" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={authMode === 'login' ? 'on' : ''}
              onClick={() => setAuthMode('login')}
            >
              會員登入
            </button>
            <button
              type="button"
              className={authMode === 'register' ? 'on' : ''}
              onClick={() => setAuthMode('register')}
            >
              註冊新帳號（送 5,000 💎）
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="online-auth-form">
            {authMode === 'register' && (
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="牌枱暱稱（例如：旺角雀王）"
                maxLength={24}
                required
              />
            )}
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="帳號名稱 或 Email"
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密碼（最少 6 位）"
              minLength={6}
              required
            />
            <button type="submit" className="primary" disabled={authBusy}>
              {authBusy ? '處理中…' : authMode === 'register' ? '✨ 立即註冊並進入 Online 大廳' : '🚀 登入進入 Online 大廳'}
            </button>
          </form>

          <p className="muted small" style={{ marginTop: 12, marginBottom: 0, textAlign: 'center', lineHeight: 1.5 }}>
            登入即表示同意：本程式僅供娛樂練習，虛擬水晶不可兌換現金；系統會儲存帳號暱稱、戰績及登入 IP 作防作弊用途。{' '}
            <button
              type="button"
              className="small online-disclaimer-link"
              style={{
                background: 'transparent',
                border: 'none',
                textDecoration: 'underline',
                padding: 0,
                cursor: 'pointer',
              }}
              onClick={() => setShowDisclaimer(true)}
            >
              查看免責聲明與私隱條款
            </button>
          </p>
        </div>
        {showDisclaimer && <DisclaimerModal onClose={() => setShowDisclaimer(false)} />}
      </div>
    )
  }

  // ===== 2. SIGNED-IN ONLINE LOBBY (Quick Match + Private Room + Leaderboard) =====
  const onlineCount = lobbyStats?.onlineCount ?? 0
  const loadBadge =
    onlineCount >= 40
      ? { label: `🔴 快爆滿（${onlineCount} 人在線）`, bg: 'rgba(220,38,38,0.22)', border: '#f87171', color: '#fecaca' }
      : onlineCount >= 10
        ? { label: `🟡 擁擠（${onlineCount} 人在線）`, bg: 'rgba(245,158,11,0.22)', border: '#fbbf24', color: '#fde68a' }
        : { label: '🟢 暢通', bg: 'rgba(34,197,94,0.18)', border: '#4ade80', color: '#bbf7d0' }

  return (
    <div className="lan-wrap" data-testid="online-lobby">
      <div className="lan-card online-card">
        <div className="online-head-row">
          <div>
            <h2 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>🌐 我毒至打牌 · 線上大廳</span>
              {wsConnected && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: loadBadge.bg,
                    border: `1px solid ${loadBadge.border}`,
                    color: loadBadge.color,
                  }}
                  data-testid="online-load-badge"
                >
                  {loadBadge.label}
                </span>
              )}
            </h2>
            <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>{wsConnected ? '🟢 已連線雲端伺服器 (asia-east1)' : '🟡 自動重連中…'} · 嚴格零提示防透視</span>
              {!wsConnected && (
                <button
                  type="button"
                  className="small"
                  style={{ padding: '1px 7px', fontSize: '0.72rem' }}
                  onClick={() => setWsReconnectKey((k) => k + 1)}
                >
                  🔄 立即重連
                </button>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="small" onClick={() => signOutUser()}>
              登出
            </button>
            <button type="button" className="small" onClick={onBack}>
              ← 返回
            </button>
          </div>
        </div>

        {/* Profile & Cloud Crystals Banner */}
        <div className="online-profile-bar">
          <div>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>👤 {profile?.displayName ?? fbUser.displayName ?? '雀神玩家'}</span>
              <TitleBadge title={profile?.title} />
              {profile?.role === 'superadmin' && (
                <span
                  style={{
                    background: 'linear-gradient(135deg, #f59e0b, #dc2626)',
                    color: '#fff',
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: 999,
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                  }}
                >
                  👑 SUPERADMIN
                </span>
              )}
            </strong>
            <div className="small" style={{ color: '#fde047', fontWeight: 800 }}>
              💎 Online 水晶：{(profile?.crystals ?? 5000).toLocaleString()} · 🏆 勝 {profile?.wins ?? 0} / {profile?.handsPlayed ?? 0} 局
            </div>
            <div className="small muted">
              ✨ 已繼承 {ownedCosmetics.length} 件單機商城特效
              {profile?.vipUntilMs && profile.vipUntilMs > Date.now()
                ? ` · 👑 VIP 剩餘 ${Math.max(1, Math.ceil((profile.vipUntilMs - Date.now()) / 86400000))} 日（房主可踢人）`
                : ' · 15秒出牌 / 3分鐘斷線重連'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="small primary" onClick={handleCloudCheckin}>
              🎁 雲端簽到 +1,000
            </button>
            <button
              type="button"
              className="small"
              style={{
                background: 'linear-gradient(135deg, #9333ea, #6b21a8)',
                borderColor: '#d8b4fe',
                color: '#fff',
                fontWeight: 800,
              }}
              disabled={vipBusy || (profile?.crystals ?? 0) < VIP_TICKET_COST}
              onClick={handleBuyVip}
              data-testid="online-vip-btn"
              title="1,000 Online 水晶購買 30 日 VIP：獲得紫色 VIP 稱號＋私人房主踢人權限"
            >
              {vipBusy
                ? '處理中…'
                : profile?.vipUntilMs && profile.vipUntilMs > Date.now()
                  ? '👑 續費 VIP +30日 (1,000 💎)'
                  : '👑 買 VIP 30日 (1,000 💎)'}
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setRenameOpen((v) => !v)
                setRenameDraft(profile?.displayName ?? fbUser.displayName ?? '')
                setRenameError(null)
              }}
              data-testid="online-rename-btn"
            >
              🎫 改名卷 (1,000 💎)
            </button>
          </div>
        </div>
        {renameOpen && (
          <form
            onSubmit={handleBuyRename}
            className="online-subcard"
            style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
            data-testid="online-rename-form"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>🎫 線上改名卷（售價 {RENAME_TICKET_COST.toLocaleString()} 💎 Online 水晶）</strong>
              <button type="button" className="small" onClick={() => setRenameOpen(false)}>
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                placeholder="輸入新牌枱暱稱（1–20 字）"
                maxLength={20}
                style={{ flex: 1 }}
                required
              />
              <button
                type="submit"
                className="primary"
                disabled={renameBusy || (profile?.crystals ?? 0) < RENAME_TICKET_COST}
              >
                {renameBusy ? '處理中…' : '💳 1,000 💎 改名'}
              </button>
            </div>
            {(profile?.crystals ?? 0) < RENAME_TICKET_COST && (
              <div className="small muted">Online 水晶不足 1,000 💎，可每日雲端簽到或打牌贏取！</div>
            )}
            {renameError && <div className="error">{renameError}</div>}
          </form>
        )}
        {checkinMsg && (
          <div className="small up" style={{ marginBottom: 8, fontWeight: 700 }}>
            {checkinMsg}
          </div>
        )}
        {inviteToast && (
          <div
            className="small up"
            style={{
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(52, 211, 153, 0.45)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              fontWeight: 700,
            }}
          >
            <span>{inviteToast}</span>
            <button type="button" className="small" onClick={() => setInviteToast(null)}>
              ✕
            </button>
          </div>
        )}
        {incomingInvite && (
          <div
            data-testid="online-room-invite-banner"
            style={{
              marginBottom: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'linear-gradient(135deg, rgba(250, 204, 21, 0.22), rgba(245, 158, 11, 0.16))',
              border: '1.5px solid #facc15',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div className="small">
              <strong>📩 {incomingInvite.fromName}</strong> 邀請你入房開枱！
              <div className="muted" style={{ fontSize: 11 }}>
                房號 #{incomingInvite.code} · {variantChineseName(incomingInvite.variant)}
                {incomingInvite.stakeLabel ? ` (${incomingInvite.stakeLabel})` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="small primary"
                onClick={() => {
                  const code = incomingInvite.code
                  setIncomingInvite(null)
                  setTab('private')
                  setJoinCode(code)
                  sendWs({ type: 'join_private', code })
                }}
              >
                ✅ 立即加入
              </button>
              <button type="button" className="small" onClick={() => setIncomingInvite(null)}>
                忽略
              </button>
            </div>
          </div>
        )}
        {error && <div className="error" style={{ marginBottom: 8 }}>{error}</div>}

        {/* Active Private Room Waiting Lounge */}
        {room && !room.started ? (
          <div className="online-room-box" data-testid="online-private-room">
            <div className="online-room-code-bar">
              <div>
                <div className="small muted">私人局房號</div>
                <div className="online-room-code">{room.code}</div>
              </div>
              <button type="button" className="small primary" onClick={copyInvite}>
                {copiedCode ? '✅ 已複製邀請' : '📋 複製邀請給朋友'}
              </button>
            </div>
            <div className="small muted" style={{ marginBottom: 8 }}>
              玩法：<strong>{variantChineseName(room.variant)}</strong> · {room.stakeLabel}
              {room.hostUid === fbUser.uid && (profile?.isVip || profile?.role === 'superadmin') && (
                <span style={{ color: '#d8b4fe', marginLeft: 6 }}>· 👑 VIP 房主可踢人</span>
              )}
            </div>
            <div className="online-seat-list">
              {room.seats.map((s) => {
                const canKickThisSeat =
                  room.isPrivate &&
                  room.hostUid === fbUser.uid &&
                  Boolean(profile?.isVip || profile?.role === 'superadmin') &&
                  Boolean(s.uid && s.uid !== fbUser.uid)
                return (
                  <div key={s.seat} className={`online-seat-pill ${s.uid ? 'filled' : ''}`}>
                    <span>座位 {s.seat + 1}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <TitleBadge title={s.title} />
                      <strong>
                        {s.name}
                        {s.uid === room.hostUid ? ' 👑' : ''}
                      </strong>
                      {canKickThisSeat && s.uid && (
                        <button
                          type="button"
                          className="small"
                          style={{
                            padding: '1px 7px',
                            fontSize: '0.72rem',
                            background: 'rgba(220,38,38,0.25)',
                            borderColor: '#f87171',
                            color: '#fecaca',
                          }}
                          onClick={() => sendWs({ type: 'kick_player', targetUid: s.uid })}
                          data-testid={`kick-seat-${s.seat}`}
                        >
                          🥾 踢出
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="buttons" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <button type="button" onClick={() => sendWs({ type: 'leave_room' })}>
                離開房間
              </button>
              {room.hostUid === fbUser.uid ? (
                <button
                  type="button"
                  className="primary"
                  onClick={() => sendWs({ type: 'start_private' })}
                  data-testid="online-start-private"
                >
                  🚀 立即開枱（空位自動補 AI）
                </button>
              ) : (
                <span className="small muted">等待房主開枱…</span>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="sk-seg" style={{ marginBottom: 12 }}>
              <button type="button" className={tab === 'quick' ? 'on' : ''} onClick={() => setTab('quick')}>
                ⚔️ 街場配對
              </button>
              <button type="button" className={tab === 'private' ? 'on' : ''} onClick={() => setTab('private')}>
                🏠 私人局
              </button>
              <button type="button" className={tab === 'rank' ? 'on' : ''} onClick={() => setTab('rank')}>
                🏆 雀神榜
              </button>
              {profile?.role === 'superadmin' && (
                <button
                  type="button"
                  className={tab === 'admin' ? 'on' : ''}
                  onClick={() => setTab('admin')}
                  data-testid="online-admin-tab"
                >
                  👑 管理後台
                </button>
              )}
            </div>

            {tab === 'quick' && (
              <div>
                {queueInfo ? (
                  <div className="online-queue-box" data-testid="online-queue-box">
                    <div style={{ fontSize: 18, fontWeight: 900 }}>
                      ⏳ 正在配對：{variantChineseName(queueInfo.variant)}
                    </div>
                    <div className="small" style={{ margin: '6px 0' }}>
                      目前人數：<strong>{queueInfo.waiting} / {queueInfo.needed}</strong> · 已等待 <strong>{queueSeconds} 秒</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="primary"
                        disabled={!wsConnected}
                        onClick={() => sendWs({ type: 'fill_bots', variant: queueInfo.variant })}
                        data-testid="online-fill-bots"
                      >
                        🤖 唔等啦！補 AI 即開枱
                      </button>
                      <button type="button" onClick={() => sendWs({ type: 'cancel_match' })}>
                        取消配對
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="online-variant-grid">
                      {QUICK_VARIANTS.map((v) => {
                        const qCount = lobbyStats?.queues?.[v.id] ?? 0
                        const needed = v.id === 'two_player' ? 2 : 4
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`online-variant-card ${quickVariant === v.id ? 'selected' : ''}`}
                            onClick={() => setQuickVariant(v.id)}
                          >
                            <span style={{ fontSize: 22 }}>{v.icon}</span>
                            <strong>{v.name}</strong>
                            <span className="small muted">{v.sub}</span>
                            {qCount > 0 && (
                              <span
                                style={{
                                  marginTop: 4,
                                  fontSize: '0.7rem',
                                  fontWeight: 800,
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  background: 'rgba(250,204,21,0.2)',
                                  border: '1px solid #facc15',
                                  color: '#fef08a',
                                }}
                              >
                                ⏳ {qCount}/{needed} 排隊中
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                    <button
                      type="button"
                      className="primary"
                      style={{ width: '100%', marginTop: 12, padding: '12px' }}
                      disabled={!wsConnected}
                      onClick={() => sendWs({ type: 'quick_match', variant: quickVariant })}
                      data-testid="online-quick-match-btn"
                    >
                      ⚔️ 開始街場自動配對
                    </button>
                    {recentOpponents.length > 0 && (
                      <div className="online-subcard" style={{ marginTop: 12 }} data-testid="recent-opponents-card">
                        <strong style={{ display: 'block', marginBottom: 6 }}>
                          👥 最近同枱雀友（一鍵開私人房約戰）
                        </strong>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {recentOpponents.slice(0, 6).map((opp) => (
                            <div
                              key={opp.uid || opp.name}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                padding: '6px 8px',
                                borderRadius: 8,
                                background: 'rgba(15, 23, 42, 0.65)',
                              }}
                            >
                              <div className="small" style={{ minWidth: 0, flex: 1 }}>
                                <strong>{opp.name}</strong>
                                {opp.title && <TitleBadge title={opp.title} />}
                                <div className="muted" style={{ fontSize: 11 }}>
                                  上次對戰：{variantChineseName(opp.variant as GameVariant)}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="small primary"
                                disabled={!wsConnected}
                                onClick={() => {
                                  pendingInviteTargetRef.current = { uid: opp.uid, name: opp.name }
                                  sendWs({ type: 'create_private', variant: 'hk' })
                                }}
                              >
                                📩 開房約戰
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === 'private' && (
              <div className="online-private-panel">
                <div className="online-subcard">
                  <strong>🏠 開設私人房間</strong>
                  <div className="sk-seg" style={{ margin: '8px 0' }}>
                    {(['hk', 'paomazai', 'two_player', 'taiwan', 'riichi'] as GameVariant[]).map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={privateVariant === v ? 'on' : ''}
                        onClick={() => {
                          setPrivateVariant(v)
                          const def = PRIVATE_STAKE_PRESETS[v]
                          setPrivateStakeId(def[1]?.id ?? def[0]?.id ?? 'custom')
                          if (v === 'two_player') setCustomMinFaan(1)
                          else if (v === 'hk') setCustomMinFaan(3)
                        }}
                      >
                        {v === 'hk' ? '港麻' : v === 'paomazai' ? '跑馬仔' : v === 'two_player' ? '二人' : v === 'taiwan' ? '台麻' : '日麻'}
                      </button>
                    ))}
                  </div>

                  {/* Stake size selector (Presets + Full Custom) */}
                  <div className="small muted" style={{ marginBottom: 4, fontWeight: 700 }}>
                    💰 揀打幾大（結算會按真實倍率計 Online 水晶）
                  </div>
                  <div className="sk-seg" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
                    {PRIVATE_STAKE_PRESETS[privateVariant].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={privateStakeId === p.id ? 'on' : ''}
                        onClick={() => setPrivateStakeId(p.id)}
                      >
                        {p.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={privateStakeId === 'custom' ? 'on' : ''}
                      onClick={() => setPrivateStakeId('custom')}
                      data-testid="private-stake-custom-btn"
                    >
                      ✏️ 全自訂
                    </button>
                  </div>

                  {privateStakeId === 'custom' && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        padding: 8,
                        marginBottom: 8,
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.12)',
                      }}
                    >
                      {(privateVariant === 'hk' || privateVariant === 'two_player') && (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="small">10 番銀碼：</span>
                            <input
                              type="number"
                              min={16}
                              max={12800}
                              value={customTenFaan}
                              onChange={(e) => setCustomTenFaan(e.target.value)}
                              style={{ width: 96, padding: '4px 8px' }}
                              placeholder="例如 256"
                            />
                            <span className="small muted">（128 = 1x，256 = 2x，512 = 4x）</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="small">起糊：</span>
                            {[0, 1, 3].map((mf) => (
                              <button
                                key={mf}
                                type="button"
                                className={customMinFaan === mf ? 'small primary' : 'small'}
                                onClick={() => setCustomMinFaan(mf)}
                              >
                                {mf === 0 ? '雞糊' : `${mf}番起`}
                              </button>
                            ))}
                            <span className="small" style={{ marginLeft: 4 }}>封頂：</span>
                            {[8, 10, 13].map((fc) => (
                              <button
                                key={fc}
                                type="button"
                                className={customFaanCap === fc ? 'small primary' : 'small'}
                                onClick={() => setCustomFaanCap(fc)}
                              >
                                {fc}番
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                      {privateVariant === 'paomazai' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="small">食糊底銀碼（每家）：$</span>
                          <input
                            type="number"
                            min={4}
                            max={4000}
                            value={customPmWin}
                            onChange={(e) => setCustomPmWin(e.target.value)}
                            style={{ width: 96, padding: '4px 8px' }}
                          />
                          <span className="small muted">
                            （槓牌約 ${Math.max(2, Math.round((Number(customPmWin) || 40) / 2))} / 食糊 ${Math.max(4, Number(customPmWin) || 40)}）
                          </span>
                        </div>
                      )}
                      {(privateVariant === 'taiwan' || privateVariant === 'riichi') && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="small">自訂倍率（x）：</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0.5}
                            max={50}
                            value={customMult}
                            onChange={(e) => setCustomMult(e.target.value)}
                            style={{ width: 88, padding: '4px 8px' }}
                          />
                          <span className="small muted">（1x 為標準底，2x 雙倍結算）</span>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className="primary"
                    style={{ width: '100%' }}
                    disabled={!wsConnected}
                    onClick={() => {
                      const presets = PRIVATE_STAKE_PRESETS[privateVariant]
                      const picked = presets.find((p) => p.id === privateStakeId)
                      let stakeLabel = picked?.label ?? ''
                      let stakeMultiplier = picked?.mult ?? 1
                      let customRules: { minFaan?: number; faanCap?: number } | undefined =
                        picked && (picked.minFaan !== undefined || picked.faanCap !== undefined)
                          ? { minFaan: picked.minFaan, faanCap: picked.faanCap }
                          : undefined

                      if (privateStakeId === 'custom') {
                        if (privateVariant === 'hk' || privateVariant === 'two_player') {
                          const ten = Math.max(16, Math.min(12800, Number(customTenFaan) || 128))
                          stakeMultiplier = ten / 128
                          stakeLabel = `自訂 ${customMinFaan}番起/${customFaanCap}番封 (10番${ten})`
                          customRules = { minFaan: customMinFaan, faanCap: customFaanCap }
                        } else if (privateVariant === 'paomazai') {
                          const winAmt = Math.max(4, Math.min(4000, Number(customPmWin) || 40))
                          stakeMultiplier = winAmt / 40
                          stakeLabel = `自訂 $${Math.max(2, Math.round(winAmt / 2))} / $${winAmt}`
                        } else {
                          const m = Math.max(0.25, Math.min(50, Number(customMult) || 1))
                          stakeMultiplier = m
                          stakeLabel = `自訂 ${m}x 場`
                        }
                      } else if (picked && (privateVariant === 'hk' || privateVariant === 'two_player')) {
                        stakeLabel = `${picked.faanCap ?? 13}番封頂 (${picked.label})`
                      }

                      sendWs({
                        type: 'create_private',
                        variant: privateVariant,
                        stakeLabel,
                        stakeMultiplier,
                        customRules,
                      })
                    }}
                    data-testid="online-create-private-btn"
                  >
                    ➕ 建立 6 位數房號
                  </button>
                </div>

                <div className="online-subcard" style={{ marginTop: 10 }}>
                  <strong>🔑 輸入朋友房號加入</strong>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="輸入 6 位數房號"
                      style={{ flex: 1, fontSize: 16, fontWeight: 800, letterSpacing: '0.15em', textAlign: 'center' }}
                      data-testid="online-join-code-input"
                    />
                    <button
                      type="button"
                      className="primary"
                      disabled={!wsConnected || joinCode.length < 6}
                      onClick={() => sendWs({ type: 'join_private', code: joinCode })}
                      data-testid="online-join-private-btn"
                    >
                      加入房間
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'rank' && (
              <div className="online-rank-list">
                {leaderboard.length === 0 ? (
                  <div className="muted small" style={{ textAlign: 'center', padding: 16 }}>
                    暫時未有線上戰績，即刻開一局搶頭位！
                  </div>
                ) : (
                  leaderboard.map((row, idx) => (
                    <div key={row.uid} className="online-rank-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong>#{idx + 1}</strong> {row.displayName}
                        <TitleBadge title={row.title} />
                      </span>
                      <span className="small" style={{ color: '#fde047', fontWeight: 800 }}>
                        💎 {row.crystals.toLocaleString()} · 勝 {row.wins}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'admin' && profile?.role === 'superadmin' && (
              <div data-testid="online-admin-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '0.98rem' }}>👑 Superadmin 管理後台</strong>
                  <button
                    type="button"
                    className="small primary"
                    disabled={adminLoading}
                    onClick={() => void loadAdminStats()}
                  >
                    {adminLoading ? '更新中…' : '🔄 刷新數據'}
                  </button>
                </div>

                {adminError && <div className="error">{adminError}</div>}
                {adminActionMsg && (
                  <div className="small up" style={{ fontWeight: 700 }}>
                    {adminActionMsg}
                  </div>
                )}

                {adminStats && (
                  <>
                    {/* KPI Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))',
                        gap: 8,
                      }}
                    >
                      <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                        <div className="small muted">🟢 即時在線連線</div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#4ade80' }}>
                          {adminStats.live.connectedSockets}
                        </div>
                        <div className="small muted">
                          開房 {adminStats.live.activeRooms} · 配對 {adminStats.live.queuedPlayers}
                        </div>
                      </div>
                      <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                        <div className="small muted">👥 累計不重複訪客</div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#38bdf8' }}>
                          {adminStats.totals.uniqueVisitors.toLocaleString()}
                        </div>
                        <div className="small muted">
                          總開啟 {adminStats.totals.totalVisits.toLocaleString()} 次
                        </div>
                      </div>
                      <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                        <div className="small muted">🪪 註冊會員總數</div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#fde047' }}>
                          {adminStats.totals.registeredUsers.toLocaleString()}
                        </div>
                        <div className="small muted">
                          Online 總局數 {adminStats.totals.totalOnlineHands.toLocaleString()}
                        </div>
                      </div>
                      <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
                        <div className="small muted">📱 裝置平台分佈</div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, marginTop: 6 }}>
                          🌐 {adminStats.totals.platformCounts.web} · 🤖 {adminStats.totals.platformCounts.android} · 🍎{' '}
                          {adminStats.totals.platformCounts.ios}
                        </div>
                        <div className="small muted">Web / Android / iOS</div>
                      </div>
                    </div>

                    {/* GM 玩家意見箱（未讀紅點、狀態/類型篩選、即時回覆） */}
                    <AdminFeedbackPanel />

                    {/* Active Game Rooms — GM Live Spectate */}
                    <div className="online-subcard" data-testid="admin-active-rooms">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong>🔴 進行中遊戲房（{adminStats.activeRooms?.length ?? 0} 間 · GM 即時 Live 觀戰）</strong>
                        <span className="small muted">上帝視角 · 唯讀不影響玩家</span>
                      </div>
                      {!adminStats.activeRooms || adminStats.activeRooms.length === 0 ? (
                        <div className="small muted">目前未有進行中或開好嘅遊戲房。</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {adminStats.activeRooms.map((rm) => (
                            <div
                              key={rm.code}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'rgba(15, 23, 42, 0.72)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 800, fontSize: 13 }}>
                                  {rm.isPrivate ? '🔒 私人房' : '🌐 街場'} #{rm.code} · {variantChineseName(rm.variant)} ·{' '}
                                  <span style={{ color: '#fde047' }}>{rm.stakeLabel}</span>
                                </div>
                                <div className="small muted" style={{ marginTop: 2 }}>
                                  {rm.started
                                    ? rm.handFinished
                                      ? `第 ${rm.handNumber} 局（剛完局準備中）`
                                      : `🟢 對戰中 · 第 ${rm.handNumber} 局`
                                    : '⏳ 等候開局'}{' '}
                                  · 真人 {rm.humanCount}/{rm.maxPlayers}
                                  {rm.spectatorCount > 0 ? ` · 👁️ 觀戰 ${rm.spectatorCount}` : ''}
                                </div>
                                <div className="small" style={{ marginTop: 3, opacity: 0.9 }}>
                                  座位：{rm.seats.map((s) => `${s.name}${s.isBot ? '(AI)' : s.afk ? '(託管)' : ''}`).join(' ／ ')}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="small primary"
                                onClick={() => startAdminSpectate(rm.code)}
                                data-testid={`admin-spectate-${rm.code}`}
                              >
                                👁️ Live 觀戰
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {spectateSnapshot && (
                      <AdminSpectateModal
                        snapshot={spectateSnapshot}
                        endedReason={spectateEndedReason}
                        onClose={stopAdminSpectate}
                      />
                    )}

                    {/* Superadmin-only 60-clip Cantonese Soundboard */}
                    <AdminSoundboard />

                    {/* IP Block Management */}
                    <div className="online-subcard">
                      <strong style={{ display: 'block', marginBottom: 6 }}>🌐 IP 封鎖管理</strong>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                        <input
                          type="text"
                          value={adminIpInput}
                          onChange={(e) => setAdminIpInput(e.target.value)}
                          placeholder="輸入要封鎖嘅 IP（例如：1.2.3.4）"
                          style={{ flex: 1 }}
                        />
                        <button
                          type="button"
                          className="small"
                          style={{ background: 'rgba(220,38,38,0.28)', borderColor: '#f87171', color: '#fecaca' }}
                          disabled={!adminIpInput.trim()}
                          onClick={() => {
                            const ip = adminIpInput.trim()
                            void runAdminAction(async (token) => {
                              await adminBlockIp(token, ip, true, 'Admin manual block')
                              setAdminIpInput('')
                              return `🚫 已封鎖 IP：${ip}`
                            })
                          }}
                        >
                          🚫 封鎖 IP
                        </button>
                      </div>
                      {!adminStats.blockedIps || adminStats.blockedIps.length === 0 ? (
                        <div className="small muted">目前未有被封鎖嘅 IP。</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {adminStats.blockedIps.map((b) => (
                            <div
                              key={b.ip}
                              className="small"
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '4px 6px',
                                borderRadius: 6,
                                background: 'rgba(220,38,38,0.12)',
                              }}
                            >
                              <span>
                                <strong>{b.ip}</strong>
                                {b.reason ? ` · ${b.reason}` : ''}
                              </span>
                              <button
                                type="button"
                                className="small"
                                style={{ padding: '1px 7px', fontSize: '0.72rem' }}
                                onClick={() =>
                                  void runAdminAction(async (token) => {
                                    await adminBlockIp(token, b.ip, false)
                                    return `🔓 已解封 IP：${b.ip}`
                                  })
                                }
                              >
                                🔓 解封
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 7-day Daily Trend */}
                    <div className="online-subcard">
                      <strong style={{ display: 'block', marginBottom: 6 }}>📅 近 7 日使用量（香港時間）</strong>
                      {adminStats.daily.length === 0 ? (
                        <div className="small muted">暫時未有每日紀錄（由今日起自動累計）。</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {adminStats.daily.map((d) => (
                            <div
                              key={d.date}
                              className="small"
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                padding: '4px 6px',
                                borderRadius: 6,
                                background: 'rgba(255,255,255,0.04)',
                              }}
                            >
                              <strong>{d.date}</strong>
                              <span>
                                活躍 <strong>{d.uniqueVisitors}</strong> 人（新 {d.newVisitors}）· 開啟{' '}
                                <strong>{d.visits}</strong> 次
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Registered Users Management */}
                    <div className="online-subcard">
                      <strong style={{ display: 'block', marginBottom: 6 }}>
                        🧑‍🤝‍🧑 會員管理（派水晶 · 派稱號 · Ban · 封 IP）
                      </strong>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {adminStats.recentUsers.map((u) => {
                          const isGrantOpen = adminGrantUid === u.uid
                          return (
                            <div
                              key={u.uid}
                              className="small"
                              style={{
                                padding: '8px',
                                borderRadius: 8,
                                background: u.banned ? 'rgba(220,38,38,0.14)' : 'rgba(255,255,255,0.05)',
                                border: u.banned ? '1px solid rgba(248,113,113,0.45)' : '1px solid rgba(255,255,255,0.08)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                  <strong>{u.displayName}</strong>
                                  <TitleBadge title={u.title} />
                                  {u.role === 'superadmin' && <span>👑</span>}
                                  {u.banned && (
                                    <span style={{ color: '#fca5a5', fontWeight: 900 }}>🚫 已封鎖</span>
                                  )}
                                </span>
                                <span style={{ color: '#fde047', fontWeight: 700 }}>
                                  💎 {u.crystals.toLocaleString()} · 勝 {u.wins}/{u.handsPlayed}
                                </span>
                              </div>

                              <div className="muted" style={{ fontSize: '0.72rem' }}>
                                IP：{u.lastIp || '未記錄'}
                                {u.vipUntilMs && u.vipUntilMs > Date.now()
                                  ? ` · VIP 剩 ${Math.max(1, Math.ceil((u.vipUntilMs - Date.now()) / 86400000))} 日`
                                  : ''}
                              </div>

                              {/* Admin Action Row */}
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="small"
                                  style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                                  onClick={() => setAdminGrantUid(isGrantOpen ? null : u.uid)}
                                >
                                  💎 派水晶
                                </button>

                                <select
                                  value={u.title || ''}
                                  onChange={(e) => {
                                    const nextTitle = e.target.value as OnlineTitleId
                                    void runAdminAction(async (token) => {
                                      await adminGrantTitle(token, u.uid, nextTitle)
                                      return `🏷️ 已更新 ${u.displayName} 稱號為：${nextTitle ? ONLINE_TITLES[nextTitle].label : '無稱號'}`
                                    })
                                  }}
                                  style={{
                                    padding: '2px 6px',
                                    fontSize: '0.72rem',
                                    borderRadius: 6,
                                    background: '#1e293b',
                                    color: '#f8fafc',
                                    border: '1px solid rgba(255,255,255,0.2)',
                                  }}
                                >
                                  <option value="">🏷️ 無稱號</option>
                                  <option value="gm">💠 GM（淺藍）</option>
                                  <option value="vip">💜 VIP（紫色）</option>
                                  <option value="veteran">🏅 資深玩家（金色）</option>
                                  <option value="champion">🔥 雀神（紅金）</option>
                                  <option value="patron">💎 尊貴大佬（翡翠）</option>
                                </select>

                                {u.role !== 'superadmin' && (
                                  <button
                                    type="button"
                                    className="small"
                                    style={{
                                      padding: '2px 7px',
                                      fontSize: '0.72rem',
                                      background: u.banned ? 'rgba(34,197,94,0.25)' : 'rgba(220,38,38,0.25)',
                                      borderColor: u.banned ? '#4ade80' : '#f87171',
                                      color: u.banned ? '#bbf7d0' : '#fecaca',
                                    }}
                                    onClick={() =>
                                      void runAdminAction(async (token) => {
                                        await adminBanUser(token, u.uid, !u.banned, !u.banned ? '違反規則' : '')
                                        return !u.banned ? `🚫 已封鎖帳號：${u.displayName}` : `✅ 已解封帳號：${u.displayName}`
                                      })
                                    }
                                  >
                                    {u.banned ? '✅ 解封帳號' : '🚫 Ban 帳號'}
                                  </button>
                                )}

                                {u.lastIp && u.role !== 'superadmin' && (
                                  <button
                                    type="button"
                                    className="small"
                                    style={{
                                      padding: '2px 7px',
                                      fontSize: '0.72rem',
                                      background: 'rgba(234,88,12,0.25)',
                                      borderColor: '#fb923c',
                                      color: '#fed7aa',
                                    }}
                                    onClick={() =>
                                      void runAdminAction(async (token) => {
                                        await adminBlockIp(token, u.lastIp!, true, `來自 ${u.displayName}`)
                                        return `🌐 已封鎖 IP：${u.lastIp}`
                                      })
                                    }
                                  >
                                    🌐 封鎖 IP
                                  </button>
                                )}
                              </div>

                              {isGrantOpen && (
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                                  {[1000, 10000, 50000].map((amt) => (
                                    <button
                                      key={amt}
                                      type="button"
                                      className="small primary"
                                      style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                                      onClick={() =>
                                        void runAdminAction(async (token) => {
                                          const r = await adminGrantCrystals(token, u.uid, amt)
                                          return `💎 已派發 +${amt.toLocaleString()} 水晶俾 ${u.displayName}（現有 ${r.crystals.toLocaleString()} 💎）`
                                        })
                                      }
                                    >
                                      +{amt.toLocaleString()}
                                    </button>
                                  ))}
                                  <input
                                    type="number"
                                    value={adminGrantAmount}
                                    onChange={(e) => setAdminGrantAmount(e.target.value)}
                                    style={{ width: 88, padding: '2px 6px', fontSize: '0.75rem' }}
                                    placeholder="自訂數量"
                                  />
                                  <button
                                    type="button"
                                    className="small primary"
                                    style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                                    onClick={() => {
                                      const amt = Math.round(Number(adminGrantAmount))
                                      if (!Number.isFinite(amt) || amt === 0) return
                                      void runAdminAction(async (token) => {
                                        const r = await adminGrantCrystals(token, u.uid, amt)
                                        return `💎 已調整 ${u.displayName} 水晶 ${amt > 0 ? '+' : ''}${amt.toLocaleString()}（現有 ${r.crystals.toLocaleString()} 💎）`
                                      })
                                    }}
                                  >
                                    確認派發
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
