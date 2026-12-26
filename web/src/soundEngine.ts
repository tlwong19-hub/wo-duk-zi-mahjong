import type { TableTheme } from './prefs'

export type BgmStyle = 'neon_lofi' | 'macau_jazz' | 'guzheng' | 'music_box'

export function bgmStyleForTheme(theme: TableTheme): BgmStyle {
  if (theme === 'cyber_hk' || theme === 'neon' || theme === 'neon_rain_hk' || theme === 'cyber_matrix' || theme === 'thunder') {
    return 'neon_lofi'
  }
  if (theme === 'macau_vip' || theme === 'ingot' || theme === 'imperial_gold' || theme === 'ocean' || theme === 'coin') {
    return 'macau_jazz'
  }
  if (theme === 'royal_violet' || theme === 'starry_galaxy' || theme === 'void' || theme === 'water') {
    return 'music_box'
  }
  return 'guzheng'
}

class SoundEngine {
  private ctx: AudioContext | null = null
  private bgmTimer: number | null = null
  private bgmStep = 0
  private bgmStyle: BgmStyle = 'guzheng'
  private bgmVol = 0.35
  private sfxVol = 0.85
  private voiceVol = 1.0
  private muted = false
  private unlocked = false

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null
    try {
      const Ctor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      if (!this.ctx) this.ctx = new Ctor()
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      return this.ctx
    } catch {
      return null
    }
  }

  /** Called on first user gesture so WebAudio BGM can smoothly start without autoplay errors. */
  unlock() {
    this.unlocked = true
    this.ensureCtx()
    this.syncBgmLoop()
  }

  setConfig(opts: { muted: boolean; bgmVolume: number; sfxVolume: number; voiceVolume: number; theme: TableTheme }) {
    this.muted = opts.muted
    this.bgmVol = Math.max(0, Math.min(1, opts.bgmVolume / 100))
    this.sfxVol = Math.max(0, Math.min(1, opts.sfxVolume / 100))
    this.voiceVol = Math.max(0, Math.min(1, opts.voiceVolume / 100))
    const nextStyle = bgmStyleForTheme(opts.theme)
    if (nextStyle !== this.bgmStyle) {
      this.bgmStyle = nextStyle
      this.bgmStep = 0
    }
    this.syncBgmLoop()
  }

  getVoiceVolume(): number {
    return this.muted ? 0 : this.voiceVol
  }

  getSfxVolume(): number {
    return this.muted ? 0 : this.sfxVol
  }

  private syncBgmLoop() {
    if (typeof window === 'undefined') return
    const shouldPlay = this.unlocked && !this.muted && this.bgmVol > 0.01
    if (!shouldPlay) {
      if (this.bgmTimer !== null) {
        window.clearInterval(this.bgmTimer)
        this.bgmTimer = null
      }
      return
    }
    if (this.bgmTimer !== null) return
    this.tickBgm()
    this.bgmTimer = window.setInterval(() => this.tickBgm(), 520)
  }

  private playTone(freq: number, dur: number, type: OscillatorType, vol: number, filterHz = 1800) {
    const ctx = this.ensureCtx()
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const lp = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(filterHz, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, vol), now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    osc.connect(lp).connect(gain).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + dur + 0.03)
  }

  private tickBgm() {
    if (this.muted || this.bgmVol <= 0.01) return
    const step = this.bgmStep++ % 16
    const v = this.bgmVol * 0.14

    if (this.bgmStyle === 'guzheng') {
      // Gentle Chinese pentatonic D-major guzheng arpeggio
      const melody = [293.66, 329.63, 440, 587.33, 493.88, 440, 329.63, 293.66, 329.63, 440, 493.88, 659.25, 587.33, 440, 329.63, 293.66]
      const note = melody[step]
      if (step % 2 === 0 || step % 4 === 3) {
        this.playTone(note, 0.95, 'triangle', v, 2100)
      }
      if (step % 4 === 0) {
        this.playTone(note * 0.5, 1.4, 'sine', v * 0.65, 900)
      }
    } else if (this.bgmStyle === 'neon_lofi') {
      // Warm HK neon Lo-Fi Rhodes chord progression (Am7 -> Dm7 -> G7 -> Cmaj7)
      const chords = [
        [220, 261.63, 329.63, 392],
        [293.66, 349.23, 440, 523.25],
        [196, 246.94, 293.66, 349.23],
        [261.63, 329.63, 392, 493.88],
      ]
      if (step % 4 === 0) {
        const ch = chords[Math.floor(step / 4) % 4]
        ch.forEach((f) => this.playTone(f, 1.8, 'sine', v * 0.42, 1100))
      }
      if (step % 2 === 1) {
        const ch = chords[Math.floor(step / 4) % 4]
        this.playTone(ch[step % ch.length] * 2, 0.5, 'triangle', v * 0.35, 1400)
      }
    } else if (this.bgmStyle === 'macau_jazz') {
      // Smooth Macau VIP lounge walking bass + electric piano chords
      const bass = [130.81, 164.81, 196, 174.61, 146.83, 174.61, 220, 196, 164.81, 196, 246.94, 220, 196, 174.61, 146.83, 130.81]
      this.playTone(bass[step], 0.48, 'triangle', v * 0.72, 700)
      if (step % 4 === 0 || step % 4 === 2) {
        const chord = step < 8 ? [329.63, 392, 493.88] : [293.66, 349.23, 440]
        chord.forEach((f) => this.playTone(f, 0.85, 'sine', v * 0.32, 1500))
      }
    } else {
      // Dreamy music-box lullaby arpeggio for Royal Violet / Galaxy / Void
      const notes = [523.25, 659.25, 783.99, 987.77, 880, 783.99, 659.25, 587.33, 523.25, 659.25, 880, 1046.5, 987.77, 783.99, 659.25, 523.25]
      this.playTone(notes[step], 0.9, 'sine', v * 0.55, 2600)
      if (step % 4 === 0) {
        this.playTone(notes[step] * 0.25, 1.6, 'sine', v * 0.45, 700)
      }
    }
  }

  /** Crisp ceramic mahjong tile "clack!" on discard. */
  playTileDiscard() {
    if (this.muted || this.sfxVol <= 0.01) return
    const ctx = this.ensureCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const v = this.sfxVol

    // Sharp ceramic transient click
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1950 + Math.random() * 240, now)
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045)
    g.gain.setValueAtTime(0.32 * v, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
    osc.connect(g).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.06)

    // Subtle wooden table body thump
    const thud = ctx.createOscillator()
    const tg = ctx.createGain()
    thud.type = 'sine'
    thud.frequency.setValueAtTime(175, now)
    thud.frequency.exponentialRampToValueAtTime(62, now + 0.065)
    tg.gain.setValueAtTime(0.24 * v, now)
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
    thud.connect(tg).connect(ctx.destination)
    thud.start(now)
    thud.stop(now + 0.075)
  }

  /** Soft mahjong tile slide/draw "swish-tap". */
  playTileDraw() {
    if (this.muted || this.sfxVol <= 0.01) return
    const ctx = this.ensureCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const v = this.sfxVol
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(920, now)
    osc.frequency.exponentialRampToValueAtTime(1380, now + 0.045)
    g.gain.setValueAtTime(0.09 * v, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
    osc.connect(g).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.06)
  }

  /** Rapid ceramic mahjong shuffle clatter when starting a new hand. */
  playTileShuffle() {
    if (this.muted || this.sfxVol <= 0.01) return
    const ctx = this.ensureCtx()
    if (!ctx) return
    const now = ctx.currentTime
    const v = this.sfxVol
    for (let i = 0; i < 7; i++) {
      const t = now + i * 0.055 + Math.random() * 0.015
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(1500 + (i % 3) * 320 + Math.random() * 200, t)
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.035)
      g.gain.setValueAtTime(0.16 * v, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045)
      osc.connect(g).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.05)
    }
  }
}

export const soundEngine = new SoundEngine()
