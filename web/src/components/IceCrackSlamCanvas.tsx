import { useEffect, useRef } from 'react'
import { FLAGSHIP_SKINS } from '../skins/registry'
import { playStarlightSlamSfx } from '../skins/starlightSfx'

interface Props {
  x?: number
  y?: number
  muted?: boolean
}

/**
 * Impact-point cyan-blue ice crack expansion + flying edge snow particles for《星夜工坊 · 冰晶胡桃》.
 */
export function IceCrackSlamCanvas({ x, y, muted = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    playStarlightSlamSfx(muted)
  }, [muted])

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

    const cx = x !== undefined ? x * w : w * 0.5
    const cy = y !== undefined ? y * h : h * 0.52

    const rays = Array.from({ length: 12 }, (_, i) => {
      const baseAng = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
      const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }]
      let dist = 0
      for (let s = 0; s < 5; s++) {
        dist += 28 + Math.random() * 44
        const a = baseAng + (Math.random() - 0.5) * 0.24
        pts.push({ x: Math.cos(a) * dist, y: Math.sin(a) * dist })
      }
      return pts
    })

    const snow = Array.from({ length: 34 }, () => {
      const ang = Math.random() * Math.PI * 2
      const spd = 90 + Math.random() * 210
      return { vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 40, r: 2 + Math.random() * 4 }
    })

    const start = performance.now()
    let rafId = 0

    const render = (now: number) => {
      const t = (now - start) / 1000
      ctx.clearRect(0, 0, w, h)

      const fade = Math.max(0, 1 - t / 1.35)
      const grow = Math.min(1, t * 7.5)

      ctx.save()
      ctx.translate(cx, cy)
      ctx.globalCompositeOperation = 'lighter'

      // Shock ring
      const ringR = t * Math.max(w, h) * 0.55
      const ringA = Math.max(0, 1 - t / 0.65)
      if (ringA > 0) {
        ctx.strokeStyle = `rgba(124, 231, 255, ${ringA * 0.9})`
        ctx.lineWidth = 6 * ringA
        ctx.beginPath()
        ctx.arc(0, 0, ringR, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Radiating ice cracks
      for (const ray of rays) {
        ctx.beginPath()
        ray.forEach((p, idx) => {
          const px = p.x * grow
          const py = p.y * grow
          if (idx === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        })
        ctx.strokeStyle = `rgba(124, 231, 255, ${fade * 0.92})`
        ctx.lineWidth = 3.2 * fade
        ctx.shadowColor = cfg.palette.auroraCyan
        ctx.shadowBlur = 12
        ctx.stroke()
      }

      // Flying edge snow particles
      ctx.shadowBlur = 0
      for (const s of snow) {
        const px = s.vx * t
        const py = s.vy * t + 180 * t * t
        ctx.fillStyle = `rgba(246, 242, 234, ${fade * 0.85})`
        ctx.beginPath()
        ctx.arc(px, py, s.r * (0.4 + 0.6 * fade), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()

      if (t < 1.38) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [x, y])

  return <canvas ref={canvasRef} className="slam-fx-canvas" aria-hidden="true" />
}
