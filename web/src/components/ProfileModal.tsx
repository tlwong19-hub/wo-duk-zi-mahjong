import { useState } from 'react'
import type { PlayerStats } from '../playerProfile'
import { computePlaystyleBadge } from '../playerProfile'

interface Props {
  playerName: string
  onlineTitle?: string
  stats: PlayerStats
  crystals: number
  onlineCrystals: number | null
  ownedCosmeticsCount: number
  unlockedAchievements: number
  totalAchievements: number
  isLoggedIn: boolean
  onOpenOnlineLogin: () => void
  onClose: () => void
}

function renderShareCardDataUrl(
  playerName: string,
  stats: PlayerStats,
  badge: ReturnType<typeof computePlaystyleBadge>,
  unlockedAch: number,
  totalAch: number,
): string {
  const c = document.createElement('canvas')
  c.width = 760
  c.height = 460
  const ctx = c.getContext('2d')!

  // Luxury black-gold poster background
  const bg = ctx.createLinearGradient(0, 0, 760, 460)
  bg.addColorStop(0, '#0f172a')
  bg.addColorStop(0.55, '#1e1b4b')
  bg.addColorStop(1, '#090d16')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 760, 460)

  // Gold double border
  ctx.strokeStyle = '#facc15'
  ctx.lineWidth = 4
  ctx.strokeRect(16, 16, 728, 428)
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(26, 26, 708, 408)

  // Header brand
  ctx.fillStyle = '#fde047'
  ctx.font = '900 22px sans-serif'
  ctx.fillText('🀄 我毒至打牌 · 個人雀神戰績卡', 44, 68)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 15px sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText('ngodukzi-mj.cloud.run', 716, 66)
  ctx.textAlign = 'left'

  // Player name & playstyle badge
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 34px sans-serif'
  ctx.fillText(playerName || '雀壇高手', 44, 128)

  ctx.fillStyle = badge.accent
  ctx.font = '900 26px sans-serif'
  ctx.fillText(`${badge.icon} ${badge.title}`, 44, 170)

  ctx.fillStyle = '#cbd5e1'
  ctx.font = '500 16px sans-serif'
  ctx.fillText(badge.subtitle, 44, 202)

  // 6 KPI metric boxes (3x2)
  const winRate = stats.totalHands > 0 ? Math.round((stats.wins / stats.totalHands) * 100) : 0
  const selfDrawRate = stats.wins > 0 ? Math.round((stats.selfDraws / stats.wins) * 100) : 0
  const dealInRate = stats.totalHands > 0 ? Math.round((stats.dealIns / stats.totalHands) * 100) : 0

  const metrics = [
    { label: '總對戰局數', val: `${stats.totalHands} 局` },
    { label: '總食糊勝率', val: `${winRate}% (${stats.wins}勝)` },
    { label: '自摸佔比', val: `${selfDrawRate}% (${stats.selfDraws}次)` },
    { label: '出銃率', val: `${dealInRate}%` },
    { label: '最高番數紀錄', val: stats.highestFaan > 0 ? `${stats.highestFaan} 番` : '—' },
    { label: '最長連勝 / 成就', val: `${stats.bestWinStreak} 連勝 · ${unlockedAch}/${totalAch}` },
  ]

  metrics.forEach((m, idx) => {
    const col = idx % 3
    const row = Math.floor(idx / 3)
    const x = 44 + col * 228
    const y = 230 + row * 94
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.4)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(x, y, 214, 78, 12)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#94a3b8'
    ctx.font = '600 14px sans-serif'
    ctx.fillText(m.label, x + 14, y + 28)

    ctx.fillStyle = '#fef08a'
    ctx.font = '900 22px sans-serif'
    ctx.fillText(m.val, x + 14, y + 60)
  })

  return c.toDataURL('image/png')
}

