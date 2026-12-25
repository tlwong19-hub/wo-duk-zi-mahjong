import { useEffect } from 'react'
import type { WinFxSkin } from '../shop'

export type FxKind =
  | 'pung'
  | 'kong'
  | 'ckong'
  | 'akong'
  | 'win'
  | 'self_draw'
  | 'divine_win'
  | 'rob_kong'
  | 'full_flush'
  | 'flush_pung'
  | 'half_flush'
  | 'all_pungs'
  | 'flower_win'
  | 'kong_bloom'
  | 'last_tile'

export interface ActiveFx {
  id: number
  kind: FxKind
  label: string
  sub?: string
  skin?: WinFxSkin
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
      // Distinct sonic signature for 明槓 (golden), 暗槓 (deep dark), 加槓 (rising fire)
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = kind === 'ckong' ? 'sine' : 'sawtooth'
      osc.frequency.setValueAtTime(kind === 'ckong' ? 120 : kind === 'akong' ? 190 : 170, now)
      osc.frequency.exponentialRampToValueAtTime(kind === 'ckong' ? 30 : 45, now + 0.28)
      gain.gain.setValueAtTime(0.42, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.32)

      const notes =
        kind === 'ckong'
          ? [392, 587.33, 783.99] // mysterious dark fifths
          : kind === 'akong'
            ? [587.33, 880, 1174.66] // fiery rising power-up
            : [1046.5, 1318.5, 1568] // bright golden coin chime
      notes.forEach((f, idx) => {
        const chime = ctx.createOscillator()
        const cg = ctx.createGain()
        chime.type = kind === 'ckong' ? 'triangle' : 'sine'
        chime.frequency.setValueAtTime(f, now + 0.06 + idx * 0.065)
        cg.gain.setValueAtTime(0.22, now + 0.06 + idx * 0.065)
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.48 + idx * 0.05)
        chime.connect(cg).connect(ctx.destination)
        chime.start(now + 0.06 + idx * 0.065)
        chime.stop(now + 0.52 + idx * 0.05)
      })
    } else if (kind === 'flower_win' || kind === 'kong_bloom') {
      // Sparkling Chinese pentatonic blossom arpeggio!
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1318.5]
      pentatonic.forEach((f, i) => {
        const osc = ctx.createOscillator()
        const og = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, now + i * 0.055)
        og.gain.setValueAtTime(0.22, now + i * 0.055)
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.7 + i * 0.055)
        osc.connect(og).connect(ctx.destination)
        osc.start(now + i * 0.055)
        osc.stop(now + 0.75 + i * 0.055)
      })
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
      // Lightning / Flush / Pung / Divine thunder + pattern chord
      const isGrand = kind === 'divine_win' || kind === 'flush_pung' || kind === 'full_flush'
      const dur = isGrand ? 1.05 : 0.78
      const bufSize = Math.floor(ctx.sampleRate * dur)
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < bufSize; i++) {
        const env = Math.exp(-i / (ctx.sampleRate * (isGrand ? 0.32 : 0.22)))
        data[i] = (Math.random() * 2 - 1) * env
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buf
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(isGrand ? 1850 : 1400, now)
      filter.frequency.exponentialRampToValueAtTime(150, now + dur * 0.85)
      filter.Q.value = 0.8
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.65, now)
      ng.gain.exponentialRampToValueAtTime(0.001, now + dur)
      noise.connect(filter).connect(ng).connect(ctx.destination)
      noise.start(now)

      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(isGrand ? 148 : 120, now)
      boom.frequency.exponentialRampToValueAtTime(26, now + (isGrand ? 0.8 : 0.55))
      bg.gain.setValueAtTime(0.6, now)
      bg.gain.exponentialRampToValueAtTime(0.001, now + (isGrand ? 0.85 : 0.6))
      boom.connect(bg).connect(ctx.destination)
      boom.start(now)
      boom.stop(now + (isGrand ? 0.88 : 0.62))

      const chord =
        kind === 'flush_pung'
          ? [392, 493.88, 587.33, 783.99, 987.77]
          : kind === 'full_flush'
            ? [329.63, 440, 554.37, 659.25]
            : kind === 'all_pungs'
              ? [293.66, 440, 587.33]
              : kind === 'half_flush' || kind === 'last_tile'
                ? [349.23, 440, 523.25]
                : kind === 'divine_win'
                  ? [440, 554.37, 659.25, 880]
                  : []
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const og = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, now + 0.08 + i * 0.045)
        og.gain.setValueAtTime(0.18, now + 0.08 + i * 0.045)
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.96)
        osc.connect(og).connect(ctx.destination)
        osc.start(now + 0.08 + i * 0.045)
        osc.stop(now + 1.0)
      })
    }

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1300)
  } catch {
    // ignore audio autoplay restrictions
  }
}

interface Props {
  fx: ActiveFx | null
  muted: boolean
}

/**
 * Dramatic pattern-specific visual overlay for 碰 / 明暗加槓 / 清一色 / 花糊 / 清一色對對糊 / 紫金天雷 / 搶槓截殺!
 */
