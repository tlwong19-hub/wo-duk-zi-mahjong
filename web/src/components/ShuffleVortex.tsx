import { useEffect } from 'react'

/** Offline Web Audio synthesizer for thunderstorm vortex + rapid Mahjong tile clacking shuffle. */
function playShuffleVortexSound(muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime

    // 1. Swirling typhoon wind whoosh (bandpass filtered noise sweeping up then down)
    const dur = 1.25
    const bufSize = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < bufSize; i++) {
      const t = i / ctx.sampleRate
      const env = Math.sin((Math.PI * t) / dur) * 0.85
      data[i] = (Math.random() * 2 - 1) * env
    }
    const wind = ctx.createBufferSource()
    wind.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(240, now)
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.55)
    bp.frequency.exponentialRampToValueAtTime(320, now + dur)
    bp.Q.value = 1.8
    const wg = ctx.createGain()
    wg.gain.setValueAtTime(0.32, now)
    wg.gain.exponentialRampToValueAtTime(0.001, now + dur)
    wind.connect(bp).connect(wg).connect(ctx.destination)
    wind.start(now)

    // 2. Rapid Mahjong tile clacking ("啪啪啪啪" swirling shuffle)
    for (let k = 0; k < 10; k++) {
      const t = now + 0.08 + k * 0.095
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      const baseFreq = 520 + (k % 3) * 140
      osc.frequency.setValueAtTime(baseFreq, t)
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.045)
      g.gain.setValueAtTime(0.22, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055)
      osc.connect(g).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.06)
    }

    // 3. Electric surge finish chime
    const zap = ctx.createOscillator()
    const zg = ctx.createGain()
    zap.type = 'sawtooth'
    zap.frequency.setValueAtTime(220, now + 0.92)
    zap.frequency.exponentialRampToValueAtTime(660, now + 1.12)
    zg.gain.setValueAtTime(0.14, now + 0.92)
    zg.gain.exponentialRampToValueAtTime(0.001, now + 1.2)
    zap.connect(zg).connect(ctx.destination)
    zap.start(now + 0.92)
    zap.stop(now + 1.22)

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1500)
  } catch {
    // ignore audio restrictions
  }
}

interface Props {
  seq: number
  muted: boolean
  onDone: () => void
}

const ORBIT_TILES = Array.from({ length: 16 }, (_, i) => i)

/**
 * Dramatic start-of-hand overlay: Electric Lightning Vortex (雷電旋渦)
 * + Mahjong Typhoon Swirling Shuffle (麻雀颱風迴旋洗牌)!
 */
export function ShuffleVortex({ seq, muted, onDone }: Props) {
  useEffect(() => {
    playShuffleVortexSound(muted)
    const t = setTimeout(onDone, 1380)
    return () => clearTimeout(t)
  }, [seq, muted, onDone])

  return (
    <div
      key={seq}
      className="vortex-overlay"
      data-testid="shuffle-vortex"
      aria-hidden="true"
      onClick={onDone}
    >
      {/* Swirling electric storm backdrop */}
      <div className="vortex-bg" />
      <div className="vortex-ring outer" />
      <div className="vortex-ring mid" />
      <div className="vortex-ring inner" />

      {/* Rotating jagged lightning arcs */}
      <svg className="vortex-bolts" viewBox="0 0 300 300">
        <polyline className="v-arc a1" points="150,18 188,52 168,84 218,112 246,150" />
        <polyline className="v-arc a2" points="282,150 248,188 216,168 188,218 150,246" />
        <polyline className="v-arc a3" points="150,282 112,248 132,216 82,188 54,150" />
        <polyline className="v-arc a4" points="18,150 52,112 84,132 112,82 150,54" />
      </svg>

      {/* Typhoon orbiting Mahjong tiles */}
      <div className="vortex-typhoon">
        {ORBIT_TILES.map((i) => {
          const deg = i * 22.5
          const ring = i % 2 === 0 ? 115 : 74
          return (
            <span
              key={i}
              className="vortex-tile"
              style={
                {
                  '--deg': `${deg}deg`,
                  '--rad': `${ring}px`,
                  '--delay': `${(i % 4) * 0.04}s`,
                } as React.CSSProperties
              }
            />
          )
        })}
      </div>

      {/* Center stamp */}
      <div className="vortex-label">
        <div className="vortex-title">⚡ 雷電洗牌 ⚡</div>
        <div className="vortex-sub">開局派牌中…</div>
      </div>
    </div>
  )
}
