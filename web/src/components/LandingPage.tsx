import { useEffect, useState } from 'react'
import type { AchievementStore } from '../achievements'
import { ACHIEVEMENTS } from '../achievements'
import type { AnnouncementItem } from '../adminApi'
import type { AppVersionInfo } from '../online'
import type { FontSizeScale } from '../prefs'
import { DAILY_CHECKIN_REWARD, formatCountdownHms } from '../prefs'
import { AnnouncementBanner } from './AnnouncementBanner'
import { DisclaimerModal } from './DisclaimerModal'

const ONLINE_CHECKIN_COOLDOWN_MS = 86_400_000

interface Props {
  hasActiveGame: boolean
  achStore: AchievementStore
  crystals: number | null
  lastCheckinMs?: number
  onClaimCheckin: () => void
  announcements?: AnnouncementItem[]
  maintenanceMode?: boolean
  maintenanceMessage?: string
  fontSize: FontSizeScale
  onChangeFontSize: (s: FontSizeScale) => void
  loggedInName?: string | null
  updateInfo?: AppVersionInfo | null
  onDismissUpdate?: () => void
  onResumeGame: () => void
  onStartNewGame: () => void
  onOpenOnline: () => void
  onOpenLan: () => void
  onOpenLive: () => void
  onOpenScorekeeper: () => void
  onOpenAchievements: () => void
  onOpenProfile: () => void
  onOpenShop: () => void
  onOpenSettings: () => void
  onOpenFaanTable?: () => void
  onOpenContact?: () => void
  checkinReward?: number
  claimableQuestCount?: number
  onOpenQuests?: () => void
}

/**
 * Branded Landing Page for「我毒至打牌」with custom dark-lightning HK Mahjong hero artwork.
 */
