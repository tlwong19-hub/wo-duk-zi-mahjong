import { useEffect, useRef } from 'react'
import type { WinFxSkin } from '../shop'

interface Props {
  skin: WinFxSkin
  muted: boolean
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  life: number
  maxLife: number
  color: string
  kind?: 'shard' | 'spark' | 'scale' | 'coin' | 'ingot' | 'ember' | 'star' | 'smoke' | 'bubble' | 'heart' | 'petal'
  phase?: number
  bounces?: number
}

interface BoltSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
}

function generateBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  spread: number,
  depth: number,
  width: number,
  out: BoltSegment[],
) {
  if (depth <= 0) {
    out.push({ x1, y1, x2, y2, width })
    return
  }
  const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * spread
  const my = (y1 + y2) / 2 + (Math.random() - 0.5) * spread * 0.45
  generateBolt(x1, y1, mx, my, spread * 0.55, depth - 1, width, out)
  generateBolt(mx, my, x2, y2, spread * 0.55, depth - 1, width, out)
  if (depth >= 2 && Math.random() < 0.42) {
    const bx = mx + (Math.random() - 0.5) * spread * 1.4
    const by = my + Math.abs(y2 - y1) * (0.28 + Math.random() * 0.3)
    generateBolt(mx, my, bx, by, spread * 0.45, depth - 2, width * 0.55, out)
  }
}

