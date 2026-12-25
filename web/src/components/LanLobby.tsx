import { useEffect, useRef, useState } from 'react'
import type { GameVariant, GameView } from '../api'
import { api } from '../api'
import type { DiscoveredLanRoom, LanRoomState, LanSeatInfo, LanSession, LanTableEvent, LanWireMsg } from '../lan'
import { buildLanRules, hasAndroidLan, LAN_STAKE_PRESETS, variantChineseName } from '../lan'
import { isDiscard, WINDS } from '../tiles'

interface Props {
  onStartLanMatch: (session: LanSession, initialView: GameView) => void
  onReceiveLanView: (view: GameView, seatNames: string[]) => void
  onTableEvent: (ev: LanTableEvent) => void
  onBack: () => void
}

const LAN_VARIANTS: { id: GameVariant; label: string; maxPlayers: number }[] = [
  { id: 'hk', label: '香港 13 張（4人）', maxPlayers: 4 },
  { id: 'paomazai', label: '跑馬仔碰槓（4人）', maxPlayers: 4 },
  { id: 'taiwan', label: '台灣 16 張（4人）', maxPlayers: 4 },
  { id: 'riichi', label: '日本麻雀（立直・4人）', maxPlayers: 4 },
  { id: 'two_player', label: '二人麻雀（1v1）', maxPlayers: 2 },
]

let tableEvSeq = 1