export function LandingPage({
  hasActiveGame,
  achStore,
  crystals,
  lastCheckinMs = 0,
  onClaimCheckin,
  announcements = [],
  maintenanceMode = false,
  maintenanceMessage,
  fontSize,
  onChangeFontSize,
  loggedInName,
  updateInfo,
  onDismissUpdate,
  onResumeGame,
  onStartNewGame,
  onOpenOnline,
  onOpenLan,
  onOpenLive,
  onOpenScorekeeper,
  onOpenAchievements,
  onOpenProfile,
  onOpenShop,
  onOpenSettings,
  onOpenFaanTable,
  onOpenContact,
  checkinReward,
  claimableQuestCount = 0,
  onOpenQuests,
}: Props) {
  const effectiveCheckinReward = checkinReward ?? DAILY_CHECKIN_REWARD
  const unlocked = Object.keys(achStore.unlocked).length
  const total = ACHIEVEMENTS.length
  const calcRemMs = () =>
    lastCheckinMs > 0 ? Math.max(0, ONLINE_CHECKIN_COOLDOWN_MS - (Date.now() - lastCheckinMs)) : 0
  const [remMs, setRemMs] = useState<number>(calcRemMs)
  const [showDisclaimer, setShowDisclaimer] = useState(false)

  useEffect(() => {
    setRemMs(calcRemMs())
    const iv = window.setInterval(() => {
      setRemMs(calcRemMs())
    }, 1000)
    return () => window.clearInterval(iv)
  }, [lastCheckinMs])

  const [swUpdateReady, setSwUpdateReady] = useState(false)
  useEffect(() => {
    const onSw = () => setSwUpdateReady(true)
    window.addEventListener('ngodukzi-sw-update', onSw)
    return () => window.removeEventListener('ngodukzi-sw-update', onSw)
  }, [])

  const canCheckin = crystals !== null && remMs <= 0
  const isNativeWebView =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'appassets.local' ||
      Boolean((window as unknown as { AndroidBridge?: { openExternalUrl?: (u: string) => void } }).AndroidBridge) ||
      Boolean((window as unknown as { webkit?: { messageHandlers?: { iosBridge?: unknown } } }).webkit?.messageHandlers?.iosBridge))

  const handleOpenUpdateUrl = (e: React.MouseEvent<HTMLAnchorElement>, url: string) => {
    const ab = (window as unknown as { AndroidBridge?: { openExternalUrl?: (u: string) => void } }).AndroidBridge
    if (ab && typeof ab.openExternalUrl === 'function') {
      e.preventDefault()
      ab.openExternalUrl(url)
      return
    }
    const ios = (
      window as unknown as { webkit?: { messageHandlers?: { iosBridge?: { postMessage?: (m: unknown) => void } } } }
    ).webkit?.messageHandlers?.iosBridge
    if (ios && typeof ios.postMessage === 'function') {
      e.preventDefault()
      ios.postMessage({ action: 'openUrl', url })
    }
  }

  return (
    <div className="landing" data-testid="landing-page">
      <div className="landing-card">
        {(updateInfo || swUpdateReady) && (
          <div
            data-testid="app-update-banner"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 12px',
              background: 'linear-gradient(90deg, rgba(2,132,199,0.92), rgba(124,58,237,0.92))',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 800,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {updateInfo
                ? `🆕 發現新版本 v${updateInfo.versionName}！${updateInfo.releaseNotes.slice(0, 42)}…`
                : '🆕 網頁版已下載最新更新，重新載入即可使用！'}
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {isNativeWebView && updateInfo ? (
                <a
                  href={updateInfo.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleOpenUpdateUrl(e, updateInfo.apkUrl)}
                  style={{
                    background: '#facc15',
                    color: '#1c1917',
                    padding: '3px 10px',
                    borderRadius: 999,
                    textDecoration: 'none',
                    fontWeight: 900,
                  }}
                >
                  ⬇ 下載更新
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  style={{
                    background: '#facc15',
                    color: '#1c1917',
                    padding: '3px 10px',
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    fontWeight: 900,
                  }}
                >
                  🔄 立即更新
                </button>
              )}
              {onDismissUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    setSwUpdateReady(false)
                    onDismissUpdate()
                  }}
                  style={{ background: 'transparent', border: 'none', color: '#e2e8f0', cursor: 'pointer', fontSize: 14 }}
                  aria-label="關閉更新提示"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
        {(maintenanceMode || announcements.length > 0) && (
          <div style={{ padding: '8px 10px 0' }}>
            <AnnouncementBanner
              announcements={announcements}
              maintenanceMode={maintenanceMode}
              maintenanceMessage={maintenanceMessage}
            />
          </div>
        )}
        <div className="landing-layout">
        <div className="landing-hero">
          <img
            src="./landing-hero.jpg"
            alt="我毒至打牌 主視覺插畫"
            className="landing-hero-img"
          />
          <div className="landing-hero-scrim" />
          <div className="landing-hero-badges">
            <button
              type="button"
              className={loggedInName ? 'landing-pill auth-pill logged-in' : 'landing-pill auth-pill'}
              onClick={loggedInName ? onOpenProfile : onOpenOnline}
              data-testid="landing-auth-pill"
            >
              {loggedInName ? `☁️ ${loggedInName}` : '👤 訪客模式 · 登入同步'}
            </button>
            {crystals !== null ? (
              <>
                <span className="landing-pill glow">💎 {crystals.toLocaleString()} Online 水晶</span>
                <button
                  type="button"
                  className={canCheckin ? 'landing-pill checkin-ready' : 'landing-pill checkin-wait'}
                  disabled={!canCheckin}
                  onClick={onClaimCheckin}
                  data-testid="daily-checkin-btn"
                >
                  {canCheckin
                    ? `🎁 每日簽到 +${effectiveCheckinReward.toLocaleString()} 💎`
                    : `✅ 已簽到（${formatCountdownHms(remMs)}）`}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="landing-pill glow"
                style={{ cursor: 'pointer' }}
                onClick={onOpenOnline}
                data-testid="landing-login-crystal-btn"
              >
                💎 登入同步 Online 水晶
              </button>
            )}
            {achStore.equippedTitle && (
              <span className="landing-pill gold">🎖️ {achStore.equippedTitle}</span>
            )}
          </div>
          <div className="landing-hero-title-wrap">
            <h1 className="landing-title">我毒至打牌</h1>
            <p className="landing-subtitle">一人成局 · 內建賭神視覺 · 賭神覆盤</p>
          </div>
        </div>

        <div className="landing-body">
          <div className="landing-features">
            <span>🀄 香港 13 張</span>
            <span>🐴 跑馬仔買馬</span>
            <span>🏮 台灣 16 張</span>
            <span>🇯🇵 日本麻雀</span>
            <span>⚔️ 二人單挑</span>
            <span>📡 LAN 聯機</span>
          </div>

          <div className="landing-actions">
            {hasActiveGame && (
              <button className="landing-btn primary-resume" onClick={onResumeGame}>
                ▶ 繼續對戰牌局
              </button>
            )}
            <button
              className="landing-btn primary-play"
              onClick={onStartNewGame}
              data-testid="landing-start-play"
            >
              🀄 單機 AI 對戰（香港／跑馬仔／台灣／日麻／二人）
            </button>
            <button
              className="landing-btn primary-online"
              onClick={onOpenOnline}
              data-testid="landing-start-online"
            >
              🌐 線上對戰（Online 街場配對／私人局・零提示）
            </button>
            <button
              className="landing-btn featured-shop"
              onClick={onOpenShop}
              data-testid="landing-open-shop"
            >
              <span>🛒 水晶商城 · 扭蛋＆限定皮膚</span>
              <span className="shop-cta-badge">❄️ 冰晶聖誕限定</span>
            </button>
            <button
              className="landing-btn secondary-lan"
              onClick={onOpenLan}
              data-testid="landing-start-lan"
            >
              📡 LAN 區域網聯機（同 Wi-Fi 開房／搜尋加入）
            </button>
            <button
              className="landing-btn secondary-score"
              onClick={onOpenScorekeeper}
              data-testid="landing-start-score"
            >
              🧮 麻雀計數機（真人打牌記數・2／3／4人）
            </button>
            <button
              className="landing-btn secondary-live"
              onClick={onOpenLive}
              data-testid="landing-start-live"
            >
              📷 實戰計算器（相機影牌計最優解）
            </button>
          </div>

          <div className="landing-sub-actions">
            {onOpenQuests && (
              <button
                className="landing-sub-btn"
                onClick={onOpenQuests}
                data-testid="landing-open-quests"
                style={{ position: 'relative' }}
              >
                📜 任務
                {claimableQuestCount > 0 && <span className="quest-badge-dot">{claimableQuestCount}</span>}
              </button>
            )}
            <button className="landing-sub-btn" onClick={onOpenProfile} data-testid="landing-open-profile">
              📊 雀神檔案
            </button>
            <button className="landing-sub-btn" onClick={onOpenAchievements}>
              🏆 成就（{unlocked}/{total}）
            </button>
            {onOpenFaanTable && (
              <button className="landing-sub-btn" onClick={onOpenFaanTable} data-testid="landing-open-faan-table">
                📖 新手計番表
              </button>
            )}
            <button className="landing-sub-btn" onClick={onOpenSettings}>
              ⚙️ 主題與設定
            </button>
          </div>

          <div className="landing-font-row">
            <span className="small landing-muted">🔤 字體大小：</span>
            <div className="landing-font-seg">
              {([['sm', '細'], ['md', '中'], ['lg', '大（長輩）']] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={fontSize === id ? 'on' : ''}
                  onClick={() => onChangeFontSize(id)}
                  data-testid={`landing-font-${id}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="landing-footer landing-muted small">
            <div>v4.11.3 · 單機離線／LAN／Online · 支援直屏／橫屏 · Android / iOS</div>
            <div style={{ marginTop: 6 }}>
              本程式僅供娛樂練習，虛擬水晶不可兌換現金 ·{' '}
              <button
                type="button"
                className="small landing-disclaimer-link"
                onClick={() => setShowDisclaimer(true)}
                data-testid="landing-disclaimer-btn"
              >
                ⚖️ 免責聲明與私隱條款
              </button>
              {onOpenContact && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="small landing-disclaimer-link"
                    onClick={onOpenContact}
                    data-testid="landing-contact-btn"
                  >
                    📬 聯絡作者
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
      {showDisclaimer && <DisclaimerModal onClose={() => setShowDisclaimer(false)} />}
    </div>
  )
}
