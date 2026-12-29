import { soundEngine } from './soundEngine'
import { findVoiceClipUrl } from './voiceClips'

/** Quick chat Cantonese voice playback (bundled Neural zh-HK MP3 first + native/Web TTS fallback) + Table Slam sound & haptic feedback. */

export const QUICK_CHAT_PHRASES: readonly string[] = [
  '一二一二隻腳啦',
  '慢吞吞食雲吞',
  '大蝦細俾屎餵呀',
  '嗱小心呀',
  '哇 乜你噉都打得出呀',
  '真係太唔小心啦',
  '師兄 睇路呀',
  '若要人不知 唔好咁低B',
  '奶奶呢啲唔係叫鬆呀 叫誅呀',
] as const

export interface VoiceStyle {
  pitch?: number
  rate?: number
}

/** Deep, resonant masculine voice preset (雄厚男聲) for「微臣董超先行告退！」 */
export const DEEP_MALE_VOICE: VoiceStyle = { pitch: 0.62, rate: 0.88 }

/** Sweet, cute female voice preset (甜美可愛女聲) for Christmas voice pack TTS fallback */
export const SWEET_FEMALE_VOICE: VoiceStyle = { pitch: 1.22, rate: 1.06 }

let activeVoiceAudio: HTMLAudioElement | null = null
soundEngine.onVoiceVolumeChange((vol) => {
  if (activeVoiceAudio) {
    activeVoiceAudio.volume = vol
    if (vol <= 0.01) {
      activeVoiceAudio.pause()
    }
  }
})

function getAudioCtx(): AudioContext | null {
  return soundEngine.getSharedCtx()
}

/** Play a subtle chat pop chime so players hear a cue even if TTS is unavailable. */
function playChatPop() {
  const sfxVol = soundEngine.getSfxVolume()
  if (sfxVol <= 0.01) return
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(520, now)
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.08)
  gain.gain.setValueAtTime(0.001, now)
  gain.gain.linearRampToValueAtTime(0.14 * sfxVol, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
  osc.connect(gain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.15)
}

function fallbackSystemTts(text: string, pitch: number, rate: number) {
  try {
    const voiceVol = soundEngine.getVoiceVolume()
    if (voiceVol <= 0.01) return
    const ab = (
      window as unknown as {
        AndroidBridge?: {
          speak?: (t: string) => void
          speakStyled?: (t: string, pitch: number, rate: number) => void
        }
      }
    ).AndroidBridge
    if (ab && typeof ab.speakStyled === 'function') {
      ab.speakStyled(text, pitch, rate)
      return
    }
    if (ab && typeof ab.speak === 'function') {
      ab.speak(text)
      return
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    synth.cancel()
    const utt = new SpeechSynthesisUtterance(text)
    utt.lang = 'zh-HK'
    utt.rate = rate
    utt.pitch = pitch
    utt.volume = voiceVol
    const voices = synth.getVoices?.() ?? []
    const hkVoice =
      voices.find((v) => /zh[-_]?HK|yue/i.test(v.lang)) ||
      voices.find((v) => /cantonese|廣東話|粵語|香港/i.test(v.name)) ||
      voices.find((v) => /zh[-_]?TW|zh/i.test(v.lang))
    if (hkVoice) utt.voice = hkVoice
    synth.speak(utt)
  } catch {
    // WebView may not expose SpeechSynthesis voices
  }
}

/** Speak a Cantonese quick-chat line: prefers bundled Neural zh-HK MP3 clips, with automatic Android/Web TTS fallback. */
export function speakCantonese(text: string, muted: boolean, style?: VoiceStyle) {
  const voiceVol = soundEngine.getVoiceVolume()
  if (muted || voiceVol <= 0.01) return
  playChatPop()
  const isXmasSweetLine =
    text.includes('聖誕快樂') || text.includes('火雞脾') || text.includes('聖誕老人')
  const effectiveStyle = style ?? (isXmasSweetLine ? SWEET_FEMALE_VOICE : undefined)
  const pitch = effectiveStyle?.pitch ?? 1.0
  const rate = effectiveStyle?.rate ?? 1.05

  const clipUrl = findVoiceClipUrl(text)
  if (clipUrl && typeof Audio !== 'undefined') {
    try {
      if (activeVoiceAudio) {
        activeVoiceAudio.pause()
        activeVoiceAudio.currentTime = 0
      }
      const audio = new Audio(clipUrl)
      audio.volume = voiceVol
      activeVoiceAudio = audio
      const p = audio.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => fallbackSystemTts(text, pitch, rate))
      }
      return
    } catch {
      // fall through to system TTS
    }
  }
  fallbackSystemTts(text, pitch, rate)
}

