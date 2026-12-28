import { soundEngine } from '../soundEngine'
import type { CrystalWinTier } from './registry'

/**
 * Synchronized WebAudio SFX hooks for《冰晶聖誕 · 奢華雪殿》(crystal_xmas).
 * Zero external audio assets — pure procedural synthesis over the shared AudioContext.
 */

/** Hook 1: `onSlamContact` — low padded velvet thud + sub-bass impact impulse. */
export function playCrystalSlamContact(muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([45, 25, 85])
    }
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // Low padded table body thud
    const sub = ctx.createOscillator()
    const subGain = ctx.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(118, now)
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.22)
    subGain.gain.setValueAtTime(0.68, now)
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
    sub.connect(subGain).connect(out)
    sub.start(now)
    sub.stop(now + 0.26)

    // Muffled felt air burst (band-limited noise)
    const dur = 0.14
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < ch.length; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.035))
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(520, now)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.38, now)
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur)
    src.connect(lp).connect(ng).connect(out)
    src.start(now)
  } catch {
    // ignore audio failure
  }
}

/** Hook 2: `onTileClatter` — crisp porcelain tile clink + crystalline shimmer tail. */
export function playCrystalTileClatter(muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // 3 rapid staggered porcelain tile clinks
    const clinks = [
      { t: 0, f: 2480, end: 1120, amp: 0.24 },
      { t: 0.038, f: 2940, end: 1380, amp: 0.19 },
      { t: 0.082, f: 2180, end: 980, amp: 0.14 },
    ]
    for (const c of clinks) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(c.f, now + c.t)
      osc.frequency.exponentialRampToValueAtTime(c.end, now + c.t + 0.036)
      g.gain.setValueAtTime(c.amp, now + c.t)
      g.gain.exponentialRampToValueAtTime(0.001, now + c.t + 0.045)
      osc.connect(g).connect(out)
      osc.start(now + c.t)
      osc.stop(now + c.t + 0.05)
    }

    // Crystalline high-harmonic shimmer tail (ice crystal ring)
    const shimmerNotes = [2637.02, 3135.96, 3951.07, 4698.64]
    shimmerNotes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      const t0 = now + 0.02 + idx * 0.032
      osc.frequency.setValueAtTime(freq, t0)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(0.095 - idx * 0.014, t0 + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42 + idx * 0.05)
      osc.connect(g).connect(out)
      osc.start(t0)
      osc.stop(t0 + 0.5 + idx * 0.05)
    })
  } catch {
    // ignore audio failure
  }
}

/** 3-Tier Luxury Crystal Snowflake Winning Hand WebAudio Fanfare + Haptics. */
export function playCrystalWinAudio(tier: CrystalWinTier, muted: boolean): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const vib: Record<CrystalWinTier, number[]> = {
        1: [25, 35, 65],
        2: [35, 30, 95, 35, 75],
        3: [45, 25, 130, 35, 110, 30, 90],
      }
      navigator.vibrate(vib[tier])
    }
    if (muted || typeof window === 'undefined') return
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // Beat 1 (0–220ms): Velvet swell + champagne bell anticipation
    const padFreqs = tier === 3 ? [196, 293.66, 392, 493.88] : tier === 2 ? [261.63, 392, 523.25] : [329.63, 493.88]
    padFreqs.forEach((f) => {
      const osc = ctx.createOscillator()
      const lp = ctx.createBiquadFilter()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now)
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(1400, now)
      g.gain.setValueAtTime(0.0001, now)
      g.gain.linearRampToValueAtTime(tier === 3 ? 0.13 : 0.09, now + 0.18)
      g.gain.exponentialRampToValueAtTime(0.0001, now + (tier === 3 ? 1.85 : 1.35))
      osc.connect(lp).connect(g).connect(out)
      osc.start(now)
      osc.stop(now + 1.95)
    })

    // Beat 2 (220ms): Crystal snowflake burst chime arpeggio
    const arp =
      tier === 3
        ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0, 2637.02]
        : tier === 2
          ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
          : [659.25, 783.99, 1046.5, 1318.51]

    arp.forEach((f, idx) => {
      const t0 = now + 0.2 + idx * (tier === 3 ? 0.048 : 0.058)
      const osc = ctx.createOscillator()
      const overtone = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      overtone.type = 'triangle'
      osc.frequency.setValueAtTime(f, t0)
      overtone.frequency.setValueAtTime(f * 2, t0)
      const dur = tier === 3 ? 1.25 : tier === 2 ? 0.95 : 0.72
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(0.15, t0 + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(g)
      overtone.connect(g)
      g.connect(out)
      osc.start(t0)
      overtone.start(t0)
      osc.stop(t0 + dur + 0.04)
      overtone.stop(t0 + dur + 0.04)
    })

    // Tier 2 & 3 crisp crystalline sub-boom at Beat 2 climax
    if (tier >= 2) {
      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(tier === 3 ? 110 : 130, now + 0.22)
      boom.frequency.exponentialRampToValueAtTime(36, now + 0.56)
      bg.gain.setValueAtTime(tier === 3 ? 0.42 : 0.26, now + 0.22)
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6)
      boom.connect(bg).connect(out)
      boom.start(now + 0.22)
      boom.stop(now + 0.62)
    }
  } catch {
    // ignore audio failure
  }
}
