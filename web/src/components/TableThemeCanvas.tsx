import { useEffect, useRef } from 'react'
import type { TableTheme } from '../prefs'

interface Props {
  theme: TableTheme
  /** Slightly brighter in Shop preview card than during gameplay. */
  preview?: boolean
}

export function isAnimatedTableTheme(theme: TableTheme): boolean {
  return (
    theme === 'cyber_hk' ||
    theme === 'starry_galaxy' ||
    theme === 'imperial_gold' ||
    theme === 'royal_violet'
  )
}

/**
 * Eye-friendly 60fps Canvas 2D live animated background for Premium Shop Table Themes:
 * - cyber_hk: Diagonal neon rain + breathing magenta/cyan HK neon glow + circuit pulses
 * - starry_galaxy: Gently drifting nebula glow + twinkling starfield + occasional shooting stars
 * - imperial_gold: Drifting auspicious golden clouds + floating gold leaf motes + subtle royal border shimmer
 */
export function TableThemeCanvas({ theme, preview = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const active = isAnimatedTableTheme(theme)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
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

    const boost = preview ? 1.45 : 1.0

    // Seed theme-specific ambient elements
    const raindrops = Array.from({ length: preview ? 24 : 38 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      len: 14 + Math.random() * 24,
      spd: 140 + Math.random() * 140,
      cyan: Math.random() < 0.5,
    }))

    const stars = Array.from({ length: preview ? 36 : 64 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.9 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      spd: 1.2 + Math.random() * 2.2,
    }))
    let meteor = { x: -100, y: -100, vx: 0, vy: 0, life: 0, maxLife: 0, nextAt: 1.4 }

    const goldMotes = Array.from({ length: preview ? 26 : 42 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.4 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 14,
      vy: -(8 + Math.random() * 18),
      phase: Math.random() * Math.PI * 2,
    }))

    const clouds = Array.from({ length: 5 }, (_, i) => ({
      x: (w / 5) * i,
      y: h * (0.18 + (i % 3) * 0.3),
      rx: 65 + (i % 2) * 35,
      ry: 22 + (i % 3) * 8,
      spd: 10 + (i % 3) * 5,
    }))

    const startTime = performance.now()
    let prev = startTime

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000)
      const t = (now - startTime) / 1000
      prev = now

      ctx.clearRect(0, 0, w, h)

      if (theme === 'cyber_hk') {
        // Breathing HK neon aura corners (magenta & cyan)
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.3)
        const g1 = ctx.createRadialGradient(w * 0.15, h * 0.2, 5, w * 0.15, h * 0.2, Math.max(w, h) * 0.55)
        g1.addColorStop(0, `rgba(236, 72, 153, ${(0.16 + pulse * 0.1) * boost})`)
        g1.addColorStop(1, 'rgba(236, 72, 153, 0)')
        ctx.fillStyle = g1
        ctx.fillRect(0, 0, w, h)

        const g2 = ctx.createRadialGradient(w * 0.85, h * 0.82, 5, w * 0.85, h * 0.82, Math.max(w, h) * 0.55)
        g2.addColorStop(0, `rgba(56, 189, 248, ${(0.15 + (1 - pulse) * 0.1) * boost})`)
        g2.addColorStop(1, 'rgba(56, 189, 248, 0)')
        ctx.fillStyle = g2
        ctx.fillRect(0, 0, w, h)

        // Subtle circuit scan line sweeping across
        const scanY = ((t * 36) % (h + 60)) - 30
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.14 * boost})`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(0, scanY)
        ctx.lineTo(w, scanY)
        ctx.stroke()

        // Diagonal neon raindrops
        ctx.lineWidth = 1.2
        for (const r of raindrops) {
          r.x -= r.spd * 0.22 * dt
          r.y += r.spd * dt
          if (r.y > h + 20) {
            r.y = -20
            r.x = Math.random() * (w + 60)
          }
          ctx.strokeStyle = r.cyan
            ? `rgba(56, 189, 248, ${0.24 * boost})`
            : `rgba(244, 114, 182, ${0.22 * boost})`
          ctx.beginPath()
          ctx.moveTo(r.x, r.y)
          ctx.lineTo(r.x + r.len * 0.22, r.y - r.len)
          ctx.stroke()
        }
      } else if (theme === 'starry_galaxy') {
        // Slowly drifting deep-space nebula clouds
        const nx = w * 0.5 + Math.cos(t * 0.3) * w * 0.15
        const ny = h * 0.5 + Math.sin(t * 0.25) * h * 0.12
        const neb = ctx.createRadialGradient(nx, ny, 10, nx, ny, Math.max(w, h) * 0.65)
        neb.addColorStop(0, `rgba(124, 58, 237, ${0.2 * boost})`)
        neb.addColorStop(0.55, `rgba(29, 78, 216, ${0.12 * boost})`)
        neb.addColorStop(1, 'rgba(2, 6, 23, 0)')
        ctx.fillStyle = neb
        ctx.fillRect(0, 0, w, h)

        // Twinkling starfield
        for (const s of stars) {
          const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.spd + s.phase))
          ctx.fillStyle = `rgba(224, 242, 254, ${tw * 0.55 * boost})`
          ctx.beginPath()
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
          ctx.fill()
        }

        // Occasional shooting star
        if (t >= meteor.nextAt && meteor.life >= meteor.maxLife) {
          meteor = {
            x: w * (0.35 + Math.random() * 0.6),
            y: h * (0.05 + Math.random() * 0.25),
            vx: -(280 + Math.random() * 180),
            vy: 130 + Math.random() * 90,
            life: 0,
            maxLife: 0.75,
            nextAt: t + (preview ? 2.2 : 4.5 + Math.random() * 3.5),
          }
        }
        if (meteor.life < meteor.maxLife) {
          meteor.life += dt
          meteor.x += meteor.vx * dt
          meteor.y += meteor.vy * dt
          const a = Math.sin((meteor.life / meteor.maxLife) * Math.PI)
          ctx.strokeStyle = `rgba(224, 242, 254, ${a * 0.75 * boost})`
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(meteor.x, meteor.y)
          ctx.lineTo(meteor.x - meteor.vx * 0.12, meteor.y - meteor.vy * 0.12)
          ctx.stroke()
        }
      } else if (theme === 'imperial_gold') {
        // Drifting golden auspicious clouds
        for (const c of clouds) {
          c.x += c.spd * dt
          if (c.x - c.rx > w) c.x = -c.rx
          const cg = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.rx)
          cg.addColorStop(0, `rgba(250, 204, 21, ${0.14 * boost})`)
          cg.addColorStop(1, 'rgba(250, 204, 21, 0)')
          ctx.fillStyle = cg
          ctx.beginPath()
          ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2)
          ctx.fill()
        }

        // Floating gold leaf dust motes
        for (const m of goldMotes) {
          m.x += m.vx * dt
          m.y += m.vy * dt
          if (m.y < -10) {
            m.y = h + 10
            m.x = Math.random() * w
          }
          const sh = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.5 + m.phase))
          ctx.fillStyle = `rgba(253, 224, 71, ${sh * 0.45 * boost})`
          ctx.beginPath()
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (theme === 'royal_violet') {
        // Soft royal amethyst & rose-gold ambient halo
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.1)
        const vg = ctx.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.45, Math.max(w, h) * 0.68)
        vg.addColorStop(0, `rgba(192, 132, 252, ${(0.14 + pulse * 0.08) * boost})`)
        vg.addColorStop(0.55, `rgba(126, 34, 206, ${0.1 * boost})`)
        vg.addColorStop(1, 'rgba(30, 11, 54, 0)')
        ctx.fillStyle = vg
        ctx.fillRect(0, 0, w, h)

        // Floating faceted amethyst crystal shards & rose-gold stardust
        for (let i = 0; i < goldMotes.length; i++) {
          const m = goldMotes[i]
          m.x += m.vx * 0.8 * dt
          m.y += m.vy * 0.75 * dt
          if (m.y < -14) {
            m.y = h + 14
            m.x = Math.random() * w
          }
          const sh = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.1 + m.phase))
          if (i % 4 === 0) {
            // Faceted diamond crystal shard
            ctx.save()
            ctx.translate(m.x, m.y)
            ctx.rotate(t * 0.45 + m.phase)
            const s = m.r * 2.4
            ctx.fillStyle = `rgba(216, 180, 254, ${sh * 0.36 * boost})`
            ctx.strokeStyle = `rgba(244, 114, 182, ${sh * 0.45 * boost})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(0, -s)
            ctx.lineTo(s * 0.62, 0)
            ctx.lineTo(0, s)
            ctx.lineTo(-s * 0.62, 0)
            ctx.closePath()
            ctx.fill()
            ctx.stroke()
            ctx.restore()
          } else {
            // Rose-gold & lavender stardust
            ctx.fillStyle =
              i % 2 === 0
                ? `rgba(249, 168, 212, ${sh * 0.44 * boost})`
                : `rgba(253, 224, 71, ${sh * 0.38 * boost})`
            ctx.beginPath()
            ctx.arc(m.x, m.y, m.r * 0.9, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [theme, active, preview])

  if (!active) return null
  return <canvas ref={canvasRef} className="table-theme-canvas" aria-hidden="true" />
}
