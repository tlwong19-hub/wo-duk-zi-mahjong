import { useMemo, useRef, useState } from 'react'
import { soundEngine } from '../soundEngine'
import { VOICE_CLIP_MAP } from '../voiceClips'

interface ClipItem {
  key: string
  url: string
  file: string
  category: 'qc' | 'vp' | 'boss' | 'ai' | 'sm'
}

const CAT_LABELS: Record<'all' | ClipItem['category'], string> = {
  all: '全部',
  qc: '快捷語音',
  vp: '語音包',
  boss: 'Boss',
  ai: 'AI 回覆',
  sm: '彩蛋',
}

function classifyUrl(url: string): ClipItem['category'] {
  if (url.includes('/qc_')) return 'qc'
  if (url.includes('/vp_')) return 'vp'
  if (url.includes('/boss_')) return 'boss'
  if (url.includes('/ai_rep_')) return 'ai'
  return 'sm'
}

/** Superadmin-only Cantonese MP3 Soundboard for QA & voice clip auditioning. */
export function AdminSoundboard() {
  const [cat, setCat] = useState<'all' | ClipItem['category']>('all')
  const [query, setQuery] = useState('')
  const [playingUrl, setPlayingUrl] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const clips = useMemo<ClipItem[]>(() => {
    const byUrl = new Map<string, ClipItem>()
    for (const [key, url] of Object.entries(VOICE_CLIP_MAP)) {
      if (byUrl.has(url)) continue
      const file = url.split('/').pop() || url
      byUrl.set(url, { key, url, file, category: classifyUrl(url) })
    }
    return Array.from(byUrl.values())
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return clips.filter((c) => {
      if (cat !== 'all' && c.category !== cat) return false
      if (!q) return true
      return c.key.toLowerCase().includes(q) || c.file.toLowerCase().includes(q)
    })
  }, [clips, cat, query])

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    setPlayingUrl(null)
  }

  const playClip = (item: ClipItem) => {
    stopAudio()
    try {
      const a = new Audio(item.url)
      a.volume = Math.max(0.25, soundEngine.getVoiceVolume() || 1)
      audioRef.current = a
      setPlayingUrl(item.url)
      a.onended = () => setPlayingUrl((cur) => (cur === item.url ? null : cur))
      a.onerror = () => setPlayingUrl((cur) => (cur === item.url ? null : cur))
      void a.play().catch(() => setPlayingUrl(null))
    } catch {
      setPlayingUrl(null)
    }
  }

  return (
    <div className="online-subcard" data-testid="admin-soundboard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong>🎙️ GM 廣東話語音 Soundboard 試聽（{clips.length} 條）</strong>
        <div style={{ display: 'flex', gap: 6 }}>
          {playingUrl && (
            <button type="button" className="small" onClick={stopAudio}>
              ⏹ 停止
            </button>
          )}
          <button type="button" className="small" onClick={() => setExpanded((v) => !v)}>
            {expanded ? '收起 ▲' : '展開試聽 ▼'}
          </button>
        </div>
      </div>

      {expanded && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {(['all', 'qc', 'vp', 'boss', 'ai', 'sm'] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={`small ${cat === c ? 'primary' : ''}`}
                onClick={() => setCat(c)}
              >
                {CAT_LABELS[c]}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋對白或檔名（例：qc_1、賭神、檸茶）"
            style={{ width: '100%', marginBottom: 8 }}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 210px), 1fr))',
              gap: 6,
              maxHeight: 280,
              overflowY: 'auto',
              paddingRight: 2,
            }}
          >
            {filtered.map((item) => {
              const isPlaying = playingUrl === item.url
              return (
                <button
                  key={item.url}
                  type="button"
                  className="small"
                  onClick={() => (isPlaying ? stopAudio() : playClip(item))}
                  style={{
                    textAlign: 'left',
                    padding: '6px 8px',
                    background: isPlaying ? 'rgba(250, 204, 21, 0.22)' : 'rgba(15, 23, 42, 0.65)',
                    borderColor: isPlaying ? '#facc15' : 'rgba(148, 163, 184, 0.25)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 12 }}>
                    {isPlaying ? '🔊 ' : '▶ '}
                    {item.key}
                  </span>
                  <span className="muted" style={{ fontSize: 10 }}>
                    {item.file}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
