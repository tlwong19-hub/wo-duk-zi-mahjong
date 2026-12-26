import { useEffect, useMemo, useRef, useState } from 'react'
import type { GachaPullOutcome, SlamFxSkin, SqueezeFxSkin, WinFxSkin } from '../shop'
import { soundEngine } from '../soundEngine'
import { DEEP_MALE_VOICE, playTableSlamSound, speakCantonese } from '../tableFx'
import { LuckyCat3DCanvas } from './LuckyCat3DCanvas'
import { SlamFxCanvas } from './SlamFxCanvas'
import { SqueezeFxCanvas } from './SqueezeFxCanvas'
import { WinFxCanvas } from './WinFxCanvas'

interface Props {
  outcomes: GachaPullOutcome[]
  muted: boolean
  onFinish: () => void
}

function playGachaSound(hasSsr: boolean, muted: boolean) {
  if (muted || typeof window === 'undefined') return
  try {
    const sfx = soundEngine.getSfxOutput()
    if (!sfx) return
    const { ctx, out } = sfx
    const now = ctx.currentTime

    // Starry capsule spin buildup (0..1.1s)
    ;[392, 440, 493.88, 587.33, 659.25, 783.99].forEach((f, idx) => {
      const t = now + idx * 0.14
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, t)
      g.gain.setValueAtTime(0.12, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.28)
    })

    if (hasSsr) {
      // Gold fake-out chime at 1.1s -> Rainbow Lightning crack & grand fanfare at 1.45s!
      const fake = ctx.createOscillator()
      const fg = ctx.createGain()
      fake.type = 'sine'
      fake.frequency.setValueAtTime(880, now + 1.1)
      fg.gain.setValueAtTime(0.2, now + 1.1)
      fg.gain.exponentialRampToValueAtTime(0.001, now + 1.42)
      fake.connect(fg).connect(out)
      fake.start(now + 1.1)
      fake.stop(now + 1.44)

      const flip = now + 1.45
      ;[523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, idx) => {
        const t = flip + idx * 0.055
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(f, t)
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(2400, t)
        g.gain.setValueAtTime(0.16, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.95)
        o.connect(lp).connect(g).connect(out)
        o.start(t)
        o.stop(t + 1.0)
      })
    } else {
      const pop = ctx.createOscillator()
      const pg = ctx.createGain()
      pop.type = 'sine'
      pop.frequency.setValueAtTime(659.25, now + 1.05)
      pop.frequency.exponentialRampToValueAtTime(1046.5, now + 1.35)
      pg.gain.setValueAtTime(0.22, now + 1.05)
      pg.gain.exponentialRampToValueAtTime(0.001, now + 1.45)
      pop.connect(pg).connect(out)
      pop.start(now + 1.05)
      pop.stop(now + 1.5)
    }
  } catch {
    // ignore
  }
}

/**
 * Fullscreen 60fps Starry Mahjong Gacha Machine Animation + Sequential SSR/Mythic Live Preview!
 * - Stage 1 ('roll'): Starry vortex + spinning Mahjong capsule; if SSR/Mythic hit, triggers Rainbow Lightning Fake-Out!
 * - Stage 2 ('ssr_preview'): Live 60fps preview of each SSR/Mythic item won, with "下一個" & top-right "全部 Skip".
 */
