import { useEffect, useState } from 'react'
import type { AchievementStore } from '../achievements'
import { ACHIEVEMENTS } from '../achievements'
import type { CheckinState, FontSizeScale } from '../prefs'
import { DAILY_CHECKIN_REWARD, formatCountdownHms, msUntilNextCheckin } from '../prefs'
import { DisclaimerModal } from './DisclaimerModal'

interface Props {
  hasActiveGame: boolean
  achStore: AchievementStore
  crystals: number
  onRefillCrystals: () => void
  checkin: CheckinState
  onClaimCheckin: () => void
  fontSize: FontSizeScale
  onChangeFontSize: (s: FontSizeScale) => void
  onResumeGame: () => void
  onStartNewGame: () => void
  onOpenOnline: () => void
  onOpenLan: () => void
  onOpenLive: () => void
  onOpenScorekeeper: () => void
  onOpenAchievements: () => void
  onOpenShop: () => void
  onOpenSettings: () => void
}

/**
 * Branded Landing Page for「我毒至打牌」with custom dark-lightning HK Mahjong hero artwork.
 */
export function LandingPage({
  hasActiveGame,
  achStore,
  crystals,
  onRefillCrystals,
  checkin,
  onClaimCheckin,
  fontSize,
  onChangeFontSize,
  onResumeGame,
  onStartNewGame,
  onOpenOnline,
  onOpenLan,
  onOpenLive,
  onOpenScorekeeper,
  onOpenAchievements,
  onOpenShop,
  onOpenSettings,
}: Props) {
  const unlocked = Object.keys(achStore.unlocked).length
  const total = ACHIEVEMENTS.length
  const [remMs, setRemMs] = useState(() => msUntilNextCheckin(checkin))
  const [showDisclaimer, setShowDisclaimer] = useState(false)

  useEffect(() => {
    setRemMs(msUntilNextCheckin(checkin))
    const iv = window.setInterval(() => {
      setRemMs(msUntilNextCheckin(checkin))
    }, 1000)
    return () => window.clearInterval(iv)
  }, [checkin])

  const canCheckin = remMs <= 0

  return (
    <div className="landing" data-testid="landing-page">
      <div className="landing-card">
        <div className="landing-hero">
          <img
            src="./landing-hero.jpg"
            alt="我毒至打牌 主視覺插畫"
            className="landing-hero-img"
          />
          <div className="landing-hero-scrim" />
          <div className="landing-hero-badges">
            <span className="landing-pill glow">💎 {crystals.toLocaleString()} 鑽石</span>
            <button
              type="button"
              className={canCheckin ? 'landing-pill checkin-ready' : 'landing-pill checkin-wait'}
              disabled={!canCheckin}
              onClick={onClaimCheckin}
              data-testid="daily-checkin-btn"
            >
              {canCheckin
                ? `🎁 每日簽到 +${DAILY_CHECKIN_REWARD.toLocaleString()} 💎`
                : `✅ 已簽到（${formatCountdownHms(remMs)}）`}
            </button>
            {crystals < 200 && (
              <button
                type="button"
                className="landing-pill gold"
                style={{ cursor: 'pointer', border: '1px solid #fde047' }}
                onClick={onRefillCrystals}
              >
                🆘 破產救濟 +1,000
              </button>
            )}
            {achStore.equippedTitle && (
              <span className="landing-pill gold">🎖️ {achStore.equippedTitle}</span>
            )}
          </div>
          <div className="landing-hero-title-wrap">
            <h1 className="landing-title">我毒至打牌</h1>
            <p className="landing-subtitle">一人成局 · 暗影電光麻雀最優解</p>
          </div>
        </div>

        <div className="landing-body">
          <div className="landing-features">
            <span>🀄 香港 13 張</span>
            <span>🐴 跑馬仔買馬</span>
            <span>🏮 台灣 16 張</span>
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
              🀄 單機 AI 對戰（香港／跑馬仔／台灣／二人）
            </button>
            <button
              className="landing-btn primary-online"
              onClick={onOpenOnline}
              data-testid="landing-start-online"
            >
              🌐 線上對戰（Online 街場配對／私人局・零提示）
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
            <button className="landing-sub-btn" onClick={onOpenShop} data-testid="landing-open-shop">
              🛒 水晶商城
            </button>
            <button className="landing-sub-btn" onClick={onOpenAchievements}>
              🏆 成就（{unlocked}/{total}）
            </button>
            <button className="landing-sub-btn" onClick={onOpenSettings}>
              ⚙️ 主題與設定
            </button>
          </div>

          <div className="landing-font-row">
            <span className="small muted">🔤 字體大小：</span>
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

          <div className="landing-footer muted small">
            <div>v3.5.0 · 單機離線／LAN／Online · 支援直屏／橫屏 · Android / iOS</div>
            <div style={{ marginTop: 6 }}>
              本程式僅供娛樂練習，虛擬鑽石不可兌換現金 ·{' '}
              <button
                type="button"
                className="small"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#93c5fd',
                  textDecoration: 'underline',
                  padding: 0,
                  cursor: 'pointer',
                }}
                onClick={() => setShowDisclaimer(true)}
                data-testid="landing-disclaimer-btn"
              >
                ⚖️ 免責聲明與私隱條款
              </button>
            </div>
          </div>
        </div>
      </div>
      {showDisclaimer && <DisclaimerModal onClose={() => setShowDisclaimer(false)} />}
    </div>
  )
}
