import { useEffect } from 'react'

export type FxKind = 'pung' | 'kong' | 'ckong' | 'akong' | 'win' | 'self_draw' | 'divine_win' | 'rob_kong'

export interface ActiveFx {
  id: number
  kind: FxKind
  label: string
  sub?: string
}

/** Synthesize crisp offline sound effects via Web Audio API (zero external files, iOS & Android compatible). */
export function playFxSound(kind: FxKind, muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime

    if (kind === 'pung') {
      // Crisp wooden tile slam
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(220, now)
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14)
      gain.gain.setValueAtTime(0.45, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.17)
    } else if (kind === 'kong' || kind === 'ckong' || kind === 'akong') {
      // Heavy boom + golden coin chime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(170, now)
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.25)
      gain.gain.setValueAtTime(0.4, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.3)

      const chime = ctx.createOscillator()
      const cg = ctx.createGain()
      chime.type = 'sine'
      chime.frequency.setValueAtTime(1046, now + 0.08)
      chime.frequency.setValueAtTime(1318, now + 0.16)
      cg.gain.setValueAtTime(0.25, now + 0.08)
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
      chime.connect(cg).connect(ctx.destination)
      chime.start(now + 0.08)
      chime.stop(now + 0.45)
    } else if (kind === 'rob_kong') {
      // Metallic katana cross-slash whoosh + sharp lethal ring!
      const bufSize = Math.floor(ctx.sampleRate * 0.35)
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.09))
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buf
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.setValueAtTime(1800, now)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.55, now)
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
      noise.connect(hp).connect(ng).connect(ctx.destination)
      noise.start(now)

      // Steel ring
      ;[1480, 2217].forEach((freq, idx) => {
        const ring = ctx.createOscillator()
        const rg = ctx.createGain()
        ring.type = 'sine'
        ring.frequency.setValueAtTime(freq, now + idx * 0.06)
        ring.frequency.exponentialRampToValueAtTime(freq * 0.86, now + 0.55)
        rg.gain.setValueAtTime(0.24, now + idx * 0.06)
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.58)
        ring.connect(rg).connect(ctx.destination)
        ring.start(now + idx * 0.06)
        ring.stop(now + 0.6)
      })
    } else {
      // Standard lightning crack OR Divine Purple-Gold Heavenly Thunder!
      const isDivine = kind === 'divine_win'
      const dur = isDivine ? 1.05 : 0.75
      const bufSize = Math.floor(ctx.sampleRate * dur)
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < bufSize; i++) {
        const env = Math.exp(-i / (ctx.sampleRate * (isDivine ? 0.32 : 0.22)))
        data[i] = (Math.random() * 2 - 1) * env
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buf

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(isDivine ? 1800 : 1400, now)
      filter.frequency.exponentialRampToValueAtTime(150, now + dur * 0.85)
      filter.Q.value = 0.8

      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.68, now)
      ng.gain.exponentialRampToValueAtTime(0.001, now + dur)
      noise.connect(filter).connect(ng).connect(ctx.destination)
      noise.start(now)

      // Sub-bass thunder boom
      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(isDivine ? 145 : 120, now)
      boom.frequency.exponentialRampToValueAtTime(26, now + (isDivine ? 0.8 : 0.55))
      bg.gain.setValueAtTime(0.6, now)
      bg.gain.exponentialRampToValueAtTime(0.001, now + (isDivine ? 0.85 : 0.6))
      boom.connect(bg).connect(ctx.destination)
      boom.start(now)
      boom.stop(now + (isDivine ? 0.88 : 0.62))

      // Divine majestic golden chord for big/limit hands!
      if (isDivine) {
        ;[440, 554.37, 659.25, 880].forEach((freq, i) => {
          const osc = ctx.createOscillator()
          const og = ctx.createGain()
          osc.type = 'triangle'
          osc.frequency.setValueAtTime(freq, now + 0.08 + i * 0.04)
          og.gain.setValueAtTime(0.18, now + 0.08 + i * 0.04)
          og.gain.exponentialRampToValueAtTime(0.001, now + 0.95)
          osc.connect(og).connect(ctx.destination)
          osc.start(now + 0.08 + i * 0.04)
          osc.stop(now + 0.98)
        })
      }
    }

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1200)
  } catch {
    // ignore audio autoplay restrictions
  }
}

interface Props {
  fx: ActiveFx | null
  muted: boolean
}

/**
 * Dramatic visual overlay for 碰 / 槓 / 食糊 / 自摸 / 紫金天雷(大牌) / 搶槓截殺!
 */