export function ProfileModal({
  playerName,
  onlineTitle,
  stats,
  crystals,
  onlineCrystals,
  ownedCosmeticsCount,
  unlockedAchievements,
  totalAchievements,
  isLoggedIn,
  onOpenOnlineLogin,
  onClose,
}: Props) {
  const [shareMsg, setShareMsg] = useState<string | null>(null)
  const badge = computePlaystyleBadge(stats)
  const winRate = stats.totalHands > 0 ? Math.round((stats.wins / stats.totalHands) * 100) : 0
  const selfDrawRate = stats.wins > 0 ? Math.round((stats.selfDraws / stats.wins) * 100) : 0
  const dealInRate = stats.totalHands > 0 ? Math.round((stats.dealIns / stats.totalHands) * 100) : 0

  const handleExportPng = async () => {
    try {
      const dataUrl = renderShareCardDataUrl(
        playerName,
        stats,
        badge,
        unlockedAchievements,
        totalAchievements,
      )
      // Try native Web Share API with PNG file first (great for WhatsApp on mobile!)
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const res = await fetch(dataUrl)
          const blob = await res.blob()
          const file = new File([blob], 'wo-duk-zi-stats.png', { type: 'image/png' })
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({
              title: '我毒至打牌 · 個人雀神戰績卡',
              text: `我喺「我毒至打牌」嘅牌風係 ${badge.icon} ${badge.title}（勝率 ${winRate}%）！嚟挑機啦：https://ngodukzi-mj.cloud.run`,
              files: [file],
            })
            setShareMsg('✅ 已打開系統分享！')
            return
          }
        } catch {
          // fall back to PNG download
        }
      }
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = 'wo-duk-zi-mahjong-stats.png'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setShareMsg('✅ 已下載「雀神戰績卡 PNG」圖片，可以直接發去 WhatsApp！')
    } catch {
      setShareMsg('⚠️ 匯出戰績圖失敗，請直接截圖分享。')
    }
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="settings-modal"
        data-testid="profile-modal"
        role="dialog"
        aria-label="個人雀神檔案"
        style={{ width: 'min(94vw, 540px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <h2 style={{ margin: '0 0 8px' }}>📊 個人雀神檔案</h2>

        {/* Hero Playstyle Banner */}
        <div
          style={{
            padding: '14px 16px',
            borderRadius: 14,
            background: 'linear-gradient(135deg, rgba(30,27,75,0.92), rgba(15,23,42,0.95))',
            border: `1.5px solid ${badge.accent}`,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 900, color: '#ffffff' }}>
                {playerName}
                {onlineTitle && (
                  <span className="pill" style={{ marginLeft: 8, fontSize: 11 }}>
                    {onlineTitle.toUpperCase()}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 17, fontWeight: 900, color: badge.accent, marginTop: 4 }}>
                {badge.icon} 專屬牌風：{badge.title}
              </div>
            </div>
            <div className="small" style={{ textAlign: 'right', color: '#fde047', fontWeight: 800 }}>
              <div>單機 💎 {crystals.toLocaleString()}</div>
              {onlineCrystals !== null && <div>Online 💎 {onlineCrystals.toLocaleString()}</div>}
            </div>
          </div>
          <div className="small" style={{ color: '#cbd5e1', marginTop: 6 }}>
            {badge.subtitle}
          </div>
        </div>

        {/* Cloud sync status */}
        <div
          className="online-subcard"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            padding: '8px 12px',
          }}
        >
          <div className="small">
            {isLoggedIn
              ? '☁️ 已連接帳號：商城特效、成就與戰績已自動雙向雲端同步！'
              : '👤 訪客模式：登入 Online 帳號即可雲端備份商城特效＆戰績（換機唔會冇！）'}
          </div>
          {!isLoggedIn && (
            <button type="button" className="small primary" onClick={onOpenOnlineLogin}>
              登入同步
            </button>
          )}
        </div>

        {/* 6 Stats Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">總局數</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#f8fafc' }}>{stats.totalHands}</div>
            <div className="small muted">Online {stats.onlineHands}</div>
          </div>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">總勝率</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#4ade80' }}>{winRate}%</div>
            <div className="small muted">{stats.wins} 次食糊</div>
          </div>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">自摸佔比</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#facc15' }}>{selfDrawRate}%</div>
            <div className="small muted">{stats.selfDraws} 次自摸</div>
          </div>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">出銃率</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#fb7185' }}>{dealInRate}%</div>
            <div className="small muted">{stats.dealIns} 次出銃</div>
          </div>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">最高番數</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#c084fc' }}>
              {stats.highestFaan > 0 ? `${stats.highestFaan} 番` : '—'}
            </div>
            <div className="small muted">最長 {stats.bestWinStreak} 連勝</div>
          </div>
          <div className="online-subcard" style={{ textAlign: 'center', padding: 10 }}>
            <div className="small muted">收藏進度</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: '#38bdf8' }}>{ownedCosmeticsCount}</div>
            <div className="small muted">成就 {unlockedAchievements}/{totalAchievements}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="primary"
            style={{ flex: 1 }}
            onClick={handleExportPng}
            data-testid="export-profile-png"
          >
            📸 一鍵生成＆分享「雀神戰績卡 PNG」
          </button>
          <button type="button" onClick={onClose}>
            關閉
          </button>
        </div>
        {shareMsg && (
          <div className="small up" style={{ marginTop: 8, fontWeight: 700, textAlign: 'center' }}>
            {shareMsg}
          </div>
        )}
      </div>
    </div>
  )
}
