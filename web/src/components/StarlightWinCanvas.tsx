import { useEffect, useRef } from 'react'
import { FLAGSHIP_SKINS, type WinFxTier } from '../skins/registry'
import { playStarlightWinSfx } from '../skins/starlightSfx'

interface Props {
  tier: WinFxTier
  muted: boolean
}

/**
 * Two-tier celebratory Win FX Canvas for《星夜工坊 · 冰晶胡桃》:
 * - normal: hit-stop 80ms -> subtle shake -> champagne gold snowflake shockwave + ice crystal shards
 * - grand:  hit-stop 140ms -> full-screen aurora rift + crystal reindeer sleigh silhouette flyover beam + snow globe warm-gold pulse
 */
export function StarlightWinCanvas({ tier, muted }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    playStarlightWinSfx(muted, tier)
  }, [muted, tier])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cfg = FLAGSHIP_SKINS.starlight_walnut
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w * 0.5
    const cy = h * 0.5
    const hitStopS = (tier === 'grand' ? cfg.fxTiers.grand.hitStopMs : cfg.fxTiers.normal.hitStopMs) / 1000
    const shakeAmp = tier === 'grand' ? cfg.fxTiers.grand.shakeAmp : cfg.fxTiers.normal.shakeAmp
    const shardCount = tier === 'grand' ? 56 : cfg.fxTiers.normal.crystalCount

    const shards = Array.from({ length: shardCount }, (_, i) => {
      const ang = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3
      const spd = (tier === 'grand' ? 180 : 120) + Math.random() * 240
      return {
        ang,
        spd,
        sz: 4 + Math.random() * 8,
        col: i % 3 === 0 ? cfg.palette.champagneGold : i % 3 === 1 ? cfg.palette.auroraCyan : cfg.palette.tileFace,
      }
    })

    const start = performance.now()
    let rafId = 0

    const render = (now: number) => {
      const t = (now - start) / 1000
      ctx.save()
      ctx.clearRect(0, 0, w, h)

      // Dark starlight backdrop
      const bg = ctx.createRadialGradient(cx, cy, 16, cx, cy, Math.max(w, h) * 0.78)
      bg.addColorStop(0, tier === 'grand' ? 'rgba(15, 31, 56, 0.9)' : 'rgba(15, 31, 56, 0.72)')
      bg.addColorStop(1, 'rgba(8, 12, 22, 0.94)')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const pt = Math.max(0, t - hitStopS)
      if (t >= hitStopS && pt < 0.7) {
        const amp = shakeAmp * Math.exp(-pt * 5)
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2)
      }

      ctx.globalCompositeOperation = 'lighter'

      // Grand tier: full-screen aurora rift + reindeer sleigh silhouette flyover beam
      if (tier === 'grand') {
        const riftA = Math.min(1, pt * 3) * Math.max(0, 1 - Math.max(0, pt - 1.8) / 1.2)
        const ag = ctx.createLinearGradient(0, cy - h * 0.35, w, cy + h * 0.25)
        ag.addColorStop(0, 'rgba(124, 231, 255, 0)')
        ag.addColorStop(0.35, `rgba(124, 231, 255, ${0.42 * riftA})`)
        ag.addColorStop(0.55, `rgba(214, 180, 108, ${0.38 * riftA})`)
        ag.addColorStop(0.8, `rgba(110, 22, 36, ${0.32 * riftA})`)
        ag.addColorStop(1, 'rgba(124, 231, 255, 0)')
        ctx.fillStyle = ag
        ctx.fillRect(0, 0, w, h)

        // Sleigh flyover beam
        const sleighX = -160 + (w + 320) * Math.min(1, pt / 1.65)
        const sleighY = cy - h * 0.18 + Math.sin(pt * 4) * 14
        ctx.save()
        ctx.translate(sleighX, sleighY)
        const trail = ctx.createLinearGradient(-180, 0, 20, 0)
        trail.addColorStop(0, 'rgba(124, 231, 255, 0)')
        trail.addColorStop(0.7, `rgba(214, 180, 108, ${0.65 * riftA})`)
        trail.addColorStop(1, `rgba(246, 242, 234, ${0.95 * riftA})`)
        ctx.strokeStyle = trail
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.moveTo(-180, 0)
        ctx.lineTo(10, 0)
        ctx.stroke()
        ctx.font = 'bold 46px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.shadowColor = cfg.palette.auroraCyan
        ctx.shadowBlur = 24
        ctx.fillText('🦌🛷', 0, -4)
        ctx.restore()
      }

      // Champagne gold snowflake shockwave ring
      const ringRad = pt * Math.max(w, h) * (tier === 'grand' ? 0.95 : 0.72)
      const ringA = Math.max(0, 1 - pt / 1.1)
      if (ringA > 0) {
        ctx.strokeStyle = `rgba(214, 180, 108, ${ringA * 0.9})`
        ctx.lineWidth = (tier === 'grand' ? 12 : 7) * ringA
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(6, ringRad), 0, Math.PI * 2)
        ctx.stroke()

        ctx.strokeStyle = `rgba(124, 231, 255, ${ringA * 0.7})`
        ctx.lineWidth = 4 * ringA
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(6, ringRad * 0.78), 0, Math.PI * 2)
        ctx.stroke()
      }

      // Bursting ice crystal shards
      for (const s of shards) {
        const dist = pt * s.spd
        const sx = cx + Math.cos(s.ang) * dist
        const sy = cy + Math.sin(s.ang) * dist
        const sa = Math.max(0, 1 - pt / 1.45)
        if (sa <= 0) continue
        ctx.save()
        ctx.translate(sx, sy)
        ctx.rotate(s.ang + pt * 3)
        ctx.globalAlpha = sa
        ctx.fillStyle = s.col
        ctx.beginPath()
        ctx.moveTo(0, -s.sz)
        ctx.lineTo(s.sz * 0.55, 0)
        ctx.lineTo(0, s.sz)
        ctx.lineTo(-s.sz * 0.55, 0)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }

      ctx.restore()
      if (t < 3.1) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [tier])

  return <canvas ref={canvasRef} className="win-fx-canvas" aria-hidden="true" />
}