export function ActionFxOverlay({ fx, muted }: Props) {
  useEffect(() => {
    if (fx) playFxSound(fx.kind, muted)
  }, [fx, muted])

  if (!fx) return null
  const isDivine = fx.kind === 'divine_win'
  const isRobKong = fx.kind === 'rob_kong'
  const isLightningWin = fx.kind === 'win' || fx.kind === 'self_draw' || isDivine
  const isKong = fx.kind === 'kong' || fx.kind === 'ckong' || fx.kind === 'akong'

  return (
    <div key={fx.id} className={`fx-overlay fx-${fx.kind}`} aria-hidden="true" data-testid="action-fx">
      {/* Electric flash & lightning bolts + spiderweb cracks + flying shards on WIN / SELF-DRAW / DIVINE WIN */}
      {isLightningWin && (
        <>
          <div className={isDivine ? 'fx-flash divine-flash' : 'fx-flash'} />
          {isDivine && <div className="fx-ring divine-ring" />}
          <svg className="fx-lightning-svg" viewBox="0 0 400 600" preserveAspectRatio="none">
            {/* Main jagged lightning bolt */}
            <polyline
              className={isDivine ? 'fx-bolt divine-main' : 'fx-bolt main'}
              points="230,0 185,110 235,140 160,260 215,285 180,350"
            />
            {isDivine && (
              <>
                <polyline
                  className="fx-bolt divine-pillar"
                  points="95,0 120,130 85,175 145,305"
                />
                <polyline
                  className="fx-bolt divine-pillar"
                  points="315,0 280,125 320,165 255,305"
                />
              </>
            )}
            {/* Secondary forked bolts */}
            <polyline
              className={isDivine ? 'fx-bolt divine-fork' : 'fx-bolt fork'}
              points="185,110 115,195 140,220 85,310"
            />
            <polyline
              className={isDivine ? 'fx-bolt divine-fork' : 'fx-bolt fork'}
              points="235,140 305,230 275,255 335,340"
            />
            {/* Shattered spiderweb cracks radiating from impact center (200, 310) */}
            <g
              className={isDivine ? 'fx-cracks divine-cracks' : 'fx-cracks'}
              stroke={isDivine ? '#ffd740' : '#7ef9ff'}
              strokeLinecap="round"
              fill="none"
            >
              <polyline points="200,310 155,255 95,215 30,175" strokeWidth="3.8" />
              <polyline points="200,310 265,245 335,195 395,155" strokeWidth="3.8" />
              <polyline points="200,310 135,340 70,385 10,430" strokeWidth="3.2" />
              <polyline points="200,310 275,355 340,415 395,470" strokeWidth="3.8" />
              <polyline points="200,310 195,405 170,495 155,595" strokeWidth="3.2" />
              <polyline points="200,310 230,410 265,510 295,595" strokeWidth="2.8" />
              <polyline points="200,310 180,220 140,120 110,15" strokeWidth="2.8" />
              <polygon points="155,255 215,240 265,245 275,355 195,405 135,340" strokeWidth="2.2" opacity="0.9" />
              <polygon points="95,215 190,170 335,195 340,415 170,495 70,385" strokeWidth="1.7" opacity="0.7" />
            </g>
          </svg>
          {/* Flying shattered table shards */}
          <div className={isDivine ? 'fx-shards divine-shards' : 'fx-shards'}>
            <span className="shard s1" />
            <span className="shard s2" />
            <span className="shard s3" />
            <span className="shard s4" />
            <span className="shard s5" />
            <span className="shard s6" />
            <span className="shard s7" />
            <span className="shard s8" />
          </div>
        </>
      )}

      {/* Crimson Cross-Slash VFX for Robbing a Kong (搶槓截殺!) */}
      {isRobKong && (
        <>
          <div className="fx-flash rob-flash" />
          <svg className="fx-lightning-svg" viewBox="0 0 400 600" preserveAspectRatio="none">
            <line className="fx-slash sl1" x1="20" y1="90" x2="380" y2="510" />
            <line className="fx-slash sl2" x1="380" y1="90" x2="20" y2="510" />
          </svg>
          <div className="fx-sparks rob-sparks">
            <span className="spark sp1" />
            <span className="spark sp2" />
            <span className="spark sp3" />
            <span className="spark sp4" />
            <span className="spark sp5" />
            <span className="spark sp6" />
          </div>
        </>
      )}

      {/* Shockwave ring for Pung / Kong */}
      {!isLightningWin && !isRobKong && <div className={isKong ? 'fx-ring kong-ring' : 'fx-ring pung-ring'} />}

      {/* Flying sparks for Kong */}
      {isKong && (
        <div className="fx-sparks">
          <span className="spark sp1" />
          <span className="spark sp2" />
          <span className="spark sp3" />
          <span className="spark sp4" />
          <span className="spark sp5" />
          <span className="spark sp6" />
        </div>
      )}

      {/* Center calligraphic impact stamp */}
      <div className="fx-stamp">
        <div className="fx-text">{fx.label}</div>
        {fx.sub && <div className="fx-sub">{fx.sub}</div>}
      </div>
    </div>
  )
}
