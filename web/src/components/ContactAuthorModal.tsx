import { useEffect, useState } from 'react'
import { auth } from '../firebase'
import type { FeedbackCategory, FeedbackItem, FeedbackStatus } from '../online'
import { CURRENT_APP_VERSION_NAME, detectClientPlatform, fetchMyFeedback, submitFeedback } from '../online'

interface Props {
  onClose: () => void
  onOpenOnlineLogin: () => void
}

const CAT_OPTIONS: { id: FeedbackCategory; label: string }[] = [
  { id: 'bug', label: '🐛 Bug 回報' },
  { id: 'suggestion', label: '💡 功能建議' },
  { id: 'crystal', label: '💎 水晶查詢' },
  { id: 'other', label: '📝 其他' },
]

const STATUS_META: Record<FeedbackStatus, { label: string; color: string; bg: string }> = {
  unread: { label: '未讀', color: '#fde68a', bg: 'rgba(217, 119, 6, 0.35)' },
  in_progress: { label: '處理中', color: '#bae6fd', bg: 'rgba(2, 132, 199, 0.35)' },
  resolved: { label: '已解決', color: '#bbf7d0', bg: 'rgba(22, 163, 74, 0.35)' },
}

export function ContactAuthorModal({ onClose, onOpenOnlineLogin }: Props) {
  const user = auth.currentUser
  const [tab, setTab] = useState<'send' | 'mine'>('send')
  const [category, setCategory] = useState<FeedbackCategory>('suggestion')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [history, setHistory] = useState<FeedbackItem[]>([])
  const [loadingHist, setLoadingHist] = useState(false)

  const loadMine = async () => {
    if (!user) return
    setLoadingHist(true)
    try {
      const token = await user.getIdToken()
      const items = await fetchMyFeedback(token)
      setHistory(items)
    } finally {
      setLoadingHist(false)
    }
  }

  useEffect(() => {
    if (tab === 'mine' && user) {
      void loadMine()
    }
  }, [tab, user?.uid])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || busy) return
    const trimmed = message.trim()
    if (!trimmed) {
      setFeedback({ ok: false, text: '請先輸入訊息內容' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const token = await user.getIdToken()
      const res = await submitFeedback(token, { category, message: trimmed })
      if (res.ok) {
        setMessage('')
        setFeedback({ ok: true, text: '✅ 已成功發送俾作者！你可以去「我的回報紀錄」睇處理進度同回覆。' })
        if (res.item) {
          setHistory((prev) => [res.item!, ...prev])
        }
      } else {
        setFeedback({ ok: false, text: res.error || '發送失敗，請稍後再試' })
      }
    } finally {
      setBusy(false)
    }
  }

  const fmtTime = (ms: number) => {
    if (!ms) return ''
    return new Date(ms).toLocaleString('zh-HK', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="settings-modal"
        data-testid="contact-author-modal"
        role="dialog"
        aria-label="聯絡作者"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 520 }}
      >
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <h2 style={{ margin: '0 0 6px' }}>📬 聯絡作者</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          有 Bug、建議或者水晶問題？直接留低訊息，作者會喺管理後台睇到並回覆你！（每日限 5 則 · 60 秒冷卻）
        </p>

        {!user ? (
          <div
            className="online-subcard"
            style={{ padding: 16, textAlign: 'center', marginTop: 10, borderRadius: 12 }}
          >
            <div style={{ fontSize: 28, marginBottom: 6 }}>🔐</div>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>請先登入 Online 帳號先可以聯絡作者</div>
            <div className="small muted" style={{ marginBottom: 12 }}>
              登入後可以發送回報，亦都可以隨時返嚟睇作者嘅回覆同處理狀態。
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => {
                onClose()
                onOpenOnlineLogin()
              }}
              data-testid="contact-goto-login"
            >
              前往登入 Online 帳號
            </button>
          </div>
        ) : (
          <>
            <div className="sk-seg" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={tab === 'send' ? 'on' : ''}
                onClick={() => setTab('send')}
                data-testid="contact-tab-send"
              >
                ✍️ 發送意見
              </button>
              <button
                type="button"
                className={tab === 'mine' ? 'on' : ''}
                onClick={() => setTab('mine')}
                data-testid="contact-tab-mine"
              >
                📋 我的回報紀錄
              </button>
            </div>

            {tab === 'send' ? (
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {CAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={category === opt.id ? 'shop-filter-pill on' : 'shop-filter-pill'}
                      onClick={() => setCategory(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={500}
                  rows={5}
                  placeholder="寫低你遇到嘅問題或者建議（最多 500 字）…"
                  data-testid="contact-message-input"
                  style={{
                    width: '100%',
                    borderRadius: 10,
                    padding: 10,
                    border: '1.5px solid var(--border)',
                    background: 'var(--paper)',
                    color: 'var(--ink)',
                    fontFamily: 'inherit',
                    fontSize: 14,
                    resize: 'vertical',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span className="muted">
                    自動附帶：v{CURRENT_APP_VERSION_NAME} · {detectClientPlatform()} ·{' '}
                    {typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : ''}
                  </span>
                  <span className="muted">{message.length}/500</span>
                </div>
                {feedback && (
                  <div className={`small ${feedback.ok ? 'up' : 'down'}`} style={{ fontWeight: 700 }}>
                    {feedback.text}
                  </div>
                )}
                <button
                  type="submit"
                  className="primary"
                  disabled={busy || !message.trim()}
                  data-testid="contact-submit-btn"
                >
                  {busy ? '發送中…' : '📨 發送俾作者'}
                </button>
              </form>
            ) : (
              <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {loadingHist ? (
                  <div className="small muted" style={{ textAlign: 'center', padding: 16 }}>
                    載入中…
                  </div>
                ) : history.length === 0 ? (
                  <div className="small muted" style={{ textAlign: 'center', padding: 16 }}>
                    暫時未有提交紀錄
                  </div>
                ) : (
                  history.map((item) => {
                    const sm = STATUS_META[item.status] ?? STATUS_META.unread
                    const cat = CAT_OPTIONS.find((c) => c.id === item.category)?.label ?? '📝 其他'
                    return (
                      <div key={item.id} className="online-subcard" style={{ padding: 10, borderRadius: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <span className="small" style={{ fontWeight: 800 }}>
                            {cat}
                          </span>
                          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 999,
                                color: sm.color,
                                background: sm.bg,
                              }}
                            >
                              {sm.label}
                            </span>
                            <span className="small muted">{fmtTime(item.createdAtMs)}</span>
                          </span>
                        </div>
                        <div style={{ marginTop: 6, fontSize: 13.5, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                          {item.message}
                        </div>
                        {item.reply && (
                          <div
                            style={{
                              marginTop: 8,
                              padding: '8px 10px',
                              borderRadius: 8,
                              background: 'rgba(16, 185, 129, 0.14)',
                              borderLeft: '3px solid #10b981',
                              fontSize: 13,
                            }}
                          >
                            <div style={{ fontWeight: 800, marginBottom: 2 }}>👑 作者回覆：</div>
                            <div style={{ whiteSpace: 'pre-wrap' }}>{item.reply}</div>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
