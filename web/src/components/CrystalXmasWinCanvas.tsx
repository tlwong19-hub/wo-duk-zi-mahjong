import { useEffect, useRef } from 'react'
import { CRYSTAL_XMAS_SKIN } from '../skins/registry'
import type { CrystalWinTier, VfxQuality } from '../skins/registry'
import { playCrystalWinAudio } from '../skins/crystalXmasSfx'
import { getCrystalXmasSprites } from '../skins/crystalXmasTextures'

interface Props {
  tier: CrystalWinTier
  label: string
  sub?: string
  muted?: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
}

interface FlakeParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  tilt: number
  vtilt: number
  variant: number
  phase: number
  canGlint: boolean
}

interface MicroSpark {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  isGold: boolean
  phase: number
}

interface BokehOrb {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  isGold: boolean
  phase: number
}

function easeOutBack(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return 1 - Math.pow(1 - t, 3)
}

/**
 * 3-Beat, 3-Tier Luxury Crystal Snowflake Winning Hand VFX (0–2200ms):
 * - Tier 1 (0–2 fan), Tier 2 (3–7 fan), Tier 3 (8+ fan / Limit)
 * - Beat 1 (0–220ms): Deep sapphire spotlight vignette + winning hand rim lift
 * - Beat 2 (220–600ms): 2-frame crystalline flash & edge prismatic CA (Tier 2/3),
 *   hero Swarovski faceted snowflake burst + diamond sparks + ribbon trails + beveled foil typography
 * - Beat 3 (600–2200ms): Damped slow-motion curl-noise float + 3D tumble + selective 4-point
 *   starburst glints (~15–20% aligned facets) + 2–4 outer-corner bokeh orbs + smooth lighting return
 */
