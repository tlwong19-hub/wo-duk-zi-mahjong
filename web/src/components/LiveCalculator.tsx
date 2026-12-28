import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameVariant, HorseMode, LiveAnalysis, Target } from '../api'
import { api } from '../api'
import { loadLiveVariant, saveLiveVariant } from '../prefs'
import { buildLiveCoachAdvice } from '../strategyAdvisor'
import { sortTiles, tileName, WINDS } from '../tiles'
import { Tile } from './Tile'

interface Detection {
  tile: number
  x: number
  y: number
  w: number
  h: number
  conf: number
}

interface ScanResult {
  ok: boolean
  elapsed_ms?: number
  detections?: Detection[]
  error?: string
  cancelled?: boolean
}

declare global {
  interface Window {
    AndroidBridge?: {
      isNative: () => boolean
      capturePhoto: (mode: string) => void
      pickPhoto: (mode: string) => void
    }
    webkit?: {
      messageHandlers?: {
        iosBridge?: {
          postMessage: (msg: { action: 'capture' | 'pick'; mode: string }) => void
        }
      }
    }
    __onTileScanResult?: (mode: string, res: ScanResult, previewDataUrl: string | null) => void
  }
}

const SUIT_GROUPS: { label: string; tiles: number[] }[] = [
  { label: '萬', tiles: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
  { label: '筒', tiles: [9, 10, 11, 12, 13, 14, 15, 16, 17] },
  { label: '索', tiles: [18, 19, 20, 21, 22, 23, 24, 25, 26] },
  { label: '番子', tiles: [27, 28, 29, 30, 31, 32, 33] },
]

const VARIANT_TABS: { id: GameVariant; label: string; hint: string }[] = [
  { id: 'hk', label: '香港 13張', hint: '預設 3 番起糊' },
  { id: 'paomazai', label: '跑馬仔（碰槓）', hint: '唔俾上 · 0 番即食' },
  { id: 'taiwan', label: '台灣 16張', hint: '5 搭 1 眼 · 17 張糊' },
  { id: 'two_player', label: '二人麻雀', hint: '萬子＋番子 64張 · 預設 3 番起糊' },
  { id: 'riichi', label: '日本麻雀', hint: '立直 · 1 飜起糊' },
]

function describeTarget(t: Target | null, variant: GameVariant): string {
  if (!t) {
    if (variant === 'taiwan') return '台灣 16 張（5 搭 1 眼，最快聽牌／門清一摸三）'
    if (variant === 'paomazai') return '跑馬仔碰槓牌（唔俾上・0 番即食）'
    if (variant === 'two_player') return '二人單挑（64張湊夠起糊番數／清混一色）'
    if (variant === 'riichi') return '日本立直麻雀（1 飜起糊・斷么九／役牌／門清立直）'
    return '平糊／基本牌型'
  }
  const suitLabel = (ch: string) => (ch === 'm' ? '萬' : ch === 'p' ? '筒' : '索')
  let plan = ''
  if (t.plan.startsWith('full_flush_')) plan = `清一色（${suitLabel(t.plan.slice(-1))}）`
  else if (t.plan.startsWith('half_flush_')) plan = `混一色（${suitLabel(t.plan.slice(-1))}）`
  else if (t.plan === 'honours') plan = '字一色'
  else if (t.plan === 'orphans') plan = '么九'
  const struct = t.structure === 'all_pungs' ? '對對糊' : t.structure === 'all_chows' ? '平糊' : ''
  const parts = [plan, struct].filter(Boolean)
  const base = parts.length > 0 ? parts.join(' · ') : '番子／湊番'
  return `${base}（保底 ${t.faan} 番）`
}

export function LiveCalculator() {
  const [variant, setVariant] = useState<GameVariant>(loadLiveVariant)
  const [hand, setHand] = useState<number[]>([])
  const [seen, setSeen] = useState<number[]>([])
  const [pickerTarget, setPickerTarget] = useState<'hand' | 'seen'>('hand')
  const [minFaan, setMinFaan] = useState(3)
  const [seatWind, setSeatWind] = useState(0)
  const [prevailingWind, setPrevailingWind] = useState(0)
  const [flowers, setFlowers] = useState(0)
  const [horseMode, setHorseMode] = useState<HorseMode>('per_kong')
  const [analysis, setAnalysis] = useState<LiveAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [boxes, setBoxes] = useState<(Detection & { zone: 'hand' | 'seen' })[]>([])

  const isAndroidNative = typeof window !== 'undefined' && !!window.AndroidBridge?.isNative?.()
  const isIosNative = typeof window !== 'undefined' && !!window.webkit?.messageHandlers?.iosBridge
  const isNative = isAndroidNative || isIosNative
  const camInputRef = useRef<HTMLInputElement>(null)
  const galInputRef = useRef<HTMLInputElement>(null)
  const maxHandSize = variant === 'taiwan' ? 17 : 14
  const validHandLengths = variant === 'taiwan' ? [1, 2, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17] : [4, 5, 7, 8, 10, 11, 13, 14]

  // Count how many copies of each tile (0..33) are currently used across hand + table discards.
  const usedCounts = useMemo(() => {
    const c = new Array<number>(34).fill(0)
    for (const t of hand) if (t >= 0 && t < 34) c[t]++
    for (const t of seen) if (t >= 0 && t < 34) c[t]++
    return c
  }, [hand, seen])

  // Register Android native TFLite scan callback.
  useEffect(() => {
    window.__onTileScanResult = (mode, res, previewUrl) => {
      setScanning(false)
      if (res.cancelled) return
      if (!res.ok) {
        setScanMsg(res.error ?? '辨識失敗，請重試')
        return
      }
      const dets = (res.detections ?? []).filter((d) => d.tile >= 0 && d.tile < 34)
      if (previewUrl) setPreview(previewUrl)

      if (dets.length === 0) {
        setBoxes([])
        setScanMsg(`未偵測到麻雀牌（耗時 ${res.elapsed_ms ?? 0}ms），建議光線充足並正對牌面再影`)
        return
      }

      if (mode === 'hand') {
        const sorted = [...dets].sort((a, b) => a.x - b.x)
        const nextHand: number[] = []
        const seenCounts = new Array<number>(34).fill(0)
        for (const t of seen) seenCounts[t]++
        const handCounts = new Array<number>(34).fill(0)
        for (const d of sorted) {
          if (nextHand.length >= maxHandSize) break
          if (seenCounts[d.tile] + handCounts[d.tile] < 4) {
            nextHand.push(d.tile)
            handCounts[d.tile]++
          }
        }
        setHand(sortTiles(nextHand))
        setBoxes(sorted.map((d) => ({ ...d, zone: 'hand' })))
        setScanMsg(`已辨識手牌 ${nextHand.length} 隻（${res.elapsed_ms ?? 0}ms）— 可直接點牌微調`)
      } else if (mode === 'table') {
        const nextSeen = [...seen]
        const total = [...usedCounts]
        let added = 0
        for (const d of dets) {
          if (total[d.tile] < 4) {
            nextSeen.push(d.tile)
            total[d.tile]++
            added++
          }
        }
        setSeen(sortTiles(nextSeen))
        setBoxes(dets.map((d) => ({ ...d, zone: 'seen' })))
        setScanMsg(`已新增枱面已出牌 ${added} 隻（${res.elapsed_ms ?? 0}ms）`)
      } else {
        // 'both': split by vertical position — bottom 35% of photo = my hand, upper 65% = table discards
        const labeled = dets.map((d) => ({
          ...d,
          zone: (d.y >= 0.65 ? 'hand' : 'seen') as 'hand' | 'seen',
        }))
        const total = new Array<number>(34).fill(0)
        const nextHand: number[] = []
        const nextSeen: number[] = []
        for (const d of labeled.filter((x) => x.zone === 'hand').sort((a, b) => a.x - b.x)) {
          if (nextHand.length < maxHandSize && total[d.tile] < 4) {
            nextHand.push(d.tile)
            total[d.tile]++
          }
        }
        for (const d of labeled.filter((x) => x.zone === 'seen')) {
          if (total[d.tile] < 4) {
            nextSeen.push(d.tile)
            total[d.tile]++
          }
        }
        setHand(sortTiles(nextHand))
        setSeen(sortTiles(nextSeen))
        setBoxes(labeled)
        setScanMsg(
          `離線 AI 辨識完成：手牌 ${nextHand.length} 隻、枱面已出 ${nextSeen.length} 隻（${res.elapsed_ms ?? 0}ms）`,
        )
      }
    }
    return () => {
      delete window.__onTileScanResult
    }
  }, [seen, usedCounts, maxHandSize])

  // Automatically run Rust WASM live analyzer whenever hand or seen changes.
  useEffect(() => {
    const validLen = validHandLengths.includes(hand.length)
    if (!validLen) {
      setAnalysis(null)
      setError(null)
      return
    }
    let alive = true
    api
      .analyzeLive({
        variant,
        hand,
        seen,
        min_faan: variant === 'hk' || variant === 'two_player' ? minFaan : 0,
        seat_wind: seatWind,
        prevailing_wind: prevailingWind,
        flowers: variant === 'two_player' || variant === 'riichi' ? 0 : flowers,
        horse_mode: horseMode,
      })
      .then((res) => {
        if (!alive) return
        setAnalysis(res)
        setError(null)
      })
      .catch((e) => {
        if (!alive) return
        setAnalysis(null)
        setError(String(e))
      })
    return () => {
      alive = false
    }
  }, [variant, hand, seen, minFaan, seatWind, prevailingWind, flowers, horseMode])

  const switchVariant = (v: GameVariant) => {
    setVariant(v)
    saveLiveVariant(v)
    if (v === 'two_player') {
      const keep2p = (t: number) => t < 9 || (t >= 27 && t < 34)
      setHand((prev) => prev.filter(keep2p).slice(0, 14))
      setSeen((prev) => prev.filter(keep2p))
      if (seatWind > 1) setSeatWind(0)
    } else if (v !== 'taiwan' && hand.length > 14) {
      setHand((prev) => prev.slice(0, 14))
    }
  }

  const addTile = (t: number) => {
    if (usedCounts[t] >= 4) return
    if (pickerTarget === 'hand') {
      if (hand.length >= maxHandSize) return
      setHand((prev) => sortTiles([...prev, t]))
    } else {
      setSeen((prev) => sortTiles([...prev, t]))
    }
  }

  const removeFromHand = (idxInHand: number) => {
    setHand((prev) => prev.filter((_, i) => i !== idxInHand))
  }

  const removeOneFromSeen = (tile: number) => {
    setSeen((prev) => {
      const i = prev.indexOf(tile)
      if (i < 0) return prev
      const copy = [...prev]
      copy.splice(i, 1)
      return copy
    })
  }

  const playRecommendedDiscard = (tile: number) => {
    const i = hand.indexOf(tile)
    if (i < 0) return
    const nextHand = [...hand]
    nextHand.splice(i, 1)
    setHand(nextHand)
    setSeen((prev) => sortTiles([...prev, tile]))
  }

  const handleWebFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreview(reader.result)
        setBoxes([])
        setScanMsg('已載入實拍相片 — 可對照上方相片直接點選下方麻雀牌即時計算最優解（Android / iOS 原生版支援自動 AI 框牌）')
      }
    }
    reader.readAsDataURL(file)
  }

  const triggerCamera = (mode: 'both' | 'hand' | 'table') => {
    if (window.AndroidBridge) {
      setScanning(true)
      setScanMsg('正在開啟相機並準備離線 AI 模型…')
      window.AndroidBridge.capturePhoto(mode)
      return
    }
    if (window.webkit?.messageHandlers?.iosBridge) {
      setScanning(true)
      setScanMsg('正在開啟 iOS 相機…')
      window.webkit.messageHandlers.iosBridge.postMessage({ action: 'capture', mode })
      return
    }
    camInputRef.current?.click()
  }

  const triggerGallery = () => {
    if (window.AndroidBridge) {
      setScanning(true)
      setScanMsg('正在載入相片並進行離線 AI 辨識…')
      window.AndroidBridge.pickPhoto('both')
      return
    }
    if (window.webkit?.messageHandlers?.iosBridge) {
      setScanning(true)
      setScanMsg('正在開啟 iOS 相簿…')
      window.webkit.messageHandlers.iosBridge.postMessage({ action: 'pick', mode: 'both' })
      return
    }
    galInputRef.current?.click()
  }

  const seenGrouped = useMemo(() => {
    const map = new Map<number, number>()
    for (const t of seen) map.set(t, (map.get(t) ?? 0) + 1)
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0])
  }, [seen])

  const best = analysis?.mode === 'discard' ? analysis.best : null
  const liveCoach = useMemo(
    () =>
      analysis
        ? buildLiveCoachAdvice(variant, hand, seen, analysis, minFaan, seatWind, prevailingWind)
        : null,
    [analysis, variant, hand, seen, minFaan, seatWind, prevailingWind],
  )
  let recMarked = false

  return (
    <div className="live-calc">
      {/* 0. Variant Switcher (HK 13 / Paomazai / Taiwan 16) */}
      <section className="live-card">
        <div className="picker-bar" style={{ marginBottom: 4 }}>
          {VARIANT_TABS.map((v) => (
            <button
              key={v.id}
              className={variant === v.id ? 'on' : ''}
              onClick={() => switchVariant(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="small muted">
          {VARIANT_TABS.find((v) => v.id === variant)?.hint}
        </div>
      </section>

      {/* 1. Camera & Offline AI Scan Bar */}
      <section className="live-card">
        <div className="live-card-head">
          <h2>📷 相機實拍辨識（100% 離線 AI）</h2>
          {!isNative && <span className="small muted">支援拍照對照／原生 AI 辨識</span>}
        </div>
        <input
          ref={camInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleWebFileChange}
        />
        <input
          ref={galInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleWebFileChange}
        />
        <div className="scan-buttons">
          <button className="primary" disabled={scanning} onClick={() => triggerCamera('both')}>
            {scanning ? '辨識中…' : '📷 影全枱（手牌＋已出）'}
          </button>
          <button disabled={scanning} onClick={() => triggerCamera('hand')}>
            📷 只影手牌
          </button>
          <button disabled={scanning} onClick={() => triggerCamera('table')}>
            📷 只影枱面已出牌
          </button>
          <button disabled={scanning} onClick={triggerGallery}>
            🖼️ 相簿揀相
          </button>
        </div>
        {scanMsg && <div className="scan-msg">{scanMsg}</div>}
        {preview && (
          <div className="scan-preview-wrap">
            <div className="scan-preview-box">
              <img src={preview} alt="已拍攝麻雀枱" className="scan-preview-img" />
              <svg className="scan-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
                {boxes.map((b, i) => (
                  <g key={i}>
                    <rect
                      x={(b.x - b.w / 2) * 100}
                      y={(b.y - b.h / 2) * 100}
                      width={b.w * 100}
                      height={b.h * 100}
                      fill="none"
                      stroke={b.zone === 'hand' ? '#f6c64f' : '#4dd0e1'}
                      strokeWidth="0.8"
                    />
                  </g>
                ))}
              </svg>
            </div>
            <div className="scan-legend">
              <span>
                <i className="dot hand-dot" /> 黃框：手牌
              </span>
              <span>
                <i className="dot seen-dot" /> 藍框：枱面已出牌
              </span>
              <button
                className="small-btn"
                onClick={() => {
                  setPreview(null)
                  setBoxes([])
                }}
              >
                收起相片
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Winning Hand Faan / Tai Breakdown OR Optimal Discard Hero */}
      {error && <div className="error">{error}</div>}
      {analysis?.mode === 'win' && analysis.win && (() => {
        const w = analysis.win
        const u = w.unit
        const sd = w.self_drawn
        const dw = w.discard_win
        return (
          <section className="rec-hero win-breakdown-card" data-testid="live-win-breakdown">
            <div className="win-bd-head">
              <div className="rec-hero-title">
                🎉 已經食糊！
                {sd.meets_min ? (
                  <span>
                    自摸 <strong>{sd.total} {u}</strong>
                    {sd.limit ? '（爆棚封頂）' : ''} · 食出銃 <strong>{dw.total} {u}</strong>
                    {!dw.meets_min ? `（未夠 ${w.min_faan}${u}起糊）` : dw.limit ? '（爆棚）' : ''}
                  </span>
                ) : (
                  <span style={{ color: '#fde047' }}>
                    已成糊牌型，但得 {sd.total} {u}（未夠 {w.min_faan} {u}起糊）
                  </span>
                )}
              </div>
            </div>

            <div className="win-bd-grid">
              <div className="win-bd-col">
                <div className="win-bd-col-title">
                  ✨ 自摸計法：{sd.total} {u}
                  {sd.limit ? ' 🔥爆棚' : ''}
                </div>
                <div className="win-bd-pills">
                  {sd.patterns.length === 0 ? (
                    <span className="win-bd-pill">雞糊 · 0 {u}</span>
                  ) : (
                    sd.patterns.map((p, idx) => (
                      <span key={idx} className="win-bd-pill">
                        <strong>{p.name}</strong> +{p.faan} {u}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="win-bd-col">
                <div className="win-bd-col-title">
                  🀄 食出銃計法：{dw.total} {u}
                  {dw.limit ? ' 🔥爆棚' : !dw.meets_min ? ` ⚠️唔夠${w.min_faan}${u}` : ''}
                </div>
                <div className="win-bd-pills">
                  {dw.patterns.length === 0 ? (
                    <span className="win-bd-pill">雞糊 · 0 {u}</span>
                  ) : (
                    dw.patterns.map((p, idx) => (
                      <span key={idx} className="win-bd-pill">
                        <strong>{p.name}</strong> +{p.faan} {u}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              註：花牌、門風、圈風可喺下面「規則設定」即時微調，番數會自動重新計算。
            </div>
          </section>
        )
      })()}
      {best && (
        <section className="rec-hero" data-testid="live-recommendation">
          <div className="rec-hero-main">
            <div className="rec-hero-tile">
              <span className="rec-badge">最佳出牌</span>
              <Tile tile={best.tile} size="lg" highlight />
            </div>
            <div className="rec-hero-body">
              <div className="rec-hero-title" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>建議打出：{best.label}</span>
                {liveCoach?.tag && <span className="rec-strategy-tag">{liveCoach.tag}</span>}
              </div>
              <div className="rec-hero-meta">
                {best.shanten === 0 ? (
                  <strong className="ready-tag">叫糊！</strong>
                ) : (
                  <span>基本 {best.shanten} 向聽</span>
                )}
                {(variant === 'hk' || variant === 'two_player') && <span> · 番數向聽 {best.faan_shanten}</span>}
                <span> · 剩餘有效張 {best.faan_ukeire > 0 ? best.faan_ukeire : best.ukeire} 隻</span>
              </div>
              <div className="rec-hero-goal">目標：{liveCoach?.route ?? describeTarget(best.target, variant)}</div>
              {liveCoach && (
                <div
                  data-testid="live-coach-box"
                  style={{
                    background: 'rgba(15, 23, 42, 0.5)',
                    border: '1px solid rgba(250, 204, 21, 0.35)',
                    borderRadius: 8,
                    padding: '6px 9px',
                    marginTop: 6,
                    marginBottom: 4,
                    fontSize: 12.5,
                    lineHeight: 1.45,
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#fef08a' }}>💡 教練口訣：{liveCoach.headline}</div>
                  {liveCoach.comparison && (
                    <div style={{ marginTop: 2, opacity: 0.92 }}>🔍 {liveCoach.comparison}</div>
                  )}
                  {liveCoach.warnings.map((w, idx) => (
                    <div key={idx} style={{ marginTop: 3, color: '#fca5a5', fontWeight: 600 }}>
                      {w}
                    </div>
                  ))}
                </div>
              )}
              {variant === 'paomazai' && analysis?.horse && (
                <div className="rec-hero-meta" style={{ fontWeight: 600 }}>
                  {best.ev !== undefined && (
                    <span>
                      含馬期望值：{best.ev >= 0 ? `+$${best.ev.toFixed(1)}` : `-$${Math.abs(best.ev).toFixed(1)}`}
                    </span>
                  )}
                  {analysis.horse.count > 0 && (
                    <span>
                      {' '}· 🐴 {analysis.horse.count}馬（中馬率 {Math.round(analysis.horse.hit_prob * 100)}% · 自摸均收 $
                      {analysis.horse.expected_self_draw.toFixed(0)}）
                    </span>
                  )}
                </div>
              )}
              <div className="small muted">已自動扣除枱面 {seen.length} 隻已出牌計算剩餘張數</div>
            </div>
          </div>
          {best.useful.length > 0 && (
            <div className="useful-strip">
              <span className="useful-label">{best.shanten === 0 ? '叫糊牌：' : '有效進張：'}</span>
              {best.useful.slice(0, 12).map((u) => (
                <span key={u.tile} className="useful-chip">
                  {u.label} <small>×{u.left}</small>
                </span>
              ))}
            </div>
          )}
          <div className="rec-hero-actions">
            <button className="primary" onClick={() => playRecommendedDiscard(best.tile)}>
              打出 {best.label} 並計入枱面已出牌
            </button>
          </div>
        </section>
      )}

      {analysis?.mode === 'wait' && (
        <section className="rec-hero wait-mode">
          <div className="rec-hero-title">
            {analysis.shanten === 0
              ? `🎯 已經叫糊！剩餘 ${analysis.total_left ?? 0} 隻可糊`
              : `目前 ${analysis.shanten} 向聽${variant === 'hk' ? `（番數向聽 ${analysis.faan_shanten}）` : ''}`}
          </div>
          <div className="rec-hero-goal">目標：{describeTarget(analysis.target, variant)}</div>
          {analysis.useful && analysis.useful.length > 0 && (
            <div className="useful-strip">
              <span className="useful-label">{analysis.shanten === 0 ? '叫糊牌：' : '有效進張：'}</span>
              {analysis.useful.slice(0, 14).map((u) => (
                <span key={u.tile} className="useful-chip">
                  {u.label} <small>×{u.left}</small>
                </span>
              ))}
            </div>
          )}
          <div className="small muted">摸新牌後點下面加多 1 隻牌，即刻話你知應該打邊隻！</div>
        </section>
      )}

      {/* 3. My Hand */}
      <section className="live-card felt-card">
        <div className="live-card-head">
          <h2>
            我的手牌（{hand.length} / {maxHandSize} 隻）
            {!validHandLengths.includes(hand.length) && hand.length > 0 && (
              <span className="small" style={{ opacity: 0.85, marginLeft: 6 }}>
                {variant === 'taiwan' ? '需 17/14/11/8/5/2 隻計出牌' : '需 14/11/8/5 隻計出牌'}
              </span>
            )}
          </h2>
          <button className="small-btn" onClick={() => setHand([])} disabled={hand.length === 0}>
            清空手牌
          </button>
        </div>
        <div className="live-hand">
          {hand.length === 0 ? (
            <div className="empty-hint">按上面「影全枱／影手牌」或者喺下面點牌加入手牌</div>
          ) : (
            hand.map((t, i) => {
              const isRec = !recMarked && best !== null && t === best.tile
              if (isRec) recMarked = true
              return (
                <span key={`${t}-${i}`} className={isRec ? 'rec-tile-wrap' : undefined}>
                  {isRec && <span className="rec-badge">建議</span>}
                  <Tile tile={t} size="lg" highlight={isRec} onClick={() => removeFromHand(i)} />
                </span>
              )
            })
          )}
        </div>
        {hand.length > 0 && <div className="small" style={{ opacity: 0.75, marginTop: 4 }}>點選任何一隻手牌可移除</div>}
      </section>

      {/* 4. Seen / Discarded Tiles on Table */}
      <section className="live-card">
        <div className="live-card-head">
          <h2>枱面已出嘅牌（已計 {seen.length} 隻）</h2>
          <button className="small-btn" onClick={() => setSeen([])} disabled={seen.length === 0}>
            清空已出牌
          </button>
        </div>
        {seenGrouped.length === 0 ? (
          <div className="small muted">未加入枱面已出牌（可影枱面或切換下面「加入枱面已出牌」快速點選）</div>
        ) : (
          <div className="seen-grid">
            {seenGrouped.map(([t, count]) => (
              <button key={t} className="seen-chip" onClick={() => removeOneFromSeen(t)} title="點一下減 1 隻">
                <Tile tile={t} size="sm" />
                <span className="seen-count">×{count}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 5. Quick Visual Tile Picker */}
      <section className="live-card">
        <div className="picker-bar">
          <button
            className={pickerTarget === 'hand' ? 'on' : ''}
            onClick={() => setPickerTarget('hand')}
          >
            + 加入我的手牌
          </button>
          <button
            className={pickerTarget === 'seen' ? 'on' : ''}
            onClick={() => setPickerTarget('seen')}
          >
            + 加入枱面已出牌
          </button>
        </div>
        <div className="picker-suits">
          {SUIT_GROUPS.filter((g) => variant !== 'two_player' || g.label === '萬' || g.label === '番子').map((g) => (
            <div key={g.label} className="picker-row">
              <span className="picker-suit-label">{g.label}</span>
              <div className="picker-tiles">
                {g.tiles.map((t) => {
                  const left = 4 - usedCounts[t]
                  const disabled = left <= 0 || (pickerTarget === 'hand' && hand.length >= maxHandSize)
                  return (
                    <button
                      key={t}
                      className="picker-tile-btn"
                      disabled={disabled}
                      onClick={() => addTile(t)}
                      aria-label={tileName(t)}
                    >
                      <Tile tile={t} size="sm" dim={disabled} />
                      <span className="picker-left">{left}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Quick Rule Settings + Runner-up Alternatives */}
      <section className="live-card">
        {variant === 'paomazai' ? (
          <div className="live-rules">
            <label>
              買馬
              <select value={horseMode} onChange={(e) => setHorseMode(e.target.value as HorseMode)}>
                <option value="per_kong">自摸 1 馬（每槓 +1）</option>
                <option value="fixed_2">固定 2 隻馬</option>
                <option value="fixed_4">固定 4 隻馬</option>
                <option value="none">無馬</option>
              </select>
            </label>
            {horseMode !== 'none' && (
              <label>
                馬位
                <select value={seatWind} onChange={(e) => setSeatWind(Number(e.target.value))}>
                  <option value={0}>東（1/5/9＋東）</option>
                  <option value={1}>南（2/6＋南中發白）</option>
                  <option value={2}>西（3/7＋西中發白）</option>
                  <option value={3}>北（4/8＋北中發白）</option>
                </select>
              </label>
            )}
            <span className="small muted">二十蚊四十蚊・無花・唔俾上・每中 1 馬每家 +$40</span>
          </div>
        ) : (
          <div className="live-rules">
            {(variant === 'hk' || variant === 'two_player') && (
              <label>
                起糊
                <select value={minFaan} onChange={(e) => setMinFaan(Number(e.target.value))}>
                  <option value={0}>0 番（不限）</option>
                  <option value={3}>3 番（標準）</option>
                  <option value={5}>5 番</option>
                </select>
              </label>
            )}
            <label>
              圈風
              <select value={prevailingWind} onChange={(e) => setPrevailingWind(Number(e.target.value))}>
                {WINDS.map((w, i) => (
                  <option key={w} value={i}>
                    {w}圈
                  </option>
                ))}
              </select>
            </label>
            <label>
              門風
              <select value={seatWind} onChange={(e) => setSeatWind(Number(e.target.value))}>
                {WINDS.slice(0, variant === 'two_player' ? 2 : 4).map((w, i) => (
                  <option key={w} value={i}>
                    {w}家
                  </option>
                ))}
              </select>
            </label>
            {variant !== 'two_player' && variant !== 'riichi' && (
              <label>
                花牌
                <select value={flowers} onChange={(e) => setFlowers(Number(e.target.value))}>
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} 隻
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        {analysis?.mode === 'discard' && analysis.discards.length > 1 && (
          <details style={{ marginTop: 10 }}>
            <summary className="small muted">其他候選出牌比較（前 {Math.min(6, analysis.discards.length)} 個）</summary>
            <table className="discards" style={{ marginTop: 6 }}>
              <thead>
                <tr>
                  <th>打出</th>
                  <th>番數向聽</th>
                  <th>有效張</th>
                  <th>基本向聽</th>
                  <th>進張</th>
                </tr>
              </thead>
              <tbody>
                {analysis.discards.slice(0, 6).map((r, i) => (
                  <tr key={r.tile} className={i === 0 ? 'best' : ''}>
                    <td>
                      {i === 0 ? '★ ' : ''}
                      {r.label}
                    </td>
                    <td>{r.faan_shanten}</td>
                    <td>{r.faan_ukeire}</td>
                    <td>{r.shanten}</td>
                    <td>{r.ukeire}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </section>
    </div>
  )
}
