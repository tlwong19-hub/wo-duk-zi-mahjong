import { useCallback, useEffect, useRef, useState } from 'react'
import type { SqueezeFxSkin } from '../shop'
import type { VfxQuality } from '../skins/registry'
import { soundEngine } from '../soundEngine'
import { tileName } from '../tiles'
import { GodotSqueezeCanvas } from './GodotSqueezeCanvas'
import { Tile } from './Tile'

interface Props {
  tile: number
  isLan: boolean
  muted: boolean
  skin?: SqueezeFxSkin
  quality?: VfxQuality
  reducedMotion?: boolean
  previewMode?: boolean
  isWin?: boolean
  onClosePreview?: () => void
  onRevealWin: () => void
}

const SUSPENSE_LEAD_MS = 90
const PEEL_DURATION_MS = 1460 // unified ~1.55s across Solo / LAN / Online
const HEARTBEAT_SCHEDULE: readonly { atMs: number; intensity: number }[] = [
  { atMs: 90, intensity: 0.35 },
  { atMs: 590, intensity: 0.58 },
  { atMs: 1000, intensity: 0.82 },
  { atMs: 1320, intensity: 1.0 },
]

/**
 * Suspenseful ease curve: slow creeping peek at first, building momentum toward reveal.
 */
function easeSuspensePeel(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.55 ? 0.55 * Math.pow(c / 0.55, 1.45) : 0.55 + 0.45 * Math.pow((c - 0.55) / 0.45, 0.85)
}

/**
 * Automatic, cinematic "甩牌 / 搓牌" modal powered by Godot 4.8 3D dual-phase auras.
 * Plays a unified ~1.55s 4-beat accelerating heartbeat ("lub-dub") with mystic veil slow-push peek
 * (100% zero spoiler before reveal). On reveal, self-draw triggers the Godot 3D burst + snap SFX,
 * while a miss softens into drifting mist + gentle exhale and glides quietly back to hand.
 */