/**
 * Run `cb` after the currently playing bundled voice MP3 finishes + `extraDelayMs` (default 1500ms).
 * Guarantees the player's own voice line is never cut off mid-sentence before AI replies!
 */
export function afterCurrentVoiceEnds(extraDelayMs: number, cb: () => void, fallbackMs = 3200): () => void {
  let done = false
  let timer: number | null = null
  const fire = () => {
    if (done) return
    done = true
    cb()
  }
  const audio = activeVoiceAudio
  if (audio && !audio.paused && !audio.ended) {
    const onEnd = () => {
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('error', onEnd)
      timer = window.setTimeout(fire, extraDelayMs)
    }
    audio.addEventListener('ended', onEnd)
    audio.addEventListener('error', onEnd)
    // Safety cap in case browser doesn't fire ended
    const safety = window.setTimeout(() => {
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('error', onEnd)
      fire()
    }, Math.max(fallbackMs + extraDelayMs, 6500))
    return () => {
      done = true
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('error', onEnd)
      if (timer !== null) window.clearTimeout(timer)
      window.clearTimeout(safety)
    }
  }
  timer = window.setTimeout(fire, fallbackMs)
  return () => {
    done = true
    if (timer !== null) window.clearTimeout(timer)
  }
}

/** Trigger strong hardware haptic vibration via native Android Vibrator (max amplitude) + Web Vibration API fallback. */
export function triggerStrongHaptic(pattern: number[]) {
  try {
    const bridge = (window as unknown as { AndroidBridge?: { vibratePattern?: (csv: string) => void } }).AndroidBridge
    if (bridge && typeof bridge.vibratePattern === 'function') {
      bridge.vibratePattern(pattern.join(','))
      return
    }
  } catch {
    // fallback below
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // ignore
  }
}

