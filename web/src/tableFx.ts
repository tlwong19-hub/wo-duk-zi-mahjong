/** Quick chat Cantonese voice TTS + Table Slam sound & haptic feedback. */

export const QUICK_CHAT_PHRASES: readonly string[] = [
  '一二一二隻腳啦',
  '慢吞吞食雲吞',
  '大蝦細俾屎餵呀',
  '嗱小心呀',
  '哇 乜你噉都打得出呀',
  '真係 太 唔小心啦',
  '師兄 睇路呀',
  '若要人不知 唔好噤低B',
  '奶奶呢啲唔係叫鬆呀 叫誅呀',
] as const

export interface VoiceStyle {
  pitch?: number
  rate?: number
}

/** Deep, resonant masculine voice preset (雄厚男聲) for「微臣董超先行告退！」 */
export const DEEP_MALE_VOICE: VoiceStyle = { pitch: 0.62, rate: 0.88 }

let sharedCtx: AudioContext | null = null

function getAudioCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!sharedCtx) sharedCtx = new Ctor()
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {})
    }
    return sharedCtx
  } catch {
    return null
  }
}

/** Play a subtle chat pop chime so players hear a cue even if TTS is unavailable. */
function playChatPop() {
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(520, now)
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.08)
  gain.gain.setValueAtTime(0.001, now)
  gain.gain.linearRampToValueAtTime(0.14, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
  osc.connect(gain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.15)
}

/** Speak a Cantonese quick-chat line via Android native TTS (or Web Speech API fallback). */
export function speakCantonese(text: string, muted: boolean, style?: VoiceStyle) {
  if (muted) return
  playChatPop()
  const pitch = style?.pitch ?? 1.0
  const rate = style?.rate ?? 1.05
  try {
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

/** Play a punchy table slam sound matching the player's equipped SlamFxSkin + vibration. */
export function playTableSlamSound(
  muted: boolean,
  slamFx: 'default' | 'duck' | 'fire' | 'thor' | 'bubble_heart' = 'default',
) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(slamFx === 'thor' ? [120, 30, 160, 30, 120] : slamFx === 'bubble_heart' ? [35, 30, 55] : [90, 35, 110])
    }
  } catch {
    // ignore
  }
  if (muted) return
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime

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
      osc.connect(g).connect(ctx.destination)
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
      ch.connect(cg).connect(ctx.destination)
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
      osc.connect(g).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.16)
    })
    return
  }

  // 1) Heavy wooden/mythic table thud
  const osc = ctx.createOscillator()
  const oscGain = ctx.createGain()
  osc.type = slamFx === 'thor' ? 'sawtooth' : 'triangle'
  osc.frequency.setValueAtTime(slamFx === 'thor' ? 180 : 145, now)
  osc.frequency.exponentialRampToValueAtTime(slamFx === 'thor' ? 24 : 34, now + (slamFx === 'thor' ? 0.45 : 0.28))
  oscGain.gain.setValueAtTime(0.001, now)
  oscGain.gain.linearRampToValueAtTime(0.72, now + 0.012)
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + (slamFx === 'thor' ? 0.5 : 0.34))
  osc.connect(oscGain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.52)

  // 2) Impact / Fire / Thunder noise burst
  const dur = slamFx === 'default' ? 0.22 : 0.45
  const bufferSize = Math.floor(ctx.sampleRate * dur)
  const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = noiseBuf.getChannelData(0)
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (slamFx === 'default' ? 0.055 : 0.14)))
  }
  const noise = ctx.createBufferSource()
  noise.buffer = noiseBuf
  const filter = ctx.createBiquadFilter()
  filter.type = slamFx === 'thor' ? 'bandpass' : 'lowpass'
  filter.frequency.setValueAtTime(slamFx === 'thor' ? 1600 : slamFx === 'fire' ? 1200 : 900, now)
  const noiseGain = ctx.createGain()
  noiseGain.gain.setValueAtTime(0.6, now)
  noiseGain.gain.exponentialRampToValueAtTime(0.01, now + dur)
  noise.connect(filter).connect(noiseGain).connect(ctx.destination)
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
    clack.connect(cGain).connect(ctx.destination)
    clack.start(t)
    clack.stop(t + 0.05)
  })
}

/** Play a dramatic low double-heartbeat "bu-bum" sound for Tenpai aura & tense draws. */
export function playTenpaiHeartbeat(muted: boolean) {
  if (muted) return
  const ctx = getAudioCtx()
  if (!ctx) return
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
    osc.connect(g).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.18)
  })
}
