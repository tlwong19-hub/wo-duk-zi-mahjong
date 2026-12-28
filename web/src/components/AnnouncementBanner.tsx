import { useState } from 'react'
import type { AnnouncementItem } from '../adminApi'

interface Props {
  announcements: AnnouncementItem[]
  maintenanceMode?: boolean
  maintenanceMessage?: string
  /** Compact semi-transparent overlay style for in-game table top. */
  inGame?: boolean
}

/**
 * Player-facing Global Announcement Marquee / Toast & Maintenance Notice Banner.
 * Supports manual dismissal of individual announcements while keeping pinned notices readable.
 */
export function AnnouncementBanner({
  announcements,
  maintenanceMode = false,
  maintenanceMessage,
  inGame = false,
}: Props) {
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({})

  const visible = announcements.filter((a) => !dismissedIds[a.id])
  if (!maintenanceMode && visible.length === 0) return null

  return (
    <div
      className={`announcement-stack${inGame ? ' in-game' : ''}`}
      data-testid="announcement-banner"
    >
      {maintenanceMode && (
        <div className="announcement-bar maintenance">
          <span>🚧 {maintenanceMessage || '系統維護中，暫時無法開新局或配對（現有對局可繼續打完）。'}</span>
        </div>
      )}
      {visible.slice(0, 2).map((a) => (
        <div
          key={a.id}
          className={`announcement-bar ${a.type === 'toast' ? 'toast' : 'banner'}`}
        >
          <span className="announcement-text">
            {a.pinned ? '📌 ' : '📢 '}
            {a.text}
          </span>
          <button
            type="button"
            className="announcement-close"
            aria-label="關閉公告"
            onClick={() => setDismissedIds((prev) => ({ ...prev, [a.id]: true }))}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
