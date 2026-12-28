import { useEffect, useState } from 'react'
import { auth } from '../firebase'
import type { FeedbackCategory, FeedbackItem, FeedbackStatus } from '../online'
import { fetchAdminFeedback, updateAdminFeedback } from '../online'

const CAT_LABELS: Record<FeedbackCategory, string> = {
  bug: '🐛 Bug',
  suggestion: '💡 建議',
  crystal: '💎 水晶',
  other: '📝 其他',
}

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  unread: '未讀',
  in_progress: '處理中',
  resolved: '已解決',
}

const QUICK_REPLY_TEMPLATES = [
  { label: '🙏 收到跟進', text: '多謝你嘅回報！我哋已經收到並安排跟進修復，請留意下個版本更新。' },
  { label: '💡 納入清單', text: '多謝支持同建議！呢個功能好有意思，我哋已經記低納入開發清單！' },
  { label: '💎 水晶核實', text: '已經幫你核實並處理好水晶紀錄，請重新整理／重開 App 睇下！' },
  { label: '✅ 新版已修', text: '呢個問題我哋已經喺最新版修復咗，建議你更新到最新版本再試試。' },
]

export function AdminFeedbackPanel({ onUnreadChange }: { onUnreadChange?: (count: number) => void }) {
  const [items, setItems] = useState<FeedbackItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all')
  const [catFilter, setCatFilter] = useState<'all' | FeedbackCategory>('all')
  const [loading, setLoading] = useState(false)
  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({})
  const [draftStatuses, setDraftStatuses] = useState<Record<string, FeedbackStatus>>({})
  const [draftCrystals, setDraftCrystals] = useState<Record<string, number>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async () => {
    const user = auth.currentUser
    if (!user) return
    setLoading(true)
    try {
      const token = await user.getIdToken()
      const data = await fetchAdminFeedback(token)
      if (data) {
        setItems(data.items)
        setUnreadCount(data.unreadCount)
        onUnreadChange?.(data.unreadCount)
        const rMap: Record<string, string> = {}
        const sMap: Record<string, FeedbackStatus> = {}
        data.items.forEach((it) => {
          rMap[it.id] = it.reply || ''
          sMap[it.id] = it.status
        })
        setDraftReplies(rMap)
        setDraftStatuses(sMap)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const save = async (item: FeedbackItem) => {
    const user = auth.currentUser
    if (!user) return
    const nextStatus = draftStatuses[item.id] ?? item.status
    const nextReply = (draftReplies[item.id] ?? item.reply ?? '').trim()
    const grantCrystals = Math.max(0, Math.floor(Number(draftCrystals[item.id] || 0)))
    setSavingId(item.id)
    setNotice(null)
    try {
      const token = await user.getIdToken()
      const res = await updateAdminFeedback(token, {
        id: item.id,
        status: nextStatus,
        reply: nextReply,
        grantCrystals,
      })
      if (res.ok) {
        setDraftCrystals((prev) => ({ ...prev, [item.id]: 0 }))
        setNotice(
          grantCrystals > 0
            ? `✅ 已更新 ${item.nickname || '玩家'} 嘅意見並發放 +${grantCrystals.toLocaleString()} 💎`
            : `✅ 已更新 ${item.nickname || '玩家'} 嘅意見`,
        )
        await load()
      } else {
        setNotice(`❌ ${res.error || '更新失敗'}`)
      }
    } finally {
      setSavingId(null)
    }
  }

  const filtered = items.filter((it) => {
    if (statusFilter !== 'all' && it.status !== statusFilter) return false
    if (catFilter !== 'all' && it.category !== catFilter) return false
    return true
  })

  return (
    <div data-testid="admin-feedback-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong>
          📬 玩家意見箱
          {unreadCount > 0 && (
            <span
              style={{
                marginLeft: 6,
                background: '#ef4444',
                color: '#fff',
                fontSize: 11,
                fontWeight: 900,
                padding: '1px 7px',
                borderRadius: 999,
              }}
            >
              {unreadCount} 未讀
            </span>
          )}
        </strong>
        <button type="button" className="small" onClick={() => void load()} disabled={loading}>
          {loading ? '載入中…' : '🔄 刷新'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {(['all', 'unread', 'in_progress', 'resolved'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={statusFilter === s ? 'shop-filter-pill on' : 'shop-filter-pill'}
            onClick={() => setStatusFilter(s)}
          >
            {s === 'all' ? '全部狀態' : STATUS_LABELS[s]}
          </button>
        ))}
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'all' | FeedbackCategory)}
          style={{ fontSize: 12, padding: '2px 6px', borderRadius: 6 }}
        >
          <option value="all">全部類型</option>
          <option value="bug">🐛 Bug</option>
          <option value="suggestion">💡 建議</option>
          <option value="crystal">💎 水晶</option>
          <option value="other">📝 其他</option>
        </select>
      </div>

      {notice && (
        <div className="small" style={{ marginTop: 6, fontWeight: 700, color: '#fde047' }}>
          {notice}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8, maxHeight: 460, overflowY: 'auto' }}>
        {filtered.length === 0 ? (
          <div className="small muted" style={{ padding: 12, textAlign: 'center' }}>
            暫無符合條件嘅意見
          </div>
        ) : (
          filtered.map((it) => {
            const bonus = draftCrystals[it.id] ?? 0
            return (
              <div key={it.id} className="online-subcard" style={{ padding: 10, borderRadius: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <span className="small" style={{ fontWeight: 800 }}>
                    {CAT_LABELS[it.category]} · {it.nickname}{' '}
                    <span className="muted" style={{ fontWeight: 400 }}>
                      ({it.uid ? it.uid.slice(0, 8) : '匿名'})
                    </span>
                  </span>
                  <span className="small muted">
                    {it.deviceInfo?.versionName ? `v${it.deviceInfo.versionName}` : ''}{' '}
                    {it.deviceInfo?.platform || ''} {it.deviceInfo?.screen || ''}
                  </span>
                </div>
                <div style={{ marginTop: 4, fontSize: 13, whiteSpace: 'pre-wrap' }}>{it.message}</div>

                {/* Quick Cantonese Reply Templates */}
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 8 }}>
                  {QUICK_REPLY_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      className="small"
                      style={{ fontSize: 11, padding: '2px 7px' }}
                      onClick={() => {
                        setDraftReplies((prev) => ({ ...prev, [it.id]: tpl.text }))
                        if ((draftStatuses[it.id] ?? it.status) === 'unread') {
                          setDraftStatuses((prev) => ({ ...prev, [it.id]: 'resolved' }))
                        }
                      }}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>

                {/* Reply input + status */}
                <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    value={draftStatuses[it.id] ?? it.status}
                    onChange={(e) =>
                      setDraftStatuses((prev) => ({ ...prev, [it.id]: e.target.value as FeedbackStatus }))
                    }
                    style={{ fontSize: 12, padding: '4px 6px', borderRadius: 6 }}
                  >
                    <option value="unread">未讀</option>
                    <option value="in_progress">處理中</option>
                    <option value="resolved">已解決</option>
                  </select>
                  <input
                    type="text"
                    value={draftReplies[it.id] ?? ''}
                    onChange={(e) => setDraftReplies((prev) => ({ ...prev, [it.id]: e.target.value }))}
                    placeholder="輸入回覆俾玩家（可先撳上方粵語模板）…"
                    maxLength={500}
                    style={{
                      flex: 1,
                      minWidth: 160,
                      fontSize: 12,
                      padding: '5px 8px',
                      borderRadius: 6,
                      border: '1px solid var(--border)',
                      background: 'var(--paper)',
                      color: 'var(--ink)',
                    }}
                  />
                </div>

                {/* Optional Crystal Compensation + Save */}
                <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="small muted">💎 順手派水晶：</span>
                  {[0, 500, 1000, 3000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={bonus === amt ? 'shop-filter-pill on' : 'shop-filter-pill'}
                      style={{ fontSize: 11, padding: '1px 7px' }}
                      onClick={() => setDraftCrystals((prev) => ({ ...prev, [it.id]: amt }))}
                    >
                      {amt === 0 ? '不派' : `+${amt}`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={bonus}
                    onChange={(e) =>
                      setDraftCrystals((prev) => ({ ...prev, [it.id]: Math.max(0, Number(e.target.value || 0)) }))
                    }
                    style={{ width: 76, fontSize: 12, padding: '3px 6px', borderRadius: 6 }}
                    aria-label="順手派水晶數量"
                  />
                  <button
                    type="button"
                    className="small primary"
                    style={{ marginLeft: 'auto' }}
                    disabled={savingId === it.id}
                    onClick={() => void save(it)}
                  >
                    {savingId === it.id
                      ? '儲存中…'
                      : bonus > 0
                        ? `💾 儲存並派 +${bonus.toLocaleString()} 💎`
                        : '💾 儲存回覆'}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
