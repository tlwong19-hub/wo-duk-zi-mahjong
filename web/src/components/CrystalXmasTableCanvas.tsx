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
 * Luxury Crystal Christmas Mahjong Table Canvas (mobile-optimized):
 * - Offscreen-cached static layer (midnight velvet gradient, woven micro-normal pattern,
 *   Art-Deco snowflake watermark, recessed sapphire compass, crystal/gold bezel & corner flare)
 *   baked ONLY on mount / resize.
 * - Dynamic layer throttled to ~30fps with DPR cap, zero shadowBlur, batched frost-vein path,
 *   and lightweight outer-edge frost motes.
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
  const wakeRenderRef = useRef<(() => void) | null>(null)

  frostTargetRef.current = Math.max(0, Math.min(1, tableFrostIntensity))
  activeSeatRef.current = activeSeat

  // Wake render loop cleanly when frost or active seat changes (without tearing down canvas/pools)
  useEffect(() => {
    wakeRenderRef.current?.()
  }, [tableFrostIntensity, activeSeat])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const staticCanvas = document.createElement('canvas')
    const sctx = staticCanvas.getContext('2d')
    if (!sctx) return

    const sprites = getCrystalXmasSprites()
    const velvetPattern = sctx.createPattern(sprites.velvetTile, 'repeat')
    const { feltOuter, feltCenter, champagneGold, champagneHighlight } =
      CRYSTAL_XMAS_SKIN.palette

    let rafId = 0
    let lastDraw = 0
    const FRAME_MS = 33
    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.25 : 1)

    const drawArtDecoSnowflakeWatermark = (target: CanvasRenderingContext2D, cx: number, cy: number, radius: number, alpha: number) => {
      target.save()
      target.translate(cx, cy)
      target.strokeStyle = `rgba(174, 224, 255, ${alpha})`
      target.lineWidth = 1

      target.beginPath()
      for (const rFrac of [0.96, 0.72, 0.44]) {
        target.moveTo(radius * rFrac, 0)
        target.arc(0, 0, radius * rFrac, 0, Math.PI * 2)
      }
      target.stroke()

      for (let i = 0; i < 6; i++) {
        target.save()
        target.rotate((i * Math.PI) / 3)
        target.beginPath()
        target.moveTo(0, -radius * 0.22)
        target.lineTo(0, -radius)
        target.moveTo(-radius * 0.14, -radius * 0.72)
        target.lineTo(0, -radius * 0.86)
        target.lineTo(radius * 0.14, -radius * 0.72)
        target.moveTo(-radius * 0.18, -radius * 0.48)
        target.lineTo(0, -radius * 0.62)
        target.lineTo(radius * 0.18, -radius * 0.48)
        target.moveTo(0, -radius * 0.28)
        target.lineTo(radius * 0.07, -radius * 0.36)
        target.lineTo(0, -radius * 0.44)
        target.lineTo(-radius * 0.07, -radius * 0.36)
        target.closePath()
        target.stroke()
        target.restore()
      }

      target.strokeStyle = `rgba(230, 198, 124, ${alpha * 0.75})`
      target.beginPath()
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6 + Math.PI / 12
        target.moveTo(Math.cos(a) * radius * 0.44, Math.sin(a) * radius * 0.44)
        target.lineTo(Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68)
      }
      target.stroke()
      target.restore()
    }

    const bakeStaticLayer = (w: number, h: number) => {
      staticCanvas.width = Math.floor(w * dpr)
      staticCanvas.height = Math.floor(h * dpr)
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const cx = w * 0.5
      const cy = h * 0.5
      const lightX = w * 0.38
      const lightY = h * 0.36

      // 1. Midnight Velvet Navy base (#0B162C outer -> #162C52 center glow)
      const bgGrad = sctx.createRadialGradient(lightX, lightY, Math.min(w, h) * 0.05, cx, cy, Math.max(w, h) * 0.78)
      bgGrad.addColorStop(0, feltCenter)
      bgGrad.addColorStop(0.62, '#102140')
      bgGrad.addColorStop(1, feltOuter)
      sctx.fillStyle = bgGrad
      sctx.fillRect(0, 0, w, h)

      // 2. Woven velvet micro-normal texture overlay
      if (velvetPattern) {
        sctx.fillStyle = velvetPattern
        sctx.fillRect(0, 0, w, h)
      }

      // 3. Ultra-subtle center geometric snowflake & Art-Deco filigree watermark
      const wmRadius = Math.min(w, h) * (preview ? 0.38 : 0.28)
      drawArtDecoSnowflakeWatermark(sctx, cx, cy, wmRadius, preview ? 0.11 : 0.068)

      // 4. Static recessed sapphire compass disc, rings & base directional glyphs
      if (preview || Math.min(w, h) >= 240) {
        const r = Math.max(24, Math.min(w, h) * (preview ? 0.19 : 0.082))
        sctx.save()
        sctx.translate(cx, cy)

        const discGrad = sctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r)
        discGrad.addColorStop(0, 'rgba(26, 54, 98, 0.52)')
        discGrad.addColorStop(0.75, 'rgba(11, 22, 44, 0.64)')
        discGrad.addColorStop(1, 'rgba(7, 15, 31, 0.72)')
        sctx.fillStyle = discGrad
        sctx.beginPath()
        sctx.arc(0, 0, r, 0, Math.PI * 2)
        sctx.fill()

        sctx.strokeStyle = 'rgba(174, 224, 255, 0.28)'
        sctx.lineWidth = 1.5
        sctx.stroke()

        sctx.beginPath()
        sctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
        sctx.strokeStyle = 'rgba(230, 198, 124, 0.34)'
        sctx.lineWidth = 0.9
        sctx.stroke()

        sctx.font = `600 ${Math.max(9, Math.round(r * 0.28))}px "Noto Serif TC", "Songti TC", serif`
        sctx.textAlign = 'center'
        sctx.textBaseline = 'middle'
        sctx.fillStyle = 'rgba(238, 247, 255, 0.42)'
        sctx.fillText('東', 0, r * 0.62)
        sctx.fillText('南', r * 0.62, 0)
        sctx.fillText('西', 0, -r * 0.62)
        sctx.fillText('北', -r * 0.62, 0)
        sctx.restore()
      }

      // 5. Smoked translucent crystal outer rail + brushed champagne-gold inner chamfered bezel
      const outerPad = preview ? 3 : 4
      const innerPad = preview ? 7 : 10

      sctx.strokeStyle = 'rgba(174, 224, 255, 0.22)'
      sctx.lineWidth = preview ? 2.5 : 3.5
      sctx.strokeRect(outerPad, outerPad, w - outerPad * 2, h - outerPad * 2)

      const goldGrad = sctx.createLinearGradient(0, 0, w, h)
      goldGrad.addColorStop(0, champagneHighlight)
      goldGrad.addColorStop(0.28, champagneGold)
      goldGrad.addColorStop(0.55, 'rgba(230, 198, 124, 0.45)')
      goldGrad.addColorStop(0.85, champagneGold)
      goldGrad.addColorStop(1, 'rgba(255, 241, 196, 0.65)')
      sctx.strokeStyle = goldGrad
      sctx.lineWidth = 1.4
      sctx.strokeRect(innerPad, innerPad, w - innerPad * 2, h - innerPad * 2)

      sctx.strokeStyle = 'rgba(238, 247, 255, 0.12)'
      sctx.lineWidth = 0.8
      sctx.strokeRect(innerPad + 2, innerPad + 2, w - (innerPad + 2) * 2, h - (innerPad + 2) * 2)

      // 6. Subtle upper-left specular crystal corner flare
      const cornerFlare = sctx.createRadialGradient(innerPad, innerPad, 0, innerPad, innerPad, Math.min(w, h) * 0.24)
      cornerFlare.addColorStop(0, 'rgba(238, 247, 255, 0.11)')
      cornerFlare.addColorStop(0.5, 'rgba(174, 224, 255, 0.04)')
      cornerFlare.addColorStop(1, 'rgba(174, 224, 255, 0)')
      sctx.fillStyle = cornerFlare
      sctx.fillRect(0, 0, w * 0.4, h * 0.4)
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(240, Math.floor(rect.width || 400))
      const h = Math.max(120, Math.floor(rect.height || 300))
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      bakeStaticLayer(w, h)
      return { w, h }
    }
    let { w, h } = resize()
    const onResize = () => {
      const s = resize()
      w = s.w
      h = s.h
      lastDraw = 0
      wakeRenderRef.current?.()
    }
    window.addEventListener('resize', onResize)

    // Pre-allocate sparse outer-edge frost motes (object pool)
    const moteCount = reducedMotion ? 6 : preview ? 12 : quality === 'high' ? 18 : 10
    const motes: EdgeMote[] = Array.from({ length: moteCount }, (_, i) => {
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
    const frostVeins = Array.from({ length: quality === 'high' ? 20 : 12 }, (_, i) => {
      const side = i % 4
      const frac = 0.08 + ((i * 0.37) % 0.84)
      const angleJitter = (((i * 73) % 100) / 100 - 0.5) * 0.55
      const lenScale = 0.65 + (((i * 41) % 100) / 100) * 0.55
      return { side, frac, angleJitter, lenScale }
    })

    let currentFrost = frostTargetRef.current
    const startTime = performance.now()
    let prevTime = startTime

    const drawActiveCompassHighlight = (cx: number, cy: number, r: number, t: number, seat: number) => {
      if (seat < 0 || seat > 3) return
      const winds = [
        { ch: '東', x: 0, y: r * 0.62 },
        { ch: '南', x: r * 0.62, y: 0 },
        { ch: '西', x: 0, y: -r * 0.62 },
        { ch: '北', x: -r * 0.62, y: 0 },
      ]
      const baseAngles = [Math.PI * 0.5, 0, -Math.PI * 0.5, Math.PI]
      const centerA = baseAngles[seat]
      const breathe = reducedMotion ? 0.72 : 0.55 + 0.45 * Math.sin(t * 2.4)
      const alpha = 0.42 + breathe * 0.45

      ctx.save()
      ctx.translate(cx, cy)

      // Active wind glyph highlight
      ctx.font = `600 ${Math.max(9, Math.round(r * 0.28))}px "Noto Serif TC", "Songti TC", serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = champagneHighlight
      ctx.fillText(winds[seat].ch, winds[seat].x, winds[seat].y)

      // 2-pass breathing champagne-gold Fresnel edge arc (no shadowBlur!)
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.93, centerA - 0.58, centerA + 0.58)
      ctx.strokeStyle = `rgba(230, 198, 124, ${alpha * 0.28})`
      ctx.lineWidth = 5.5
      ctx.stroke()

      ctx.strokeStyle = `rgba(255, 241, 196, ${alpha})`
      ctx.lineWidth = 2.2
      ctx.stroke()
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

      // Batched crystalline frost veins (single stroke call)
      ctx.strokeStyle = `rgba(238, 247, 255, ${0.14 + intensity * 0.36})`
      ctx.lineWidth = 1
      ctx.beginPath()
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

        ctx.moveTo(sx, sy)
        ctx.lineTo(ex, ey)
        ctx.moveTo(mx, my)
        ctx.lineTo(mx + Math.cos(a + 0.52) * len * 0.36, my + Math.sin(a + 0.52) * len * 0.36)
        ctx.moveTo(mx, my)
        ctx.lineTo(mx + Math.cos(a - 0.52) * len * 0.36, my + Math.sin(a - 0.52) * len * 0.36)
      }
      ctx.stroke()
      ctx.restore()
    }

    const render = (now: number) => {
      rafId = 0
      if (lastDraw && now - lastDraw < FRAME_MS) {
        if (!document.hidden) {
          rafId = requestAnimationFrame(render)
        }
        return
      }
      const dt = Math.min(0.08, (now - prevTime) / 1000)
      const t = (now - startTime) / 1000
      prevTime = now
      lastDraw = now

      // Smoothly approach target tableFrostIntensity
      const targetFrost = preview ? Math.max(0.35, frostTargetRef.current) : frostTargetRef.current
      currentFrost += (targetFrost - currentFrost) * Math.min(1, dt * 4.2)

      // 1. Single fast blit of pre-baked static table layer
      ctx.drawImage(staticCanvas, 0, 0, w, h)

      const cx = w * 0.5
      const cy = h * 0.5

      // 2. Dynamic active turn compass highlight only
      if (preview || Math.min(w, h) >= 240) {
        const compassR = Math.max(24, Math.min(w, h) * (preview ? 0.19 : 0.082))
        drawActiveCompassHighlight(cx, cy, compassR, t, preview ? 0 : activeSeatRef.current)
      }

      // 3. Reactive frost veins driven by tableFrostIntensity
      drawReactiveFrostVeins(currentFrost)

      // 4. Sparse, ultra-low-opacity drifting frost motes near outer table edges
      for (const m of motes) {
        if (!reducedMotion) {
          m.x += (m.vx + Math.sin(t * 0.8 + m.phase) * 3.5) * dt
          m.y += m.vy * dt
          if (m.y < -8) m.y = h + 8
          if (m.x < -8) m.x = w + 8
          if (m.x > w + 8) m.x = -8
        }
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

      if (!document.hidden && (!reducedMotion || Math.abs(currentFrost - targetFrost) > 0.01)) {
        rafId = requestAnimationFrame(render)
      }
    }

    wakeRenderRef.current = () => {
      if (document.hidden || rafId !== 0) return
      lastDraw = 0
      prevTime = performance.now()
      rafId = requestAnimationFrame(render)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
      } else {
        wakeRenderRef.current?.()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    rafId = requestAnimationFrame(render)
    return () => {
      wakeRenderRef.current = null
      if (rafId !== 0) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('resize', onResize)
    }
  }, [preview, quality, reducedMotion])

  return (
    <canvas
      ref={canvasRef}
      className="table-theme-canvas crystal-xmas-table-canvas"
      aria-hidden="true"
    />
  )
}
