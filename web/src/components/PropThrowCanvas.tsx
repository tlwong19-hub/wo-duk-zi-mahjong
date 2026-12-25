import { useEffect, useRef } from 'react'
import type { ThrowablePropId } from '../lan'

export interface ActivePropThrow {
  id: number
  prop: ThrowablePropId
  /** Relative seat 0=bottom(me), 1=right(下家), 2=top(對家), 3=left(上家) */
  fromRel: number
  toRel: number
  senderName: string
  targetName: string
}

interface Props {
  throws: ActivePropThrow[]
}

interface SplashParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  life: number
  maxLife: number
  color: string
  glyph?: string
}

const PROP_META: Record<ThrowablePropId, { emoji: string; splashColors: string[]; glyph?: string }> = {
  tomato: { emoji: '🍅', splashColors: ['#ef4444', '#dc2626', '#fca5a5', '#22c55e'] },
  rose: { emoji: '🌹', splashColors: ['#f43f5e', '#fb7185', '#fbcfe8', '#fde047'], glyph: '🌸' },
  cash: { emoji: '💸', splashColors: ['#22c55e', '#facc15', '#86efac', '#fef08a'], glyph: '💵' },
  lemon_tea: { emoji: '🧋', splashColors: ['#f59e0b', '#bae6fd', '#fde047', '#ffffff'], glyph: '🧊' },
}

function seatAnchor(rel: number, w: number, h: number): { x: number; y: number } {
  if (rel === 0) return { x: w * 0.5, y: h * 0.84 }
  if (rel === 1) return { x: w * 0.86, y: h * 0.5 }
  if (rel === 2) return { x: w * 0.5, y: h * 0.14 }
  return { x: w * 0.14, y: h * 0.5 }
}

/**
 * 60fps Canvas 2D Parabolic Flying Throwable Prop Renderer for Online Matches!
 * Flights take 0.42s along a smooth arc, then erupt into prop-specific impact splash particles (~1.1s total).
 */
export function PropThrowCanvas({ throws }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const itemsRef = useRef<
    Map<number, ActivePropThrow & { startMs: number; splashed: boolean; particles: SplashParticle[] }>
  >(new Map())

  useEffect(() => {
    const now = performance.now()
    for (const th of throws) {
      if (!itemsRef.current.has(th.id)) {
        itemsRef.current.set(th.id, { ...th, startMs: now, splashed: false, particles: [] })
      }
    }
  }, [throws])

  useEffect(() => {
    if (throws.length === 0 && itemsRef.current.size === 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      const w = Math.max(320, window.innerWidth)
      const h = Math.max(320, window.innerHeight)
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

    let prev = performance.now()

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000)
      prev = now
      ctx.clearRect(0, 0, w, h)

      for (const [id, item] of itemsRef.current.entries()) {
        const t = (now - item.startMs) / 1000
        if (t > 1.55) {
          itemsRef.current.delete(id)
          continue
        }
        const from = seatAnchor(item.fromRel, w, h)
        const to = seatAnchor(item.toRel, w, h)
        const meta = PROP_META[item.prop] ?? PROP_META.tomato
        const flightDur = 0.42

        if (t < flightDur) {
          const p = t / flightDur
          const x = from.x + (to.x - from.x) * p
          const y = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * Math.min(130, h * 0.22)
          const sc = 0.85 + Math.sin(p * Math.PI) * 0.55
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(p * Math.PI * 3)
          ctx.scale(sc, sc)
          ctx.font = 'bold 42px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.shadowColor = meta.splashColors[0]
          ctx.shadowBlur = 14
          ctx.fillText(meta.emoji, 0, 0)
          ctx.restore()
        } else {
          if (!item.splashed) {
            item.splashed = true
            for (let i = 0; i < 28; i++) {
              const ang = Math.random() * Math.PI * 2
              const spd = 90 + Math.random() * 280
              item.particles.push({
                x: to.x,
                y: to.y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 60,
                size: 5 + Math.random() * 10,
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 10,
                life: 0,
                maxLife: 0.75 + Math.random() * 0.35,
                color: meta.splashColors[i % meta.splashColors.length],
                glyph: i % 4 === 0 ? meta.glyph : undefined,
              })
            }
          }
          const st = t - flightDur
          const impactAlpha = Math.max(0, 1 - st / 0.85)
          if (impactAlpha > 0) {
            // Expanding impact ring
            ctx.save()
            ctx.strokeStyle = meta.splashColors[0]
            ctx.globalAlpha = impactAlpha * 0.85
            ctx.lineWidth = 6 * impactAlpha
            ctx.beginPath()
            ctx.arc(to.x, to.y, 18 + st * 140, 0, Math.PI * 2)
            ctx.stroke()

            // Bouncing emoji on target
            const sc = 1.2 + Math.exp(-st * 8) * 0.45
            ctx.translate(to.x, to.y)
            ctx.scale(sc, sc)
            ctx.globalAlpha = impactAlpha
            ctx.font = 'bold 48px sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(meta.emoji, 0, 0)
            ctx.restore()
          }

          // Update & render splash particles
          for (let i = item.particles.length - 1; i >= 0; i--) {
            const pt = item.particles[i]
            pt.life += dt
            if (pt.life >= pt.maxLife) {
              item.particles.splice(i, 1)
              continue
            }
            pt.vy += 320 * dt
            pt.x += pt.vx * dt
            pt.y += pt.vy * dt
            pt.rot += pt.vrot * dt
            const a = Math.max(0, 1 - pt.life / pt.maxLife)
            ctx.save()
            ctx.globalAlpha = a
            ctx.translate(pt.x, pt.y)
            ctx.rotate(pt.rot)
            if (pt.glyph) {
              ctx.font = `${Math.round(pt.size * 1.9)}px sans-serif`
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              ctx.fillText(pt.glyph, 0, 0)
            } else {
              ctx.fillStyle = pt.color
              ctx.beginPath()
              ctx.arc(0, 0, pt.size * 0.65, 0, Math.PI * 2)
              ctx.fill()
            }
            ctx.restore()
          }
        }
      }

      if (itemsRef.current.size > 0) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [throws])

  if (throws.length === 0) return null
  return <canvas ref={canvasRef} className="prop-throw-canvas" />
}
