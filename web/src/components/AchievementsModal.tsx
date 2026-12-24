import type { AchievementStore } from '../achievements'
import { ACHIEVEMENTS } from '../achievements'

interface Props {
  store: AchievementStore
  onEquipTitle: (title: string | null) => void
  onClose: () => void
}

export function AchievementsModal({ store, onEquipTitle, onClose }: Props) {
  const { unlocked, equippedTitle, stats } = store
  const unlockedCount = Object.keys(unlocked).length
  const totalCount = ACHIEVEMENTS.length
  const winRate = stats.handsPlayed > 0 ? Math.round((stats.handsWon / stats.handsPlayed) * 100) : 0
  const dealInRate = stats.handsPlayed > 0 ? Math.round((stats.dealIns / stats.handsPlayed) * 100) : 0

  const unlockedTitles = ACHIEVEMENTS.filter((a) => Boolean(unlocked[a.id]))

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="ach-modal"
        data-testid="achievements-modal"
        role="dialog"
        aria-label="成就與戰績"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <h2>
          🏆 成就與稱號牆{' '}
          <span className="ach-progress-pill">
            已解鎖 {unlockedCount} / {totalCount}
          </span>
        </h2>

        {/* Lifetime Stats */}
        <div className="ach-stats-grid">
          <div className="ach-stat">
            <div className="ach-stat-val">{stats.handsPlayed}</div>
            <div className="ach-stat-lbl">總對戰局數</div>
          </div>
          <div className="ach-stat">
            <div className="ach-stat-val">{winRate}%</div>
            <div className="ach-stat-lbl">食糊勝率（{stats.handsWon}局）</div>
          </div>
          <div className="ach-stat">
            <div className="ach-stat-val">{stats.selfDraws}</div>
            <div className="ach-stat-lbl">累計自摸</div>
          </div>
          <div className="ach-stat">
            <div className="ach-stat-val">{dealInRate}%</div>
            <div className="ach-stat-lbl">出銃率</div>
          </div>
          <div className="ach-stat">
            <div className="ach-stat-val">{stats.bestWinStreak}</div>
            <div className="ach-stat-lbl">最高連勝</div>
          </div>
          <div className="ach-stat">
            <div className="ach-stat-val">
              {stats.maxHkFaan}番 / ${stats.maxPmzWin}
            </div>
            <div className="ach-stat-lbl">最高番／跑馬單局</div>
          </div>
        </div>

        {/* Title Equip Selector */}
        <div className="ach-title-bar">
          <span className="small">
            🎖️ 牌枱佩戴稱號：
            <strong>{equippedTitle ? `「${equippedTitle}」` : '（未佩戴）'}</strong>
          </span>
          <select
            value={equippedTitle ?? ''}
            onChange={(e) => onEquipTitle(e.target.value ? e.target.value : null)}
            aria-label="揀選佩戴稱號"
          >
            <option value="">不顯示稱號</option>
            {unlockedTitles.map((a) => (
              <option key={a.id} value={a.title}>
                「{a.title}」— {a.name}
              </option>
            ))}
          </select>
        </div>

        {/* Achievement Cards */}
        <div className="ach-list">
          {ACHIEVEMENTS.map((a) => {
            const ts = unlocked[a.id]
            const isUnlocked = Boolean(ts)
            const isEquipped = equippedTitle === a.title
            return (
              <div key={a.id} className={`ach-card ${isUnlocked ? 'unlocked' : 'locked'}`}>
                <div className="ach-icon">{isUnlocked ? a.icon : '🔒'}</div>
                <div className="ach-body">
                  <div className="ach-row">
                    <strong>{a.name}</strong>
                    <span className="ach-cat">{a.category}</span>
                  </div>
                  <div className="ach-desc">{a.desc}</div>
                  <div className="ach-title-reward">
                    稱號：<span>「{a.title}」</span>
                  </div>
                </div>
                {isUnlocked && (
                  <button
                    type="button"
                    className={isEquipped ? 'primary ach-equip-btn' : 'ach-equip-btn'}
                    onClick={() => onEquipTitle(isEquipped ? null : a.title)}
                  >
                    {isEquipped ? '佩戴中' : '佩戴'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
