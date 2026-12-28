import { useCallback, useEffect, useMemo, useState } from 'react'
import { auth } from '../firebase'
import { claimUserQuests, fetchUserQuests } from '../online'
import type { PlayerStats } from '../playerProfile'
import {
  QUEST_CATALOG,
  QUEST_TIERS,
  QUEST_TOTAL_POOL,
  computeGuestQuestStatuses,
} from '../quests'
import type { QuestsResponse } from '../quests'

interface Props {
  open: boolean
  isLoggedIn: boolean
  playerStats: PlayerStats
  ownedCosmetics: string[]
  hasCheckin: boolean
  onClose: () => void
  onOnlineCrystalsUpdate?: (nextCrystals: number) => void
  onClaimableCountChange?: (count: number) => void
  onRequireLogin?: () => void
}

export function QuestModal({
  open,
  isLoggedIn,
  playerStats,
  ownedCosmetics,
  hasCheckin,
  onClose,
  onOnlineCrystalsUpdate,
  onClaimableCountChange,
  onRequireLogin,
}: Props) {
  const [tierTab, setTierTab] = useState<1 | 2 | 3 | 4 | 5>(1)
  const [data, setData] = useState<QuestsResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const guestPreview = useMemo(
    () => computeGuestQuestStatuses(playerStats, ownedCosmetics, hasCheckin),
    [playerStats, ownedCosmetics, hasCheckin],
  )

  const effectiveData = isLoggedIn ? data ?? guestPreview : guestPreview

  const loadQuests = useCallback(async () => {
    if (!isLoggedIn) {
      onClaimableCountChange?.(0)
      return
    }
    const user = auth?.currentUser
    if (!user) return
    setLoading(true)
    try {
      const idToken = await user.getIdToken()
      const res = await fetchUserQuests(idToken)
      if (res) {
        setData(res)
        onClaimableCountChange?.(res.claimableCount)
      }
    } finally {
      setLoading(false)
    }
  }, [isLoggedIn, onClaimableCountChange])

  useEffect(() => {
    if (open) {
      setToast(null)
      void loadQuests()
    }
  }, [open, loadQuests])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const questRows = Array.isArray(effectiveData?.quests) ? effectiveData.quests : []
  const statusById = new Map(questRows.map((q) => [q.id, q]))
  const completedCount = questRows.filter((q) => q.completed).length
  const totalClaimed = Number(effectiveData?.totalClaimedReward || 0)
  const poolPct = Math.min(100, Math.round((totalClaimed / QUEST_TOTAL_POOL) * 100))
  const tierQuests = QUEST_CATALOG.filter((q) => q.tier === tierTab)
  const claimableCount = isLoggedIn ? Number(effectiveData?.claimableCount || 0) : 0

  const handleClaim = async (opts: { questId?: string; claimAll?: boolean }) => {
    if (!isLoggedIn) {
      onRequireLogin?.()
      return
    }
    const user = auth?.currentUser
    if (!user) {
      onRequireLogin?.()
      return
    }
    const key = opts.claimAll ? '__all__' : opts.questId || ''
    setClaimingId(key)
    setToast(null)
    try {
      const idToken = await user.getIdToken()
      const res = await claimUserQuests(idToken, opts)
      if (!res.ok) {
        setToast(`❌ ${res.error || '領取失敗'}`)
        return
      }
      if (res.quests && Array.isArray(res.quests.quests)) {
        setData(res.quests)
        onClaimableCountChange?.(res.quests.claimableCount)
      } else {
        void loadQuests()
      }
      if (typeof res.crystals === 'number') {
        onOnlineCrystalsUpdate?.(res.crystals)
      }
      if ((res.totalReward || 0) > 0) {
        const cnt = res.claimedIds?.length || 1
        setToast(`🎉 已領取 ${cnt} 個任務獎賞，獲得 +${res.totalReward?.toLocaleString()} 💎！`)
      } else {
        setToast('目前沒有可領取的任務獎賞。')
      }
    } finally {
      setClaimingId(null)
    }
  }

  return (
    <div className="backdrop" onClick={onClose} data-testid="quest-modal-backdrop">
      <div
        className="settings-modal quest-modal"
        onClick={(e) => e.stopPropagation()}
        data-testid="quest-modal"
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h3 style={{ margin: 0 }}>📜 任務成就（總賞池 30,000 💎）</h3>
          <button type="button" className="small" onClick={onClose}>
            ✕ 關閉
          </button>
        </div>

        {/* Overall Progress Summary */}
        <div className="quest-summary-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>
                已完成 {completedCount} / {QUEST_CATALOG.length}
              </div>
              <div className="small muted">
                已領取 {totalClaimed.toLocaleString()} / {QUEST_TOTAL_POOL.toLocaleString()} 💎
              </div>
            </div>
            {isLoggedIn && claimableCount > 0 ? (
              <button
                type="button"
                className="primary small"
                disabled={claimingId !== null}
                onClick={() => void handleClaim({ claimAll: true })}
              >
                {claimingId === '__all__' ? '領取中…' : `🎁 一鍵領取全部 (${claimableCount})`}
              </button>
            ) : !isLoggedIn ? (
              <button type="button" className="primary small" onClick={() => onRequireLogin?.()}>
                🔐 登入 Google 領取水晶
              </button>
            ) : null}
          </div>
          <div className="quest-progress-track" style={{ marginTop: 8 }}>
            <div className="quest-progress-fill" style={{ width: `${poolPct}%` }} />
          </div>
          {!isLoggedIn && (
            <div className="small muted" style={{ marginTop: 6 }}>
              目前為訪客預覽模式（讀取本機戰績）；登入 Google 後即可領取 Online 水晶獎賞。
            </div>
          )}
        </div>

        {toast && <div className="quest-toast">{toast}</div>}

        {/* 5 Tier Tabs */}
        <div className="quest-tier-tabs">
          {QUEST_TIERS.map((tier) => {
            const tQuests = QUEST_CATALOG.filter((q) => q.tier === tier.id)
            const tClaimable = isLoggedIn
              ? tQuests.filter((q) => statusById.get(q.id)?.claimable).length
              : 0
            return (
              <button
                key={tier.id}
                type="button"
                className={tierTab === tier.id ? 'quest-tier-tab on' : 'quest-tier-tab'}
                onClick={() => setTierTab(tier.id)}
              >
                <span>{tier.shortLabel}</span>
                {tClaimable > 0 && <span className="quest-badge-dot">{tClaimable}</span>}
              </button>
            )
          })}
        </div>

        {/* Quest List */}
        <div className="quest-list">
          {loading && !data ? (
            <div className="small muted" style={{ padding: 12, textAlign: 'center' }}>
              讀取雲端任務進度中…
            </div>
          ) : (
            tierQuests.map((q) => {
              const st = statusById.get(q.id) ?? {
                id: q.id,
                progress: 0,
                target: q.target,
                completed: false,
                claimed: false,
                claimable: false,
              }
              const pct = Math.min(100, Math.round((st.progress / q.target) * 100))
              return (
                <div
                  key={q.id}
                  className={`quest-row${st.claimed ? ' claimed' : st.claimable ? ' claimable' : ''}`}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13 }}>{q.title}</strong>
                      <span className="quest-reward-pill">+{q.reward.toLocaleString()} 💎</span>
                    </div>
                    <div className="small muted" style={{ marginTop: 2 }}>
                      {q.desc}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <div className="quest-progress-track" style={{ flex: 1 }}>
                        <div className="quest-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="small muted" style={{ whiteSpace: 'nowrap' }}>
                        {st.progress} / {q.target}
                      </span>
                    </div>
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    {st.claimed ? (
                      <span className="quest-state-done">已領取</span>
                    ) : st.claimable && isLoggedIn ? (
                      <button
                        type="button"
                        className="primary small"
                        disabled={claimingId !== null}
                        onClick={() => void handleClaim({ questId: q.id })}
                      >
                        {claimingId === q.id ? '…' : '領取'}
                      </button>
                    ) : st.completed && !isLoggedIn ? (
                      <button type="button" className="small" onClick={() => onRequireLogin?.()}>
                        登入領
                      </button>
                    ) : (
                      <span className="quest-state-prog">進行中</span>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