export function GachaAnimModal({ outcomes, muted, onFinish }: Props) {
  const ssrOutcomes = useMemo(() => outcomes.filter((o) => o.isSsrOrMythic), [outcomes])
  const hasSsr = ssrOutcomes.length > 0
  const hasEpic = useMemo(() => outcomes.some((o) => o.item.rarity === 'epic'), [outcomes])
  const onFinishRef = useRef(onFinish)
  onFinishRef.current = onFinish

  const [stage, setStage] = useState<'roll' | 'ssr_preview'>('roll')
  const [ssrIdx, setSsrIdx] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    playGachaSound(hasSsr, muted)
    const rollDuration = hasSsr ? 2350 : 1550
    const timer = window.setTimeout(() => {
      if (hasSsr) {
        setStage('ssr_preview')
      } else {
        onFinishRef.current()
      }
    }, rollDuration)
    return () => window.clearTimeout(timer)
  }, [hasSsr, muted])

  // Play SFX/voice when entering each SSR preview item
  useEffect(() => {
    if (stage !== 'ssr_preview') return
    const cur = ssrOutcomes[ssrIdx]
    if (!cur) return
    if (cur.item.category === 'slam_fx') {
      playTableSlamSound(muted, cur.item.value as SlamFxSkin)
    } else if (cur.item.category === 'boss_ai' || cur.item.category === 'voice_pack') {
      const text = cur.item.previewVoice ?? cur.item.phrases?.[0] ?? cur.item.name
      speakCantonese(text, muted, cur.item.previewDeepMale ? DEEP_MALE_VOICE : undefined)
    }
  }, [stage, ssrIdx, muted, ssrOutcomes])

  // 60fps Canvas Starry Mahjong Capsule + Rainbow Lightning Fake-out!
  useEffect(() => {
    if (stage !== 'roll') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w * 0.5
    const cy = h * 0.48
    const stars = Array.from({ length: 85 }, () => ({
      ang: Math.random() * Math.PI * 2,
      dist: 40 + Math.random() * Math.max(w, h) * 0.55,
      r: 1.2 + Math.random() * 2.4,
      spd: 0.7 + Math.random() * 1.8,
      col: ['#e0f2fe', '#fde047', '#f472b6', '#c084fc'][Math.floor(Math.random() * 4)],
    }))

    const rainbow = ['#f43f5e', '#f97316', '#facc15', '#34d399', '#38bdf8', '#a855f7']
    const start = performance.now()

    const drawBolt = (x1: number, y1: number, x2: number, y2: number, col: string, lw: number) => {
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      const segs = 7
      for (let i = 1; i < segs; i++) {
        const f = i / segs
        const jx = (Math.random() - 0.5) * 44
        const jy = (Math.random() - 0.5) * 32
        ctx.lineTo(x1 + (x2 - x1) * f + jx, y1 + (y2 - y1) * f + jy)
      }
      ctx.lineTo(x2, y2)
      ctx.strokeStyle = col
      ctx.lineWidth = lw
      ctx.stroke()
    }

    const render = (now: number) => {
      const t = (now - start) / 1000
      ctx.save()
      ctx.clearRect(0, 0, w, h)

      // Deep starry cosmos background
      const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.75)
      bg.addColorStop(0, hasSsr && t >= 1.45 ? 'rgba(88, 28, 135, 0.96)' : 'rgba(15, 23, 42, 0.96)')
      bg.addColorStop(1, 'rgba(2, 6, 23, 0.99)')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      // Camera shake during rainbow lightning fake-out!
      if (hasSsr && t >= 1.45 && t < 2.2) {
        const amp = 18 * Math.exp(-(t - 1.45) * 3.5)
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2)
      }

      // Swirling starfield vortex pulled toward center
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const s of stars) {
        const curAng = s.ang + t * s.spd * (1 + t * 0.8)
        const curDist = Math.max(12, s.dist * Math.max(0.18, 1 - t * 0.42))
        const sx = cx + Math.cos(curAng) * curDist
        const sy = cy + Math.sin(curAng) * curDist
        ctx.fillStyle = s.col
        ctx.beginPath()
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // Central Mahjong Capsule charging glow
      const isFakeout = hasSsr && t >= 1.45
      const isGoldPhase = (hasSsr && t >= 1.05 && t < 1.45) || (!hasSsr && hasEpic && t >= 0.95)
      const auraCol = isFakeout
        ? rainbow[Math.floor(t * 20) % rainbow.length]
        : isGoldPhase
          ? '#facc15'
          : '#38bdf8'

      const pulse = 1 + Math.sin(t * 16) * 0.08
      const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, 150 * pulse)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.35, auraCol)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(cx, cy, 150 * pulse, 0, Math.PI * 2)
      ctx.fill()

      // Spinning Mahjong Tile Capsule
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(t * (isFakeout ? 10 : 4.5))
      const sc = isFakeout ? 1.32 : 1.0 + Math.min(0.2, t * 0.16)
      ctx.scale(sc, sc)
      ctx.fillStyle = '#0f172a'
      ctx.strokeStyle = auraCol
      ctx.lineWidth = 4
      ctx.shadowColor = auraCol
      ctx.shadowBlur = 24
      ctx.beginPath()
      ctx.roundRect(-42, -54, 84, 108, 14)
      ctx.fill()
      ctx.stroke()
      ctx.font = 'bold 54px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.fillText('🀄', 0, 2)
      ctx.restore()

      // Rainbow Lightning Fake-Out Explosion (t >= 1.45s)!
      if (isFakeout) {
        const ft = t - 1.45
        const rad = ft * Math.max(w, h) * 1.15
        for (let i = 0; i < rainbow.length; i++) {
          const a = Math.max(0, 1 - ft / 0.85)
          ctx.strokeStyle = rainbow[i]
          ctx.globalAlpha = a
          ctx.lineWidth = 8 * a
          ctx.beginPath()
          ctx.arc(cx, cy, Math.max(8, rad - i * 22), 0, Math.PI * 2)
          ctx.stroke()

          // Jagged rainbow lightning bolts radiating outward
          const ang = (i / rainbow.length) * Math.PI * 2 + t * 3
          drawBolt(cx, cy, cx + Math.cos(ang) * Math.max(w, h) * 0.65, cy + Math.sin(ang) * Math.max(w, h) * 0.65, rainbow[i], 3.5)
        }
        ctx.globalAlpha = 1
        if (ft < 0.18) {
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - ft / 0.18) * 0.9})`
          ctx.fillRect(-30, -30, w + 60, h + 60)
        }
      } else if (!hasSsr && t >= 1.05) {
        const bt = t - 1.05
        const rad = bt * Math.max(w, h) * 0.95
        const a = Math.max(0, 1 - bt / 0.5)
        ctx.strokeStyle = hasEpic ? `rgba(192, 132, 252, ${a})` : `rgba(56, 189, 248, ${a})`
        ctx.lineWidth = 10 * a
        ctx.beginPath()
        ctx.arc(cx, cy, rad, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.restore()
      ctx.restore()
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [stage, hasSsr, hasEpic])

  const currentSsr = stage === 'ssr_preview' ? ssrOutcomes[ssrIdx] : null

  return (
    <div
      className="gacha-anim-overlay"
      data-testid="gacha-anim-modal"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="gacha-skip-btn"
        onClick={onFinish}
        data-testid="gacha-skip-all"
      >
        ⏭️ 全部 Skip
      </button>

      {stage === 'roll' && (
        <>
          <canvas ref={canvasRef} className="gacha-anim-canvas" />
          <div className="gacha-roll-caption">
            🎰 星空麻雀扭蛋旋轉中…
          </div>
        </>
      )}

      {stage === 'ssr_preview' && currentSsr && (
        <div className="gacha-ssr-stage" data-testid="gacha-ssr-preview">
          {/* Live 60fps Preview Canvas (or 3D WebGL Lucky Cat) for the won SSR/Mythic item! */}
          {currentSsr.item.category === 'win_fx' &&
            (currentSsr.item.value === 'lucky_cat' ? (
              <LuckyCat3DCanvas key={`gacha-win-${currentSsr.item.id}-${ssrIdx}`} muted={muted} />
            ) : (
              <WinFxCanvas
                key={`gacha-win-${currentSsr.item.id}-${ssrIdx}`}
                skin={currentSsr.item.value as WinFxSkin}
                muted={muted}
              />
            ))}
          {currentSsr.item.category === 'slam_fx' && (
            <SlamFxCanvas
              key={`gacha-slam-${currentSsr.item.id}-${ssrIdx}`}
              skin={currentSsr.item.value as SlamFxSkin}
            />
          )}
          {currentSsr.item.category === 'squeeze_fx' && (
            <SqueezeFxCanvas
              key={`gacha-sq-${currentSsr.item.id}-${ssrIdx}`}
              skin={currentSsr.item.value as SqueezeFxSkin}
              progress={0.9}
              revealed
            />
          )}
          {(currentSsr.item.category === 'boss_ai' ||
            currentSsr.item.category === 'voice_pack' ||
            currentSsr.item.category === 'theme' ||
            currentSsr.item.category === 'tile_skin') && (
            <div className={`gacha-emblem-stage rarity-${currentSsr.item.rarity}`}>
              <div className="gacha-emblem-aura" />
              <div className="gacha-emblem-icon">{currentSsr.item.icon}</div>
            </div>
          )}

          <div className="gacha-ssr-hud">
            <div className="gacha-ssr-congrats">
              🌈 🎉 恭喜獲得 {currentSsr.item.rarity === 'ssr' ? 'SSR' : '神話'}！
            </div>
            <div className="gacha-ssr-title">
              <span>{currentSsr.item.icon}</span>
              <span>{currentSsr.item.name}</span>
            </div>
            <div className="gacha-ssr-desc">{currentSsr.item.desc}</div>
            {currentSsr.isDuplicate && (
              <div className="gacha-ssr-dup">
                已擁有重複補償：+{currentSsr.refund.toLocaleString()} 💎
              </div>
            )}
            <div className="gacha-ssr-actions">
              <button
                type="button"
                className="gacha-next-btn"
                onClick={() => {
                  if (ssrIdx + 1 < ssrOutcomes.length) {
                    setSsrIdx(ssrIdx + 1)
                  } else {
                    onFinish()
                  }
                }}
                data-testid="gacha-ssr-next"
              >
                {ssrIdx + 1 < ssrOutcomes.length
                  ? `下一個${ssrOutcomes[ssrIdx + 1]?.item.rarity === 'ssr' ? ' SSR' : '神話'} (${ssrIdx + 1}/${ssrOutcomes.length}) ➔`
                  : '✅ 查看抽獎總覽'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
