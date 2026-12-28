import { useEffect, useRef } from 'react'
import { CRYSTAL_XMAS_SKIN } from '../skins/registry'
import type { VfxQuality } from '../skins/registry'
import { getCrystalXmasSprites } from '../skins/crystalXmasTextures'

interface Props {
  /** Slightly brighter & centered for Shop preview card. */
  preview?: boolean
  /** Reactive frost intensity (0.0 = calm, 0.55 = Tenpai ready hand, 1.0 = Win climax). */
  tableFrostIntensity?: number
  /** Active turn seat index (0=South/bottom, 1=East/right, 2=North/top, 3=West/left), or -1 if idle. */
  activeSeat?: number
  quality?: VfxQuality
  reducedMotion?: boolean
}

interface EdgeMote {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  phase: number
  isGold: boolean
}

/**
 * 60fps Luxury Crystal Christmas Mahjong Table Canvas:
 * - Fine-grain deep midnight velvet felt (#0B162C -> #162C52) with woven micro-normal overlay
 * - Ultra-subtle (5–8% opacity) geometric snowflake & Art-Deco filigree center watermark
 * - Brushed champagne-gold inner chamfered bezel + smoked crystal outer rail glow
 * - Recessed beveled sapphire compass with smooth breathing champagne-gold active-turn arc
 * - Sparse outer-edge drifting frost motes (keeps central discard river clean)
 * - Reactive `tableFrostIntensity` (0.0 -> 1.0) creeping crystalline frost veins along the bezel
 */