/** Play a punchy table slam sound matching the player's equipped SlamFxSkin + strong hardware vibration. */
export function playTableSlamSound(
  muted: boolean,
  slamFx:
    | 'default'
    | 'duck'
    | 'fire'
    | 'thor'
    | 'bubble_heart'
    | 'parlor_bell'
    | 'emp_pulse'
    | 'buddha_palm'
    | 'gold_bars'
    | 'cha_chaan_teng'
    | 'crystal_xmas'
    | 'santa_sleigh' = 'default',
) {
  // CrystalXmasSlamCanvas & SantaSleighSlamCanvas fire synchronized audio & haptics directly at impact frames
  if (slamFx === 'crystal_xmas' || slamFx === 'santa_sleigh') return
  const hapticMap: Record<string, number[]> = {
    default: [160, 40, 120, 35, 80],
    duck: [120, 45, 140, 35, 95],
    bubble_heart: [110, 35, 130, 35, 90],
    fire: [200, 40, 220, 40, 140],
    // Timed for Thor's overhead swing: anticipation pulse -> MASSIVE 300ms hammer impact -> aftershocks!
    thor: [50, 170, 300, 45, 220, 45, 160],
    parlor_bell: [140, 35, 140, 35, 90],
    emp_pulse: [60, 40, 240, 50, 140],
    buddha_palm: [60, 140, 320, 50, 200, 40, 150],
    gold_bars: [180, 40, 140, 30, 120],
    cha_chaan_teng: [110, 35, 150, 30, 90],
    crystal_xmas: [45, 25, 85],
    santa_sleigh: [40, 30, 260, 40, 170, 35, 110],
  }
  triggerStrongHaptic(hapticMap[slamFx] ?? hapticMap.default)

  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime

  if (slamFx === 'parlor_bell') {
    // Hong Kong mahjong parlor brass service bell DING! + low thud
    ;[1046.5, 2093, 3136].forEach((f, idx) => {
      const bell = ctx.createOscillator()
      const bg = ctx.createGain()
      bell.type = 'sine'
      bell.frequency.setValueAtTime(f, now)
      bg.gain.setValueAtTime(0.32 / (idx + 1), now)
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.95)
      bell.connect(bg).connect(out)
      bell.start(now)
      bell.stop(now + 1.0)
    })
    const thud = ctx.createOscillator()
    const tg = ctx.createGain()
    thud.type = 'triangle'
    thud.frequency.setValueAtTime(160, now)
    thud.frequency.exponentialRampToValueAtTime(35, now + 0.28)
    tg.gain.setValueAtTime(0.6, now)
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
    thud.connect(tg).connect(out)
    thud.start(now)
    thud.stop(now + 0.34)
    return
  }

  if (slamFx === 'emp_pulse') {
    // Cyberpunk EMP charge drop + sub-bass shockwave + digital glitch chirp
    const sub = ctx.createOscillator()
    const sg = ctx.createGain()
    sub.type = 'sawtooth'
    sub.frequency.setValueAtTime(220, now)
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.72)
    sg.gain.setValueAtTime(0.55, now)
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.78)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(950, now)
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.72)
    sub.connect(lp).connect(sg).connect(out)
    sub.start(now)
    sub.stop(now + 0.8)
    ;[1800, 920, 2400, 640].forEach((f, idx) => {
      const t = now + idx * 0.045
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'square'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.12, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.045)
    })
    return
  }

  if (slamFx === 'buddha_palm') {
    // Ancient kung-fu golden temple gong + colossal palm earthquake at +0.18s!
    const hit = now + 0.18
    const quake = ctx.createOscillator()
    const qg = ctx.createGain()
    quake.type = 'sine'
    quake.frequency.setValueAtTime(135, hit)
    quake.frequency.exponentialRampToValueAtTime(20, hit + 1.05)
    qg.gain.setValueAtTime(0.95, hit)
    qg.gain.exponentialRampToValueAtTime(0.001, hit + 1.1)
    quake.connect(qg).connect(out)
    quake.start(hit)
    quake.stop(hit + 1.15)
    ;[196, 293.66, 392, 587.33].forEach((f, idx) => {
      const gOsc = ctx.createOscillator()
      const gg = ctx.createGain()
      gOsc.type = 'triangle'
      gOsc.frequency.setValueAtTime(f, hit)
      gOsc.frequency.exponentialRampToValueAtTime(f * 0.96, hit + 1.1)
      gg.gain.setValueAtTime(0.28 / (idx + 1), hit)
      gg.gain.exponentialRampToValueAtTime(0.001, hit + 1.15)
      gOsc.connect(gg).connect(out)
      gOsc.start(hit)
      gOsc.stop(hit + 1.2)
    })
    return
  }

  if (slamFx === 'gold_bars') {
    // Heavy metallic bullion clank + cascading casino chip clatter
    const thud = ctx.createOscillator()
    const tg = ctx.createGain()
    thud.type = 'triangle'
    thud.frequency.setValueAtTime(180, now)
    thud.frequency.exponentialRampToValueAtTime(40, now + 0.35)
    tg.gain.setValueAtTime(0.75, now)
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
    thud.connect(tg).connect(out)
    thud.start(now)
    thud.stop(now + 0.4)
    ;[2200, 2637, 3136, 2793, 3520].forEach((f, idx) => {
      const t = now + 0.04 + idx * 0.055
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.18, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.24)
    })
    return
  }

  if (slamFx === 'cha_chaan_teng') {
    // Crisp ice cube clink + fizzy splash thud!
    ;[2800, 3400, 2300, 3900].forEach((f, idx) => {
      const t = now + idx * 0.05
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.2, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.15)
    })
    const spl = ctx.createOscillator()
    const sg = ctx.createGain()
    spl.type = 'triangle'
    spl.frequency.setValueAtTime(190, now)
    spl.frequency.exponentialRampToValueAtTime(48, now + 0.24)
    sg.gain.setValueAtTime(0.6, now)
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
    spl.connect(sg).connect(out)
    spl.start(now)
    spl.stop(now + 0.3)
    return
  }

  if (slamFx === 'thor') {
    // Overhead whoosh (0..0.22s) -> Metallic Mjolnir hammer clang + colossal thunder earthquake at 0.22s!
    const whoosh = ctx.createOscillator()
    const wg = ctx.createGain()
    whoosh.type = 'sine'
    whoosh.frequency.setValueAtTime(520, now)
    whoosh.frequency.exponentialRampToValueAtTime(110, now + 0.22)
    wg.gain.setValueAtTime(0.01, now)
    wg.gain.linearRampToValueAtTime(0.28, now + 0.16)
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.23)
    whoosh.connect(wg).connect(out)
    whoosh.start(now)
    whoosh.stop(now + 0.24)

    const hit = now + 0.22
    // Sub-bass earthquake drop
    const quake = ctx.createOscillator()
    const qg = ctx.createGain()
    quake.type = 'sine'
    quake.frequency.setValueAtTime(150, hit)
    quake.frequency.exponentialRampToValueAtTime(22, hit + 0.95)
    qg.gain.setValueAtTime(0.95, hit)
    qg.gain.exponentialRampToValueAtTime(0.001, hit + 1.0)
    quake.connect(qg).connect(out)
    quake.start(hit)
    quake.stop(hit + 1.05)

    // Metallic hammer anvil clang harmonics
    ;[880, 1318.5, 2093].forEach((f, idx) => {
      const clang = ctx.createOscillator()
      const cg = ctx.createGain()
      clang.type = 'triangle'
      clang.frequency.setValueAtTime(f, hit)
      clang.frequency.exponentialRampToValueAtTime(f * 0.92, hit + 0.5)
      cg.gain.setValueAtTime(0.26 / (idx + 1), hit)
      cg.gain.exponentialRampToValueAtTime(0.001, hit + 0.55)
      clang.connect(cg).connect(out)
      clang.start(hit)
      clang.stop(hit + 0.58)
    })

    // Thunder crack noise burst
    const dur = 0.95
    const bufSize = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < bufSize; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.28))
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1200, hit)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.8, hit)
    ng.gain.exponentialRampToValueAtTime(0.001, hit + dur)
    noise.connect(bp).connect(ng).connect(out)
    noise.start(hit)
    return
  }

  if (slamFx === 'bubble_heart') {
    // Cute bouncy bubble pops + magical sparkle chime!
    ;[0, 0.1, 0.21, 0.34].forEach((off, idx) => {
      const t = now + off
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      const base = 520 + idx * 180
      osc.frequency.setValueAtTime(base, t)
      osc.frequency.exponentialRampToValueAtTime(base * 2.1, t + 0.08)
      g.gain.setValueAtTime(0.01, t)
      g.gain.linearRampToValueAtTime(0.28, t + 0.015)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + 0.12)
    })
    ;[1046.5, 1318.5, 1568, 2093].forEach((f, idx) => {
      const t = now + 0.16 + idx * 0.055
      const ch = ctx.createOscillator()
      const cg = ctx.createGain()
      ch.type = 'triangle'
      ch.frequency.setValueAtTime(f, t)
      cg.gain.setValueAtTime(0.14, t)
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
      ch.connect(cg).connect(out)
      ch.start(t)
      ch.stop(t + 0.38)
    })
    return
  }

  if (slamFx === 'duck') {
    // Hilarious rubber duck squeak x2!
    ;[0, 0.16].forEach((off) => {
      const t = now + off
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(980, t)
      osc.frequency.exponentialRampToValueAtTime(1450, t + 0.06)
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.14)
      g.gain.setValueAtTime(0.01, t)
      g.gain.linearRampToValueAtTime(0.35, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + 0.16)
    })
    return
  }

  // 1) Heavy wooden/fire table thud
  const osc = ctx.createOscillator()
  const oscGain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(145, now)
  osc.frequency.exponentialRampToValueAtTime(30, now + 0.32)
  oscGain.gain.setValueAtTime(0.001, now)
  oscGain.gain.linearRampToValueAtTime(0.85, now + 0.012)
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
  osc.connect(oscGain).connect(out)
  osc.start(now)
  osc.stop(now + 0.42)

  // 2) Impact / Fire noise burst
  const dur = slamFx === 'default' ? 0.26 : 0.55
  const bufferSize = Math.floor(ctx.sampleRate * dur)
  const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = noiseBuf.getChannelData(0)
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (slamFx === 'default' ? 0.06 : 0.16)))
  }
  const noise = ctx.createBufferSource()
  noise.buffer = noiseBuf
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(slamFx === 'fire' ? 1200 : 900, now)
  const noiseGain = ctx.createGain()
  noiseGain.gain.setValueAtTime(0.68, now)
  noiseGain.gain.exponentialRampToValueAtTime(0.01, now + dur)
  noise.connect(filter).connect(noiseGain).connect(out)
  noise.start(now)

  // 3) Ceramic mahjong tiles rattling on the table
  const clacks = [0.05, 0.11, 0.17, 0.24, 0.32]
  clacks.forEach((offset, idx) => {
    const t = now + offset
    const clack = ctx.createOscillator()
    const cGain = ctx.createGain()
    clack.type = 'sine'
    clack.frequency.setValueAtTime(1750 + idx * 190 + (idx % 2) * 320, t)
    clack.frequency.exponentialRampToValueAtTime(680, t + 0.035)
    cGain.gain.setValueAtTime(0.14 / (1 + idx * 0.25), t)
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045)
    clack.connect(cGain).connect(out)
    clack.start(t)
    clack.stop(t + 0.05)
  })
}

