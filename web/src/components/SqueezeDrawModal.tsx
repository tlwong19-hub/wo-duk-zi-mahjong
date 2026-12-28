import { useCallback, useEffect, useRef, useState } from 'react'
import type { SqueezeFxSkin } from '../shop'
import { soundEngine } from '../soundEngine'
import { tileName } from '../tiles'
import { SqueezeFxCanvas } from './SqueezeFxCanvas'
import { Tile } from './Tile'

interface Props {
  tile: number
  isLan: boolean
  muted: boolean
  skin?: SqueezeFxSkin
  previewMode?: boolean
  isWin?: boolean
  onClosePreview?: () => void
  onRevealWin: () => void
}

function triggerSqueezeSnapFx(muted: boolean) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 20, 85])
    }
  } catch {
    // ignore
  }
  if (!muted) {
    soundEngine.playSqueezeSnap()
  }
}

/**
 * Suspenseful ease curve: slow creeping peek at first, building momentum toward reveal.
 */
function easeSuspensePeel(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.55 ? 0.55 * Math.pow(c / 0.55, 1.45) : 0.55 + 0.45 * Math.pow((c - 0.55) / 0.45, 0.85)
}

/**
 * Automatic, cinematic "甩牌 / 搓牌" modal triggered when drawing while Tenpai (叫糊摸牌).
 * Slowly peels back the tile cover automatically with audio/haptics synced to progress,
 * then smoothly fades and glides focus straight down to the player's hand — zero clicks required.
 * Tapping anywhere during the peel lets players skip straight to the reveal if desired.
 */
export function SqueezeDrawModal({
  tile,
  isLan,
  muted,
  skin = 'default',
  previewMode = false,
  isWin = true,
  onClosePreview,
  onRevealWin,
}: Props) {
  const [progress, setProgress] = useState(0) // 0..1
  const [revealed, setRevealed] = useState(false)
  const [closing, setClosing] = useState(false)
  const rafRef = useRef<number | null>(null)
  const timersRef = useRef<number[]>([])
  const lastHapticStep = useRef(0)
  const lastSlideSoundMs = useRef(0)
  const doneCalled = useRef(false)

  const clearScheduled = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
  }, [])

  const triggerReveal = useCallback(() => {
    if (doneCalled.current) return
    doneCalled.current = true
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setProgress(1)
    setRevealed(true)
    triggerSqueezeSnapFx(muted)

    if (previewMode) return

    const holdMs = isWin ? 540 : 460
    const tClose = window.setTimeout(() => {
      setClosing(true)
      const tDone = window.setTimeout(() => {
        onRevealWin()
      }, 300)
      timersRef.current.push(tDone)
    }, holdMs)
    timersRef.current.push(tClose)
  }, [isWin, muted, onRevealWin, previewMode])

  // Auto slow-peel sequence on mount
  useEffect(() => {
    const suspenseMs = 120
    const peelDurationMs = isLan ? 780 : 1050
    const startTs = performance.now()

    const tick = (now: number) => {
      if (doneCalled.current) return
      const elapsed = now - startTs
      if (elapsed < suspenseMs) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      const rawT = Math.min(1, (elapsed - suspenseMs) / peelDurationMs)
      const next = Math.min(0.62, easeSuspensePeel(rawT) * 0.62)
      setProgress(next)

      if (!muted && next > 0.04 && now - lastSlideSoundMs.current >= 95) {
        lastSlideSoundMs.current = now
        soundEngine.playSqueezeSlide(Math.min(1, next / 0.62))
      }

      const step = Math.floor(next * 7)
      if (step > lastHapticStep.current) {
        lastHapticStep.current = step
        try {
          const pulseMs = Math.min(24, 8 + step * 2)
          navigator.vibrate?.(pulseMs)
        } catch {
          // ignore
        }
      }

      if (rawT >= 1) {
        triggerReveal()
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      clearScheduled()
    }
  }, [clearScheduled, isLan, muted, triggerReveal])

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

  const skinBadge =
    skin === 'flame'
      ? '🔥 業火焚天'
      : skin === 'blackhole'
        ? '🌌 黑洞吞噬'
        : skin === 'dragon'
          ? '🐉 真龍降世'
          : skin === 'sword_qi'
            ? '⚔️ 劍氣縱橫'
            : null

  const handleStageTap = () => {
    if (!revealed) {
      triggerReveal()
    } else if (previewMode && onClosePreview) {
      onClosePreview()
    }
  }

  return (
    <div
      className={`squeeze-backdrop sq-skin-${skin} ${previewMode ? 'squeeze-preview-mode' : ''} ${closing ? 'closing' : ''}`}
      data-testid="squeeze-modal"
      role="dialog"
      aria-label="神秘甩牌"
      onClick={handleStageTap}
    >
      <SqueezeFxCanvas skin={skin} progress={progress} revealed={revealed} />
      <div className="squeeze-stage" onClick={(e) => { e.stopPropagation(); handleStageTap() }}>
        {skinBadge && <div className="squeeze-skin-pill">{skinBadge}</div>}
        <div className="squeeze-title">
          {revealed
            ? previewMode
              ? `✨ 預覽完成：自摸 ${tileName(tile)}！`
              : isWin
                ? `⚡ 自摸 ${tileName(tile)}！`
                : `🎴 摸到 ${tileName(tile)}`
            : previewMode
              ? '✨ 甩牌特效預覽'
              : '✨ 叫糊摸牌…'}
        </div>

        <div className={`squeeze-card-zone ${revealed ? 'revealed' : ''}`}>
          <div className="squeeze-aura" />
          {/* Revealed real tile underneath (never spoil win before reveal!) */}
          <div className="squeeze-real-tile">
            <Tile tile={tile} size="lg" highlight={revealed && isWin} />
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
              <span className="squeeze-cover-hint">✨ 叫糊中</span>
            </div>
          </div>
        </div>

        {!revealed && !previewMode && (
          <div className="small" style={{ color: 'rgba(226, 232, 240, 0.72)', fontSize: 12 }}>
            自動慢慢揭牌中 · 輕觸可即開
          </div>
        )}

        {previewMode && onClosePreview && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              className="small"
              onClick={(e) => {
                e.stopPropagation()
                onClosePreview()
              }}
            >
              ✕ 關閉預覽
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