export function CrystalXmasWinCanvas({
  tier,
  label,
  sub,
  muted = false,
  quality = 'high',
  reducedMotion = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    playCrystalWinAudio(tier, muted)

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sprites = getCrystalXmasSprites()
    const { crystalPrimary, crystalRefraction, champagneGold, champagneHighlight } = CRYSTAL_XMAS_SKIN.palette
    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.35)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w * 0.5
    const cy = h * 0.44

    // Scale particle counts cleanly by Tier & Quality preset
    const qScale = quality === 'high' ? 1.0 : 0.62
    const flakeBase = tier === 3 ? 42 : tier === 2 ? 28 : 16
    const flakeCount = Math.max(8, Math.round(flakeBase * qScale * (reducedMotion ? 0.6 : 1)))
    const sparkCount = Math.max(12, Math.round((tier === 3 ? 64 : tier === 2 ? 40 : 22) * qScale))
    const bokehCount = tier === 3 ? 4 : tier === 2 ? 3 : 2

    // Pre-allocated pools (zero GC during 2200ms climax)
    const flakes: FlakeParticle[] = Array.from({ length: flakeCount }, (_, i) => {
      const a = (i / flakeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
      const spd = (190 + Math.random() * (tier === 3 ? 390 : tier === 2 ? 310 : 220)) * (reducedMotion ? 0.45 : 1)
      return {
        x: cx + (Math.random() - 0.5) * 28,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.76 - 30,
        size: (tier === 3 ? 28 : 24) + Math.random() * (tier === 3 ? 34 : 24),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 2.2,
        tilt: Math.random() * Math.PI * 2,
        vtilt: 1.1 + Math.random() * 1.9,
        variant: i % 3,
        phase: Math.random() * Math.PI * 2,
        // ~18% of flakes eligible for crisp 4-point anisotropic starburst glints
        canGlint: i % 5 === 0,
      }
    })

    const sparks: MicroSpark[] = Array.from({ length: sparkCount }, (_, i) => {
      const a = Math.random() * Math.PI * 2
      const spd = (110 + Math.random() * (tier === 3 ? 360 : 250)) * (reducedMotion ? 0.5 : 1)
      return {
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.82 - 18,
        r: 1.1 + Math.random() * 2.2,
        isGold: i % 3 === 0,
        phase: Math.random() * Math.PI * 2,
      }
    })

    // 2–4 large soft out-of-focus foreground bokeh orbs strictly in outer viewport corners
    const corners = [
      { x: w * 0.1, y: h * 0.14, vx: 14, vy: 8 },
      { x: w * 0.9, y: h * 0.16, vx: -14, vy: 10 },
      { x: w * 0.12, y: h * 0.84, vx: 12, vy: -9 },
      { x: w * 0.88, y: h * 0.82, vx: -12, vy: -8 },
    ]
    const bokehOrbs: BokehOrb[] = Array.from({ length: bokehCount }, (_, i) => ({
      x: corners[i].x,
      y: corners[i].y,
      vx: corners[i].vx,
      vy: corners[i].vy,
      size: 110 + (i % 2) * 38,
      isGold: i % 2 === 1,
      phase: i * 1.7,
    }))

    // Flowing champagne/ice ribbon trails (Tier 2 & 3)
    const ribbonCount = tier === 3 ? 4 : tier === 2 ? 2 : 0
    const ribbons = Array.from({ length: ribbonCount }, (_, i) => ({
      angle: (i / Math.max(1, ribbonCount)) * Math.PI * 2 + 0.4,
      rad: 55 + i * 24,
      isGold: i % 2 === 0,
    }))

    let rafId = 0
    const startTime = performance.now()
    let prevTime = startTime
    const TOTAL_MS = 2250

    const render = (now: number) => {
      const elapsed = now - startTime
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      if (elapsed > TOTAL_MS) {
        ctx.clearRect(0, 0, w, h)
        return
      }

      ctx.clearRect(0, 0, w, h)

      // 1. Beat 1 -> Beat 3: Deep sapphire spotlight vignette (dims outer edges to ~38–42%, smoothly eases back after 1450ms)
      let vigAlpha = 0
      if (elapsed < 220) {
        vigAlpha = easeOutCubic(elapsed / 220) * (tier === 3 ? 0.62 : tier === 2 ? 0.56 : 0.48)
      } else if (elapsed < 1500) {
        vigAlpha = tier === 3 ? 0.62 : tier === 2 ? 0.56 : 0.48
      } else {
        const fadeOut = Math.min(1, (elapsed - 1500) / 700)
        vigAlpha = (tier === 3 ? 0.62 : tier === 2 ? 0.56 : 0.48) * (1 - easeOutCubic(fadeOut))
      }

      if (vigAlpha > 0.005) {
        const spot = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.14, cx, cy, Math.max(w, h) * 0.72)
        spot.addColorStop(0, `rgba(22, 44, 82, ${vigAlpha * 0.18})`)
        spot.addColorStop(0.55, `rgba(11, 22, 44, ${vigAlpha * 0.72})`)
        spot.addColorStop(1, `rgba(6, 12, 26, ${vigAlpha})`)
        ctx.fillStyle = spot
        ctx.fillRect(0, 0, w, h)
      }

      // 2. Beat 2 Climax Reveal (220ms+): Tier 2 & 3 brief 2-frame crystalline exposure flash + edge-only prismatic CA
      if (tier >= 2 && elapsed >= 220 && elapsed < 370) {
        const caP = (elapsed - 220) / 150
        // 2-frame crisp crystalline exposure flash (~35ms)
        if (elapsed < 258 && !reducedMotion) {
          const flashA = (1 - (elapsed - 220) / 38) * (tier === 3 ? 0.34 : 0.22)
          ctx.fillStyle = `rgba(238, 247, 255, ${flashA})`
          ctx.fillRect(0, 0, w, h)
        }
        // Subtle edge-only prismatic chromatic aberration resolving cleanly within 150ms
        const edgeA = (1 - easeOutCubic(caP)) * (reducedMotion ? 0.14 : tier === 3 ? 0.34 : 0.22)
        ctx.save()
        ctx.lineWidth = 4
        ctx.strokeStyle = `rgba(174, 224, 255, ${edgeA})`
        ctx.strokeRect(3, 3, w - 6, h - 6)
        ctx.strokeStyle = `rgba(216, 180, 254, ${edgeA * 0.7})`
        ctx.strokeRect(7, 7, w - 14, h - 14)
        ctx.strokeStyle = `rgba(255, 241, 196, ${edgeA * 0.65})`
        ctx.strokeRect(11, 11, w - 22, h - 22)
        ctx.restore()
      }

      // 3. Beat 2 & 3: Flowing aurora / frost mist + ribbon trails + Hero Snowflake Burst
      if (elapsed >= 220) {
        const burstMs = elapsed - 220
        const burstSec = burstMs / 1000
        // Rapid damping after 380ms into dreamy slow-motion float
        const inSlowFloat = burstMs > 380
        const drag = inSlowFloat ? Math.pow(0.18, dt) : Math.pow(0.06, dt)
        const globalFade = elapsed > 1650 ? Math.max(0, 1 - (elapsed - 1650) / 550) : 1
        // Noise-like erosion fade curve
        const erodedFade = Math.pow(globalFade, 1.45)

        // Subtle radial zoom sheen rays behind callout (Tier 2 & 3)
        if (tier >= 2 && burstMs < 950) {
          const rayA = Math.sin(Math.min(1, burstMs / 950) * Math.PI) * (tier === 3 ? 0.2 : 0.12)
          ctx.save()
          ctx.translate(cx, cy)
          const rayCount = tier === 3 ? 12 : 8
          for (let i = 0; i < rayCount; i++) {
            const a = (i / rayCount) * Math.PI * 2 + burstSec * 0.12
            ctx.save()
            ctx.rotate(a)
            const rg = ctx.createLinearGradient(0, 0, Math.min(w, h) * 0.45, 0)
            rg.addColorStop(0, `rgba(238, 247, 255, ${rayA})`)
            rg.addColorStop(0.55, `rgba(174, 224, 255, ${rayA * 0.45})`)
            rg.addColorStop(1, 'rgba(174, 224, 255, 0)')
            ctx.fillStyle = rg
            ctx.beginPath()
            ctx.moveTo(0, -2)
            ctx.lineTo(Math.min(w, h) * 0.45, -16)
            ctx.lineTo(Math.min(w, h) * 0.45, 16)
            ctx.lineTo(0, 2)
            ctx.closePath()
            ctx.fill()
            ctx.restore()
          }
          ctx.restore()
        }

        // Delicate flowing ribbon trails
        if (ribbonCount > 0 && erodedFade > 0.02) {
          ctx.save()
          ctx.translate(cx, cy)
          for (const rb of ribbons) {
            const startA = rb.angle + burstSec * 0.9
            const span = Math.min(1.6, burstSec * 2.2)
            const r = rb.rad + easeOutCubic(Math.min(1, burstMs / 650)) * (tier === 3 ? 135 : 95)
            ctx.beginPath()
            ctx.arc(0, 0, r, startA, startA + span)
            ctx.strokeStyle = rb.isGold
              ? `rgba(230, 198, 124, ${0.42 * erodedFade})`
              : `rgba(174, 224, 255, ${0.46 * erodedFade})`
            ctx.lineWidth = 2.0
            ctx.stroke()
          }
          ctx.restore()
        }

        // Diamond micro-sparks sub-emitter
        for (const sp of sparks) {
          sp.vx *= drag
          sp.vy *= drag
          const curlX = Math.sin(burstSec * 2.4 + sp.phase) * 14
          const curlY = Math.cos(burstSec * 1.9 + sp.phase) * 10 + 8
          sp.x += (sp.vx + (inSlowFloat ? curlX : 0)) * dt
          sp.y += (sp.vy + (inSlowFloat ? curlY : 0)) * dt
          const tw = 0.5 + 0.5 * Math.sin(burstSec * 8 + sp.phase)
          ctx.save()
          ctx.translate(sp.x, sp.y)
          ctx.rotate(Math.PI / 4)
          ctx.fillStyle = sp.isGold
            ? `rgba(255, 241, 196, ${0.85 * tw * erodedFade})`
            : `rgba(238, 247, 255, ${0.88 * tw * erodedFade})`
          ctx.fillRect(-sp.r, -sp.r, sp.r * 2, sp.r * 2)
          ctx.restore()
        }

        // Hero Crystal Snowflakes (3D rotational tumble + curl-noise float + selective 4-point starburst glints)
        for (const f of flakes) {
          f.vx *= drag
          f.vy *= drag
          const windX = inSlowFloat ? Math.sin(burstSec * 1.6 + f.phase) * 18 : 0
          const windY = inSlowFloat ? 14 + Math.cos(burstSec * 1.3 + f.phase) * 9 : 0
          f.x += (f.vx + windX) * dt
          f.y += (f.vy + windY) * dt
          if (!reducedMotion) {
            f.rot += f.vrot * (inSlowFloat ? 0.35 : 0.9) * dt
            f.tilt += f.vtilt * (inSlowFloat ? 0.55 : 1.0) * dt
          }

          const cosTilt = Math.cos(f.tilt)
          const scaleX = Math.max(0.24, Math.abs(cosTilt))
          const sprite = sprites.snowflakes[f.variant]

          ctx.save()
          ctx.translate(f.x, f.y)
          ctx.rotate(f.rot)
          ctx.scale(scaleX, 1)
          ctx.globalAlpha = 0.92 * erodedFade
          ctx.drawImage(sprite, -f.size / 2, -f.size / 2, f.size, f.size)
          ctx.restore()

          // Fire crisp 4-point anisotropic starburst glint ONLY on ~18% of flakes when facet aligns with key light
          if (f.canGlint && Math.abs(cosTilt) > 0.88 && erodedFade > 0.15) {
            const glintAlpha = ((Math.abs(cosTilt) - 0.88) / 0.12) * erodedFade
            const gSize = f.size * 1.15
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            ctx.globalAlpha = glintAlpha * 0.9
            ctx.drawImage(sprites.starburst, f.x - gSize / 2, f.y - gSize / 2, gSize, gSize)
            ctx.restore()
          }
        }

        // 4. Callout Typography (「食糊！」 / 「自摸！」) scaling via Ease-Out Back + razor-sharp diagonal foil sheen
        const textP = Math.min(1, burstMs / 340)
        const textScale = reducedMotion ? 1 : 0.55 + 0.45 * easeOutBack(textP)
        const textAlpha = Math.min(1, burstMs / 120) * erodedFade
        const fontSize = Math.max(32, Math.min(64, Math.round(w * (tier === 3 ? 0.1 : 0.086))))

        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(textScale, textScale)
        ctx.globalAlpha = textAlpha
        ctx.font = `900 ${fontSize}px "Noto Serif TC", "Songti TC", serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        // Deep sapphire sculpted drop shadow
        ctx.shadowColor = 'rgba(11, 22, 44, 0.92)'
        ctx.shadowBlur = 18
        ctx.shadowOffsetY = 5

        // Ice-and-champagne-gold gradient fill
        const tg = ctx.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.55)
        tg.addColorStop(0, '#FFFFFF')
        tg.addColorStop(0.32, crystalPrimary)
        tg.addColorStop(0.58, champagneHighlight)
        tg.addColorStop(1, champagneGold)
        ctx.fillStyle = tg
        ctx.fillText(label, 0, 0)

        // Crisp beveled icy Fresnel stroke
        ctx.shadowBlur = 0
        ctx.shadowOffsetY = 0
        ctx.lineWidth = 1.6
        ctx.strokeStyle = crystalRefraction
        ctx.strokeText(label, 0, 0)

        // Diagonal specular foil sheen sweep across typography (320ms..920ms)
        if (!reducedMotion && burstMs >= 160 && burstMs <= 860) {
          const sweepP = (burstMs - 160) / 700
          const sweepX = -fontSize * 2.4 + sweepP * fontSize * 4.8
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const sg = ctx.createLinearGradient(sweepX - 24, -fontSize * 0.6, sweepX + 24, fontSize * 0.6)
          sg.addColorStop(0, 'rgba(255, 255, 255, 0)')
          sg.addColorStop(0.5, 'rgba(255, 248, 224, 0.85)')
          sg.addColorStop(1, 'rgba(255, 255, 255, 0)')
          ctx.fillStyle = sg
          ctx.fillText(label, 0, 0)
          ctx.restore()
        }

        // Optional fan / pattern subtitle
        if (sub) {
          ctx.font = `700 ${Math.max(13, Math.round(fontSize * 0.3))}px system-ui, -apple-system, sans-serif`
          ctx.fillStyle = champagneHighlight
          ctx.shadowColor = 'rgba(11, 22, 44, 0.95)'
          ctx.shadowBlur = 8
          ctx.fillText(sub, 0, fontSize * 0.72)
        }
        ctx.restore()

        // 5. Beat 3: 2–4 soft out-of-focus foreground bokeh orbs drifting strictly across outer viewport corners
        if (burstMs > 180) {
          const bokehIn = Math.min(1, (burstMs - 180) / 360)
          for (const b of bokehOrbs) {
            if (!reducedMotion) {
              b.x += b.vx * dt
              b.y += b.vy * dt
            }
            const img = b.isGold ? sprites.bokehGold : sprites.bokehBlue
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            ctx.globalAlpha = bokehIn * erodedFade * (tier === 3 ? 0.82 : 0.62)
            ctx.drawImage(img, b.x - b.size / 2, b.y - b.size / 2, b.size, b.size)
            ctx.restore()
          }
        }
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
    }
  }, [tier, label, sub, muted, quality, reducedMotion])

  return (
    <canvas
      ref={canvasRef}
      className="win-fx-canvas crystal-xmas-win-canvas"
      aria-hidden="true"
    />
  )
}