export function LanLobby({ onStartLanMatch, onReceiveLanView, onTableEvent, onBack }: Props) {
  const canHost = hasAndroidLan()
  const urlHostIp = (() => {
    const h = window.location.hostname
    if (h && h !== 'appassets.local' && h !== 'localhost' && /^\d+\.\d+\.\d+\.\d+$/.test(h)) {
      return `${h}:${window.location.port || '8765'}`
    }
    return ''
  })()

  const [mode, setMode] = useState<'join' | 'host'>(canHost && !urlHostIp ? 'host' : 'join')
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('lan_player_name') || (canHost ? '房主' : '玩家')
    } catch {
      return '玩家'
    }
  })
  const [roomName, setRoomName] = useState('我毒至麻雀房')
  const [variant, setVariant] = useState<GameVariant>('paomazai')
  const [stakeId, setStakeId] = useState<string>(LAN_STAKE_PRESETS.paomazai[3].id)
  const [status, setStatus] = useState<string>('')
  const [error, setError] = useState<string | null>(null)

  // Host state
  const [hostIp, setHostIp] = useState<string>('')
  const [roomState, setRoomState] = useState<LanRoomState | null>(null)
  const roomRef = useRef<LanRoomState | null>(null)
  const gameIdRef = useRef<string | null>(null)
  const botTimerRef = useRef<number | null>(null)
  const afkTimerRef = useRef<number | null>(null)

  // Guest state
  const [rooms, setRooms] = useState<DiscoveredLanRoom[]>([])
  const [manualAddr, setManualAddr] = useState<string>(urlHostIp)
  const [joinedRoom, setJoinedRoom] = useState<LanRoomState | null>(null)
  const joinedRoomRef = useRef<LanRoomState | null>(null)
  const [mySeat, setMySeat] = useState<number>(0)
  const wsRef = useRef<WebSocket | null>(null)
  const guestSessionRef = useRef<LanSession | null>(null)
  const startedMatchRef = useRef(false)

  const saveName = (n: string) => {
    setPlayerName(n)
    try {
      localStorage.setItem('lan_player_name', n)
    } catch {
      // ignore
    }
  }

  // Keep refs synced
  useEffect(() => {
    roomRef.current = roomState
  }, [roomState])

  // Scan nearby LAN rooms when in Join tab on Android APK
  useEffect(() => {
    if (!canHost || mode !== 'join' || joinedRoom) return
    window.__onLanRooms = (jsonStr: string) => {
      try {
        const list = JSON.parse(jsonStr) as DiscoveredLanRoom[]
        setRooms(Array.isArray(list) ? list : [])
      } catch {
        // ignore
      }
    }
    window.AndroidLan?.startScan()
    return () => {
      window.AndroidLan?.stopScan()
      window.__onLanRooms = undefined
    }
  }, [canHost, mode, joinedRoom])

  // Cleanup only if leaving lobby without entering a match
  useEffect(() => {
    return () => {
      if (!startedMatchRef.current) {
        if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
        if (afkTimerRef.current) window.clearTimeout(afkTimerRef.current)
        wsRef.current?.close()
        window.AndroidLan?.stopScan()
        window.AndroidLan?.stopHost()
      }
    }
  }, [])

  // ===== HOST ENGINE SYNC HELPERS =====
  const broadcastRoom = (next: LanRoomState) => {
    roomRef.current = next
    setRoomState(next)
    const humanCount = next.seats.filter((s) => !s.isBot).length
    window.AndroidLan?.updateBeacon(next.roomName, next.seats[0]?.name || '房主', next.variant, humanCount, next.maxPlayers)
    window.AndroidLan?.broadcast(JSON.stringify({ type: 'room', room: next }))
  }

  const pushAllViews = async (gid: string, currentRoom: LanRoomState) => {
    const seatNames = currentRoom.seats.map((s) => s.name)
    // Host view (seat 0)
    const hostView = await api.viewForSeat(gid, 0)
    onReceiveLanView(hostView, seatNames)

    // Private per-seat view for every connected LAN guest
    for (const s of currentRoom.seats) {
      if (s.clientId) {
        const v = await api.viewForSeat(gid, s.seat)
        window.AndroidLan?.sendToClient(s.clientId, JSON.stringify({ type: 'view', view: v, seatNames }))
      }
    }

    // Clear previous timers
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current)
      botTimerRef.current = null
    }
    if (afkTimerRef.current) {
      window.clearTimeout(afkTimerRef.current)
      afkTimerRef.current = null
    }

    const curPlayer = hostView.observation.current_player
    if (!hostView.result && curPlayer !== null) {
      const seatObj = currentRoom.seats.find((x) => x.seat === curPlayer)
      if (!seatObj || seatObj.isBot) {
        botTimerRef.current = window.setTimeout(async () => {
          try {
            if (!gameIdRef.current || !roomRef.current) return
            await api.stepAnyBot(gameIdRef.current)
            await pushAllViews(gameIdRef.current, roomRef.current)
          } catch {
            // hand may have ended
          }
        }, 380)
      } else if (seatObj.clientId) {
        // 12-second Host-side AFK failsafe for sleeping/backgrounded guest phones:
        // win if legal, pass on non-turn claims, else random legal discard.
        afkTimerRef.current = window.setTimeout(async () => {
          try {
            if (!gameIdRef.current || !roomRef.current) return
            const gv = await api.viewForSeat(gameIdRef.current, seatObj.seat)
            if (gv.result || gv.observation.current_player !== seatObj.seat || gv.legal.length === 0) return
            const winAct = gv.legal.find((l) => l.action === 34 || l.action === 104)
            let chosen: number | null = null
            if (winAct) {
              chosen = winAct.action
            } else if (gv.observation.phase !== 'turn' && gv.legal.some((l) => l.action === 103)) {
              chosen = 103
            } else {
              const discards = gv.legal.filter((l) => isDiscard(l.action))
              if (discards.length > 0) {
                chosen = discards[Math.floor(Math.random() * discards.length)].action
              } else {
                chosen = gv.legal[0].action
              }
            }
            if (chosen !== null) {
              await api.actAsSeat(gameIdRef.current, seatObj.seat, chosen)
              await pushAllViews(gameIdRef.current, roomRef.current)
            }
          } catch {
            // ignore race if guest just acted
          }
        }, 12000)
      }
    }
  }

  const startHostRoom = () => {
    if (!window.AndroidLan) {
      setError('開房需要喺 Android APK 入面使用（iPhone／瀏覽器可直接輸入房主 IP 加入）')
      return
    }
    setError(null)
    const vInfo = LAN_VARIANTS.find((v) => v.id === variant) ?? LAN_VARIANTS[0]
    const stakeOpts = LAN_STAKE_PRESETS[variant] ?? LAN_STAKE_PRESETS.hk
    const chosenStake = stakeOpts.find((s) => s.id === stakeId) ?? stakeOpts[0]
    const cleanRoom = roomName.trim() || '我毒至麻雀房'
    const cleanHost = playerName.trim() || '房主'
    const ip = window.AndroidLan.startHost(cleanRoom, cleanHost, variant, vInfo.maxPlayers)
    if (!ip) {
      setError('無法開啟本地伺服器，請確認已連接 Wi-Fi 或開咗手機熱點')
      return
    }
    setHostIp(ip)

    const initialSeats: LanSeatInfo[] = Array.from({ length: vInfo.maxPlayers }, (_, idx) => ({
      seat: idx,
      name: idx === 0 ? cleanHost : `AI 電腦 ${WINDS[idx]}`,
      clientId: null,
      isHost: idx === 0,
      isBot: idx !== 0,
    }))
    const initRoom: LanRoomState = {
      roomName: cleanRoom,
      variant,
      stakeLabel: chosenStake.label,
      maxPlayers: vInfo.maxPlayers,
      started: false,
      seats: initialSeats,
    }
    broadcastRoom(initRoom)
    setStatus(`房間已開啟！同 Wi-Fi 朋友可搜尋「${cleanRoom}」或打開 http://${ip}:8765/?lan=1`)

    // Wire native server callbacks
    window.__onLanServerMsg = async (clientId: string, raw: string) => {
      try {
        const msg = JSON.parse(raw) as LanWireMsg
        const curRoom = roomRef.current
        if (!curRoom) return

        if (msg.type === 'join') {
          const guestName = (msg.name || '玩家').trim().slice(0, 12) || '玩家'
          const existing = curRoom.seats.find((s) => s.clientId === clientId)
          if (existing) {
            existing.name = guestName
            broadcastRoom({ ...curRoom, seats: [...curRoom.seats] })
            return
          }
          const freeIdx = curRoom.seats.findIndex((s) => s.isBot && !s.isHost)
          if (freeIdx < 0) {
            window.AndroidLan?.sendToClient(clientId, JSON.stringify({ type: 'error', message: '房間已滿！' }))
            return
          }
          const nextSeats = curRoom.seats.map((s, i) =>
            i === freeIdx ? { seat: i, name: guestName, clientId, isHost: false, isBot: false } : s,
          )
          const nextRoom: LanRoomState = { ...curRoom, seats: nextSeats }
          broadcastRoom(nextRoom)
          window.AndroidLan?.sendToClient(clientId, JSON.stringify({ type: 'welcome', seat: freeIdx, room: nextRoom }))
          if (nextRoom.started && gameIdRef.current) {
            await pushAllViews(gameIdRef.current, nextRoom)
          }
        } else if (msg.type === 'action' && gameIdRef.current) {
          const seatObj = curRoom.seats.find((s) => s.clientId === clientId)
          if (!seatObj) return
          if (afkTimerRef.current) {
            window.clearTimeout(afkTimerRef.current)
            afkTimerRef.current = null
          }
          await api.actAsSeat(gameIdRef.current, seatObj.seat, msg.action)
          await pushAllViews(gameIdRef.current, curRoom)
        } else if (msg.type === 'chat') {
          const seatObj = curRoom.seats.find((s) => s.clientId === clientId)
          if (!seatObj) return
          const text = String(msg.text || '').slice(0, 60)
          if (!text) return
          const payload: LanWireMsg = { type: 'chat', seat: seatObj.seat, senderName: seatObj.name, text }
          window.AndroidLan?.broadcast(JSON.stringify(payload))
          onTableEvent({ kind: 'chat', seat: seatObj.seat, senderName: seatObj.name, text, id: tableEvSeq++ })
        } else if (msg.type === 'slam') {
          const seatObj = curRoom.seats.find((s) => s.clientId === clientId)
          if (!seatObj) return
          const payload: LanWireMsg = { type: 'slam', seat: seatObj.seat, senderName: seatObj.name, slamFx: msg.slamFx }
          window.AndroidLan?.broadcast(JSON.stringify(payload))
          onTableEvent({ kind: 'slam', seat: seatObj.seat, senderName: seatObj.name, slamFx: msg.slamFx, id: tableEvSeq++ })
        }
      } catch {
        // ignore malformed message
      }
    }

    window.__onLanClientLeft = (clientId: string) => {
      const curRoom = roomRef.current
      if (!curRoom) return
      const nextSeats = curRoom.seats.map((s) =>
        s.clientId === clientId
          ? { seat: s.seat, name: `AI 電腦 ${WINDS[s.seat]}`, clientId: null, isHost: false, isBot: true }
          : s,
      )
      broadcastRoom({ ...curRoom, seats: nextSeats })
    }
  }

  const hostDealHand = async (isFirstHand: boolean) => {
    const curRoom = roomRef.current
    if (!curRoom) return
    setError(null)
    try {
      const rules = buildLanRules(curRoom.variant)
      const v0 = await api.newGame('medium', 0, rules)
      gameIdRef.current = v0.id
      const startedRoom: LanRoomState = { ...curRoom, started: true }
      broadcastRoom(startedRoom)

      if (isFirstHand) {
        startedMatchRef.current = true
        const hostName = startedRoom.seats[0]?.name || '房主'
        const session: LanSession = {
          role: 'host',
          mySeat: 0,
          roomName: startedRoom.roomName,
          stakeLabel: startedRoom.stakeLabel,
          seatNames: startedRoom.seats.map((s) => s.name),
          sendAction: async (action: number) => {
            if (!gameIdRef.current || !roomRef.current) return
            await api.actAsSeat(gameIdRef.current, 0, action)
            await pushAllViews(gameIdRef.current, roomRef.current)
          },
          sendChat: (text: string) => {
            const payload: LanWireMsg = { type: 'chat', seat: 0, senderName: hostName, text }
            window.AndroidLan?.broadcast(JSON.stringify(payload))
            onTableEvent({ kind: 'chat', seat: 0, senderName: hostName, text, id: tableEvSeq++ })
          },
          sendSlam: (slamFx) => {
            const payload: LanWireMsg = { type: 'slam', seat: 0, senderName: hostName, slamFx }
            window.AndroidLan?.broadcast(JSON.stringify(payload))
            onTableEvent({ kind: 'slam', seat: 0, senderName: hostName, slamFx, id: tableEvSeq++ })
          },
          nextHand: async () => {
            await hostDealHand(false)
          },
          leave: () => {
            if (botTimerRef.current) window.clearTimeout(botTimerRef.current)
            if (afkTimerRef.current) window.clearTimeout(afkTimerRef.current)
            window.AndroidLan?.stopHost()
            window.__onLanServerMsg = undefined
            window.__onLanClientLeft = undefined
            gameIdRef.current = null
          },
        }
        onStartLanMatch(session, v0)
      }
      await pushAllViews(v0.id, startedRoom)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  // ===== GUEST JOIN FLOW =====
  const connectToRoom = (addrRaw: string) => {
    const cleanName = playerName.trim() || '玩家'
    const addr = addrRaw.trim().replace(/^https?:\/\//, '').replace(/^ws:\/\//, '').replace(/\/.*$/, '')
    if (!addr) {
      setError('請輸入房主 IP（例如 192.168.1.23:8765）')
      return
    }
    const hostPort = addr.includes(':') ? addr : `${addr}:8765`
    setError(null)
    setStatus(`正在連線至 ${hostPort}…`)
    try {
      wsRef.current?.close()
      const ws = new WebSocket(`ws://${hostPort}/ws`)
      wsRef.current = ws

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', name: cleanName }))
        setStatus('已連線，等待房主開枱…')
      }
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as LanWireMsg
          if (msg.type === 'welcome') {
            setMySeat(msg.seat)
            joinedRoomRef.current = msg.room
            setJoinedRoom(msg.room)
            setStatus(`已加入「${msg.room.roomName}」（你坐 ${WINDS[msg.seat]} 位）`)
          } else if (msg.type === 'room') {
            joinedRoomRef.current = msg.room
            setJoinedRoom(msg.room)
          } else if (msg.type === 'view') {
            if (!startedMatchRef.current) {
              startedMatchRef.current = true
              const r = joinedRoomRef.current
              const session: LanSession = {
                role: 'guest',
                mySeat: msg.view.human,
                roomName: r?.roomName || 'LAN 麻雀房',
                stakeLabel: r?.stakeLabel || '',
                seatNames: msg.seatNames,
                sendAction: async (action: number) => {
                  ws.send(JSON.stringify({ type: 'action', action }))
                },
                sendChat: (text: string) => {
                  ws.send(JSON.stringify({ type: 'chat', text }))
                },
                sendSlam: (slamFx) => {
                  ws.send(JSON.stringify({ type: 'slam', slamFx }))
                },
                leave: () => {
                  ws.close()
                },
              }
              guestSessionRef.current = session
              onStartLanMatch(session, msg.view)
            } else {
              onReceiveLanView(msg.view, msg.seatNames)
            }
          } else if (msg.type === 'chat') {
            onTableEvent({
              kind: 'chat',
              seat: msg.seat ?? 0,
              senderName: msg.senderName || '玩家',
              text: msg.text,
              id: tableEvSeq++,
            })
          } else if (msg.type === 'slam') {
            onTableEvent({
              kind: 'slam',
              seat: msg.seat ?? 0,
              senderName: msg.senderName || '玩家',
              slamFx: msg.slamFx,
              id: tableEvSeq++,
            })
          } else if (msg.type === 'error') {
            setError(msg.message)
          }
        } catch {
          // ignore
        }
      }
      ws.onerror = () => {
        setError(`連線失敗（${hostPort}）。請確認兩部機喺同一個 Wi-Fi／手機熱點！`)
        setStatus('')
      }
      ws.onclose = () => {
        if (!startedMatchRef.current) {
          joinedRoomRef.current = null
          setJoinedRoom(null)
          setStatus('連線已斷開')
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="sk-wrap" data-testid="lan-lobby">
      <div className="sk-card">
        <div className="sk-card-head">
          <h2>📡 LAN 區域網聯機對戰</h2>
          <button type="button" className="small" onClick={onBack}>
            ← 返回
          </button>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>
          同一個 Wi-Fi 或手機熱點即可免 Server 免費開枱！唔夠人會自動由 AI 補位，iPhone 朋友打開房主網址即可一齊打。
        </p>

        {error && <div className="error" style={{ marginBottom: 10 }}>{error}</div>}
        {status && <div className="sk-preview-box" style={{ marginBottom: 10 }}>{status}</div>}

        <div className="sk-modal-field">
          <label>
            你嘅玩家名稱（改名入房）
            <input
              type="text"
              maxLength={12}
              value={playerName}
              onChange={(e) => saveName(e.target.value)}
              placeholder="輸入你個名"
            />
          </label>
        </div>

        <div className="sk-seg" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={mode === 'host' ? 'on' : ''}
            onClick={() => setMode('host')}
          >
            🏠 開房做房主
          </button>
          <button
            type="button"
            className={mode === 'join' ? 'on' : ''}
            onClick={() => setMode('join')}
          >
            🔍 搜尋／加入房間
          </button>
        </div>

        {/* HOST TAB */}
        {mode === 'host' && (
          <div className="sk-fieldset">
            {!roomState ? (
              <>
                {!canHost && (
                  <div className="small muted">
                    💡 提示：瀏覽器安全限制無法直接開房，請用 Android APK 開房；你可以切換去「搜尋／加入房間」連入房主！
                  </div>
                )}
                <div className="sk-modal-field">
                  <label>
                    房間名稱
                    <input
                      type="text"
                      maxLength={18}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="例如：阿明跑馬仔房"
                    />
                  </label>
                </div>
                <div className="sk-modal-field">
                  <label>
                    選擇聯機玩法
                    <select
                      value={variant}
                      onChange={(e) => {
                        const v = e.target.value as GameVariant
                        setVariant(v)
                        const list = LAN_STAKE_PRESETS[v] ?? LAN_STAKE_PRESETS.hk
                        setStakeId((v === 'paomazai' ? list[1] : list[0]).id)
                      }}
                    >
                      {LAN_VARIANTS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="sk-modal-field">
                  <span style={{ fontWeight: 700, fontSize: 13, display: 'block', marginBottom: 6 }}>
                    💰 選擇銀碼（幾錢番／碰槓幾錢）
                  </span>
                  <div className="sk-grid-2">
                    {(LAN_STAKE_PRESETS[variant] ?? LAN_STAKE_PRESETS.hk).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={stakeId === opt.id ? 'sk-preset-btn on' : 'sk-preset-btn'}
                        onClick={() => setStakeId(opt.id)}
                        style={{ textAlign: 'left', padding: '8px 10px' }}
                      >
                        <strong>{opt.label}</strong>
                        <br />
                        <span className="small muted">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="primary"
                  disabled={!canHost}
                  onClick={startHostRoom}
                >
                  📡 開啟 LAN 房間（自動廣播）
                </button>
              </>
            ) : (
              <>
                <div>
                  <strong>🏠 房間：{roomState.roomName}</strong>（{variantChineseName(roomState.variant)}
                  {roomState.stakeLabel ? ` · 💰 ${roomState.stakeLabel}` : ''}）
                </div>
                <div className="small">
                  🌐 朋友連線網址（Android 可自動搜尋；iPhone Safari 直接開呢條網址）：
                  <div
                    style={{
                      marginTop: 4,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--chip)',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      fontSize: 14,
                      userSelect: 'all',
                    }}
                  >
                    http://{hostIp}:8765/?lan=1
                  </div>
                </div>
                <div className="sk-grid-2">
                  {roomState.seats.map((s) => (
                    <div key={s.seat} className="sk-seat-input">
                      <span className="sk-seat-wind">
                        {WINDS[s.seat]}位 {s.isHost ? '（房主）' : s.isBot ? '（AI 補位）' : '（真人已加入）'}
                      </span>
                      <strong>{s.name}</strong>
                    </div>
                  ))}
                </div>
                <div className="buttons" style={{ justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    onClick={() => {
                      window.AndroidLan?.stopHost()
                      setRoomState(null)
                      setHostIp('')
                      setStatus('')
                    }}
                  >
                    關閉房間
                  </button>
                  <button type="button" className="primary" onClick={() => hostDealHand(true)}>
                    🀄 立即開枱（空位 AI 補位）
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* JOIN TAB */}
        {mode === 'join' && (
          <div className="sk-fieldset">
            {!joinedRoom ? (
              <>
                {canHost && (
                  <div>
                    <div className="small muted" style={{ marginBottom: 6 }}>
                      📡 自動搜尋同 Wi-Fi 附近房間中…
                    </div>
                    {rooms.length === 0 ? (
                      <div className="small muted" style={{ padding: '8px 0' }}>
                        暫時未搵到附近房間（叫房主先開房，或直接喺下面輸入房主 IP）
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                        {rooms.map((r) => (
                          <button
                            key={r.ip}
                            type="button"
                            className="game-menu-item"
                            onClick={() => connectToRoom(`${r.ip}:${r.port}`)}
                          >
                            <span>
                              🏠 <strong>{r.roomName}</strong> · {variantChineseName(r.variant)}（{r.players}/{r.maxPlayers}人）
                            </span>
                            <span>加入 →</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="sk-modal-field">
                  <label>
                    手動輸入房主 IP（或由房主網址自動帶入）
                    <input
                      type="text"
                      value={manualAddr}
                      onChange={(e) => setManualAddr(e.target.value)}
                      placeholder="例如 192.168.1.23:8765"
                    />
                  </label>
                </div>
                <button type="button" className="primary" onClick={() => connectToRoom(manualAddr)}>
                  🔗 加入房間
                </button>
              </>
            ) : (
              <>
                <div>
                  <strong>✅ 已加入：{joinedRoom.roomName}</strong>（{variantChineseName(joinedRoom.variant)}
                  {joinedRoom.stakeLabel ? ` · 💰 ${joinedRoom.stakeLabel}` : ''} · 你坐 {WINDS[mySeat]} 位，等待房主撳開枱…）
                </div>
                <div className="sk-grid-2">
                  {joinedRoom.seats.map((s) => (
                    <div key={s.seat} className="sk-seat-input">
                      <span className="sk-seat-wind">
                        {WINDS[s.seat]}位 {s.seat === mySeat ? '（你）' : s.isBot ? '（AI 補位）' : ''}
                      </span>
                      <strong>{s.name}</strong>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    wsRef.current?.close()
                    setJoinedRoom(null)
                    setStatus('')
                  }}
                >
                  離開房間
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
