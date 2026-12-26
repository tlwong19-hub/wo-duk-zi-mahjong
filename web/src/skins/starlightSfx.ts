import { soundEngine } from '../soundEngine'
import type { WinFxTier } from './registry'

/** Deep woody thud + crisp crystalline sleigh chime for《星夜工坊 · 冰晶胡桃》table slam. */
export function playStarlightSlamSfx(muted: boolean) {
  if (muted || typeof window === 'undefined') return
  try {
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // 1. Deep resonant thud
    const thud = ctx.createOscillator()
    const tg = ctx.createGain()
    thud.type = 'triangle'
    thud.frequency.setValueAtTime(145, now)
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.24)
    tg.gain.setValueAtTime(0.45, now)
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
    thud.connect(tg).connect(out)
    thud.start(now)
    thud.stop(now + 0.32)

    // 2. Crisp sleigh bell chime tail
    ;[1318.5, 1760, 2093, 2637].forEach((freq, i) => {
      const t = now + 0.04 + i * 0.045
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t)
      g.gain.setValueAtTime(0.11, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + 0.48)
    })
  } catch {
    // ignore
  }
}

/** Two-tier celebratory audio for normal win vs grand/limit aurora sleigh flyover. */
export function playStarlightWinSfx(muted: boolean, tier: WinFxTier) {
  if (muted || typeof window === 'undefined') return
  try {
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    const notes =
      tier === 'grand'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
        : [587.33, 739.99, 880.0, 1174.66]

    notes.forEach((f, idx) => {
      const t = now + idx * (tier === 'grand' ? 0.085 : 0.07)
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = tier === 'grand' ? 'triangle' : 'sine'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(tier === 'grand' ? 0.16 : 0.13, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + (tier === 'grand' ? 0.95 : 0.55))
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + (tier === 'grand' ? 1.0 : 0.6))
    })

    if (tier === 'grand') {
      // Aurora sweep shimmer
      const sweep = ctx.createOscillator()
      const sg = ctx.createGain()
      sweep.type = 'sine'
      sweep.frequency.setValueAtTime(220, now)
      sweep.frequency.exponentialRampToValueAtTime(880, now + 0.9)
      sg.gain.setValueAtTime(0.08, now)
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.25)
      sweep.connect(sg).connect(out)
      sweep.start(now)
      sweep.stop(now + 1.3)
    }
  } catch {
    // ignore
  }
}
