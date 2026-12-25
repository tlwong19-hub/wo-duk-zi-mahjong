import { useEffect, useRef, useState } from 'react'
import type { SqueezeFxSkin } from '../shop'
import { tileName } from '../tiles'
import { SqueezeFxCanvas } from './SqueezeFxCanvas'
import { Tile } from './Tile'

interface Props {
  tile: number
  isLan: boolean
  muted: boolean
  skin?: SqueezeFxSkin
  previewMode?: boolean
  onClosePreview?: () => void
  onRevealWin: () => void
}

function playSqueezeSnap(muted: boolean) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 25, 80])
    }
  } catch {
    // ignore
  }
  if (muted || typeof window === 'undefined') return
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime
    // Crisp tile snap "啪!" + golden shimmer
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(340, now)
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.12)
    gain.gain.setValueAtTime(0.55, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.16)

    ;[880, 1318.5].forEach((f, idx) => {
      const ch = ctx.createOscillator()
      const cg = ctx.createGain()
      ch.type = 'sine'
      ch.frequency.setValueAtTime(f, now + 0.04 + idx * 0.05)
      cg.gain.setValueAtTime(0.22, now + 0.04 + idx * 0.05)
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.35)
      ch.connect(cg).connect(ctx.destination)
      ch.start(now + 0.04 + idx * 0.05)
      ch.stop(now + 0.38)
    })
    setTimeout(() => ctx.close().catch(() => {}), 500)
  } catch {
    // ignore
  }
}

/**
 * Interactive "甩牌 / 搓牌" modal triggered when the player draws a winning self-draw tile!
 * Drag upward or sideways to slowly peel back the tile cover with haptic feedback,
 * or tap "一鍵即開". Automatically declares 自摸 upon reveal!
 */
export function SqueezeDrawModal({
  tile,
  isLan,
  muted,
  skin = 'default',
  previewMode = false,
  onClosePreview,
  onRevealWin,
}: Props) {
  const [progress, setProgress] = useState(0) // 0..1
  const [revealed, setRevealed] = useState(false)
  const [lanSec, setLanSec] = useState<number | null>(isLan ? 4 : null)
  const draggingRef = useRef(false)
  const startRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const lastHapticStep = useRef(0)
  const doneCalled = useRef(false)

  const triggerReveal = () => {
    if (doneCalled.current) return
    doneCalled.current = true
    setProgress(1)
    setRevealed(true)
    playSqueezeSnap(muted)
    window.setTimeout(() => {
      onRevealWin()
    }, 520)
  }

  // LAN 4-second auto-reveal failsafe so player never times out into AFK custody
  useEffect(() => {
    if (!isLan || revealed) return
    let rem = 4
    setLanSec(4)
    const iv = window.setInterval(() => {
      rem -= 1
      if (rem <= 0) {
        window.clearInterval(iv)
        setLanSec(0)
        triggerReveal()
      } else {
        setLanSec(rem)
      }
    }, 1000)
    return () => window.clearInterval(iv)
  }, [isLan, revealed])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (revealed) return
    draggingRef.current = true
    startRef.current = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || revealed) return
    const dx = Math.abs(e.clientX - startRef.current.x)
    const dy = Math.max(0, startRef.current.y - e.clientY) // upward drag
    const dist = Math.max(dy, dx)
    const next = Math.min(1, dist / 140)
    setProgress(next)

    const step = Math.floor(next * 5)
    if (step > lastHapticStep.current) {
      lastHapticStep.current = step
      try {
        navigator.vibrate?.(14)
      } catch {
        // ignore
      }
    }
    if (next >= 0.58) {
      draggingRef.current = false
      triggerReveal()
    }
  }

  const onPointerUp = () => {
    if (!draggingRef.current || revealed) return
    draggingRef.current = false
    if (progress < 0.58) {
      setProgress(0)
      lastHapticStep.current = 0
    }
  }

  const coverMark =
    skin === 'flame'
      ? '🔥'
      : skin === 'blackhole'
        ? '🌌'
        : skin === 'dragon'
          ? '🐉'
          : skin === 'sword_qi'
            ? '⚔️'
            : '🀄'

  return (
    <div
      className={`squeeze-backdrop sq-skin-${skin} ${previewMode ? 'squeeze-preview-mode' : ''}`}
      data-testid="squeeze-modal"
      role="dialog"
      aria-label="神秘甩牌"
      onClick={previewMode && onClosePreview ? onClosePreview : undefined}
    >
      <SqueezeFxCanvas skin={skin} progress={progress} revealed={revealed} />
      <div className="squeeze-stage" onClick={(e) => e.stopPropagation()}>
        <div className="squeeze-title">
          {revealed
            ? previewMode
              ? `✨ 預覽完成：自摸 ${tileName(tile)}！`
              : `⚡ 自摸 ${tileName(tile)}！`
            : previewMode
              ? '✨ 甩牌特效預覽：手指向上／側邊撥開體驗！'
              : '✨ 摸到關鍵牌！手指向上／側邊撥開甩牌'}
        </div>
        {isLan && !revealed && lanSec !== null && (
          <div className="squeeze-lan-timer">⏱️ LAN 模式：{lanSec} 秒後自動揭開自摸</div>
        )}

        <div
          className={`squeeze-card-zone ${revealed ? 'revealed' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="squeeze-aura" />
          {/* Revealed real tile underneath */}
          <div className="squeeze-real-tile">
            <Tile tile={tile} size="lg" highlight />
          </div>
          {/* Sliding tile-back cover */}
          <div
            className="squeeze-cover"
            style={{
              transform: revealed
                ? 'translateY(-135%) rotate(-8deg)'
                : `translateY(${-Math.round(progress * 115)}%) rotate(${-progress * 6}deg)`,
              opacity: revealed ? 0 : Math.max(0.15, 1 - progress * 0.65),
            }}
          >
            <div className="squeeze-cover-inner">
              <span className="squeeze-cover-mark">{coverMark}</span>
              <span className="squeeze-cover-hint">▲ 向上撥開 ▲</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          {!revealed && (
            <button
              type="button"
              className="squeeze-instant-btn"
              onClick={triggerReveal}
              data-testid="squeeze-instant-btn"
            >
              {previewMode ? '⚡ 一鍵試開' : '⚡ 一鍵即開（立即自摸！）'}
            </button>
          )}
          {previewMode && onClosePreview && (
            <button type="button" className="small" onClick={onClosePreview}>
              ✕ 關閉預覽
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
