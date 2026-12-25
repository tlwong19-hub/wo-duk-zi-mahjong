import { useEffect, useState } from 'react'
import type { HorseResult } from '../api'
import { tileName } from '../tiles'
import { Tile } from './Tile'

/** Offline Web Audio synthesizer for single-pull horse gacha SFX. */
function playGachaSound(phase: 'charge' | 'hit' | 'miss' | 'summary', muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime

    if (phase === 'charge') {
      // Rising tension shimmer
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(320, now)
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.45)
      gain.gain.setValueAtTime(0.06, now)
      gain.gain.linearRampToValueAtTime(0.22, now + 0.42)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.5)
    } else if (phase === 'hit') {
      // SSR golden fanfare arpeggio + sparkle chime
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((freq, i) => {
        const t = now + i * 0.065
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = i === notes.length - 1 ? 'triangle' : 'sine'
        osc.frequency.setValueAtTime(freq, t)
        gain.gain.setValueAtTime(0.28, t)
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
        osc.connect(gain).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.48)
      })
    } else if (phase === 'miss') {
      // Soft muted tile flip thud
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(190, now)
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.16)
      gain.gain.setValueAtTime(0.22, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.2)
    } else if (phase === 'summary') {
      // Celebratory chord
      ;[523.25, 659.25, 783.99].forEach((freq) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now)
        gain.gain.setValueAtTime(0.18, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6)
        osc.connect(gain).connect(ctx.destination)
        osc.start(now)
        osc.stop(now + 0.62)
      })
    }

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 800)
  } catch {
    // ignore audio restrictions
  }
}

interface Props {
  horses: HorseResult
  muted: boolean
  autoNextDelay?: number
  onDone: () => void
}

/**
 * Single-pull gacha ("單隻神抽") reveal animation for Paomazai Prize Horses (獎馬).
 * Each horse charges up face-down, then flips open dramatically with SSR gold burst on hit.
 */
