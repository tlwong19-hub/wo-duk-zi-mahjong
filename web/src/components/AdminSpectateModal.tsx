import { useState } from 'react'
import { broadcastAdminRoomMessage } from '../adminApi'
import { auth } from '../firebase'
import type { OnlineSpectateSnapshot } from '../online'
import { WINDS } from '../tiles'
import { Tile } from './Tile'

interface Props {
  snapshot: OnlineSpectateSnapshot
  endedReason?: string | null
  onClose: () => void
}

const VARIANT_LABEL: Record<string, string> = {
  hk: '香港麻雀（3番起糊）',
  paomazai: '跑馬仔（碰槓牌）',
  two_player: '二人麻雀（1v1）',
  taiwan: '台灣 16 張',
  riichi: '日本麻雀',
}

/**
 * Superadmin (GM) God-View Live Spectate Modal!
 * Streams real-time updates of all seats' hands, melds, flowers, rivers, active turn, and hand result,
 * plus an optional GM system notice broadcast input into the room.
 */
export function AdminSpectateModal({ snapshot, endedReason, onClose }: Props) {
  const { room, seatHands, activeSeat, wallLeft, dealer, prevailing, result } = snapshot
  const [gmMsg, setGmMsg] = useState('')
  const [sending, setSending] = useState(false)
  const [sentTip, setSentTip] = useState<string | null>(null)

  const handleSendGmNotice = async () => {
    const text = gmMsg.trim()
    if (!text || !auth.currentUser) return
    setSending(true)
    setSentTip(null)
    try {
      const token = await auth.currentUser.getIdToken()
      const res = await broadcastAdminRoomMessage(token, room.code, text)
      if (res.ok) {
        setGmMsg('')
        setSentTip('✅ 已向房內所有玩家發送 GM 系統提示')
      } else {
        setSentTip(`❌ ${res.error || '發送失敗'}`)
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="backdrop" onClick={onClose} style={{ zIndex: 2500 }}>
      <div
        className="settings-modal"
        data-testid="admin-spectate-modal"
        style={{
          width: 'min(96vw, 860px)',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 16,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: endedReason ? '#ef4444' : '#22c55e',
                boxShadow: endedReason ? 'none' : '0 0 10px #22c55e',
              }}
            />
            <h2 style={{ margin: 0, fontSize: 18 }}>
              👁️ GM 即時 Live 觀戰 · 房號 {room.code}
            </h2>
            <span className="pill" style={{ fontSize: 12 }}>
              {room.isPrivate ? '🔒 私人房' : '🌐 街場'} · {VARIANT_LABEL[room.variant] ?? room.variant}
            </span>
          </div>
          <button type="button" className="small" onClick={onClose}>
            ✕ 退出觀戰
          </button>
        </div>

        <div className="small muted" style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <span>💰 {room.stakeLabel}</span>
          <span>🎴 第 {room.handNumber || 1} 局</span>
          <span>🧭 {WINDS[prevailing % 4]}圈 · 莊家：{WINDS[dealer % 4]}家</span>
          {wallLeft !== null && <span>🧱 剩餘牌牆：{wallLeft} 張</span>}
          <span>👀 上帝視角（唯讀，支援發送 GM 提示）</span>
        </div>

        {/* GM In-Room System Notice Broadcast */}
        {!endedReason && (
          <div style={{ display: 'flex', gap: 6, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={gmMsg}
              onChange={(e) => setGmMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSendGmNotice()
              }}
              placeholder="輸入 GM 房內提示訊息（房內玩家會即時收到彈幕）…"
              maxLength={160}
              style={{ flex: 1, minWidth: 200, fontSize: 12, padding: '6px 10px', borderRadius: 8 }}
            />
            <button
              type="button"
              className="small primary"
              disabled={sending || !gmMsg.trim()}
              onClick={() => void handleSendGmNotice()}
            >
              {sending ? '發送中…' : '📣 發送 GM 提示'}
            </button>
          </div>
        )}
        {sentTip && (
          <div className="small" style={{ marginTop: 4, color: '#fde047', fontWeight: 700 }}>
            {sentTip}
          </div>
        )}

        {endedReason && (
          <div className="error" style={{ marginTop: 10 }}>
            ⚠️ {endedReason}
          </div>
        )}

        {result && (
          <div
            style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 10,
              background: 'rgba(250, 204, 21, 0.16)',
              border: '1px solid rgba(250, 204, 21, 0.55)',
              color: '#fef08a',
              fontWeight: 800,
              fontSize: 13,
            }}
          >
            🏆 本局已結束（{result.kind === 'draw' ? '流局' : '食糊'}）
            {result.winners && result.winners.length > 0 && (
              <span>
                {' '}
                — 贏家：
                {result.winners
                  .map((w) => `${snapshot.seatNames[w.seat] ?? `座位${w.seat + 1}`}${w.faan ? ` (${w.faan}番)` : ''}`)
                  .join('、')}
              </span>
            )}
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
            gap: 10,
            marginTop: 12,
          }}
        >
          {seatHands.map((s) => {
            const isTurn = activeSeat === s.seat && !result
            const isDealer = dealer === s.seat
            const wind = WINDS[(s.seat - dealer + 4) % 4]
            return (
              <div
                key={s.seat}
                style={{
                  background: isTurn ? 'rgba(14, 116, 144, 0.28)' : 'rgba(15, 23, 42, 0.72)',
                  border: isTurn ? '1.5px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.25)',
                  borderRadius: 12,
                  padding: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: '#f8fafc' }}>
                    {wind}家 · {s.name}
                    {isDealer && (
                      <span style={{ marginLeft: 6, color: '#facc15', fontSize: 11 }}>[莊]</span>
                    )}
                    {s.isBot && (
                      <span style={{ marginLeft: 6, color: '#94a3b8', fontSize: 11 }}>[AI]</span>
                    )}
                    {s.afk && (
                      <span style={{ marginLeft: 6, color: '#fb923c', fontSize: 11 }}>[託管]</span>
                    )}
                  </div>
                  {isTurn && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: '#38bdf8',
                        background: 'rgba(56, 189, 248, 0.16)',
                        padding: '2px 8px',
                        borderRadius: 999,
                      }}
                    >
                      ⚡ 出牌中
                    </span>
                  )}
                </div>

                {/* Live Hand Tiles */}
                <div className="small muted" style={{ marginTop: 6 }}>
                  手牌（{s.hand.length} 張）{s.flowers.length > 0 ? ` · 花牌 ${s.flowers.length}` : ''}：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginTop: 4 }}>
                  {s.hand.length > 0 ? (
                    s.hand.map((t, idx) => <Tile key={`${s.seat}-h-${idx}`} tile={t} size="sm" />)
                  ) : (
                    <span className="small muted">（等待發牌）</span>
                  )}
                </div>

                {/* Melds */}
                {s.melds.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <div className="small muted">副露：</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                      {s.melds.map((m, mi) => (
                        <div key={mi} style={{ display: 'flex', gap: 1 }}>
                          {m.tiles.map((t, ti) => (
                            <Tile key={`${mi}-${ti}`} tile={t} size="sm" />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* River */}
                <div className="small muted" style={{ marginTop: 6 }}>
                  牌河（{s.river.length}）：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginTop: 2 }}>
                  {s.river.length > 0 ? (
                    s.river.map((t, idx) => <Tile key={`${s.seat}-r-${idx}`} tile={t} size="sm" />)
                  ) : (
                    <span className="small muted">—</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
