import type { TableTheme } from './prefs'

export type BgmStyle = 'neon_lofi' | 'macau_jazz' | 'guzheng' | 'music_box' | 'crystal_xmas'

export function bgmStyleForTheme(theme: TableTheme): BgmStyle {
  if (theme === 'crystal_xmas') {
    return 'crystal_xmas'
  }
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
  private sfxGain: GainNode | null = null
  private bgmGain: GainNode | null = null
  private limiter: DynamicsCompressorNode | null = null
  private bgmTimer: number | null = null
  private bgmIntervalMs = 520
  private bgmStep = 0
  private bgmStyle: BgmStyle = 'guzheng'
  private bgmVol = 0.35
  private sfxVol = 0.85
  private voiceVol = 1.0
  private muted = false
  private unlocked = false
  private tense = false
  private hidden = false
  private voiceListeners = new Set<(vol: number) => void>()

  constructor() {
    if (typeof document !== 'undefined') {
      this.hidden = Boolean(document.hidden)
      document.addEventListener('visibilitychange', () => {
        this.hidden = Boolean(document.hidden)
        if (this.hidden) {
          this.stopBgmTimer()
        } else {
          this.ensureCtx()
          this.syncBgmLoop()
        }
      })
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null
    try {
      const Ctor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new Ctor()
        // Soft limiter prevents clipping peaks during stacked win chords / slams
        this.limiter = this.ctx.createDynamicsCompressor()
        this.limiter.threshold.value = -10
        this.limiter.knee.value = 18
        this.limiter.ratio.value = 8
        this.limiter.attack.value = 0.005
        this.limiter.release.value = 0.14
        this.limiter.connect(this.ctx.destination)

        this.sfxGain = this.ctx.createGain()
        this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol
        this.sfxGain.connect(this.limiter)

        this.bgmGain = this.ctx.createGain()
        this.bgmGain.gain.value = this.muted ? 0 : this.bgmVol
        this.bgmGain.connect(this.limiter)
      }
      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        this.ctx.resume().catch(() => {})
      }
      return this.ctx
    } catch {
      return null
    }
  }

  /** Shared AudioContext for all game SFX modules so iOS/Android WebView never hits the 4-6 context cap. */
  getSharedCtx(): AudioContext | null {
    return this.ensureCtx()
  }

  /** Shared AudioContext + master SFX GainNode automatically scaled by sfxVolume & mute state. */
  getSfxOutput(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted || this.sfxVol <= 0.01) return null
    const ctx = this.ensureCtx()
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return null
    this.sfxGain.gain.value = this.sfxVol
    return { ctx, out: this.sfxGain }
  }

  /** Called on user gestures so WebAudio BGM can smoothly start/resume without autoplay errors. */
  unlock() {
    this.unlocked = true
    this.ensureCtx()
    this.syncBgmLoop()
  }

  onVoiceVolumeChange(cb: (vol: number) => void): () => void {
    this.voiceListeners.add(cb)
    return () => {
      this.voiceListeners.delete(cb)
    }
  }

  setConfig(opts: { muted: boolean; bgmVolume: number; sfxVolume: number; voiceVolume: number; theme: TableTheme }) {
    this.muted = opts.muted
    this.bgmVol = Math.max(0, Math.min(1, opts.bgmVolume / 100))
    this.sfxVol = Math.max(0, Math.min(1, opts.sfxVolume / 100))
    this.voiceVol = Math.max(0, Math.min(1, opts.voiceVolume / 100))
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol
    }
    if (this.bgmGain) {
      this.bgmGain.gain.value = this.muted ? 0 : this.bgmVol
    }
    const nextStyle = bgmStyleForTheme(opts.theme)
    if (nextStyle !== this.bgmStyle) {
      this.bgmStyle = nextStyle
      this.bgmStep = 0
    }
    const effectiveVoice = this.getVoiceVolume()
    this.voiceListeners.forEach((cb) => {
      try {
        cb(effectiveVoice)
      } catch {
        // ignore
      }
    })
    this.syncBgmLoop()
  }

  /** Toggle tense BGM intensity when the player is Tenpai (聽牌) or remaining wall tiles <= 16. */
  setTense(tense: boolean) {
    if (this.tense === tense) return
    this.tense = tense
    this.syncBgmLoop()
  }

  getVoiceVolume(): number {
    return this.muted ? 0 : this.voiceVol
  }

  getSfxVolume(): number {
    return this.muted ? 0 : this.sfxVol
  }

  private stopBgmTimer() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer)
      this.bgmTimer = null
    }
  }

  private syncBgmLoop() {
    if (typeof window === 'undefined') return
    const shouldPlay = this.unlocked && !this.muted && !this.hidden && this.bgmVol > 0.01
    if (!shouldPlay) {
      this.stopBgmTimer()
      return
    }
    const desiredMs = this.tense ? 440 : 520
    if (this.bgmTimer !== null && this.bgmIntervalMs === desiredMs) return
    this.stopBgmTimer()
    this.bgmIntervalMs = desiredMs
    this.tickBgm()
    this.bgmTimer = window.setInterval(() => this.tickBgm(), desiredMs)
  }

  private playTone(freq: number, dur: number, type: OscillatorType, vol: number, filterHz = 1800) {
    const ctx = this.ensureCtx()
    if (!ctx || !this.bgmGain || ctx.state !== 'running') return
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
    osc.connect(lp).connect(gain).connect(this.bgmGain)
    osc.start(now)
    osc.stop(now + dur + 0.03)
  }

  private tickBgm() {
    if (this.muted || this.hidden || this.bgmVol <= 0.01) return
    const step = this.bgmStep++ % 16
    const v = this.bgmVol * (this.tense ? 0.16 : 0.14)

    if (this.bgmStyle === 'guzheng') {
      // Gentle Chinese pentatonic D-major guzheng arpeggio
      const melody = [293.66, 329.63, 440, 587.33, 493.88, 440, 329.63, 293.66, 329.63, 440, 493.88, 659.25, 587.33, 440, 329.63, 293.66]
      const note = melody[step]
      if (step % 2 === 0 || step % 4 === 3) {
        this.playTone(note, this.tense ? 0.78 : 0.95, 'triangle', v, this.tense ? 2400 : 2100)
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
        ch.forEach((f) => this.playTone(f, 1.6, 'sine', v * 0.42, 1100))
      }
      if (step % 2 === 1) {
        const ch = chords[Math.floor(step / 4) % 4]
        this.playTone(ch[step % ch.length] * 2, 0.46, 'triangle', v * 0.35, 1400)
      }
    } else if (this.bgmStyle === 'macau_jazz') {
      // Smooth Macau VIP lounge walking bass + electric piano chords
      const bass = [130.81, 164.81, 196, 174.61, 146.83, 174.61, 220, 196, 164.81, 196, 246.94, 220, 196, 174.61, 146.83, 130.81]
      this.playTone(bass[step], 0.44, 'triangle', v * 0.72, 700)
      if (step % 4 === 0 || step % 4 === 2) {
        const chord = step < 8 ? [329.63, 392, 493.88] : [293.66, 349.23, 440]
        chord.forEach((f) => this.playTone(f, 0.8, 'sine', v * 0.32, 1500))
      }
    } else if (this.bgmStyle === 'crystal_xmas') {
      // Winter haute-couture celesta & crystalline music-box waltz arpeggio (G-major / Em9 shimmer)
      const celesta = [
        783.99, 987.77, 1174.66, 1479.98, 1318.51, 1174.66, 987.77, 783.99,
        659.25, 987.77, 1174.66, 1567.98, 1479.98, 1174.66, 987.77, 880.0,
      ]
      const note = celesta[step]
      this.playTone(note, 0.95, 'sine', v * 0.52, 3400)
      // Delicate crystalline bell overtone on accent beats
      if (step % 2 === 0) {
        this.playTone(note * 2, 0.42, 'triangle', v * 0.14, 4200)
      }
      // Warm velvet cello pad bass every 4 steps
      if (step % 4 === 0) {
        const bass = step < 8 ? 196.0 : step < 12 ? 164.81 : 146.83
        this.playTone(bass, 1.75, 'sine', v * 0.48, 680)
      }
    } else {
      // Dreamy music-box lullaby arpeggio for Royal Violet / Galaxy / Void
      const notes = [523.25, 659.25, 783.99, 987.77, 880, 783.99, 659.25, 587.33, 523.25, 659.25, 880, 1046.5, 987.77, 783.99, 659.25, 523.25]
      this.playTone(notes[step], 0.82, 'sine', v * 0.55, 2600)
      if (step % 4 === 0) {
        this.playTone(notes[step] * 0.25, 1.5, 'sine', v * 0.45, 700)
      }
    }

    // Tense mode: subtle low heartbeat pulse + soft hi-hat tick when Tenpai or wall <= 16
    if (this.tense) {
      if (step % 4 === 0) {
        this.playTone(74, 0.16, 'sine', v * 1.15, 240)
      } else if (step % 4 === 1) {
        this.playTone(62, 0.14, 'sine', v * 0.82, 200)
      }
      if (step % 2 === 0) {
        this.playTone(2600, 0.04, 'triangle', v * 0.18, 3200)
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

  /** Continuous ceramic-slide pitch modulation while peeling a Squeeze Draw tile (progress 0..1). */
  playSqueezeSlide(progress: number) {
    const sfx = this.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime
    const p = Math.max(0, Math.min(1, progress))
    const v = 0.055 + p * 0.095
    const baseHz = 560 + p * 1180

    const osc = ctx.createOscillator()
    const bp = ctx.createBiquadFilter()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(baseHz, now)
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.12, now + 0.055)
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(baseHz * 1.4, now)
    bp.Q.setValueAtTime(3.2, now)
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(v, now + 0.012)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065)
    osc.connect(bp).connect(g).connect(out)
    osc.start(now)
    osc.stop(now + 0.07)
  }

  /**
   * Realistic dual-beat "lub-dub" (咚-咚) heartbeat synced to Squeeze Draw suspense.
   * `intensity` (0..1) raises pitch, punch, tightness, and adds subtle tension shimmer >= 0.65.
   */
  playSqueezeHeartbeat(intensity: number) {
    const sfx = this.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime
    const k = Math.max(0, Math.min(1, intensity))

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(175 + k * 45, now)
    lp.Q.setValueAtTime(1.2, now)
    lp.connect(out)

    // Beat A ("lub")
    const lubOsc = ctx.createOscillator()
    const lubG = ctx.createGain()
    lubOsc.type = 'sine'
    lubOsc.frequency.setValueAtTime(68 + k * 14, now)
    lubOsc.frequency.exponentialRampToValueAtTime(32, now + 0.11)
    lubG.gain.setValueAtTime(0.001, now)
    lubG.gain.linearRampToValueAtTime(0.42 + k * 0.34, now + 0.014)
    lubG.gain.exponentialRampToValueAtTime(0.001, now + 0.125)
    lubOsc.connect(lubG).connect(lp)
    lubOsc.start(now)
    lubOsc.stop(now + 0.135)

    // Muffled chest transient for tactile weight
    const th = ctx.createOscillator()
    const thG = ctx.createGain()
    th.type = 'triangle'
    th.frequency.setValueAtTime(130 + k * 18, now)
    th.frequency.exponentialRampToValueAtTime(48, now + 0.05)
    thG.gain.setValueAtTime(0.18 + k * 0.16, now)
    thG.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
    th.connect(thG).connect(lp)
    th.start(now)
    th.stop(now + 0.06)

    // Beat B ("dub")
    const dubAt = now + (0.125 - k * 0.025)
    const dubOsc = ctx.createOscillator()
    const dubG = ctx.createGain()
    dubOsc.type = 'sine'
    dubOsc.frequency.setValueAtTime(84 + k * 18, dubAt)
    dubOsc.frequency.exponentialRampToValueAtTime(38, dubAt + 0.095)
    dubG.gain.setValueAtTime(0.001, dubAt)
    dubG.gain.linearRampToValueAtTime(0.34 + k * 0.30, dubAt + 0.012)
    dubG.gain.exponentialRampToValueAtTime(0.001, dubAt + 0.11)
    dubOsc.connect(dubG).connect(lp)
    dubOsc.start(dubAt)
    dubOsc.stop(dubAt + 0.12)

    // Subtle mystic tension shimmer only on peak beats (zero spoiler for win/miss)
    if (k >= 0.65) {
      const sh = ctx.createOscillator()
      const shG = ctx.createGain()
      sh.type = 'sine'
      sh.frequency.setValueAtTime(440 + k * 220, now)
      sh.frequency.exponentialRampToValueAtTime(465 + k * 240, now + 0.22)
      shG.gain.setValueAtTime(0.001, now)
      shG.gain.linearRampToValueAtTime(0.035, now + 0.04)
      shG.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
      sh.connect(shG).connect(out)
      sh.start(now)
      sh.stop(now + 0.25)
    }
  }

  /** Crisp ceramic slam + golden shimmer on Squeeze Draw self-draw win reveal. */
  playSqueezeSnap() {
    const sfx = this.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // Ceramic slam transient
    const click = ctx.createOscillator()
    const cg0 = ctx.createGain()
    click.type = 'triangle'
    click.frequency.setValueAtTime(2200, now)
    click.frequency.exponentialRampToValueAtTime(460, now + 0.05)
    cg0.gain.setValueAtTime(0.45, now)
    cg0.gain.exponentialRampToValueAtTime(0.001, now + 0.065)
    click.connect(cg0).connect(out)
    click.start(now)
    click.stop(now + 0.07)

    // Table resonance thump
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(340, now)
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.13)
    gain.gain.setValueAtTime(0.55, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
    osc.connect(gain).connect(out)
    osc.start(now)
    osc.stop(now + 0.17)

    ;[880, 1318.5, 1760].forEach((f, idx) => {
      const ch = ctx.createOscillator()
      const cg = ctx.createGain()
      ch.type = 'sine'
      ch.frequency.setValueAtTime(f, now + 0.04 + idx * 0.045)
      cg.gain.setValueAtTime(0.2, now + 0.04 + idx * 0.045)
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
      ch.connect(cg).connect(out)
      ch.start(now + 0.04 + idx * 0.045)
      ch.stop(now + 0.42)
    })
  }

  /** Soft ceramic settle + gentle filtered exhale when a Squeeze Draw misses the winning tile. */
  playSqueezeMissExhale() {
    const sfx = this.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // Quiet ceramic tile settle
    const click = ctx.createOscillator()
    const cg = ctx.createGain()
    click.type = 'triangle'
    click.frequency.setValueAtTime(920, now)
    click.frequency.exponentialRampToValueAtTime(260, now + 0.05)
    cg.gain.setValueAtTime(0.18, now)
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    click.connect(cg).connect(out)
    click.start(now)
    click.stop(now + 0.065)

    // Soft filtered air exhale
    const bufSize = Math.floor(ctx.sampleRate * 0.25)
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < bufSize; i++) {
      const env = Math.sin((i / bufSize) * Math.PI)
      data[i] = (Math.random() * 2 - 1) * env
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(620, now)
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.24)
    bp.Q.setValueAtTime(1.1, now)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.001, now)
    ng.gain.linearRampToValueAtTime(0.14, now + 0.04)
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
    noise.connect(bp).connect(ng).connect(out)
    noise.start(now)
  }
}

export const soundEngine = new SoundEngine()