/** Play a dramatic low double-heartbeat "bu-bum" sound for Tenpai aura & tense draws. */
export function playTenpaiHeartbeat(muted: boolean) {
  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime
  ;[0, 0.18].forEach((offset, idx) => {
    const t = now + offset
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(idx === 0 ? 78 : 66, t)
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.14)
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(idx === 0 ? 0.34 : 0.24, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
    osc.connect(g).connect(out)
    osc.start(t)
    osc.stop(t + 0.18)
  })
}

/** Synthesize crisp WebAudio SFX for Online interactive throwable table props. */
export function playPropThrowSound(
  muted: boolean,
  prop: 'tomato' | 'rose' | 'cash' | 'lemon_tea',
) {
  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime

  // Whoosh during flight (0..0.38s)
  const whoosh = ctx.createOscillator()
  const wg = ctx.createGain()
  whoosh.type = 'sine'
  whoosh.frequency.setValueAtTime(320, now)
  whoosh.frequency.exponentialRampToValueAtTime(720, now + 0.22)
  whoosh.frequency.exponentialRampToValueAtTime(240, now + 0.38)
  wg.gain.setValueAtTime(0.01, now)
  wg.gain.linearRampToValueAtTime(0.14, now + 0.14)
  wg.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
  whoosh.connect(wg).connect(out)
  whoosh.start(now)
  whoosh.stop(now + 0.4)

  const hit = now + 0.42
  if (prop === 'tomato') {
    // Juicy splat!
    const splat = ctx.createOscillator()
    const sg = ctx.createGain()
    splat.type = 'sawtooth'
    splat.frequency.setValueAtTime(260, hit)
    splat.frequency.exponentialRampToValueAtTime(65, hit + 0.18)
    sg.gain.setValueAtTime(0.32, hit)
    sg.gain.exponentialRampToValueAtTime(0.001, hit + 0.2)
    splat.connect(sg).connect(out)
    splat.start(hit)
    splat.stop(hit + 0.22)
  } else if (prop === 'rose') {
    // Romantic harp sparkle chord
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const t = hit + idx * 0.055
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.15, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.42)
    })
  } else if (prop === 'cash') {
    // Crisp bill flutter + coin ding
    ;[1318.5, 1760, 2093, 2637].forEach((f, idx) => {
      const t = hit + idx * 0.045
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.16, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.28)
    })
  } else {
    // Iced lemon tea ice-clink + splash
    ;[2600, 3200, 2100].forEach((f, idx) => {
      const t = hit + idx * 0.05
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.18, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.18)
    })
  }
}