export function CrystalXmasTableCanvas({
  preview = false,
  tableFrostIntensity = 0,
  activeSeat = -1,
  quality = 'high',
  reducedMotion = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frostTargetRef = useRef(tableFrostIntensity)
  const activeSeatRef = useRef(activeSeat)

  frostTargetRef.current = Math.max(0, Math.min(1, tableFrostIntensity))
  activeSeatRef.current = activeSeat

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sprites = getCrystalXmasSprites()
    const velvetPattern = ctx.createPattern(sprites.velvetTile, 'repeat')
    const { feltOuter, feltCenter, champagneGold, champagneHighlight } =
      CRYSTAL_XMAS_SKIN.palette

    let rafId = 0
    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.35)

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(240, Math.floor(rect.width || 400))
      const h = Math.max(120, Math.floor(rect.height || 300))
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

    // Pre-allocate sparse outer-edge frost motes (object pool — zero runtime allocations)
    const moteCount = reducedMotion ? 8 : preview ? 16 : quality === 'high' ? 28 : 14
    const motes: EdgeMote[] = Array.from({ length: moteCount }, (_, i) => {
      // Spawn strictly in outer 18% perimeter band so central discard river stays clean
      const edge = i % 4
      let x = 0
      let y = 0
      if (edge === 0) {
        x = Math.random() * w
        y = Math.random() * h * 0.16
      } else if (edge === 1) {
        x = Math.random() * w
        y = h * (0.84 + Math.random() * 0.16)
      } else if (edge === 2) {
        x = Math.random() * w * 0.16
        y = Math.random() * h
      } else {
        x = w * (0.84 + Math.random() * 0.16)
        y = Math.random() * h
      }
      return {
        x,
        y,
        vx: (Math.random() - 0.5) * 7,
        vy: -3 - Math.random() * 6,
        r: 1.0 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        isGold: i % 5 === 0,
      }
    })

    // Deterministic frost-vein dendrite seeds around the 4 inner bezel edges
    const frostVeins = Array.from({ length: quality === 'high' ? 24 : 14 }, (_, i) => {
      const side = i % 4
      const frac = 0.08 + ((i * 0.37) % 0.84)
      const angleJitter = (((i * 73) % 100) / 100 - 0.5) * 0.55
      const lenScale = 0.65 + (((i * 41) % 100) / 100) * 0.55
      return { side, frac, angleJitter, lenScale }
    })

    let currentFrost = frostTargetRef.current
    const startTime = performance.now()
    let prevTime = startTime

    const drawArtDecoSnowflakeWatermark = (cx: number, cy: number, radius: number, alpha: number) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.strokeStyle = `rgba(174, 224, 255, ${alpha})`
      ctx.lineWidth = 1

      // Outer Art-Deco filigree octagon rings
      for (const rFrac of [0.96, 0.72, 0.44]) {
        ctx.beginPath()
        ctx.arc(0, 0, radius * rFrac, 0, Math.PI * 2)
        ctx.stroke()
      }

      // 6-fold geometric snowflake + Art-Deco chevrons
      for (let i = 0; i < 6; i++) {
        ctx.save()
        ctx.rotate((i * Math.PI) / 3)
        ctx.beginPath()
        ctx.moveTo(0, -radius * 0.22)
        ctx.lineTo(0, -radius)
        // Outer chevron
        ctx.moveTo(-radius * 0.14, -radius * 0.72)
        ctx.lineTo(0, -radius * 0.86)
        ctx.lineTo(radius * 0.14, -radius * 0.72)
        // Inner chevron
        ctx.moveTo(-radius * 0.18, -radius * 0.48)
        ctx.lineTo(0, -radius * 0.62)
        ctx.lineTo(radius * 0.18, -radius * 0.48)
        // Diamond facet
        ctx.moveTo(0, -radius * 0.28)
        ctx.lineTo(radius * 0.07, -radius * 0.36)
        ctx.lineTo(0, -radius * 0.44)
        ctx.lineTo(-radius * 0.07, -radius * 0.36)
        ctx.closePath()
        ctx.stroke()
        ctx.restore()
      }

      // Faint champagne-gold Art-Deco corner rays (strictly ultra-low contrast)
      ctx.strokeStyle = `rgba(230, 198, 124, ${alpha * 0.75})`
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6 + Math.PI / 12
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * radius * 0.44, Math.sin(a) * radius * 0.44)
        ctx.lineTo(Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68)
        ctx.stroke()
      }
      ctx.restore()
    }

    const drawCompassConsole = (cx: number, cy: number, r: number, t: number, seat: number) => {
      ctx.save()
      ctx.translate(cx, cy)

      // Recessed sapphire-glass disc
      const discGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r)
      discGrad.addColorStop(0, 'rgba(26, 54, 98, 0.52)')
      discGrad.addColorStop(0.75, 'rgba(11, 22, 44, 0.64)')
      discGrad.addColorStop(1, 'rgba(7, 15, 31, 0.72)')
      ctx.fillStyle = discGrad
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()

      // Beveled icy Fresnel rim + champagne-gold inner ring
      ctx.strokeStyle = 'rgba(174, 224, 255, 0.28)'
      ctx.lineWidth = 1.5
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(230, 198, 124, 0.34)'
      ctx.lineWidth = 0.9
      ctx.stroke()

      // Crisp directional glyphs (東南西北)
      const winds: { ch: string; x: number; y: number; seatIdx: number }[] = [
        { ch: '東', x: 0, y: r * 0.62, seatIdx: 0 },
        { ch: '南', x: r * 0.62, y: 0, seatIdx: 1 },
        { ch: '西', x: 0, y: -r * 0.62, seatIdx: 2 },
        { ch: '北', x: -r * 0.62, y: 0, seatIdx: 3 },
      ]
      ctx.font = `600 ${Math.max(9, Math.round(r * 0.28))}px "Noto Serif TC", "Songti TC", serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const wd of winds) {
        const isActive = seat === wd.seatIdx
        ctx.fillStyle = isActive ? champagneHighlight : 'rgba(238, 247, 255, 0.42)'
        ctx.fillText(wd.ch, wd.x, wd.y)
      }

      // Smooth breathing champagne-gold Fresnel edge arc for active player seat
      if (seat >= 0 && seat <= 3) {
        // 0=bottom (+PI/2), 1=right (0), 2=top (-PI/2), 3=left (PI)
        const baseAngles = [Math.PI * 0.5, 0, -Math.PI * 0.5, Math.PI]
        const centerA = baseAngles[seat]
        const breathe = reducedMotion ? 0.72 : 0.55 + 0.45 * Math.sin(t * 2.4)
        ctx.save()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.93, centerA - 0.58, centerA + 0.58)
        ctx.strokeStyle = `rgba(255, 241, 196, ${0.42 + breathe * 0.45})`
        ctx.lineWidth = 2.4
        ctx.shadowColor = champagneGold
        ctx.shadowBlur = 10
        ctx.stroke()
        ctx.restore()
      }

      ctx.restore()
    }

    const drawReactiveFrostVeins = (intensity: number) => {
      if (intensity <= 0.01) return
      ctx.save()
      const maxReach = Math.min(w, h) * (0.06 + intensity * 0.13)
      const inset = preview ? 7 : 10

      // Soft icy rim vignette along inner gold bezel
      const rimAlpha = intensity * 0.22
      const topGrad = ctx.createLinearGradient(0, inset, 0, inset + maxReach * 0.9)
      topGrad.addColorStop(0, `rgba(174, 224, 255, ${rimAlpha})`)
      topGrad.addColorStop(1, 'rgba(174, 224, 255, 0)')
      ctx.fillStyle = topGrad
      ctx.fillRect(inset, inset, w - inset * 2, maxReach * 0.9)

      const botGrad = ctx.createLinearGradient(0, h - inset, 0, h - inset - maxReach * 0.9)
      botGrad.addColorStop(0, `rgba(174, 224, 255, ${rimAlpha})`)
      botGrad.addColorStop(1, 'rgba(174, 224, 255, 0)')
      ctx.fillStyle = botGrad
      ctx.fillRect(inset, h - inset - maxReach * 0.9, w - inset * 2, maxReach * 0.9)

      // Delicate crystalline frost veins creeping inward
      ctx.strokeStyle = `rgba(238, 247, 255, ${0.14 + intensity * 0.36})`
      ctx.lineWidth = 1
      for (const v of frostVeins) {
        let sx = 0
        let sy = 0
        let baseAngle = 0
        if (v.side === 0) {
          sx = inset + v.frac * (w - inset * 2)
          sy = inset
          baseAngle = Math.PI * 0.5
        } else if (v.side === 1) {
          sx = inset + v.frac * (w - inset * 2)
          sy = h - inset
          baseAngle = -Math.PI * 0.5
        } else if (v.side === 2) {
          sx = inset
          sy = inset + v.frac * (h - inset * 2)
          baseAngle = 0
        } else {
          sx = w - inset
          sy = inset + v.frac * (h - inset * 2)
          baseAngle = Math.PI
        }
        const len = maxReach * v.lenScale * (0.45 + intensity * 0.55)
        const a = baseAngle + v.angleJitter
        const mx = sx + Math.cos(a) * len * 0.55
        const my = sy + Math.sin(a) * len * 0.55
        const ex = sx + Math.cos(a) * len
        const ey = sy + Math.sin(a) * len

        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(ex, ey)
        // Dendritic side spurs
        ctx.moveTo(mx, my)
        ctx.lineTo(mx + Math.cos(a + 0.52) * len * 0.36, my + Math.sin(a + 0.52) * len * 0.36)
        ctx.moveTo(mx, my)
        ctx.lineTo(mx + Math.cos(a - 0.52) * len * 0.36, my + Math.sin(a - 0.52) * len * 0.36)
        ctx.stroke()
      }
      ctx.restore()
    }

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      const t = (now - startTime) / 1000
      prevTime = now

      // Smoothly approach target tableFrostIntensity
      const targetFrost = preview ? Math.max(0.35, frostTargetRef.current) : frostTargetRef.current
      currentFrost += (targetFrost - currentFrost) * Math.min(1, dt * 3.8)

      // 1. Midnight Velvet Navy base (#0B162C outer -> #162C52 center glow, upper-left 45° key light bias)
      const cx = w * 0.5
      const cy = h * 0.5
      const lightX = w * 0.38
      const lightY = h * 0.36
      const bgGrad = ctx.createRadialGradient(lightX, lightY, Math.min(w, h) * 0.05, cx, cy, Math.max(w, h) * 0.78)
      bgGrad.addColorStop(0, feltCenter)
      bgGrad.addColorStop(0.62, '#102140')
      bgGrad.addColorStop(1, feltOuter)
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, w, h)

      // 2. Woven velvet micro-normal texture overlay
      if (velvetPattern) {
        ctx.save()
        ctx.fillStyle = velvetPattern
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      // 3. Ultra-subtle (5–8% opacity) center geometric snowflake & Art-Deco filigree watermark
      const wmRadius = Math.min(w, h) * (preview ? 0.38 : 0.28)
      drawArtDecoSnowflakeWatermark(cx, cy, wmRadius, preview ? 0.11 : 0.068)

      // 4. Recessed beveled sapphire compass console (centered)
      if (preview || Math.min(w, h) >= 240) {
        const compassR = Math.min(w, h) * (preview ? 0.19 : 0.082)
        drawCompassConsole(cx, cy, Math.max(24, compassR), t, preview ? 0 : activeSeatRef.current)
      }

      // 5. Smoked translucent crystal outer rail + brushed champagne-gold inner chamfered bezel
      const outerPad = preview ? 3 : 4
      const innerPad = preview ? 7 : 10

      // Outer smoked crystal rail cool-white / ice-blue edge illumination
      ctx.save()
      ctx.strokeStyle = 'rgba(174, 224, 255, 0.22)'
      ctx.lineWidth = preview ? 2.5 : 3.5
      ctx.strokeRect(outerPad, outerPad, w - outerPad * 2, h - outerPad * 2)

      // Brushed champagne-gold inner chamfered trim catching upper-left 45° specular glint
      const glintPhase = reducedMotion ? 0.25 : (Math.sin(t * 0.65) + 1) * 0.5
      const goldGrad = ctx.createLinearGradient(0, 0, w, h)
      goldGrad.addColorStop(0, champagneHighlight)
      goldGrad.addColorStop(Math.max(0.08, Math.min(0.42, 0.15 + glintPhase * 0.22)), champagneGold)
      goldGrad.addColorStop(0.55, 'rgba(230, 198, 124, 0.45)')
      goldGrad.addColorStop(0.85, champagneGold)
      goldGrad.addColorStop(1, 'rgba(255, 241, 196, 0.65)')
      ctx.strokeStyle = goldGrad
      ctx.lineWidth = 1.4
      ctx.strokeRect(innerPad, innerPad, w - innerPad * 2, h - innerPad * 2)

      // Subtle icy Fresnel hairline inside gold bezel
      ctx.strokeStyle = 'rgba(238, 247, 255, 0.12)'
      ctx.lineWidth = 0.8
      ctx.strokeRect(innerPad + 2, innerPad + 2, w - (innerPad + 2) * 2, h - (innerPad + 2) * 2)
      ctx.restore()

      // 6. Reactive frost veins driven by tableFrostIntensity
      drawReactiveFrostVeins(currentFrost)

      // 7. Sparse, ultra-low-opacity drifting frost motes near outer table edges
      for (const m of motes) {
        if (!reducedMotion) {
          m.x += (m.vx + Math.sin(t * 0.8 + m.phase) * 3.5) * dt
          m.y += m.vy * dt
          if (m.y < -8) m.y = h + 8
          if (m.x < -8) m.x = w + 8
          if (m.x > w + 8) m.x = -8
        }
        // Keep central discard river clean by fading any mote that drifts inward
        const nx = Math.abs(m.x - cx) / (w * 0.5)
        const ny = Math.abs(m.y - cy) / (h * 0.5)
        const edgeFactor = Math.max(0, Math.min(1, (Math.max(nx, ny) - 0.58) / 0.32))
        if (edgeFactor <= 0.02) continue
        const twinkle = reducedMotion ? 0.65 : 0.45 + 0.55 * Math.sin(t * 1.6 + m.phase)
        const alpha = (preview ? 0.38 : 0.24) * edgeFactor * twinkle
        ctx.fillStyle = m.isGold
          ? `rgba(255, 241, 196, ${alpha})`
          : `rgba(238, 247, 255, ${alpha})`
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // Subtle upper-left specular crystal corner flare
      const cornerFlare = ctx.createRadialGradient(innerPad, innerPad, 0, innerPad, innerPad, Math.min(w, h) * 0.24)
      cornerFlare.addColorStop(0, 'rgba(238, 247, 255, 0.11)')
      cornerFlare.addColorStop(0.5, 'rgba(174, 224, 255, 0.04)')
      cornerFlare.addColorStop(1, 'rgba(174, 224, 255, 0)')
      ctx.fillStyle = cornerFlare
      ctx.fillRect(0, 0, w * 0.4, h * 0.4)

      if (!document.hidden && (!reducedMotion || Math.abs(currentFrost - targetFrost) > 0.01)) {
        rafId = requestAnimationFrame(render)
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId)
      } else {
        prevTime = performance.now()
        cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(render)
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('resize', onResize)
    }
  }, [preview, quality, reducedMotion, tableFrostIntensity])

  return (
    <canvas
      ref={canvasRef}
      className="table-theme-canvas crystal-xmas-table-canvas"
      aria-hidden="true"
    />
  )
}