export function HorseGacha({ horses, muted, autoNextDelay = 0, onDone }: Props) {
  const total = horses.tiles.length
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'charge' | 'reveal' | 'summary'>('charge')

  const current = horses.tiles[index]

  // Automatic progression through charge -> reveal -> next horse -> summary (-> onDone if autoNextDelay > 0)
  useEffect(() => {
    if (total === 0) {
      onDone()
      return
    }
    if (phase === 'charge') {
      playGachaSound('charge', muted)
      const t = setTimeout(() => setPhase('reveal'), 560)
      return () => clearTimeout(t)
    }
    if (phase === 'reveal') {
      playGachaSound(current?.hit ? 'hit' : 'miss', muted)
      const waitMs = current?.hit ? 1250 : 850
      const t = setTimeout(() => {
        if (index + 1 < total) {
          setIndex((i) => i + 1)
          setPhase('charge')
        } else {
          setPhase('summary')
          if (horses.hits > 0) playGachaSound('summary', muted)
        }
      }, waitMs)
      return () => clearTimeout(t)
    }
    if (phase === 'summary' && autoNextDelay > 0) {
      const t = setTimeout(() => onDone(), 2000)
      return () => clearTimeout(t)
    }
  }, [phase, index, total, current, muted, horses.hits, autoNextDelay, onDone])

  // Tap to speed up current step
  const handleTap = () => {
    if (phase === 'charge') {
      setPhase('reveal')
    } else if (phase === 'reveal') {
      if (index + 1 < total) {
        setIndex((i) => i + 1)
        setPhase('charge')
      } else {
        setPhase('summary')
        if (horses.hits > 0) playGachaSound('summary', muted)
      }
    } else {
      onDone()
    }
  }

  const revealedCount = phase === 'summary' ? total : phase === 'reveal' ? index + 1 : index
  const isHit = phase === 'reveal' && current?.hit

  return (
    <div
      className={`gacha-backdrop ${isHit ? 'gacha-hit-bg' : ''}`}
      data-testid="horse-gacha"
      role="dialog"
      aria-label="自摸獎馬開獎"
      onClick={handleTap}
    >
      <div className="gacha-stage" onClick={(e) => e.stopPropagation()}>
        {/* Top bar: title + skip */}
        <div className="gacha-head">
          <div className="gacha-title">
            🐴 自摸獎馬 · 神抽開獎
            {phase !== 'summary' && (
              <span className="gacha-counter">
                第 {index + 1} / {total} 隻
              </span>
            )}
          </div>
          <button className="gacha-skip" onClick={onDone}>
            跳過 ✕
          </button>
        </div>

        {/* Center summon showcase */}
        <div className="gacha-center" onClick={handleTap}>
          {phase === 'charge' && (
            <div className="gacha-pull charge" key={`charge-${index}`}>
              <div className="gacha-aura" />
              <div className="gacha-card-back">
                <span className="gacha-card-icon">🐴</span>
                <span className="gacha-card-q">?</span>
              </div>
              <div className="gacha-hint">蓄力神抽中…（點擊即開）</div>
            </div>
          )}

          {phase === 'reveal' && current && (
            <div className={`gacha-pull ${current.hit ? 'reveal-hit' : 'reveal-miss'}`} key={`rev-${index}`}>
              {current.hit && (
                <>
                  <div className="gacha-flash" />
                  <div className="gacha-rays" />
                  <div className="gacha-stars">
                    <span className="gstar gs1" />
                    <span className="gstar gs2" />
                    <span className="gstar gs3" />
                    <span className="gstar gs4" />
                    <span className="gstar gs5" />
                    <span className="gstar gs6" />
                    <span className="gstar gs7" />
                    <span className="gstar gs8" />
                  </div>
                </>
              )}
              <div className={`gacha-tile-hero ${current.hit ? 'hero-hit' : 'hero-miss'}`}>
                {current.tile !== null ? (
                  <Tile tile={current.tile} size="xl" highlight={current.hit} dim={!current.hit} />
                ) : (
                  <span className="gacha-fallback">{current.label}</span>
                )}
              </div>
              <div className={`gacha-verdict ${current.hit ? 'verdict-hit' : 'verdict-miss'}`}>
                {current.hit ? '🌟 中馬！每家 +$10' : '未中馬'}
              </div>
              <div className="gacha-tile-name">
                {current.tile !== null ? tileName(current.tile) : current.label}
              </div>
            </div>
          )}

          {phase === 'summary' && (
            <div className="gacha-summary" key="summary">
              {horses.hits > 0 && <div className="gacha-rays" />}
              <div className={`gacha-summary-title ${horses.hits > 0 ? 'hit' : ''}`}>
                {horses.hits > 0 ? `🎉 共中 ${horses.hits} / ${total} 隻馬！` : `今次未中馬（0 / ${total}）`}
              </div>
              {horses.bonus_total > 0 && (
                <div className="gacha-summary-cash">
                  馬錢 +${horses.bonus_total}（每家多俾 ${horses.hits * 10}）
                </div>
              )}
              <button className="primary gacha-done-btn" onClick={onDone}>
                查看本局結算
              </button>
            </div>
          )}
        </div>

        {/* Bottom tray of all horse slots */}
        <div className="gacha-tray">
          {horses.tiles.map((h, i) => {
            const opened = i < revealedCount
            return (
              <div key={i} className={`gacha-slot ${opened ? (h.hit ? 'slot-hit' : 'slot-miss') : 'slot-closed'}`}>
                {opened ? (
                  <>
                    {h.hit && <span className="gacha-mini-badge">中</span>}
                    {h.tile !== null ? (
                      <Tile tile={h.tile} size="sm" highlight={h.hit} dim={!h.hit} />
                    ) : (
                      <span className="small">{h.label}</span>
                    )}
                  </>
                ) : (
                  <Tile size="sm" faceDown />
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
