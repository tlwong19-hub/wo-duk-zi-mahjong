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

export function AdminFeedbackPanel({ onUnreadChange }: { onUnreadChange?: (count: number) => void }) {
  const [items, setItems] = useState<FeedbackItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all')
  const [catFilter, setCatFilter] = useState<'all' | FeedbackCategory>('all')
  const [loading, setLoading] = useState(false)
  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({})
  const [draftStatuses, setDraftStatuses] = useState<Record<string, FeedbackStatus>>({})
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
    setSavingId(item.id)
    setNotice(null)
    try {
      const token = await user.getIdToken()
      const res = await updateAdminFeedback(token, { id: item.id, status: nextStatus, reply: nextReply })
      if (res.ok) {
        setNotice(`✅ 已更新 ${item.nickname || '玩家'} 嘅意見`)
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
    <div style={{ marginTop: 12 }} data-testid="admin-feedback-panel">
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

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, maxHeight: 320, overflowY: 'auto' }}>
        {filtered.length === 0 ? (
          <div className="small muted" style={{ padding: 12, textAlign: 'center' }}>
            暫無符合條件嘅意見
          </div>
        ) : (
          filtered.map((it) => (
            <div key={it.id} className="online-subcard" style={{ padding: 10, borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                <span className="small" style={{ fontWeight: 800 }}>
                  {CAT_LABELS[it.category]} · {it.nickname}
                </span>
                <span className="small muted">
                  {it.deviceInfo?.versionName ? `v${it.deviceInfo.versionName}` : ''}{' '}
                  {it.deviceInfo?.platform || ''} {it.deviceInfo?.screen || ''}
                </span>
              </div>
              <div style={{ marginTop: 4, fontSize: 13, whiteSpace: 'pre-wrap' }}>{it.message}</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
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
                  placeholder="輸入回覆俾玩家…"
                  maxLength={500}
                  style={{
                    flex: 1,
                    minWidth: 150,
                    fontSize: 12,
                    padding: '5px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--paper)',
                    color: 'var(--ink)',
                  }}
                />
                <button
                  type="button"
                  className="small primary"
                  disabled={savingId === it.id}
                  onClick={() => void save(it)}
                >
                  {savingId === it.id ? '儲存中…' : '儲存回覆'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
