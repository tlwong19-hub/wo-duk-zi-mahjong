import { useEffect, useRef } from 'react'
import type { SqueezeFxSkin } from '../shop'

interface Props {
  skin: SqueezeFxSkin
  /** Live drag/peel progress (0..1) that dynamically intensifies the aura & particles! */
  progress: number
  /** True once the tile snaps open, triggering a full-screen climax burst! */
  revealed: boolean
}

interface SqParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  maxLife: number
  color: string
  angle?: number
  dist?: number
}

/**
 * 60fps Interactive Drag-Reactive Canvas 2D Squeeze Draw Aura!
 * Particle intensity scales smoothly with `progress` (0..1) as the player peels the card,
 * then erupts in a full-screen climax burst the instant `revealed` becomes true!
 */
export function SqueezeFxCanvas({ skin, progress, revealed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const progRef = useRef(progress)
  const revRef = useRef(revealed)

  useEffect(() => {
    progRef.current = progress
  }, [progress])

  useEffect(() => {
    revRef.current = revealed
  }, [revealed])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
      const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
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

    const particles: SqParticle[] = []
    let burstTriggered = false
    let burstTime = 0
    let prev = performance.now()
    const t0 = prev

    const spawnRevealBurst = (cx: number, cy: number) => {
      const count = skin === 'dragon' ? 75 : skin === 'sword_qi' ? 68 : 58
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2
        const spd = 180 + Math.random() * 560
        const color =
          skin === 'flame'
            ? i % 2 === 0
              ? '#fde047'
              : '#f97316'
            : skin === 'blackhole'
              ? i % 2 === 0
                ? '#c084fc'
                : '#38bdf8'
              : skin === 'dragon'
                ? i % 2 === 0
                  ? '#facc15'
                  : '#34d399'
                : skin === 'sword_qi'
                  ? i % 2 === 0
                    ? '#22d3ee'
                    : '#fde047'
                  : '#fde047'
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 4 + Math.random() * 7,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          color,
        })
      }
    }

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000)
      const t = (now - t0) / 1000
      prev = now

      const cx = w * 0.5
      const cy = h * 0.5
      const p = Math.max(0, Math.min(1, progRef.current))
      const isRev = revRef.current
      const intensity = 0.35 + p * 1.15

      if (isRev && !burstTriggered) {
        burstTriggered = true
        burstTime = t
        spawnRevealBurst(cx, cy)
      }

      ctx.save()
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      // Continuous drag-reactive emitters around the central tile card (~160x224)
      if (!isRev) {
        const spawnCount = Math.max(1, Math.round(intensity * (skin === 'default' ? 1.5 : 3.2)))
        for (let s = 0; s < spawnCount; s++) {
          if (skin === 'flame') {
            // Rising flame tongues & sparks around card edges
            const edgeX = cx + (Math.random() - 0.5) * 180
            const edgeY = cy + (Math.random() - 0.5) * 210
            particles.push({
              x: edgeX,
              y: edgeY,
              vx: (Math.random() - 0.5) * 45,
              vy: -(90 + Math.random() * 190 * intensity),
              size: 7 + Math.random() * 13 * intensity,
              life: 0,
              maxLife: 0.55 + Math.random() * 0.45,
              color: Math.random() < 0.45 ? '#fde047' : '#f97316',
            })
          } else if (skin === 'blackhole') {
            // Spiraling stars pulled INTO card center
            const ang = Math.random() * Math.PI * 2
            const dist = 140 + Math.random() * 150
            particles.push({
              x: cx + Math.cos(ang) * dist,
              y: cy + Math.sin(ang) * dist,
              vx: 0,
              vy: 0,
              size: 2.2 + Math.random() * 3.5,
              life: 0,
              maxLife: 0.75 + Math.random() * 0.4,
              color: Math.random() < 0.5 ? '#c084fc' : '#38bdf8',
              angle: ang,
              dist,
            })
          } else if (skin === 'dragon') {
            // Floating jade & gold dragon scales
            const ang = Math.random() * Math.PI * 2
            const r = 95 + Math.random() * 55
            particles.push({
              x: cx + Math.cos(ang) * r,
              y: cy + Math.sin(ang) * r * 1.25,
              vx: Math.cos(ang) * 28,
              vy: -35 - Math.random() * 65 * intensity,
              size: 4 + Math.random() * 6,
              life: 0,
              maxLife: 0.7 + Math.random() * 0.5,
              color: Math.random() < 0.55 ? '#facc15' : '#34d399',
            })
          } else if (skin === 'sword_qi') {
            // Rising cyan-gold sword qi sparks
            const edgeX = cx + (Math.random() - 0.5) * 190
            const edgeY = cy + (Math.random() - 0.5) * 220
            particles.push({
              x: edgeX,
              y: edgeY,
              vx: (Math.random() - 0.5) * 90 * intensity,
              vy: -(110 + Math.random() * 210 * intensity),
              size: 3 + Math.random() * 5 * intensity,
              life: 0,
              maxLife: 0.45 + Math.random() * 0.35,
              color: Math.random() < 0.6 ? '#22d3ee' : '#fde047',
            })
          } else {
            // Default warm gold dust
            const ang = Math.random() * Math.PI * 2
            const r = 95 + Math.random() * 50
            particles.push({
              x: cx + Math.cos(ang) * r,
              y: cy + Math.sin(ang) * r * 1.25,
              vx: (Math.random() - 0.5) * 25,
              vy: -30 - Math.random() * 55 * intensity,
              size: 2.5 + Math.random() * 3.5,
              life: 0,
              maxLife: 0.7 + Math.random() * 0.4,
              color: '#fde047',
            })
          }
        }
      }

      // Skin-specific central dynamic vector ribbons (blackhole accretion disk / twin orbiting gold dragons / sword qi blades!)
      if (skin === 'blackhole') {
        const ringR = 115 + p * 35
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(t * (1.2 + p * 3.5))
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.4 + p * 0.5})`
        ctx.lineWidth = 3 + p * 4
        ctx.beginPath()
        ctx.ellipse(0, 0, ringR, ringR * 0.42, 0.3, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + p * 0.5})`
        ctx.beginPath()
        ctx.ellipse(0, 0, ringR * 0.82, ringR * 0.34, -0.5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      } else if (skin === 'dragon') {
        // Twin glowing golden-jade dragon ribbons orbiting the card!
        const speed = 2.0 + p * 4.2
        for (let d = 0; d < 2; d++) {
          const offset = d * Math.PI
          for (let seg = 0; seg < 14; seg++) {
            const a = t * speed + offset - seg * 0.14
            const rx = 108 + Math.sin(t * 4 + seg * 0.3) * 14 + p * 22
            const ry = 142 + Math.cos(t * 3 + seg * 0.3) * 12 + p * 20
            const sx = cx + Math.cos(a) * rx
            const sy = cy + Math.sin(a) * ry
            const rad = Math.max(3, (1 - seg / 14) * (10 + p * 6))
            ctx.fillStyle = seg === 0 ? '#ffffff' : d === 0 ? 'rgba(250, 204, 21, 0.85)' : 'rgba(52, 211, 153, 0.85)'
            ctx.beginPath()
            ctx.arc(sx, sy, rad, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      } else if (skin === 'sword_qi') {
        // Orbiting crescent cyan-gold sword qi arcs!
        const speed = 2.6 + p * 5.0
        for (let b = 0; b < 3; b++) {
          const a = t * speed + (b * Math.PI * 2) / 3
          const rx = 112 + p * 28
          const ry = 146 + p * 26
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(a)
          ctx.strokeStyle = b === 0 ? `rgba(253, 224, 71, ${0.55 + p * 0.4})` : `rgba(34, 211, 238, ${0.55 + p * 0.4})`
          ctx.lineWidth = 3.5 + p * 4
          ctx.beginPath()
          ctx.arc(0, 0, (rx + ry) * 0.5, -0.55, 0.55)
          ctx.stroke()
          ctx.restore()
        }
      }

      // Reveal climax shockwave / pillar / sword slash
      if (burstTriggered) {
        const bt = t - burstTime
        if (bt < 0.55) {
          const a = Math.max(0, 1 - bt / 0.55)
          const rad = bt * Math.max(w, h) * 0.95
          ctx.strokeStyle =
            skin === 'flame'
              ? `rgba(249, 115, 22, ${a})`
              : skin === 'blackhole'
                ? `rgba(192, 132, 252, ${a})`
                : skin === 'sword_qi'
                  ? `rgba(34, 211, 238, ${a})`
                  : `rgba(250, 204, 21, ${a})`
          ctx.lineWidth = 14 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.stroke()

          if (skin === 'dragon') {
            // Golden dragon light pillar shooting up on reveal!
            const pil = ctx.createLinearGradient(cx - 90, 0, cx + 90, 0)
            pil.addColorStop(0, 'rgba(250, 204, 21, 0)')
            pil.addColorStop(0.5, `rgba(254, 240, 138, ${0.72 * a})`)
            pil.addColorStop(1, 'rgba(250, 204, 21, 0)')
            ctx.fillStyle = pil
            ctx.fillRect(cx - 90, 0, 180, h)
          } else if (skin === 'sword_qi') {
            // Crossed diagonal cyan-gold sword slash on reveal!
            ctx.save()
            ctx.translate(cx, cy)
            for (const ang of [-0.55, 0.55]) {
              ctx.save()
              ctx.rotate(ang)
              const sl = ctx.createLinearGradient(-w * 0.6, 0, w * 0.6, 0)
              sl.addColorStop(0, 'rgba(34, 211, 238, 0)')
              sl.addColorStop(0.5, `rgba(224, 242, 254, ${0.95 * a})`)
              sl.addColorStop(1, 'rgba(253, 224, 71, 0)')
              ctx.fillStyle = sl
              ctx.fillRect(-w * 0.6, -10 * a, w * 1.2, 20 * a)
              ctx.restore()
            }
            ctx.restore()
          }
        }
      }

      // Update & draw particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i]
        pt.life += dt
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1)
          continue
        }
        const alpha = Math.max(0, 1 - pt.life / pt.maxLife)
        if (skin === 'blackhole' && pt.dist !== undefined && pt.angle !== undefined && !isRev) {
          pt.angle += (2.4 + p * 4.5) * dt
          pt.dist = Math.max(8, pt.dist - (140 + p * 260) * dt)
          pt.x = cx + Math.cos(pt.angle) * pt.dist
          pt.y = cy + Math.sin(pt.angle) * pt.dist
        } else {
          pt.x += pt.vx * dt
          pt.y += pt.vy * dt
        }
        ctx.globalAlpha = alpha * 0.85
        ctx.fillStyle = pt.color
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.restore()
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [skin])

  return <canvas ref={canvasRef} className="squeeze-fx-canvas" />
}