/** Synthesize dedicated multi-layer arcade WebAudio SFX + mobile haptics for each Win FX skin. */
export function playSkinWinSound(skin: WinFxSkin, muted: boolean): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const patterns: Record<WinFxSkin, number[]> = {
        default: [40, 30, 120, 40, 80],
        dragon_ascend: [30, 40, 90, 30, 110],
        golden_rain: [25, 35, 25, 35, 25, 60],
        nuke_table: [50, 30, 50, 40, 220, 50, 120],
        shadow_monarch: [30, 60, 140, 40, 90],
        cosmic_burst: [20, 20, 40, 150, 240, 60, 120],
        bubble_pop: [20, 30, 25, 35, 80],
        sakura_magic: [25, 35, 45, 35, 95],
        neon_hk: [35, 30, 90, 30, 110],
        cyber_overload: [25, 25, 40, 25, 160, 40, 100],
        ink_taiji: [40, 80, 220, 50, 120],
        casino_jackpot: [25, 30, 25, 30, 25, 30, 120],
        lucky_cat: [30, 40, 110, 35, 90],
      }
      navigator.vibrate(patterns[skin] ?? [50, 30, 100])
    }
  } catch {
    // ignore
  }
  if (muted || typeof window === 'undefined') return
  try {
    const Ctor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime

    const makeNoise = (dur: number, decay: number, start: number, filterType: BiquadFilterType, freq: number, vol: number) => {
      const len = Math.floor(ctx.sampleRate * dur)
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const ch = buf.getChannelData(0)
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * decay))
      }
      const src = ctx.createBufferSource()
      src.buffer = buf
      const flt = ctx.createBiquadFilter()
      flt.type = filterType
      flt.frequency.setValueAtTime(freq, start)
      const g = ctx.createGain()
      g.gain.setValueAtTime(vol, start)
      g.gain.exponentialRampToValueAtTime(0.001, start + dur)
      src.connect(flt).connect(g).connect(ctx.destination)
      src.start(start)
    }

    if (skin === 'default') {
      // Storm swell -> triple lightning crack -> table shatter boom
      makeNoise(0.45, 0.3, now, 'lowpass', 260, 0.28)
      makeNoise(0.9, 0.22, now + 0.4, 'bandpass', 1100, 0.65)
      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(140, now + 0.42)
      boom.frequency.exponentialRampToValueAtTime(28, now + 1.15)
      bg.gain.setValueAtTime(0.75, now + 0.42)
      bg.gain.exponentialRampToValueAtTime(0.001, now + 1.2)
      boom.connect(bg).connect(ctx.destination)
      boom.start(now + 0.42)
      boom.stop(now + 1.25)
    } else if (skin === 'dragon_ascend') {
      // Bronze gong + rising pentatonic + synthesized dragon roar sweep
      const gong = ctx.createOscillator()
      const gg = ctx.createGain()
      gong.type = 'triangle'
      gong.frequency.setValueAtTime(110, now)
      gong.frequency.exponentialRampToValueAtTime(82, now + 1.4)
      gg.gain.setValueAtTime(0.5, now)
      gg.gain.exponentialRampToValueAtTime(0.001, now + 1.5)
      gong.connect(gg).connect(ctx.destination)
      gong.start(now)
      gong.stop(now + 1.55)

      // Dragon roar (sawtooth growl + bandpass noise)
      const roar = ctx.createOscillator()
      const rg = ctx.createGain()
      roar.type = 'sawtooth'
      roar.frequency.setValueAtTime(95, now + 0.4)
      roar.frequency.exponentialRampToValueAtTime(240, now + 0.85)
      roar.frequency.exponentialRampToValueAtTime(68, now + 1.65)
      rg.gain.setValueAtTime(0.01, now + 0.4)
      rg.gain.linearRampToValueAtTime(0.32, now + 0.7)
      rg.gain.exponentialRampToValueAtTime(0.001, now + 1.7)
      roar.connect(rg).connect(ctx.destination)
      roar.start(now + 0.4)
      roar.stop(now + 1.75)
      makeNoise(1.1, 0.35, now + 0.45, 'bandpass', 620, 0.4)

      ;[523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        const c = ctx.createOscillator()
        const cg = ctx.createGain()
        c.type = 'sine'
        c.frequency.setValueAtTime(f, now + 0.55 + i * 0.08)
        cg.gain.setValueAtTime(0.18, now + 0.55 + i * 0.08)
        cg.gain.exponentialRampToValueAtTime(0.001, now + 1.5 + i * 0.08)
        c.connect(cg).connect(ctx.destination)
        c.start(now + 0.55 + i * 0.08)
        c.stop(now + 1.55 + i * 0.08)
      })
    } else if (skin === 'golden_rain') {
      // Vault shimmer + cascading metallic coin clinks
      const coinFreqs = [1760, 2093, 2349, 2637, 3136, 1975, 2793, 2093, 2637, 3520, 2349, 3136]
      coinFreqs.forEach((f, idx) => {
        const t = now + 0.32 + idx * 0.11 + Math.random() * 0.04
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, t)
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, t + 0.25)
        g.gain.setValueAtTime(0.18, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.32)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.35)
      })
      ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(f, now + 0.4 + i * 0.04)
        g.gain.setValueAtTime(0.16, now + 0.4 + i * 0.04)
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.4)
        osc.connect(g).connect(ctx.destination)
        osc.start(now + 0.4 + i * 0.04)
        osc.stop(now + 1.45)
      })
    } else if (skin === 'nuke_table') {
      // Warning siren -> missile whistle -> massive nuclear sub-bass boom
      const siren = ctx.createOscillator()
      const sg = ctx.createGain()
      siren.type = 'sawtooth'
      siren.frequency.setValueAtTime(480, now)
      siren.frequency.linearRampToValueAtTime(760, now + 0.22)
      siren.frequency.linearRampToValueAtTime(460, now + 0.42)
      sg.gain.setValueAtTime(0.18, now)
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.46)
      siren.connect(sg).connect(ctx.destination)
      siren.start(now)
      siren.stop(now + 0.48)

      const boom = ctx.createOscillator()
      const bg = ctx.createGain()
      boom.type = 'sine'
      boom.frequency.setValueAtTime(105, now + 0.56)
      boom.frequency.exponentialRampToValueAtTime(22, now + 2.1)
      bg.gain.setValueAtTime(0.88, now + 0.56)
      bg.gain.exponentialRampToValueAtTime(0.001, now + 2.2)
      boom.connect(bg).connect(ctx.destination)
      boom.start(now + 0.56)
      boom.stop(now + 2.25)
      makeNoise(1.8, 0.55, now + 0.56, 'lowpass', 520, 0.78)
    } else if (skin === 'shadow_monarch') {
      // Dark sub-drone + icy eye glint + katana slash + deep bass drop
      const drone = ctx.createOscillator()
      const dg = ctx.createGain()
      drone.type = 'sawtooth'
      drone.frequency.setValueAtTime(55, now)
      drone.frequency.exponentialRampToValueAtTime(38, now + 1.1)
      dg.gain.setValueAtTime(0.22, now)
      dg.gain.exponentialRampToValueAtTime(0.001, now + 1.2)
      drone.connect(dg).connect(ctx.destination)
      drone.start(now)
      drone.stop(now + 1.25)

      // Ice-blue eye glint chime
      const glint = ctx.createOscillator()
      const gg = ctx.createGain()
      glint.type = 'sine'
      glint.frequency.setValueAtTime(1975, now + 0.45)
      glint.frequency.exponentialRampToValueAtTime(1318, now + 0.85)
      gg.gain.setValueAtTime(0.22, now + 0.45)
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.9)
      glint.connect(gg).connect(ctx.destination)
      glint.start(now + 0.45)
      glint.stop(now + 0.92)

      // Blade slash + dark bass drop
      makeNoise(0.45, 0.12, now + 0.92, 'highpass', 1600, 0.55)
      const drop = ctx.createOscillator()
      const drg = ctx.createGain()
      drop.type = 'sine'
      drop.frequency.setValueAtTime(125, now + 0.95)
      drop.frequency.exponentialRampToValueAtTime(28, now + 1.8)
      drg.gain.setValueAtTime(0.7, now + 0.95)
      drg.gain.exponentialRampToValueAtTime(0.001, now + 1.85)
      drop.connect(drg).connect(ctx.destination)
      drop.start(now + 0.95)
      drop.stop(now + 1.9)
    } else if (skin === 'cosmic_burst') {
      // Gravity suction warp -> 0.15s silence -> colossal supernova boom + shimmering maj9 synth
      const warp = ctx.createOscillator()
      const wg = ctx.createGain()
      warp.type = 'sine'
      warp.frequency.setValueAtTime(420, now)
      warp.frequency.exponentialRampToValueAtTime(52, now + 0.62)
      wg.gain.setValueAtTime(0.32, now)
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.64)
      warp.connect(wg).connect(ctx.destination)
      warp.start(now)
      warp.stop(now + 0.65)

      // Supernova eruption after 0.15s dead silence (at now + 0.80s)
      const nova = ctx.createOscillator()
      const ng = ctx.createGain()
      nova.type = 'sine'
      nova.frequency.setValueAtTime(130, now + 0.8)
      nova.frequency.exponentialRampToValueAtTime(24, now + 2.3)
      ng.gain.setValueAtTime(0.85, now + 0.8)
      ng.gain.exponentialRampToValueAtTime(0.001, now + 2.35)
      nova.connect(ng).connect(ctx.destination)
      nova.start(now + 0.8)
      nova.stop(now + 2.4)
      makeNoise(1.4, 0.45, now + 0.8, 'bandpass', 900, 0.55)

      // Cosmic Maj9 shimmer chord
      ;[261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 1046.5].forEach((f, idx) => {
        const s = ctx.createOscillator()
        const sg = ctx.createGain()
        s.type = idx % 2 === 0 ? 'triangle' : 'sine'
        s.frequency.setValueAtTime(f, now + 0.84 + idx * 0.04)
        sg.gain.setValueAtTime(0.14, now + 0.84 + idx * 0.04)
        sg.gain.exponentialRampToValueAtTime(0.001, now + 2.6)
        s.connect(sg).connect(ctx.destination)
        s.start(now + 0.84 + idx * 0.04)
        s.stop(now + 2.65)
      })
    } else if (skin === 'bubble_pop') {
      // Rising bubbly pops -> giant POP -> sparkling harp arpeggio
      ;[0.08, 0.22, 0.36, 0.52].forEach((off, idx) => {
        const t = now + off
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        const base = 360 + idx * 140
        osc.frequency.setValueAtTime(base, t)
        osc.frequency.exponentialRampToValueAtTime(base * 2.4, t + 0.09)
        g.gain.setValueAtTime(0.01, t)
        g.gain.linearRampToValueAtTime(idx === 3 ? 0.42 : 0.22, t + 0.015)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.15)
      })
      ;[523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093].forEach((f, idx) => {
        const t = now + 0.54 + idx * 0.055
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, t)
        g.gain.setValueAtTime(0.16, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.7)
      })
    } else if (skin === 'sakura_magic') {
      // Magical girl music-box transformation shimmer + triumphant sparkle chord
      ;[659.25, 783.99, 987.77, 1318.5, 1567.98, 1975.53, 2637.02].forEach((f, idx) => {
        const t = now + 0.12 + idx * 0.065
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(f, t)
        g.gain.setValueAtTime(0.18, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.85)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.9)
      })
      ;[523.25, 659.25, 783.99, 1046.5].forEach((f) => {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, now + 0.52)
        g.gain.setValueAtTime(0.14, now + 0.52)
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.1)
        osc.connect(g).connect(ctx.destination)
        osc.start(now + 0.52)
        osc.stop(now + 2.15)
      })
    } else if (skin === 'neon_hk') {
      // HK neon buzz hum + retro synth fanfare chord
      ;[392, 493.88, 587.33, 783.99, 987.77].forEach((f, idx) => {
        const t = now + idx * 0.08
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(f, t)
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(1800, t)
        g.gain.setValueAtTime(0.14, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.9)
        osc.connect(lp).connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.95)
      })
      makeNoise(0.55, 0.18, now + 0.35, 'bandpass', 1400, 0.32)
    } else if (skin === 'cyber_overload') {
      // Cyberpunk glitch arpeggio + deep EMP laser drop
      ;[880, 1760, 660, 1320, 2640].forEach((f, idx) => {
        const t = now + idx * 0.055
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'square'
        osc.frequency.setValueAtTime(f, t)
        g.gain.setValueAtTime(0.12, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.1)
      })
      const drop = ctx.createOscillator()
      const dg = ctx.createGain()
      drop.type = 'sawtooth'
      drop.frequency.setValueAtTime(220, now + 0.35)
      drop.frequency.exponentialRampToValueAtTime(32, now + 1.35)
      dg.gain.setValueAtTime(0.45, now + 0.35)
      dg.gain.exponentialRampToValueAtTime(0.001, now + 1.4)
      drop.connect(dg).connect(ctx.destination)
      drop.start(now + 0.35)
      drop.stop(now + 1.45)
    } else if (skin === 'ink_taiji') {
      // Kung-fu guzheng pentatonic sweep + colossal golden dragon seal gong
      ;[293.66, 329.63, 440, 523.25, 587.33, 880].forEach((f, idx) => {
        const t = now + idx * 0.06
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(f, t)
        g.gain.setValueAtTime(0.2, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.75)
        osc.connect(g).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.8)
      })
      const gong = ctx.createOscillator()
      const gg = ctx.createGain()
      gong.type = 'sine'
      gong.frequency.setValueAtTime(145, now + 0.45)
      gong.frequency.exponentialRampToValueAtTime(38, now + 1.9)
      gg.gain.setValueAtTime(0.8, now + 0.45)
      gg.gain.exponentialRampToValueAtTime(0.001, now + 1.95)
      gong.connect(gg).connect(ctx.destination)
      gong.start(now + 0.45)
      gong.stop(now + 2.0)
    } else if (skin === 'casino_jackpot') {
      // Slot machine 777 jackpot bell cascade + triumphant brass triad!
      for (let k = 0; k < 10; k++) {
        const t = now + k * 0.075
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'sine'
        o.frequency.setValueAtTime(k % 2 === 0 ? 1568 : 2093, t)
        g.gain.setValueAtTime(0.18, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18)
        o.connect(g).connect(ctx.destination)
        o.start(t)
        o.stop(t + 0.2)
      }
      ;[523.25, 659.25, 783.99, 1046.5].forEach((f) => {
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'triangle'
        o.frequency.setValueAtTime(f, now + 0.5)
        g.gain.setValueAtTime(0.16, now + 0.5)
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.9)
        o.connect(g).connect(ctx.destination)
        o.start(now + 0.5)
        o.stop(now + 1.95)
      })
    } else if (skin === 'lucky_cat') {
      // Cute meow slide + lucky cat collar bell jingles + coin shower!
      const meow = ctx.createOscillator()
      const mg = ctx.createGain()
      meow.type = 'triangle'
      meow.frequency.setValueAtTime(620, now)
      meow.frequency.exponentialRampToValueAtTime(1080, now + 0.16)
      meow.frequency.exponentialRampToValueAtTime(760, now + 0.36)
      mg.gain.setValueAtTime(0.24, now)
      mg.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
      meow.connect(mg).connect(ctx.destination)
      meow.start(now)
      meow.stop(now + 0.45)
      ;[1760, 2349, 2637, 3136, 3520].forEach((f, idx) => {
        const t = now + 0.35 + idx * 0.07
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'sine'
        o.frequency.setValueAtTime(f, t)
        g.gain.setValueAtTime(0.18, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.32)
        o.connect(g).connect(ctx.destination)
        o.start(t)
        o.stop(t + 0.35)
      })
    }

    setTimeout(() => ctx.close().catch(() => {}), 3000)
  } catch {
    // ignore audio restrictions
  }
}

/**
 * 60fps HTML5 Canvas 2D Arcade Ultimate Win FX Renderer.
 * Renders all 6 custom-choreographed 3-stage cutscenes with hitstop, camera shake,
 * additive glow, and real physics particles.
 */
