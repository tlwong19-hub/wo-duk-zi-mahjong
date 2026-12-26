import { useEffect, useRef } from 'react'
import { FLAGSHIP_SKINS } from '../skins/registry'
import { createBrassTurntableCanvas, createStarlightFeltCanvas } from '../skins/starlightTextures'

interface Props {
  preview?: boolean
  boostSpin?: boolean
}

/**
 * Route X: 2.5D Fast Mode for《星夜工坊 · 冰晶胡桃》.
 * Orthographic sapphire felt + obsidian lacquer frame + rotating brass wind turntable + drifting snowflakes & aurora sheen.
 */
export function Starlight25DCanvas({ preview = false, boostSpin = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boostRef = useRef(boostSpin)
  boostRef.current = boostSpin

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cfg = FLAGSHIP_SKINS.starlight_walnut
    const feltTex = createStarlightFeltCanvas(1024, 640)
    const turntableTex = createBrassTurntableCanvas(384)
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)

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

    const flakes = Array.from({ length: preview ? 26 : 52 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.1 + Math.random() * 2.4,
      vy: 14 + Math.random() * 26,
      vx: -8 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() < 0.35,
    }))

    let angle = 0
    let last = performance.now()
    let rafId = 0

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const t = now / 1000
      const rpm = boostRef.current ? cfg.turntable.winBurstRpm : cfg.turntable.idleRpm
      angle += (rpm * Math.PI * 2 * dt) / 60

      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(feltTex, 0, 0, w, h)

      // Subtle breathing aurora sheen
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const ag = ctx.createLinearGradient(0, h * (0.1 + Math.sin(t * 0.45) * 0.08), w, h * 0.65)
      ag.addColorStop(0, 'rgba(124, 231, 255, 0)')
      ag.addColorStop(0.45, `rgba(124, 231, 255, ${preview ? 0.14 : 0.075})`)
      ag.addColorStop(0.7, `rgba(214, 180, 108, ${preview ? 0.12 : 0.06})`)
      ag.addColorStop(1, 'rgba(110, 22, 36, 0)')
      ctx.fillStyle = ag
      ctx.fillRect(0, 0, w, h)
      ctx.restore()

      // Rotating central brass compass turntable
      const discSize = Math.min(w, h) * (preview ? 0.62 : 0.38)
      ctx.save()
      ctx.translate(w * 0.5, h * 0.5)
      ctx.rotate(angle)
      ctx.globalAlpha = preview ? 0.85 : 0.38
      ctx.drawImage(turntableTex, -discSize / 2, -discSize / 2, discSize, discSize)
      ctx.restore()

      // Falling snowflakes & champagne gold motes
      for (const f of flakes) {
        f.y += f.vy * dt
        f.x += (f.vx + Math.sin(t * 1.4 + f.phase) * 10) * dt
        if (f.y > h + 8) {
          f.y = -8
          f.x = Math.random() * w
        }
        if (f.x < -8) f.x = w + 8
        if (f.x > w + 8) f.x = -8
        ctx.fillStyle = f.gold ? 'rgba(214, 180, 108, 0.72)' : 'rgba(246, 242, 234, 0.68)'
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [preview])

  return <canvas ref={canvasRef} className="table-theme-canvas" aria-hidden="true" />
}