export function SqueezeDrawModal({
  tile,
  muted,
  skin = 'default',
  quality = 'high',
  reducedMotion = false,
  previewMode = false,
  isWin = true,
  onClosePreview,
  onRevealWin,
}: Props) {
  const [progress, setProgress] = useState(0) // 0..1
  const [revealed, setRevealed] = useState(false)
  const [closing, setClosing] = useState(false)
  const [replayNonce, setReplayNonce] = useState(0)

  const progressRef = useRef(0)
  const beatPulseRef = useRef(0)
  const cardZoneRef = useRef<HTMLDivElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const timersRef = useRef<number[]>([])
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
    clearScheduled()

    progressRef.current = 1
    beatPulseRef.current = 0
    if (cardZoneRef.current) {
      cardZoneRef.current.style.setProperty('--sq-beat', '0')
    }
    setProgress(1)
    setRevealed(true)

    const effectiveWin = previewMode ? true : isWin
    if (effectiveWin) {
      try {
        navigator.vibrate?.([40, 20, 85])
      } catch {
        // ignore
      }
      if (!muted) soundEngine.playSqueezeSnap()
    } else {
      try {
        navigator.vibrate?.(14)
      } catch {
        // ignore
      }
      if (!muted) soundEngine.playSqueezeMissExhale()
    }

    if (previewMode) return

    const holdMs = effectiveWin ? 580 : 400
    const tClose = window.setTimeout(() => {
      setClosing(true)
      const tDone = window.setTimeout(() => {
        onRevealWin()
      }, 280)
      timersRef.current.push(tDone)
    }, holdMs)
    timersRef.current.push(tClose)
  }, [clearScheduled, isWin, muted, onRevealWin, previewMode])

  // Auto slow-push peek + 4 accelerating dual-beat heartbeats
  useEffect(() => {
    doneCalled.current = false
    progressRef.current = 0
    beatPulseRef.current = 0
    lastSlideSoundMs.current = 0

    // Schedule the 4 accelerating heartbeats
    for (const beat of HEARTBEAT_SCHEDULE) {
      const tid = window.setTimeout(() => {
        if (doneCalled.current) return
        beatPulseRef.current = 0.55 + beat.intensity * 0.45
        if (!muted) {
          soundEngine.playSqueezeHeartbeat(beat.intensity)
        }
        try {
          const lub = Math.round(12 + beat.intensity * 18)
          const gap = Math.round(68 - beat.intensity * 26)
          const dub = Math.round(10 + beat.intensity * 14)
          navigator.vibrate?.([lub, gap, dub])
        } catch {
          // ignore
        }
      }, beat.atMs)
      timersRef.current.push(tid)
    }

    const startTs = performance.now()
    let prevNow = startTs

    const tick = (now: number) => {
      if (doneCalled.current) return
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000))
      prevNow = now

      // Smooth exponential heartbeat pulse decay driving both Canvas & CSS
      if (beatPulseRef.current > 0.001) {
        beatPulseRef.current *= Math.pow(0.015, dt)
        if (beatPulseRef.current < 0.002) beatPulseRef.current = 0
      }
      if (cardZoneRef.current) {
        cardZoneRef.current.style.setProperty('--sq-beat', reducedMotion ? '0' : beatPulseRef.current.toFixed(3))
      }

      const elapsed = now - startTs
      if (elapsed < SUSPENSE_LEAD_MS) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      const rawT = Math.min(1, (elapsed - SUSPENSE_LEAD_MS) / PEEL_DURATION_MS)
      const next = easeSuspensePeel(rawT)
      progressRef.current = next
      setProgress(next)

      if (!muted && next > 0.06 && now - lastSlideSoundMs.current >= 180) {
        lastSlideSoundMs.current = now
        soundEngine.playSqueezeSlide(next * 0.72)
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
  }, [clearScheduled, muted, replayNonce, reducedMotion, triggerReveal])

  const handleReplay = () => {
    clearScheduled()
    doneCalled.current = false
    progressRef.current = 0
    beatPulseRef.current = 0
    setProgress(0)
    setRevealed(false)
    setClosing(false)
    setReplayNonce((n) => n + 1)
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

  const skinBadge =
    skin === 'flame'
      ? '🔥 業火焚天'
      : skin === 'blackhole'
        ? '🌌 黑洞吞噬'
        : skin === 'dragon'
          ? '🐉 金龍纏繞'
          : skin === 'sword_qi'
            ? '⚔️ 劍氣縱橫'
            : '✨ 經典暗金'

  const handleStageTap = () => {
    if (!revealed) {
      triggerReveal()
    } else if (previewMode && onClosePreview) {
      onClosePreview()
    }
  }

  const effectiveWin = previewMode ? true : isWin
  const blurPx = revealed ? 0 : (1 - progress * 0.72) * 3.4
  const bright = revealed ? 1 : 0.66 + progress * 0.24
  const veilOpacity = revealed ? 0 : Math.max(0.18, 0.88 - progress * 0.64)

  return (
    <div
      className={`squeeze-backdrop sq-skin-${skin} ${previewMode ? 'squeeze-preview-mode' : ''} ${closing ? 'closing' : ''}`}
      data-testid="squeeze-modal"
      role="dialog"
      aria-label="神秘甩牌"
      onClick={handleStageTap}
    >
      <GodotSqueezeCanvas
        key={`${skin}-${replayNonce}`}
        skin={skin}
        progressRef={progressRef}
        beatPulseRef={beatPulseRef}
        cardZoneRef={cardZoneRef}
        revealed={revealed}
        isWin={effectiveWin}
        quality={quality}
        reducedMotion={reducedMotion}
      />
      <div className="squeeze-stage" onClick={(e) => { e.stopPropagation(); handleStageTap() }}>
        <div className="squeeze-skin-pill">{skinBadge}</div>
        <div className="squeeze-title">
          {revealed
            ? previewMode
              ? `✨ 預覽完成：自摸 ${tileName(tile)}！`
              : isWin
                ? `⚡ 自摸 ${tileName(tile)}！`
                : `🎴 摸到 ${tileName(tile)}`
            : previewMode
              ? '💓 甩牌光環預覽'
              : '💓 叫糊摸牌…'}
        </div>

        <div
          ref={cardZoneRef}
          className={`squeeze-card-zone ${revealed ? (effectiveWin ? 'revealed is-win' : 'revealed is-miss') : ''}`}
        >
          {/* Revealed real tile underneath (zero spoiler: identical veil/filter until reveal!) */}
          <div
            className="squeeze-real-tile"
            style={{
              filter: revealed
                ? undefined
                : `blur(${blurPx.toFixed(2)}px) brightness(${bright.toFixed(2)})`,
            }}
          >
            <Tile tile={tile} size="lg" highlight={revealed && effectiveWin} />
          </div>
          {/* Mystic shimmering fog veil fading as heartbeat builds */}
          {!revealed && (
            <div className="squeeze-mystic-veil" style={{ opacity: veilOpacity }} />
          )}
          {/* Slow-push sliding tile-back cover (peeks bottom contour to 58%, snaps open on reveal) */}
          <div
            className="squeeze-cover"
            style={{
              transform: revealed
                ? 'translateY(-135%) rotate(-8deg)'
                : `translateY(${-Math.round(progress * 58)}%) rotate(${(-progress * 3.5).toFixed(2)}deg)`,
              opacity: revealed ? 0 : Math.max(0.28, 1 - progress * 0.42),
            }}
          >
            <div className="squeeze-cover-inner">
              <span className="squeeze-cover-mark">{coverMark}</span>
              <span className="squeeze-cover-hint">✨ 叫糊中</span>
            </div>
          </div>
        </div>

        {!revealed && !previewMode && (
          <div className="small" style={{ color: 'rgba(226, 232, 240, 0.78)', fontSize: 12 }}>
            心跳蓄力揭牌中 · 輕觸可即開
          </div>
        )}

        {previewMode && onClosePreview && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              className="small"
              onClick={(e) => {
                e.stopPropagation()
                handleReplay()
              }}
            >
              🔄 重播
            </button>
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