export function WinFxCanvas({ skin, muted }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    playSkinWinSound(skin, muted)
  }, [skin, muted])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
      const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      return { w, h }
    }

    let { w, h } = resize()
    const onResize = () => {
      const s = resize()
      w = s.w
      h = s.h
    }
    window.addEventListener('resize', onResize)

    const cx = () => w * 0.5
    const cy = () => h * 0.48
    const startTime = performance.now()
    let prevTime = startTime

    // Pre-seed procedural structures per skin
    const particles: Particle[] = []
    let burstDone = false
    let boltCache: BoltSegment[] = []
    let lastBoltRebuild = 0

    // Pre-seed cracks for default lightning
    const crackRays = Array.from({ length: 10 }, (_, i) => {
      const baseAngle = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
      const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }]
      let dist = 0
      for (let s = 0; s < 5; s++) {
        dist += 35 + Math.random() * 55
        const a = baseAngle + (Math.random() - 0.5) * 0.22
        pts.push({ x: Math.cos(a) * dist, y: Math.sin(a) * dist })
      }
      return pts
    })

    // Pre-seed cosmic stars for singularity suction
    const suctionStars = Array.from({ length: 95 }, () => {
      const angle = Math.random() * Math.PI * 2
      const dist = 120 + Math.random() * Math.max(w, h) * 0.65
      return {
        angle,
        dist,
        speed: 0.7 + Math.random() * 1.1,
        size: 1.4 + Math.random() * 2.4,
        hue: 190 + Math.random() * 140,
      }
    })

    const spawnBurst = () => {
      const centerX = cx()
      const centerY = cy()
      if (skin === 'default') {
        for (let i = 0; i < 48; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 180 + Math.random() * 540
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 90,
            size: 5 + Math.random() * 11,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 1.2 + Math.random() * 1.1,
            color: i % 3 === 0 ? '#7ef9ff' : i % 3 === 1 ? '#a855f7' : '#334155',
            kind: i % 3 === 2 ? 'shard' : 'spark',
          })
        }
      } else if (skin === 'dragon_ascend') {
        for (let i = 0; i < 72; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 60 + Math.random() * 340
          particles.push({
            x: centerX + (Math.random() - 0.5) * 140,
            y: centerY + (Math.random() - 0.5) * 140,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 120,
            size: 5 + Math.random() * 8,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 7,
            life: 0,
            maxLife: 1.6 + Math.random() * 1.2,
            color: i % 2 === 0 ? '#facc15' : '#34d399',
            kind: 'scale',
          })
        }
      } else if (skin === 'golden_rain') {
        for (let i = 0; i < 88; i++) {
          particles.push({
            x: Math.random() * w,
            y: -20 - Math.random() * h * 0.75,
            vx: (Math.random() - 0.5) * 110,
            vy: 220 + Math.random() * 360,
            size: i % 4 === 0 ? 15 + Math.random() * 6 : 9 + Math.random() * 6,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 10,
            life: 0,
            maxLife: 3.1,
            color: i % 3 === 0 ? '#fef08a' : '#f59e0b',
            kind: i % 4 === 0 ? 'ingot' : 'coin',
            phase: Math.random() * Math.PI * 2,
            bounces: 0,
          })
        }
      } else if (skin === 'nuke_table') {
        for (let i = 0; i < 75; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 220 + Math.random() * 620
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 120,
            size: 5 + Math.random() * 12,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 15,
            life: 0,
            maxLife: 1.5 + Math.random() * 1.1,
            color: i % 3 === 0 ? '#fde047' : i % 3 === 1 ? '#f97316' : '#dc2626',
            kind: i % 2 === 0 ? 'shard' : 'ember',
          })
        }
      } else if (skin === 'shadow_monarch') {
        for (let i = 0; i < 65; i++) {
          particles.push({
            x: Math.random() * w,
            y: h * (0.45 + Math.random() * 0.55),
            vx: (Math.random() - 0.5) * 90,
            vy: -(90 + Math.random() * 240),
            size: 4 + Math.random() * 9,
            rot: 0,
            vrot: 0,
            life: 0,
            maxLife: 1.5 + Math.random() * 1.2,
            color: i % 3 === 0 ? '#38bdf8' : '#9333ea',
            kind: 'ember',
          })
        }
      } else if (skin === 'cosmic_burst') {
        for (let i = 0; i < 135; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 160 + Math.random() * 760
          const palette = ['#fef08a', '#38bdf8', '#f472b6', '#c084fc', '#ffffff']
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.2 + Math.random() * 4.5,
            rot: ang,
            vrot: 0,
            life: 0,
            maxLife: 1.5 + Math.random() * 1.3,
            color: palette[i % palette.length],
            kind: 'star',
          })
        }
      } else if (skin === 'bubble_pop') {
        const colors = [
          'rgba(56, 189, 248, 0.45)',
          'rgba(244, 114, 182, 0.45)',
          'rgba(192, 132, 252, 0.45)',
          'rgba(253, 224, 71, 0.42)',
        ]
        for (let i = 0; i < 68; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 120 + Math.random() * 440
          particles.push({
            x: centerX + (Math.random() - 0.5) * 60,
            y: centerY + (Math.random() - 0.5) * 60,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 70,
            size: i % 3 === 0 ? 12 + Math.random() * 18 : 3 + Math.random() * 6,
            rot: 0,
            vrot: 0,
            life: 0,
            maxLife: 1.5 + Math.random() * 1.3,
            color: i % 3 === 0 ? colors[i % colors.length] : '#ffffff',
            kind: i % 3 === 0 ? 'bubble' : 'spark',
            phase: Math.random() * Math.PI * 2,
          })
        }
      } else if (skin === 'sakura_magic') {
        const pinks = ['#f472b6', '#f9a8d4', '#fbcfe8', '#fde047', '#ec4899']
        for (let i = 0; i < 78; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 90 + Math.random() * 390
          particles.push({
            x: centerX + (Math.random() - 0.5) * 100,
            y: centerY + (Math.random() - 0.5) * 100,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 140,
            size: 6 + Math.random() * 9,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 7,
            life: 0,
            maxLife: 1.7 + Math.random() * 1.2,
            color: pinks[i % pinks.length],
            kind: i % 3 === 0 ? 'heart' : 'petal',
            phase: Math.random() * Math.PI * 2,
          })
        }
      } else if (skin === 'neon_hk') {
        const neonCols = ['#f43f5e', '#22d3ee', '#34d399', '#fde047', '#f472b6']
        for (let i = 0; i < 88; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 160 + Math.random() * 580
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 3 + Math.random() * 6,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 12,
            life: 0,
            maxLife: 1.4 + Math.random() * 1.1,
            color: neonCols[i % neonCols.length],
            kind: i % 3 === 0 ? 'shard' : 'spark',
          })
        }
      } else if (skin === 'cyber_overload') {
        const cyberCols = ['#22d3ee', '#a855f7', '#ec4899', '#ffffff']
        for (let i = 0; i < 110; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 200 + Math.random() * 680
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.5 + Math.random() * 6,
            rot: ang,
            vrot: (Math.random() - 0.5) * 16,
            life: 0,
            maxLife: 1.2 + Math.random() * 1.0,
            color: cyberCols[i % cyberCols.length],
            kind: i % 2 === 0 ? 'star' : 'shard',
          })
        }
      } else if (skin === 'ink_taiji') {
        for (let i = 0; i < 95; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 150 + Math.random() * 560
          particles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 80,
            size: 5 + Math.random() * 11,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 10,
            life: 0,
            maxLife: 1.5 + Math.random() * 1.2,
            color: i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#111827' : '#f8fafc',
            kind: i % 2 === 0 ? 'scale' : 'spark',
          })
        }
      } else if (skin === 'casino_jackpot') {
        const chipCols = ['#ef4444', '#facc15', '#10b981', '#f8fafc', '#fde047']
        for (let i = 0; i < 115; i++) {
          const isTopRain = i < 55
          particles.push({
            x: isTopRain ? Math.random() * w : centerX + (Math.random() - 0.5) * 80,
            y: isTopRain ? -20 - Math.random() * 180 : centerY,
            vx: isTopRain ? (Math.random() - 0.5) * 120 : (Math.random() - 0.5) * 620,
            vy: isTopRain ? 180 + Math.random() * 340 : -(220 + Math.random() * 460),
            size: 9 + Math.random() * 10,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 12,
            life: 0,
            maxLife: 2.1 + Math.random() * 0.9,
            color: chipCols[i % chipCols.length],
            kind: i % 3 === 0 ? 'coin' : 'ingot',
            bounces: 0,
          })
        }
      } else if (skin === 'lucky_cat') {
        for (let i = 0; i < 95; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 160 + Math.random() * 520
          particles.push({
            x: centerX + (Math.random() - 0.5) * 60,
            y: centerY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 200,
            size: 10 + Math.random() * 10,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 10,
            life: 0,
            maxLife: 2.0 + Math.random() * 0.9,
            color: i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#fb7185' : '#fef08a',
            kind: i % 2 === 0 ? 'coin' : 'spark',
            bounces: 0,
          })
        }
      }
    }

    const render = (now: number) => {
      const t = (now - startTime) / 1000
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      ctx.save()
      ctx.clearRect(0, 0, w, h)

      // Global fade-out near end (2.85s..3.25s)
      const masterAlpha = t > 2.85 ? Math.max(0, 1 - (t - 2.85) / 0.4) : 1
      ctx.globalAlpha = masterAlpha

      // Camera shake calculation during climax
      let shakeAmp = 0
      if (skin === 'default' && t > 0.42 && t < 1.15) shakeAmp = 14 * (1 - (t - 0.42) / 0.73)
      if (skin === 'dragon_ascend' && t > 0.5 && t < 1.35) shakeAmp = 9 * (1 - (t - 0.5) / 0.85)
      if (skin === 'nuke_table' && t > 0.58 && t < 1.75) shakeAmp = 22 * (1 - (t - 0.58) / 1.17)
      if (skin === 'shadow_monarch' && t > 0.94 && t < 1.5) shakeAmp = 15 * (1 - (t - 0.94) / 0.56)
      if (skin === 'cosmic_burst' && t > 0.8 && t < 1.65) shakeAmp = 18 * (1 - (t - 0.8) / 0.85)
      if (shakeAmp > 0.5) {
        ctx.translate((Math.random() - 0.5) * shakeAmp * 2, (Math.random() - 0.5) * shakeAmp * 2)
      }

      const centerX = cx()
      const centerY = cy()

      // ===== 1. DEFAULT: 經典雷電裂枱 =====
      if (skin === 'default') {
        // Stage 1: Dark storm clouds
        const darkAlpha = Math.min(0.76, t * 2.1)
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.75)
        bg.addColorStop(0, `rgba(30, 27, 75, ${darkAlpha * 0.65})`)
        bg.addColorStop(1, `rgba(2, 6, 23, ${darkAlpha})`)
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Stage 2: 3 forked lightning bolts + Hitstop flash + spiderweb cracks
        if (t >= 0.38 && t <= 1.35) {
          if (now - lastBoltRebuild > 75) {
            lastBoltRebuild = now
            boltCache = []
            generateBolt(centerX - 95, 0, centerX, centerY, 90, 4, 4.5, boltCache)
            generateBolt(centerX + 15, 0, centerX, centerY, 100, 4, 6.5, boltCache)
            generateBolt(centerX + 105, 0, centerX, centerY, 90, 4, 4.5, boltCache)
          }
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const boltFade = t > 0.9 ? Math.max(0, 1 - (t - 0.9) / 0.45) : 1
          for (const seg of boltCache) {
            ctx.strokeStyle = `rgba(139, 92, 246, ${0.75 * boltFade})`
            ctx.lineWidth = seg.width * 2.8
            ctx.beginPath()
            ctx.moveTo(seg.x1, seg.y1)
            ctx.lineTo(seg.x2, seg.y2)
            ctx.stroke()

            ctx.strokeStyle = `rgba(224, 242, 254, ${0.98 * boltFade})`
            ctx.lineWidth = seg.width * 0.9
            ctx.beginPath()
            ctx.moveTo(seg.x1, seg.y1)
            ctx.lineTo(seg.x2, seg.y2)
            ctx.stroke()
          }
          ctx.restore()
        }

        if (t >= 0.46 && !burstDone) {
          burstDone = true
          spawnBurst()
        }

        // Spiderweb glowing cracks radiating from center
        if (t >= 0.46) {
          const crackProg = Math.min(1, (t - 0.46) / 0.25)
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.translate(centerX, centerY)
          for (const ray of crackRays) {
            ctx.beginPath()
            ctx.moveTo(0, 0)
            const count = Math.max(2, Math.floor(ray.length * crackProg))
            for (let i = 1; i < count; i++) ctx.lineTo(ray[i].x, ray[i].y)
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)'
            ctx.lineWidth = 3.2
            ctx.stroke()
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
            ctx.lineWidth = 1.1
            ctx.stroke()
          }
          ctx.restore()
        }

        // Hitstop white-out flash
        if (t >= 0.44 && t <= 0.62) {
          const fl = 1 - Math.abs(t - 0.51) / 0.11
          ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, fl) * 0.85})`
          ctx.fillRect(-30, -30, w + 60, h + 60)
        }
      }

      // ===== 2. DRAGON ASCEND: 天龍降世 =====
      else if (skin === 'dragon_ascend') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.8)
        bg.addColorStop(0, 'rgba(6, 78, 59, 0.72)')
        bg.addColorStop(1, 'rgba(2, 20, 18, 0.86)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Rotating emerald-gold arcane summoning circle
        const ringScale = Math.min(1, t / 0.45)
        const baseR = Math.min(w, h) * 0.34 * ringScale
        ctx.save()
        ctx.translate(centerX, centerY)
        ctx.globalCompositeOperation = 'lighter'
        ctx.rotate(t * 1.4)
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.82)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(0, 0, baseR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(0, 0, baseR * 0.78, 0, Math.PI * 2)
        ctx.stroke()
        // 8-point mystic star
        for (let k = 0; k < 8; k++) {
          const a1 = (k / 8) * Math.PI * 2
          const a2 = ((k + 3) / 8) * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(Math.cos(a1) * baseR * 0.78, Math.sin(a1) * baseR * 0.78)
          ctx.lineTo(Math.cos(a2) * baseR * 0.78, Math.sin(a2) * baseR * 0.78)
          ctx.stroke()
        }
        ctx.restore()

        // Rising Emerald-Gold Sinusoidal Dragon (28 articulated segments)
        if (t >= 0.25) {
          const dProg = Math.min(1.5, (t - 0.25) / 1.35)
          const segCount = 28
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          for (let s = segCount - 1; s >= 0; s--) {
            const sp = dProg - s * 0.032
            if (sp < 0) continue
            const y = h + 60 - sp * (h * 0.92)
            const sway = Math.sin(sp * 7.5 + t * 4) * Math.min(w * 0.28, 130) * (1 - sp * 0.25)
            const x = centerX + sway
            const rad = s === 0 ? 28 : Math.max(6, (1 - s / segCount) * 24)

            // Outer emerald glow
            const g = ctx.createRadialGradient(x, y, 2, x, y, rad * 1.9)
            g.addColorStop(0, s === 0 ? 'rgba(254, 240, 138, 1)' : 'rgba(52, 211, 153, 0.95)')
            g.addColorStop(0.55, 'rgba(16, 185, 129, 0.6)')
            g.addColorStop(1, 'rgba(16, 185, 129, 0)')
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.arc(x, y, rad * 1.9, 0, Math.PI * 2)
            ctx.fill()

            // Golden spine scale
            ctx.fillStyle = s % 2 === 0 ? '#fde047' : '#34d399'
            ctx.beginPath()
            ctx.arc(x, y, rad * 0.65, 0, Math.PI * 2)
            ctx.fill()

            // Dragon Head details (horns, blazing eyes, whiskers & dragon breath!)
            if (s === 0) {
              // Horns
              ctx.strokeStyle = '#fde047'
              ctx.lineWidth = 4
              ctx.beginPath()
              ctx.moveTo(x - 10, y - 14)
              ctx.lineTo(x - 28, y - 42)
              ctx.moveTo(x + 10, y - 14)
              ctx.lineTo(x + 28, y - 42)
              ctx.stroke()

              // Blazing golden eyes
              ctx.fillStyle = '#ffffff'
              ctx.shadowColor = '#facc15'
              ctx.shadowBlur = 16
              ctx.beginPath()
              ctx.ellipse(x - 10, y - 4, 5, 3, -0.3, 0, Math.PI * 2)
              ctx.ellipse(x + 10, y - 4, 5, 3, 0.3, 0, Math.PI * 2)
              ctx.fill()
              ctx.shadowBlur = 0

              // Sweeping golden-jade dragon breath cone during climax
              if (t >= 0.65 && t <= 1.65) {
                const breathAlpha = Math.sin(((t - 0.65) / 1.0) * Math.PI)
                const br = ctx.createRadialGradient(x, y - 20, 8, x, y - 140, 220)
                br.addColorStop(0, `rgba(254, 240, 138, ${0.85 * breathAlpha})`)
                br.addColorStop(0.5, `rgba(52, 211, 153, ${0.55 * breathAlpha})`)
                br.addColorStop(1, 'rgba(16, 185, 129, 0)')
                ctx.fillStyle = br
                ctx.beginPath()
                ctx.arc(x, y - 90, 220, 0, Math.PI * 2)
                ctx.fill()
              }
            }
          }
          ctx.restore()
        }

        if (t >= 0.62 && !burstDone) {
          burstDone = true
          spawnBurst()
        }
      }

      // ===== 3. GOLDEN RAIN: 黃金暴雨 =====
      else if (skin === 'golden_rain') {
        const bg = ctx.createLinearGradient(0, 0, 0, h)
        bg.addColorStop(0, 'rgba(120, 53, 15, 0.78)')
        bg.addColorStop(0.5, 'rgba(30, 18, 6, 0.72)')
        bg.addColorStop(1, 'rgba(15, 10, 4, 0.84)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Top Golden Vault Rift + Volumetric God Rays
        const riftW = Math.min(w * 0.82, (t / 0.4) * w * 0.82)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        const riftGrad = ctx.createRadialGradient(centerX, 26, 8, centerX, 26, Math.max(40, riftW * 0.65))
        riftGrad.addColorStop(0, 'rgba(254, 249, 195, 0.98)')
        riftGrad.addColorStop(0.4, 'rgba(250, 204, 21, 0.65)')
        riftGrad.addColorStop(1, 'rgba(217, 119, 6, 0)')
        ctx.fillStyle = riftGrad
        ctx.fillRect(0, 0, w, h * 0.45)

        // God rays
        for (let r = -3; r <= 3; r++) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.09)'
          ctx.beginPath()
          ctx.moveTo(centerX + r * 28, 0)
          ctx.lineTo(centerX + r * 135 - 40, h)
          ctx.lineTo(centerX + r * 135 + 40, h)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()

        if (t >= 0.22 && !burstDone) {
          burstDone = true
          spawnBurst()
        }
      }

      // ===== 4. NUKE TABLE: 核爆牌枱 =====
      else if (skin === 'nuke_table') {
        if (t < 0.58) {
          // Stage 1: Red-black nuclear warning strobe + rotating tactical crosshair + falling warhead
          const pulse = 0.5 + 0.5 * Math.sin(t * 28)
          ctx.fillStyle = `rgba(${Math.round(110 + pulse * 95)}, 8, 8, 0.65)`
          ctx.fillRect(-30, -30, w + 60, h + 60)

          // Crosshair
          ctx.save()
          ctx.translate(centerX, centerY)
          ctx.rotate(t * 2.5)
          ctx.strokeStyle = '#fde047'
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(0, 0, 72 - t * 40, 0, Math.PI * 2)
          ctx.stroke()
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2
            ctx.beginPath()
            ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20)
            ctx.lineTo(Math.cos(a) * 90, Math.sin(a) * 90)
            ctx.stroke()
          }
          ctx.restore()

          // Falling tactical warhead (0.28s..0.58s)
          if (t >= 0.28) {
            const dropP = (t - 0.28) / 0.3
            const wy = -40 + dropP * (centerY + 40)
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            const trail = ctx.createLinearGradient(centerX, wy - 160, centerX, wy)
            trail.addColorStop(0, 'rgba(251, 146, 60, 0)')
            trail.addColorStop(1, 'rgba(254, 240, 138, 0.95)')
            ctx.strokeStyle = trail
            ctx.lineWidth = 10
            ctx.beginPath()
            ctx.moveTo(centerX, wy - 160)
            ctx.lineTo(centerX, wy)
            ctx.stroke()
            ctx.fillStyle = '#ffffff'
            ctx.beginPath()
            ctx.arc(centerX, wy, 10, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        } else {
          // Stage 2 & 3: Blinding hitstop -> Giant orange-crimson mushroom cloud + dual shockwaves
          const nt = t - 0.58
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          ctx.fillStyle = 'rgba(24, 6, 4, 0.82)'
          ctx.fillRect(-30, -30, w + 60, h + 60)

          // Dual supersonic shockwave rings
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ;[0, 0.16].forEach((delay, idx) => {
            const rt = nt - delay
            if (rt > 0 && rt < 1.1) {
              const rad = rt * Math.max(w, h) * 0.95
              const alpha = Math.max(0, 1 - rt / 1.1)
              ctx.strokeStyle = idx === 0 ? `rgba(254, 240, 138, ${alpha})` : `rgba(249, 115, 22, ${alpha * 0.85})`
              ctx.lineWidth = 14 * alpha
              ctx.beginPath()
              ctx.arc(centerX, centerY, rad, 0, Math.PI * 2)
              ctx.stroke()
            }
          })

          // Rising Mushroom Cloud (stem + rolling toroidal cap)
          const rise = Math.min(1, nt / 1.15)
          const stemH = rise * h * 0.36
          const capY = centerY + 60 - stemH
          const capRx = 55 + rise * 145
          const capRy = 35 + rise * 78

          // Stem
          const stemGrad = ctx.createLinearGradient(centerX - 35, capY, centerX + 35, centerY + 80)
          stemGrad.addColorStop(0, 'rgba(251, 146, 60, 0.88)')
          stemGrad.addColorStop(0.5, 'rgba(220, 38, 38, 0.72)')
          stemGrad.addColorStop(1, 'rgba(69, 10, 10, 0.5)')
          ctx.fillStyle = stemGrad
          ctx.fillRect(centerX - 28 * (1 + rise * 0.4), capY + 10, 56 * (1 + rise * 0.4), stemH)

          // Glowing Toroidal Mushroom Cap
          const capGrad = ctx.createRadialGradient(centerX, capY, 12, centerX, capY, capRx * 1.15)
          capGrad.addColorStop(0, 'rgba(255, 255, 224, 0.98)')
          capGrad.addColorStop(0.35, 'rgba(250, 204, 21, 0.9)')
          capGrad.addColorStop(0.7, 'rgba(234, 88, 12, 0.78)')
          capGrad.addColorStop(1, 'rgba(153, 27, 27, 0)')
          ctx.fillStyle = capGrad
          ctx.beginPath()
          ctx.ellipse(centerX, capY, capRx, capRy, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()

          // Blinding Hitstop Whiteout (0..0.16s after impact)
          if (nt < 0.18) {
            ctx.fillStyle = `rgba(255, 251, 235, ${Math.max(0, 1 - nt / 0.18)})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== 5. SHADOW MONARCH: 暗影君王・唔好意思又賺一筆 =====
      else if (skin === 'shadow_monarch') {
        // Dark violet shadow domain
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.8)
        bg.addColorStop(0, 'rgba(46, 16, 101, 0.84)')
        bg.addColorStop(0.65, 'rgba(12, 6, 28, 0.92)')
        bg.addColorStop(1, 'rgba(2, 2, 10, 0.96)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Stage 1-2: Piercing Glowing Ice-Blue Monarch Eyes opening in darkness (0.3s..1.4s)
        if (t >= 0.28 && t <= 1.65) {
          const openP = Math.min(1, (t - 0.28) / 0.22)
          const fadeP = t > 1.25 ? Math.max(0, 1 - (t - 1.25) / 0.4) : 1
          const eyeY = centerY - 68
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = masterAlpha * fadeP
          ;[-56, 56].forEach((dx) => {
            const ex = centerX + dx
            // Outer cyan aura + drifting energy trail
            const eg = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 44)
            eg.addColorStop(0, 'rgba(224, 242, 254, 1)')
            eg.addColorStop(0.4, 'rgba(56, 189, 248, 0.85)')
            eg.addColorStop(1, 'rgba(124, 58, 237, 0)')
            ctx.fillStyle = eg
            ctx.beginPath()
            ctx.arc(ex, eyeY, 44, 0, Math.PI * 2)
            ctx.fill()

            // Sharp slanted eye core
            ctx.fillStyle = '#ffffff'
            ctx.beginPath()
            ctx.ellipse(ex, eyeY, 24, Math.max(1.5, 9 * openP), dx < 0 ? 0.22 : -0.22, 0, Math.PI * 2)
            ctx.fill()

            // Trailing blue flame streak
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)'
            ctx.lineWidth = 4
            ctx.beginPath()
            ctx.moveTo(ex, eyeY)
            ctx.quadraticCurveTo(ex + dx * 1.1, eyeY - 22, ex + dx * 1.85, eyeY - 52 - Math.sin(t * 14) * 8)
            ctx.stroke()
          })
          ctx.restore()
        }

        // Stage 2: Blazing Violet-Black Shadow Blade Cross-Slash at 0.92s
        if (t >= 0.92) {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const st = t - 0.92
          if (st < 0.75) {
            const slashProg = Math.min(1, st / 0.14)
            const slashFade = st > 0.2 ? Math.max(0, 1 - (st - 0.2) / 0.55) : 1
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            const x1 = w * 0.06
            const y1 = h * 0.72
            const x2 = x1 + (w * 0.88) * slashProg
            const y2 = y1 - (h * 0.44) * slashProg
            ctx.strokeStyle = `rgba(168, 85, 247, ${0.9 * slashFade})`
            ctx.lineWidth = 28 * slashFade
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(x1, y1)
            ctx.lineTo(x2, y2)
            ctx.stroke()

            ctx.strokeStyle = `rgba(224, 242, 254, ${slashFade})`
            ctx.lineWidth = 8 * slashFade
            ctx.beginPath()
            ctx.moveTo(x1, y1)
            ctx.lineTo(x2, y2)
            ctx.stroke()
            ctx.restore()
          }

          // Rising Shadow Soldier Silhouettes from bottom in salute!
          const rise = Math.min(1, st / 0.55)
          const soldierCount = 7
          for (let i = 0; i < soldierCount; i++) {
            const sx = (w / (soldierCount + 1)) * (i + 1)
            const sh = (65 + (i % 3) * 18) * rise
            const sy = h - sh * 0.78
            ctx.fillStyle = 'rgba(15, 6, 36, 0.92)'
            ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)'
            ctx.lineWidth = 1.6
            // Cloaked silhouette + helmet
            ctx.beginPath()
            ctx.moveTo(sx - 24, h + 10)
            ctx.lineTo(sx - 16, sy + 14)
            ctx.lineTo(sx, sy - 10)
            ctx.lineTo(sx + 16, sy + 14)
            ctx.lineTo(sx + 24, h + 10)
            ctx.closePath()
            ctx.fill()
            ctx.stroke()
            // Glowing cyan soldier eyes
            ctx.fillStyle = '#38bdf8'
            ctx.fillRect(sx - 6, sy + 6, 4, 2.5)
            ctx.fillRect(sx + 2, sy + 6, 4, 2.5)
          }
        }
      }

      // ===== 6. COSMIC BURST (SSR): 創世星爆 =====
      else if (skin === 'cosmic_burst') {
        if (t < 0.65) {
          // Stage 1: Singularity Black Hole sucking in starlight
          ctx.fillStyle = 'rgba(2, 4, 18, 0.88)'
          ctx.fillRect(-30, -30, w + 60, h + 60)

          const pull = t / 0.65
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          for (const st of suctionStars) {
            const curDist = Math.max(4, st.dist * (1 - pull * 0.92))
            const curAng = st.angle + pull * 2.4 * st.speed
            const sx = centerX + Math.cos(curAng) * curDist
            const sy = centerY + Math.sin(curAng) * curDist
            const prevDist = curDist + 24 * pull + 6
            const px = centerX + Math.cos(curAng - 0.08) * prevDist
            const py = centerY + Math.sin(curAng - 0.08) * prevDist
            ctx.strokeStyle = `hsla(${st.hue}, 95%, 78%, 0.85)`
            ctx.lineWidth = st.size
            ctx.beginPath()
            ctx.moveTo(px, py)
            ctx.lineTo(sx, sy)
            ctx.stroke()
          }
          // Glowing accretion disk collapsing
          const bhR = Math.max(8, 54 * (1 - pull * 0.72))
          const acc = ctx.createRadialGradient(centerX, centerY, bhR * 0.6, centerX, centerY, bhR * 2.6)
          acc.addColorStop(0, 'rgba(0, 0, 0, 1)')
          acc.addColorStop(0.45, 'rgba(168, 85, 247, 0.95)')
          acc.addColorStop(0.75, 'rgba(56, 189, 248, 0.65)')
          acc.addColorStop(1, 'rgba(0, 0, 0, 0)')
          ctx.fillStyle = acc
          ctx.beginPath()
          ctx.arc(centerX, centerY, bhR * 2.6, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()

          ctx.fillStyle = '#000000'
          ctx.beginPath()
          ctx.arc(centerX, centerY, bhR * 0.85, 0, Math.PI * 2)
          ctx.fill()
        } else if (t < 0.8) {
          // 0.15s Dramatic Pitch-Black Hitstop with tiny pinpoint singularity!
          ctx.fillStyle = '#000000'
          ctx.fillRect(-30, -30, w + 60, h + 60)
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(centerX, centerY, 5 + Math.sin((t - 0.65) * 60) * 2, 0, Math.PI * 2)
          ctx.fill()
        } else {
          // Stage 2-3: Genesis Supernova Prismatic Nebula + Dual Tilted Planetary Rings + Stardust!
          const nt = t - 0.8
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const bg = ctx.createRadialGradient(centerX, centerY, 10, centerX, centerY, Math.max(w, h) * 0.85)
          bg.addColorStop(0, 'rgba(88, 28, 135, 0.85)')
          bg.addColorStop(0.45, 'rgba(15, 23, 42, 0.88)')
          bg.addColorStop(1, 'rgba(2, 4, 16, 0.94)')
          ctx.fillStyle = bg
          ctx.fillRect(-30, -30, w + 60, h + 60)

          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          // Expanding Prismatic Nebula Core
          const nebR = Math.min(Math.max(w, h) * 0.62, 60 + nt * 380)
          const neb = ctx.createRadialGradient(centerX, centerY, 10, centerX, centerY, nebR)
          neb.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
          neb.addColorStop(0.22, 'rgba(254, 240, 138, 0.85)')
          neb.addColorStop(0.48, 'rgba(236, 72, 153, 0.62)')
          neb.addColorStop(0.75, 'rgba(56, 189, 248, 0.42)')
          neb.addColorStop(1, 'rgba(49, 46, 129, 0)')
          ctx.fillStyle = neb
          ctx.beginPath()
          ctx.arc(centerX, centerY, nebR, 0, Math.PI * 2)
          ctx.fill()

          // Dual tilted planetary shockwave rings
          ;[
            { tilt: -0.35, color: 'rgba(56, 189, 248, 0.9)', scale: 1.0 },
            { tilt: 0.45, color: 'rgba(244, 114, 182, 0.85)', scale: 0.78 },
          ].forEach((ring) => {
            const rad = nt * Math.max(w, h) * 0.88 * ring.scale
            const alpha = Math.max(0, 1 - nt / 1.35)
            if (alpha > 0.01) {
              ctx.save()
              ctx.translate(centerX, centerY)
              ctx.rotate(ring.tilt)
              ctx.strokeStyle = ring.color
              ctx.globalAlpha = masterAlpha * alpha
              ctx.lineWidth = 10 * alpha
              ctx.beginPath()
              ctx.ellipse(0, 0, rad, rad * 0.36, 0, 0, Math.PI * 2)
              ctx.stroke()
              ctx.restore()
            }
          })
          ctx.restore()

          // White supernova flash
          if (nt < 0.2) {
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - nt / 0.2) * 0.92})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== 7. BUBBLE POP: 夢幻彩泡爆發 =====
      else if (skin === 'bubble_pop') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(14, 116, 144, 0.68)')
        bg.addColorStop(0.55, 'rgba(88, 28, 135, 0.72)')
        bg.addColorStop(1, 'rgba(15, 23, 42, 0.85)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        if (t < 0.54) {
          // Stage 1: Giant iridescent bubble inflates in center while ambient bubbles rise!
          const p = t / 0.54
          const r = 38 + p * 98
          const wobble = Math.sin(t * 26) * 5
          ctx.save()
          const bgGrad = ctx.createRadialGradient(centerX - r * 0.3, centerY - r * 0.3, 6, centerX, centerY, r)
          bgGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)')
          bgGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.42)')
          bgGrad.addColorStop(0.75, 'rgba(244, 114, 182, 0.48)')
          bgGrad.addColorStop(1, 'rgba(192, 132, 252, 0.85)')
          ctx.fillStyle = bgGrad
          ctx.strokeStyle = '#e0f2fe'
          ctx.lineWidth = 4
          ctx.beginPath()
          ctx.ellipse(centerX, centerY, r + wobble, r - wobble * 0.7, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          // Specular highlight crescent
          ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
          ctx.beginPath()
          ctx.ellipse(centerX - r * 0.36, centerY - r * 0.36, r * 0.24, r * 0.12, -0.7, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        } else {
          // Stage 2-3: POP! Rainbow shockwave rings + sparkling water droplets & rainbow bubbles!
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const bt = t - 0.54
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ;[
            { delay: 0, color: 'rgba(56, 189, 248, ' },
            { delay: 0.1, color: 'rgba(244, 114, 182, ' },
            { delay: 0.2, color: 'rgba(253, 224, 71, ' },
          ].forEach((ring) => {
            const rt = bt - ring.delay
            if (rt > 0 && rt < 1.05) {
              const a = Math.max(0, 1 - rt / 1.05)
              const rad = 70 + rt * Math.max(w, h) * 0.82
              ctx.strokeStyle = `${ring.color}${a})`
              ctx.lineWidth = 10 * a
              ctx.beginPath()
              ctx.arc(centerX, centerY, rad, 0, Math.PI * 2)
              ctx.stroke()
            }
          })
          ctx.restore()
          if (bt < 0.14) {
            ctx.fillStyle = `rgba(240, 249, 255, ${Math.max(0, 1 - bt / 0.14) * 0.75})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== 8. SAKURA MAGIC: 櫻花魔法變身 =====
      else if (skin === 'sakura_magic') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(157, 23, 77, 0.78)')
        bg.addColorStop(0.55, 'rgba(80, 7, 36, 0.84)')
        bg.addColorStop(1, 'rgba(24, 6, 20, 0.92)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Stage 1: Spinning Pink Magical Crest
        const crestScale = Math.min(1, t / 0.45)
        const baseR = Math.min(w, h) * 0.34 * crestScale
        ctx.save()
        ctx.translate(centerX, centerY)
        ctx.globalCompositeOperation = 'lighter'
        ctx.rotate(t * 1.8)
        ctx.strokeStyle = 'rgba(249, 168, 212, 0.9)'
        ctx.lineWidth = 3.2
        ctx.beginPath()
        ctx.arc(0, 0, baseR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(0, 0, baseR * 0.76, 0, Math.PI * 2)
        ctx.stroke()
        // 5-petal sakura star inside magic circle
        for (let k = 0; k < 5; k++) {
          const a1 = (k / 5) * Math.PI * 2
          const a2 = ((k + 2) / 5) * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(Math.cos(a1) * baseR * 0.76, Math.sin(a1) * baseR * 0.76)
          ctx.lineTo(Math.cos(a2) * baseR * 0.76, Math.sin(a2) * baseR * 0.76)
          ctx.stroke()
        }
        ctx.restore()

        // Stage 2: Spiraling Pink Transformation Light Pillar + Ribbon Streams
        if (t >= 0.46) {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const mt = t - 0.46
          const pillarA = mt < 1.35 ? Math.sin(Math.min(1, mt / 1.35) * Math.PI) : 0
          if (pillarA > 0.01) {
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            const pw = 115 + Math.sin(t * 14) * 18
            const pil = ctx.createLinearGradient(centerX - pw, 0, centerX + pw, 0)
            pil.addColorStop(0, 'rgba(244, 114, 182, 0)')
            pil.addColorStop(0.35, `rgba(244, 114, 182, ${0.55 * pillarA})`)
            pil.addColorStop(0.5, `rgba(255, 255, 255, ${0.88 * pillarA})`)
            pil.addColorStop(0.65, `rgba(244, 114, 182, ${0.55 * pillarA})`)
            pil.addColorStop(1, 'rgba(244, 114, 182, 0)')
            ctx.fillStyle = pil
            ctx.fillRect(centerX - pw, 0, pw * 2, h)

            // Twin spiraling pink magical ribbons rising up the pillar
            for (let r = 0; r < 2; r++) {
              ctx.beginPath()
              for (let y = h; y >= 0; y -= 16) {
                const wave = Math.sin(y * 0.025 + t * 9 + r * Math.PI) * (58 + r * 14)
                if (y === h) ctx.moveTo(centerX + wave, y)
                else ctx.lineTo(centerX + wave, y)
              }
              ctx.strokeStyle = r === 0 ? `rgba(251, 207, 232, ${0.9 * pillarA})` : `rgba(253, 224, 71, ${0.75 * pillarA})`
              ctx.lineWidth = 4.5
              ctx.stroke()
            }
            ctx.restore()
          }
          if (mt < 0.16) {
            ctx.fillStyle = `rgba(253, 242, 248, ${Math.max(0, 1 - mt / 0.16) * 0.85})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== 9. NEON HK: 旺角霓虹爆燈 (SSR) =====
      else if (skin === 'neon_hk') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(76, 5, 25, 0.85)')
        bg.addColorStop(0.55, 'rgba(23, 18, 53, 0.9)')
        bg.addColorStop(1, 'rgba(6, 4, 18, 0.96)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Flickering HK neon signboard frames around perimeter
        const flicker = Math.sin(t * 28) > -0.6 ? 1 : 0.35
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        const signs = [
          { x: centerX - Math.min(w * 0.3, 175), y: centerY - 95, txt: '九龍雀館', col: '#f43f5e' },
          { x: centerX + Math.min(w * 0.3, 175), y: centerY - 95, txt: '旺角爆燈', col: '#22d3ee' },
          { x: centerX - Math.min(w * 0.28, 165), y: centerY + 105, txt: '食糊發財', col: '#34d399' },
          { x: centerX + Math.min(w * 0.28, 165), y: centerY + 105, txt: '大殺三方', col: '#fde047' },
        ]
        for (let i = 0; i < signs.length; i++) {
          const s = signs[i]
          const on = t > i * 0.09 ? flicker : 0
          if (on <= 0) continue
          ctx.save()
          ctx.globalAlpha = on * 0.92
          ctx.strokeStyle = s.col
          ctx.shadowColor = s.col
          ctx.shadowBlur = 20
          ctx.lineWidth = 3
          ctx.strokeRect(s.x - 58, s.y - 22, 116, 44)
          ctx.font = 'bold 20px sans-serif'
          ctx.fillStyle = '#ffffff'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(s.txt, s.x, s.y)
          ctx.restore()
        }

        if (t >= 0.42) {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const mt = t - 0.42
          const rad = mt * Math.max(w, h) * 0.9
          const sa = Math.max(0, 1 - mt / 0.85)
          if (sa > 0) {
            ctx.strokeStyle = `rgba(244, 63, 94, ${sa})`
            ctx.lineWidth = 14 * sa
            ctx.beginPath()
            ctx.arc(centerX, centerY, rad, 0, Math.PI * 2)
            ctx.stroke()
            ctx.strokeStyle = `rgba(34, 211, 238, ${sa})`
            ctx.lineWidth = 8 * sa
            ctx.beginPath()
            ctx.arc(centerX, centerY, rad * 0.78, 0, Math.PI * 2)
            ctx.stroke()
          }
          if (mt < 0.14) {
            ctx.fillStyle = `rgba(255, 228, 230, ${Math.max(0, 1 - mt / 0.14) * 0.78})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
        ctx.restore()
      }

      // ===== 10. CYBER OVERLOAD: 駭客過載・全息爆破 (SSR) =====
      else if (skin === 'cyber_overload') {
        ctx.fillStyle = 'rgba(2, 10, 24, 0.92)'
        ctx.fillRect(-30, -30, w + 60, h + 60)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'

        // Sweeping cyan/purple laser scan grid
        const scanY = (t * 420) % h
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(0, scanY)
        ctx.lineTo(w, scanY)
        ctx.stroke()

        // Rotating hexagonal holographic core
        const rCore = Math.min(w, h) * (0.24 + Math.min(0.14, t * 0.25))
        ctx.save()
        ctx.translate(centerX, centerY)
        ctx.rotate(t * 2.4)
        for (let ring = 0; ring < 2; ring++) {
          const rr = ring === 0 ? rCore : rCore * 0.68
          ctx.strokeStyle = ring === 0 ? '#22d3ee' : '#c084fc'
          ctx.lineWidth = ring === 0 ? 4 : 2.5
          ctx.beginPath()
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2
            const px = Math.cos(a) * rr
            const py = Math.sin(a) * rr
            if (k === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
          ctx.closePath()
          ctx.stroke()
        }
        ctx.restore()

        // RGB glitch tear bars
        for (let g = 0; g < 10; g++) {
          const gy = (g * 73 + Math.floor(t * 520)) % h
          const gx = Math.sin(t * 40 + g) * 28
          ctx.fillStyle = g % 2 === 0 ? 'rgba(34, 211, 238, 0.22)' : 'rgba(236, 72, 153, 0.22)'
          ctx.fillRect(gx, gy, w, 3 + (g % 4) * 3)
        }

        if (t >= 0.4) {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const mt = t - 0.4
          const rad = mt * Math.max(w, h) * 1.05
          const sa = Math.max(0, 1 - mt / 0.78)
          if (sa > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${sa})`
            ctx.lineWidth = 14 * sa
            ctx.beginPath()
            ctx.arc(centerX, centerY, rad, 0, Math.PI * 2)
            ctx.stroke()
            ctx.strokeStyle = `rgba(192, 132, 252, ${sa})`
            ctx.lineWidth = 8 * sa
            ctx.beginPath()
            ctx.arc(centerX, centerY, rad * 0.72, 0, Math.PI * 2)
            ctx.stroke()
          }
          if (mt < 0.14) {
            ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, 1 - mt / 0.14) * 0.85})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
        ctx.restore()
      }

      // ===== 11. INK TAIJI: 水墨太極破陣 (SSR) =====
      else if (skin === 'ink_taiji') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(30, 27, 24, 0.88)')
        bg.addColorStop(0.6, 'rgba(12, 10, 9, 0.94)')
        bg.addColorStop(1, 'rgba(0, 0, 0, 0.98)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Spinning Taiji ink & gold brush sweep
        const r = Math.min(w, h) * 0.28 * Math.min(1, t / 0.42)
        ctx.save()
        ctx.translate(centerX, centerY)
        ctx.rotate(t * 2.2)
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.stroke()
        // Yin-Yang halves
        ctx.fillStyle = 'rgba(248, 250, 252, 0.82)'
        ctx.beginPath()
        ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
        ctx.arc(0, r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true)
        ctx.arc(0, -r / 2, r / 2, Math.PI / 2, -Math.PI / 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)'
        ctx.beginPath()
        ctx.arc(0, -r / 2, r * 0.16, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(250, 204, 21, 0.95)'
        ctx.beginPath()
        ctx.arc(0, r / 2, r * 0.16, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()

        // Giant Crimson-Gold Seal stamping "胡" at 0.46s!
        if (t >= 0.46) {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const mt = t - 0.46
          const slamScale = mt < 0.14 ? 2.6 - (mt / 0.14) * 1.6 : 1 + Math.exp(-mt * 8) * Math.cos(mt * 28) * 0.12
          ctx.save()
          ctx.translate(centerX, centerY)
          ctx.scale(slamScale, slamScale)
          ctx.fillStyle = 'rgba(185, 28, 28, 0.92)'
          ctx.strokeStyle = '#facc15'
          ctx.lineWidth = 6
          ctx.shadowColor = '#facc15'
          ctx.shadowBlur = 28
          ctx.fillRect(-58, -58, 116, 116)
          ctx.strokeRect(-58, -58, 116, 116)
          ctx.font = 'bold 74px serif'
          ctx.fillStyle = '#fef08a'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('胡', 0, 4)
          ctx.restore()

          if (mt < 0.14) {
            ctx.fillStyle = `rgba(254, 240, 138, ${Math.max(0, 1 - mt / 0.14) * 0.78})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== 12. CASINO JACKPOT: 籌碼瀑布・Jackpot 777 (SSR) =====
      else if (skin === 'casino_jackpot') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(6, 78, 59, 0.86)')
        bg.addColorStop(0.55, 'rgba(69, 26, 3, 0.88)')
        bg.addColorStop(1, 'rgba(12, 10, 9, 0.96)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Sweeping golden casino spotlights
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        for (let s = 0; s < 2; s++) {
          const ang = (s === 0 ? -0.45 : 0.45) + Math.sin(t * 2.5 + s * Math.PI) * 0.25
          ctx.save()
          ctx.translate(s === 0 ? 0 : w, h)
          ctx.rotate(ang)
          const beam = ctx.createLinearGradient(0, 0, 0, -h * 1.4)
          beam.addColorStop(0, 'rgba(250, 204, 21, 0.35)')
          beam.addColorStop(1, 'rgba(250, 204, 21, 0)')
          ctx.fillStyle = beam
          ctx.beginPath()
          ctx.moveTo(-40, 0)
          ctx.lineTo(40, 0)
          ctx.lineTo(140, -h * 1.4)
          ctx.lineTo(-140, -h * 1.4)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }
        ctx.restore()

        if (t >= 0.35 && !burstDone) {
          burstDone = true
          spawnBurst()
        }

        // Giant flashing "7 7 7 JACKPOT" neon banner
        const flash = 0.75 + 0.25 * Math.sin(t * 24)
        ctx.save()
        ctx.translate(centerX, centerY - 26)
        ctx.scale(0.95 + Math.sin(t * 10) * 0.05, 0.95 + Math.sin(t * 10) * 0.05)
        ctx.fillStyle = 'rgba(20, 12, 8, 0.85)'
        ctx.strokeStyle = '#facc15'
        ctx.lineWidth = 5
        ctx.shadowColor = '#facc15'
        ctx.shadowBlur = 32 * flash
        ctx.fillRect(-130, -48, 260, 96)
        ctx.strokeRect(-130, -48, 260, 96)
        ctx.font = '900 58px sans-serif'
        ctx.fillStyle = '#fde047'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('7 7 7', 0, -4)
        ctx.font = 'bold 16px sans-serif'
        ctx.fillStyle = '#f43f5e'
        ctx.fillText('★ JACKPOT ★', 0, 32)
        ctx.restore()
      }

      // ===== 13. LUCKY CAT: 巨型招財貓爆金巴掌 (SSR) =====
      else if (skin === 'lucky_cat') {
        const bg = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, Math.max(w, h) * 0.85)
        bg.addColorStop(0, 'rgba(180, 83, 9, 0.82)')
        bg.addColorStop(0.55, 'rgba(127, 29, 29, 0.88)')
        bg.addColorStop(1, 'rgba(28, 12, 10, 0.95)')
        ctx.fillStyle = bg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        // Giant lucky cat waving paw slapping down at 0.34s!
        const slapT = 0.34
        if (t < slapT) {
          const p = t / slapT
          const py = -110 + (centerY + 110) * p * p
          ctx.save()
          ctx.translate(centerX, py)
          ctx.scale(2.2 - p * 0.8, 2.2 - p * 0.8)
          ctx.font = 'bold 96px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('🐾', 0, 0)
          ctx.restore()
        } else {
          if (!burstDone) {
            burstDone = true
            spawnBurst()
          }
          const mt = t - slapT
          const rad = mt * Math.max(w, h) * 0.9
          const sa = Math.max(0, 1 - mt / 0.8)
          if (sa > 0) {
            ctx.strokeStyle = `rgba(253, 224, 71, ${sa})`
            ctx.lineWidth = 14 * sa
            ctx.beginPath()
            ctx.arc(centerX, centerY, rad, 0, Math.PI * 2)
            ctx.stroke()
          }
          const bounce = Math.exp(-mt * 6) * Math.cos(mt * 22)
          ctx.save()
          ctx.translate(centerX, centerY - 12)
          ctx.scale(1.25 + bounce * 0.18, 1.25 - bounce * 0.15)
          ctx.shadowColor = '#facc15'
          ctx.shadowBlur = 34
          ctx.font = 'bold 112px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('🐱', 0, 0)
          ctx.restore()
          if (mt < 0.14) {
            ctx.fillStyle = `rgba(254, 249, 195, ${Math.max(0, 1 - mt / 0.14) * 0.82})`
            ctx.fillRect(-30, -30, w + 60, h + 60)
          }
        }
      }

      // ===== UPDATE & DRAW PHYSICS PARTICLES =====
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          particles.splice(i, 1)
          continue
        }
        const alpha = Math.max(0, 1 - p.life / p.maxLife)

        if (p.kind === 'coin' || p.kind === 'ingot') {
          p.vy += 920 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt
          p.phase = (p.phase ?? 0) + dt * 11
          if (p.y > h - 18 && p.vy > 0 && (p.bounces ?? 0) < 3) {
            p.y = h - 18
            p.vy = -p.vy * 0.52
            p.vx *= 0.82
            p.bounces = (p.bounces ?? 0) + 1
          }
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot * 0.35)
          if (p.kind === 'coin') {
            const scaleX = Math.max(0.18, Math.abs(Math.cos(p.phase)))
            ctx.scale(scaleX, 1)
            ctx.fillStyle = '#facc15'
            ctx.strokeStyle = '#fef08a'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.arc(0, 0, p.size, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
            // Square coin hole
            ctx.fillStyle = '#92400e'
            ctx.fillRect(-p.size * 0.26, -p.size * 0.26, p.size * 0.52, p.size * 0.52)
          } else {
            // Golden Yuanbao Ingot (金元寶)
            ctx.fillStyle = '#f59e0b'
            ctx.strokeStyle = '#fef08a'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(-p.size, 0)
            ctx.quadraticCurveTo(0, p.size * 0.95, p.size, 0)
            ctx.lineTo(p.size * 0.72, -p.size * 0.45)
            ctx.quadraticCurveTo(0, p.size * 0.15, -p.size * 0.72, -p.size * 0.45)
            ctx.closePath()
            ctx.fill()
            ctx.stroke()
            ctx.fillStyle = '#fef08a'
            ctx.beginPath()
            ctx.ellipse(0, -p.size * 0.35, p.size * 0.45, p.size * 0.24, 0, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        } else if (p.kind === 'star') {
          p.vx *= 0.985
          p.vy *= 0.985
          const px = p.x
          const py = p.y
          p.x += p.vx * dt
          p.y += p.vy * dt
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = masterAlpha * alpha
          ctx.strokeStyle = p.color
          ctx.lineWidth = p.size
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(px - p.vx * 0.035, py - p.vy * 0.035)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
          ctx.restore()
        } else if (p.kind === 'bubble') {
          p.vy -= 45 * dt
          p.x += (p.vx + Math.sin(t * 4 + (p.phase ?? 0)) * 28) * dt
          p.y += p.vy * dt
          ctx.save()
          ctx.globalAlpha = masterAlpha * alpha * 0.88
          const bg = ctx.createRadialGradient(p.x - p.size * 0.3, p.y - p.size * 0.3, 1, p.x, p.y, p.size)
          bg.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
          bg.addColorStop(0.55, p.color)
          bg.addColorStop(1, 'rgba(255, 255, 255, 0.25)')
          ctx.fillStyle = bg
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          ctx.restore()
        } else if (p.kind === 'heart' || p.kind === 'petal') {
          p.vy += (p.kind === 'petal' ? 110 : 180) * dt
          p.x += (p.vx + Math.sin(t * 5 + (p.phase ?? 0)) * 42) * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.globalAlpha = masterAlpha * alpha * 0.92
          ctx.fillStyle = p.color
          if (p.kind === 'heart') {
            const s = p.size * 0.65
            ctx.beginPath()
            ctx.moveTo(0, s * 0.4)
            ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.7, 0, s * 1.35)
            ctx.bezierCurveTo(s * 1.1, s * 0.7, s, -s * 0.4, 0, s * 0.4)
            ctx.fill()
          } else {
            // Sakura petal shape
            ctx.beginPath()
            ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        } else {
          if (p.kind === 'shard') p.vy += 680 * dt
          else if (p.kind === 'scale') {
            p.vy += 120 * dt
            p.vx += Math.sin(t * 5 + p.rot) * 12 * dt
          } else if (p.kind === 'spark') p.vy += 260 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt

          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.globalAlpha = masterAlpha * alpha
          if (p.kind === 'shard') {
            ctx.fillStyle = p.color
            ctx.beginPath()
            ctx.moveTo(-p.size, -p.size * 0.4)
            ctx.lineTo(p.size * 0.8, -p.size * 0.7)
            ctx.lineTo(p.size * 0.5, p.size * 0.8)
            ctx.lineTo(-p.size * 0.6, p.size * 0.5)
            ctx.closePath()
            ctx.fill()
          } else if (p.kind === 'scale') {
            ctx.globalCompositeOperation = 'lighter'
            ctx.fillStyle = p.color
            ctx.beginPath()
            ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2)
            ctx.fill()
          } else {
            ctx.globalCompositeOperation = 'lighter'
            ctx.fillStyle = p.color
            ctx.beginPath()
            ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        }
      }

      ctx.restore()
      if (t < 3.4) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [skin])

  return <canvas ref={canvasRef} className="win-fx-canvas" />
}
