import { useEffect } from 'react'
import type { WinFxSkin } from '../shop'
import type { CrystalWinTier, VfxQuality } from '../skins/registry'
import { soundEngine } from '../soundEngine'
import { CrystalXmasWinCanvas } from './CrystalXmasWinCanvas'
import { LuckyCat3DCanvas } from './LuckyCat3DCanvas'
import { WinFxCanvas } from './WinFxCanvas'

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
  winTier?: CrystalWinTier
}

/** Synthesize crisp offline sound effects via Web Audio API (zero external files, iOS & Android compatible). */
export function playFxSound(kind: FxKind, muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    if (kind === 'pung') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(220, now)
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14)
      gain.gain.setValueAtTime(0.45, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
      osc.connect(gain).connect(out)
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
      osc.connect(gain).connect(out)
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
        chime.connect(cg).connect(out)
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
        osc.connect(og).connect(out)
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
      noise.connect(hp).connect(ng).connect(out)
      noise.start(now)

      ;[1480, 2217].forEach((freq, idx) => {
        const ring = ctx.createOscillator()
        const rg = ctx.createGain()
        ring.type = 'sine'
        ring.frequency.setValueAtTime(freq, now + idx * 0.06)
        ring.frequency.exponentialRampToValueAtTime(freq * 0.86, now + 0.55)
        rg.gain.setValueAtTime(0.24, now + idx * 0.06)
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.58)
        ring.connect(rg).connect(out)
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
      noise.connect(filter).connect(ng).connect(out)
      noise.start(now)

      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(isGrand ? 148 : 120, now)
      boom.frequency.exponentialRampToValueAtTime(26, now + (isGrand ? 0.8 : 0.55))
      bg.gain.setValueAtTime(0.6, now)
      bg.gain.exponentialRampToValueAtTime(0.001, now + (isGrand ? 0.85 : 0.6))
      boom.connect(bg).connect(out)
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
        osc.connect(og).connect(out)
        osc.start(now + 0.08 + i * 0.045)
        osc.stop(now + 1.0)
      })
    }
  } catch {
    // ignore audio autoplay restrictions
  }
}

interface Props {
  fx: ActiveFx | null
  muted: boolean
  onSkip?: () => void
  quality?: VfxQuality
  reducedMotion?: boolean
}

/**
 * Dramatic pattern-specific visual overlay for 碰 / 明暗加槓 + 60fps Canvas 2D Arcade Win FX Cutscenes!
 */
export function ActionFxOverlay({ fx, muted, onSkip, quality = 'high', reducedMotion = false }: Props) {
  const isWinAnim = Boolean(
    fx &&
      fx.kind !== 'pung' &&
      fx.kind !== 'kong' &&
      fx.kind !== 'ckong' &&
      fx.kind !== 'akong',
  )

  useEffect(() => {
    if (fx && !isWinAnim) playFxSound(fx.kind, muted)
  }, [fx, isWinAnim, muted])

  if (!fx) return null
  const isRobKong = fx.kind === 'rob_kong'
  const isFlower = fx.kind === 'flower_win' || fx.kind === 'kong_bloom'
  const isKong = fx.kind === 'kong' || fx.kind === 'ckong' || fx.kind === 'akong'
  const skin = fx.skin ?? 'default'
  const skinClass = skin !== 'default' ? ` fx-skin-${skin}` : ''
  const isCrystalXmasWin = isWinAnim && skin === 'crystal_xmas'

  return (
    <div
      key={fx.id}
      className={`fx-overlay fx-${fx.kind}${skinClass}${isWinAnim && onSkip ? ' can-skip' : ''}`}
      aria-hidden={!onSkip}
      data-testid="action-fx"
      onClick={isWinAnim && onSkip ? onSkip : undefined}
    >
      {/* 60fps Canvas 2D Arcade Ultimate Win FX Engine (or Three.js 3D Lucky Cat / Luxury Crystal Christmas) */}
      {isWinAnim &&
        (skin === 'lucky_cat' ? (
          <LuckyCat3DCanvas muted={muted} />
        ) : skin === 'crystal_xmas' ? (
          <CrystalXmasWinCanvas
            tier={fx.winTier ?? 2}
            label={fx.label}
            sub={fx.sub}
            muted={muted}
            quality={quality}
            reducedMotion={reducedMotion}
          />
        ) : (
          <WinFxCanvas skin={skin} muted={muted} />
        ))}

      {/* Extra blossom petals when Flower Win triggers */}
      {isFlower && (
        <div className="fx-petals">
          {['🌸', '🌺', '✨', '🌸', '💮', '🌸', '✨', '🌺', '🌸', '💮'].map((ch, idx) => (
            <span key={idx} className={`petal p${idx + 1}`}>
              {ch}
            </span>
          ))}
        </div>
      )}

      {/* Extra crimson cross-slash accents on Robbing a Kong */}
      {isRobKong && (
        <svg className="fx-lightning-svg" viewBox="0 0 400 600" preserveAspectRatio="none">
          <line className="fx-slash sl1" x1="20" y1="90" x2="380" y2="510" />
          <line className="fx-slash sl2" x1="380" y1="90" x2="20" y2="510" />
        </svg>
      )}

      {/* Distinct Shockwave rings & Sparks for Pung / 明槓 / 暗槓 / 加槓 */}
      {!isWinAnim && (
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

      {/* Center calligraphic impact stamp (CrystalXmasWinCanvas renders its own foil-sheen typography) */}
      {!isCrystalXmasWin && (
        <div className={`fx-stamp${isWinAnim ? ` win-stamp-climax stamp-${skin}` : ''}`}>
          <div className="fx-text">{fx.label}</div>
          {fx.sub && <div className="fx-sub">{fx.sub}</div>}
        </div>
      )}

      {/* Tap-to-skip hint during full-screen Win FX */}
      {isWinAnim && onSkip && <div className="fx-skip-hint">輕觸任意位置跳過 ⏭️</div>}
    </div>
  )
}