/** Stage 1 (0–340ms): Rapid sleigh jingle-bell shimmer + rising wind whoosh as Santa charges in. */
export function playSantaSleighApproachAudio(muted: boolean) {
  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime

  // Rising air-swoosh noise
  const bufLen = Math.floor(ctx.sampleRate * 0.36)
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < bufLen; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(i / bufLen, 1.3)
  }
  const noise = ctx.createBufferSource()
  noise.buffer = buf
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(350, now)
  bp.frequency.exponentialRampToValueAtTime(1400, now + 0.34)
  bp.Q.setValueAtTime(1.8, now)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.02, now)
  ng.gain.linearRampToValueAtTime(0.24, now + 0.28)
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
  noise.connect(bp).connect(ng).connect(out)
  noise.start(now)
  noise.stop(now + 0.37)

  // Rapid bright jingle-bell pairs
  const bellFreqs = [2637, 3136, 3520]
  for (let k = 0; k < 4; k++) {
    const t = now + k * 0.08
    bellFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = idx === 0 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f * (1 + k * 0.015), t)
      g.gain.setValueAtTime(0.075 / (idx + 1), t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + 0.15)
    })
  }
}

/** Stage 2 (367ms exact impact): Haptics + crisp loud「啪！」slap crack + heavy bass table slam + festive bell chord crash. */
export function playSantaSleighImpactAudio(muted: boolean) {
  triggerStrongHaptic([40, 30, 260, 40, 170, 35, 110])
  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime

  // 1. Crisp loud「啪！」slap/crack transient
  const crackLen = Math.floor(ctx.sampleRate * 0.11)
  const crackBuf = ctx.createBuffer(1, crackLen, ctx.sampleRate)
  const cdata = crackBuf.getChannelData(0)
  for (let i = 0; i < crackLen; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.022))
    cdata[i] = (Math.random() * 2 - 1) * env
  }
  const crackSrc = ctx.createBufferSource()
  crackSrc.buffer = crackBuf
  const cbp = ctx.createBiquadFilter()
  cbp.type = 'bandpass'
  cbp.frequency.setValueAtTime(1650, now)
  cbp.Q.setValueAtTime(1.1, now)
  const cg = ctx.createGain()
  cg.gain.setValueAtTime(0.95, now)
  cg.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
  crackSrc.connect(cbp).connect(cg).connect(out)
  crackSrc.start(now)
  crackSrc.stop(now + 0.11)

  const snapOsc = ctx.createOscillator()
  const snapGain = ctx.createGain()
  snapOsc.type = 'triangle'
  snapOsc.frequency.setValueAtTime(2400, now)
  snapOsc.frequency.exponentialRampToValueAtTime(380, now + 0.065)
  snapGain.gain.setValueAtTime(0.36, now)
  snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075)
  snapOsc.connect(snapGain).connect(out)
  snapOsc.start(now)
  snapOsc.stop(now + 0.08)

  // 2. Heavy mahjong table bass slam + mid-wood resonance
  const sub = ctx.createOscillator()
  const subG = ctx.createGain()
  sub.type = 'sine'
  sub.frequency.setValueAtTime(165, now)
  sub.frequency.exponentialRampToValueAtTime(34, now + 0.34)
  subG.gain.setValueAtTime(0.85, now)
  subG.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
  sub.connect(subG).connect(out)
  sub.start(now)
  sub.stop(now + 0.38)

  const wood = ctx.createOscillator()
  const woodG = ctx.createGain()
  wood.type = 'triangle'
  wood.frequency.setValueAtTime(240, now)
  wood.frequency.exponentialRampToValueAtTime(95, now + 0.16)
  woodG.gain.setValueAtTime(0.55, now)
  woodG.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
  wood.connect(woodG).connect(out)
  wood.start(now)
  wood.stop(now + 0.2)

  // 3. Festive brass jingle crash chord
  ;[1046.5, 1318.5, 1568.0, 2093.0, 3136.0].forEach((f, idx) => {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = idx < 3 ? 'triangle' : 'sine'
    o.frequency.setValueAtTime(f, now)
    g.gain.setValueAtTime(0.16 / (1 + idx * 0.25), now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55)
    o.connect(g).connect(out)
    o.start(now)
    o.stop(now + 0.58)
  })
}

/** Stage 3 (435ms): Scattered porcelain mahjong tile clinks + bouncy jingle-bell rattle. */
export function playSantaSleighClatterAudio(muted: boolean) {
  if (muted) return
  const sfx = soundEngine.getSfxOutput()
  if (!sfx) return
  const { ctx, out } = sfx
  const now = ctx.currentTime

  const clinkFreqs = [1940, 2680, 2240, 3360, 2910]
  clinkFreqs.forEach((f, idx) => {
    const t = now + idx * 0.042 + Math.random() * 0.018
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(f, t)
    osc.frequency.exponentialRampToValueAtTime(f * 0.82, t + 0.055)
    g.gain.setValueAtTime(0.14 - idx * 0.015, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065)
    osc.connect(g).connect(out)
    osc.start(t)
    osc.stop(t + 0.07)
  })

  ;[2637, 3520, 3136].forEach((f, idx) => {
    const t = now + 0.06 + idx * 0.075
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(f, t)
    g.gain.setValueAtTime(0.07, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + 0.24)
  })
}