export function ActionFxOverlay({ fx, muted }: Props) {
  useEffect(() => {
    if (fx) playFxSound(fx.kind, muted)
  }, [fx, muted])

  if (!fx) return null
  const isDivine = fx.kind === 'divine_win' || fx.kind === 'flush_pung'
  const isRobKong = fx.kind === 'rob_kong'
  const isFlower = fx.kind === 'flower_win' || fx.kind === 'kong_bloom'
  const isKong = fx.kind === 'kong' || fx.kind === 'ckong' || fx.kind === 'akong'
  const isLightningWin =
    fx.kind === 'win' ||
    fx.kind === 'self_draw' ||
    fx.kind === 'divine_win' ||
    fx.kind === 'full_flush' ||
    fx.kind === 'flush_pung' ||
    fx.kind === 'half_flush' ||
    fx.kind === 'all_pungs' ||
    fx.kind === 'last_tile' ||
    fx.kind === 'kong_bloom'

  const crackColor =
    fx.kind === 'full_flush'
      ? '#34d399'
      : fx.kind === 'flush_pung'
        ? '#4ade80'
        : fx.kind === 'all_pungs'
          ? '#fb923c'
          : fx.kind === 'half_flush'
            ? '#38bdf8'
            : fx.kind === 'last_tile'
              ? '#e2e8f0'
              : isDivine
                ? '#ffd740'
                : '#7ef9ff'

  const skinClass = fx.skin && fx.skin !== 'default' ? ` fx-skin-${fx.skin}` : ''

  return (
    <div key={fx.id} className={`fx-overlay fx-${fx.kind}${skinClass}`} aria-hidden="true" data-testid="action-fx">
      {/* Shop Exclusive Win FX: Golden Rain / Dragon Ascend / Nuke Table / Shadow Monarch */}
      {fx.skin === 'golden_rain' && (
        <div className="fx-petals fx-coins">
          {['💰', '🪙', '🧈', '💰', '✨', '🪙', '🧈', '💰', '🪙', '✨'].map((ch, idx) => (
            <span key={idx} className={`petal p${idx + 1}`}>
              {ch}
            </span>
          ))}
        </div>
      )}
      {fx.skin === 'dragon_ascend' && (
        <div className="fx-skin-emblem">🐉 天龍降世 🐉</div>
      )}
      {fx.skin === 'nuke_table' && (
        <div className="fx-skin-emblem nuke">☢️ 核爆牌枱 ☢️</div>
      )}
      {fx.skin === 'shadow_monarch' && (
        <div className="fx-skin-emblem shadow">👑 唔好意思又賺一筆 👑</div>
      )}
      {fx.skin === 'cosmic_burst' && (
        <>
          <div className="fx-skin-emblem cosmic">🌌 創世星爆 · SSR 🌌</div>
          <div className="fx-petals fx-stars">
            {['✨', '🌟', '💫', '⭐', '🌌', '✨', '🌟', '💫', '⭐', '✨'].map((ch, idx) => (
              <span key={idx} className={`petal p${idx + 1}`}>
                {ch}
              </span>
            ))}
          </div>
        </>
      )}
      {/* Electric flash & lightning bolts + spiderweb cracks + flying shards */}
      {isLightningWin && (
        <>
          <div className={isDivine ? 'fx-flash divine-flash' : 'fx-flash'} />
          {(isDivine || fx.kind === 'full_flush' || fx.kind === 'all_pungs' || fx.kind === 'half_flush') && (
            <div className={`fx-ring ${fx.kind}-ring`} />
          )}
          <svg className="fx-lightning-svg" viewBox="0 0 400 600" preserveAspectRatio="none">
            <polyline
              className={isDivine ? 'fx-bolt divine-main' : 'fx-bolt main'}
              points="230,0 185,110 235,140 160,260 215,285 180,350"
            />
            {isDivine && (
              <>
                <polyline className="fx-bolt divine-pillar" points="95,0 120,130 85,175 145,305" />
                <polyline className="fx-bolt divine-pillar" points="315,0 280,125 320,165 255,305" />
              </>
            )}
            <polyline
              className={isDivine ? 'fx-bolt divine-fork' : 'fx-bolt fork'}
              points="185,110 115,195 140,220 85,310"
            />
            <polyline
              className={isDivine ? 'fx-bolt divine-fork' : 'fx-bolt fork'}
              points="235,140 305,230 275,255 335,340"
            />
            <g className={isDivine ? 'fx-cracks divine-cracks' : 'fx-cracks'} stroke={crackColor} strokeLinecap="round" fill="none">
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

      {/* Falling sakura & golden petals for 花糊 / 槓上開花 */}
      {isFlower && (
        <>
          <div className="fx-flash flower-flash" />
          <div className="fx-ring flower-ring" />
          <div className="fx-petals">
            {['🌸', '🌺', '✨', '🌸', '💮', '🌸', '✨', '🌺', '🌸', '💮'].map((ch, idx) => (
              <span key={idx} className={`petal p${idx + 1}`}>
                {ch}
              </span>
            ))}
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

      {/* Distinct Shockwave rings & Sparks for Pung / 明槓 / 暗槓 / 加槓 */}
      {!isLightningWin && !isRobKong && !isFlower && (
        <div className={isKong ? `fx-ring kong-ring ${fx.kind}-ring` : 'fx-ring pung-ring'} />
      )}
      {isKong && (
        <div className={`fx-sparks ${fx.kind}-sparks`}>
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
