import { useEffect, useRef } from 'react'
import type { SlamFxSkin } from '../shop'

interface Props {
  skin: SlamFxSkin
}

interface SlamParticle {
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
  kind: 'dust' | 'mini_duck' | 'bubble' | 'heart' | 'flame' | 'ember' | 'spark' | 'shard'
}

/**
 * 60fps Canvas 2D Arcade Table Slam FX (~1.45s high-impact animation with built-in camera shake!).
 * - default: Heavy shockwave ring + flying wood/stone shards + strong camera recoil
 * - duck: Giant rubber duck slams from above, squashes & bounces, spraying mini ducks & bubbles
 * - bubble_heart: Giant pink iridescent heart-bubble slams & pops into pastel bubbles & hearts
 * - fire: Crimson table-flip shockwave + roaring magma embers & flame tongues rolling up from bottom
 * - thor: MYTHIC Mjolnir overhead smash ("扑落去!") -> Hitstop -> Sky Lightning Pillar -> Crater Cracks + 12 Jagged Bolts + Electrified Shards!
 */
export function SlamFxCanvas({ skin }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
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
    const cy = h * 0.5
    const startTime = performance.now()
    let prevTime = startTime
    let impactDone = false
    const particles: SlamParticle[] = []

    // Pre-seed radial ground crater cracks for Thor's Hammer smash!
    const craterRays = Array.from({ length: 12 }, (_, i) => {
      const base = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.22
      const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }]
      let d = 0
      for (let s = 0; s < 5; s++) {
        d += 28 + Math.random() * 48
        const a = base + (Math.random() - 0.5) * 0.26
        pts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d })
      }
      return pts
    })

    const drawRubberDuck = (x: number, y: number, r: number, scaleX: number, scaleY: number, rot: number) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rot)
      ctx.scale(scaleX, scaleY)
      ctx.fillStyle = '#facc15'
      ctx.strokeStyle = '#ca8a04'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.beginPath()
      ctx.ellipse(0, r * 0.25, r * 0.85, r * 0.58, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(-r * 0.22, -r * 0.36, r * 0.48, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#f97316'
      ctx.beginPath()
      ctx.ellipse(-r * 0.72, -r * 0.3, r * 0.26, r * 0.14, -0.15, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(-r * 0.36, -r * 0.44, Math.max(2, r * 0.09), 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(-r * 0.39, -r * 0.47, Math.max(1, r * 0.035), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    /** Draw detailed rune-etched glowing Thor's Hammer (Mjolnir) centered at (x, y) with rotation & scale. */
    const drawMjolnir = (x: number, y: number, angle: number, scale: number, glow: number) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.scale(scale, scale)

      // Electric aura behind hammer head
      if (glow > 0) {
        const ag = ctx.createRadialGradient(0, -18, 6, 0, -18, 86)
        ag.addColorStop(0, `rgba(224, 242, 254, ${0.9 * glow})`)
        ag.addColorStop(0.45, `rgba(56, 189, 248, ${0.65 * glow})`)
        ag.addColorStop(1, 'rgba(37, 99, 235, 0)')
        ctx.fillStyle = ag
        ctx.beginPath()
        ctx.arc(0, -18, 86, 0, Math.PI * 2)
        ctx.fill()
      }

      // Leather-wrapped handle + pommel ring
      const hGrad = ctx.createLinearGradient(-9, 10, 9, 10)
      hGrad.addColorStop(0, '#451a03')
      hGrad.addColorStop(0.5, '#92400e')
      hGrad.addColorStop(1, '#451a03')
      ctx.fillStyle = hGrad
      ctx.fillRect(-8, 12, 16, 78)
      // Leather grip bands
      ctx.strokeStyle = '#d97706'
      ctx.lineWidth = 2
      for (let gy = 24; gy <= 78; gy += 11) {
        ctx.beginPath()
        ctx.moveTo(-8, gy)
        ctx.lineTo(8, gy + 4)
        ctx.stroke()
      }
      // Pommel cap
      ctx.fillStyle = '#94a3b8'
      ctx.beginPath()
      ctx.arc(0, 92, 11, 0, Math.PI * 2)
      ctx.fill()

      // Beveled metallic Uru hammer head
      const headGrad = ctx.createLinearGradient(-52, -46, 52, 14)
      headGrad.addColorStop(0, '#f1f5f9')
      headGrad.addColorStop(0.35, '#94a3b8')
      headGrad.addColorStop(0.7, '#475569')
      headGrad.addColorStop(1, '#e2e8f0')
      ctx.fillStyle = headGrad
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.moveTo(-42, -46)
      ctx.lineTo(42, -46)
      ctx.lineTo(54, -34)
      ctx.lineTo(54, 4)
      ctx.lineTo(42, 16)
      ctx.lineTo(-42, 16)
      ctx.lineTo(-54, 4)
      ctx.lineTo(-54, -34)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Glowing Norse lightning rune etched on the hammer face
      ctx.strokeStyle = '#7dd3fc'
      ctx.shadowColor = '#38bdf8'
      ctx.shadowBlur = 14
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(-18, -32)
      ctx.lineTo(6, -16)
      ctx.lineTo(-6, -12)
      ctx.lineTo(18, 4)
      ctx.stroke()
      ctx.shadowBlur = 0

      ctx.restore()
    }

    const spawnImpact = () => {
      if (skin === 'default') {
        for (let i = 0; i < 42; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 180 + Math.random() * 440
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 80,
            size: 5 + Math.random() * 9,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 0.8 + Math.random() * 0.45,
            color: i % 2 === 0 ? '#fde047' : '#cbd5e1',
            kind: i % 3 === 0 ? 'shard' : 'dust',
          })
        }
      } else if (skin === 'duck') {
        for (let i = 0; i < 28; i++) {
          const ang = -Math.PI + Math.random() * Math.PI
          const spd = 220 + Math.random() * 460
          particles.push({
            x: cx + (Math.random() - 0.5) * 50,
            y: cy + 10,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 150,
            size: i % 3 === 0 ? 18 + Math.random() * 8 : 8 + Math.random() * 10,
            rot: (Math.random() - 0.5) * 1.2,
            vrot: (Math.random() - 0.5) * 10,
            life: 0,
            maxLife: 0.95 + Math.random() * 0.35,
            color: i % 3 === 0 ? '#facc15' : '#bae6fd',
            kind: i % 3 === 0 ? 'mini_duck' : 'bubble',
          })
        }
      } else if (skin === 'bubble_heart') {
        const pastel = ['#f472b6', '#f9a8d4', '#38bdf8', '#c084fc', '#fde047']
        for (let i = 0; i < 46; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 180 + Math.random() * 460
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 95,
            size: i % 2 === 0 ? 10 + Math.random() * 14 : 9 + Math.random() * 10,
            rot: (Math.random() - 0.5) * 1.4,
            vrot: (Math.random() - 0.5) * 6,
            life: 0,
            maxLife: 0.95 + Math.random() * 0.4,
            color: pastel[i % pastel.length],
            kind: i % 2 === 0 ? 'bubble' : 'heart',
          })
        }
      } else if (skin === 'fire') {
        for (let i = 0; i < 72; i++) {
          const isEdgeFlame = i < 30
          const ang = Math.random() * Math.PI * 2
          const spd = 200 + Math.random() * 560
          particles.push({
            x: isEdgeFlame ? Math.random() * w : cx,
            y: isEdgeFlame ? h + 15 : cy,
            vx: isEdgeFlame ? (Math.random() - 0.5) * 90 : Math.cos(ang) * spd,
            vy: isEdgeFlame ? -(300 + Math.random() * 440) : Math.sin(ang) * spd - 130,
            size: isEdgeFlame ? 18 + Math.random() * 24 : 5 + Math.random() * 9,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 8,
            life: 0,
            maxLife: 0.9 + Math.random() * 0.45,
            color: i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#f97316' : '#dc2626',
            kind: isEdgeFlame ? 'flame' : 'ember',
          })
        }
      } else if (skin === 'thor') {
        // 84 electrified rock shards + blazing plasma sparks!
        for (let i = 0; i < 84; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 220 + Math.random() * 680
          const isShard = i % 3 === 0
          particles.push({
            x: cx + (Math.random() - 0.5) * 35,
            y: cy + (Math.random() - 0.5) * 20,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 140,
            size: isShard ? 6 + Math.random() * 12 : 3 + Math.random() * 6,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 18,
            life: 0,
            maxLife: 0.85 + Math.random() * 0.55,
            color: isShard ? '#1e293b' : i % 2 === 0 ? '#ffffff' : '#38bdf8',
            kind: isShard ? 'shard' : 'spark',
          })
        }
      } else if (skin === 'parlor_bell') {
        const neon = ['#f43f5e', '#22d3ee', '#fde047', '#34d399']
        for (let i = 0; i < 48; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 200 + Math.random() * 520
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 80,
            size: 4 + Math.random() * 7,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 0.75 + Math.random() * 0.4,
            color: neon[i % neon.length],
            kind: i % 3 === 0 ? 'shard' : 'spark',
          })
        }
      } else if (skin === 'emp_pulse') {
        for (let i = 0; i < 60; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 240 + Math.random() * 620
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 3 + Math.random() * 7,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 18,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.4,
            color: i % 2 === 0 ? '#22d3ee' : '#c084fc',
            kind: 'spark',
          })
        }
      } else if (skin === 'buddha_palm') {
        for (let i = 0; i < 90; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 260 + Math.random() * 700
          const isShard = i % 3 === 0
          particles.push({
            x: cx + (Math.random() - 0.5) * 50,
            y: cy + (Math.random() - 0.5) * 40,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 160,
            size: isShard ? 7 + Math.random() * 12 : 4 + Math.random() * 7,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 16,
            life: 0,
            maxLife: 0.85 + Math.random() * 0.5,
            color: i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#facc15' : '#f97316',
            kind: isShard ? 'shard' : 'spark',
          })
        }
      } else if (skin === 'gold_bars') {
        for (let i = 0; i < 64; i++) {
          const ang = -Math.PI + Math.random() * Math.PI
          const spd = 220 + Math.random() * 540
          particles.push({
            x: cx + (Math.random() - 0.5) * 70,
            y: cy + 10,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 180,
            size: 6 + Math.random() * 10,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 15,
            life: 0,
            maxLife: 0.85 + Math.random() * 0.45,
            color: i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#ef4444' : '#fef08a',
            kind: 'shard',
          })
        }
      } else if (skin === 'cha_chaan_teng') {
        for (let i = 0; i < 52; i++) {
          const ang = Math.random() * Math.PI * 2
          const spd = 190 + Math.random() * 480
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 120,
            size: i % 2 === 0 ? 7 + Math.random() * 10 : 5 + Math.random() * 7,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 14,
            life: 0,
            maxLife: 0.8 + Math.random() * 0.4,
            color: i % 3 === 0 ? '#bae6fd' : i % 3 === 1 ? '#fbbf24' : '#fde047',
            kind: i % 2 === 0 ? 'shard' : 'bubble',
          })
        }
      }
    }

    const render = (now: number) => {
      const t = (now - startTime) / 1000
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      ctx.save()
      ctx.clearRect(0, 0, w, h)
      const endAt = skin === 'thor' || skin === 'buddha_palm' ? 1.55 : 1.38
      const masterAlpha = t > endAt - 0.32 ? Math.max(0, 1 - (t - (endAt - 0.32)) / 0.32) : 1
      ctx.globalAlpha = masterAlpha

      // Built-in Canvas camera shake on impact for ALL Slam FX!
      let shakeAmp = 0
      if (skin === 'thor' && t >= 0.24 && t < 1.15) {
        shakeAmp = 26 * Math.exp(-(t - 0.24) * 3.2)
      } else if (skin === 'buddha_palm' && t >= 0.2 && t < 1.2) {
        shakeAmp = 28 * Math.exp(-(t - 0.2) * 3.0)
      } else if (skin === 'fire' && t < 0.85) {
        shakeAmp = 18 * Math.exp(-t * 3.5)
      } else if ((skin === 'duck' || skin === 'bubble_heart' || skin === 'cha_chaan_teng') && t >= 0.18 && t < 0.85) {
        shakeAmp = 15 * Math.exp(-(t - 0.18) * 4.0)
      } else if ((skin === 'parlor_bell' || skin === 'emp_pulse' || skin === 'gold_bars') && t < 0.85) {
        shakeAmp = 19 * Math.exp(-t * 3.8)
      } else if (skin === 'default' && t < 0.75) {
        shakeAmp = 16 * Math.exp(-t * 4.2)
      }
      if (shakeAmp > 0.6) {
        ctx.translate((Math.random() - 0.5) * shakeAmp * 2, (Math.random() - 0.5) * shakeAmp * 2)
      }

      if (skin === 'default') {
        if (!impactDone) {
          impactDone = true
          spawnImpact()
        }
        const rad = t * Math.max(w, h) * 0.75
        const a = Math.max(0, 1 - t / 0.65)
        if (a > 0) {
          ctx.strokeStyle = `rgba(253, 224, 71, ${a})`
          ctx.lineWidth = 10 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.stroke()
        }
      } else if (skin === 'duck') {
        if (t < 0.18) {
          const p = t / 0.18
          const y = -70 + p * (cy + 70)
          drawRubberDuck(cx, y, 56, 0.88, 1.18, -0.1)
        } else {
          if (!impactDone) {
            impactDone = true
            spawnImpact()
          }
          const bt = t - 0.18
          const squash = Math.exp(-bt * 6.5) * Math.cos(bt * 24)
          const sx = 1 + squash * 0.45
          const sy = 1 - squash * 0.38
          const bounceY = cy - Math.abs(Math.sin(bt * 8)) * 28 * Math.exp(-bt * 3)
          drawRubberDuck(cx, bounceY, 58, sx, sy, squash * 0.15)
          if (bt < 0.55) {
            const r = bt * Math.max(w, h) * 0.85
            ctx.strokeStyle = `rgba(250, 204, 21, ${Math.max(0, 1 - bt / 0.55)})`
            ctx.lineWidth = 10 * (1 - bt / 0.55)
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.stroke()
          }
        }
      } else if (skin === 'bubble_heart') {
        if (t < 0.2) {
          const p = t / 0.2
          const r = 34 + p * 46
          const g = ctx.createRadialGradient(cx - 14, cy - 14, 4, cx, cy, r)
          g.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
          g.addColorStop(0.55, 'rgba(244, 114, 182, 0.55)')
          g.addColorStop(1, 'rgba(192, 132, 252, 0.85)')
          ctx.fillStyle = g
          ctx.strokeStyle = '#fbcfe8'
          ctx.lineWidth = 3.5
          ctx.beginPath()
          ctx.arc(cx, cy, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        } else {
          if (!impactDone) {
            impactDone = true
            spawnImpact()
          }
          const bt = t - 0.2
          if (bt < 0.65) {
            const a = Math.max(0, 1 - bt / 0.65)
            const rad = bt * Math.max(w, h) * 0.85
            ctx.strokeStyle = `rgba(244, 114, 182, ${a})`
            ctx.lineWidth = 10 * a
            ctx.beginPath()
            ctx.arc(cx, cy, rad, 0, Math.PI * 2)
            ctx.stroke()
            ctx.strokeStyle = `rgba(56, 189, 248, ${a * 0.75})`
            ctx.lineWidth = 5 * a
            ctx.beginPath()
            ctx.arc(cx, cy, rad * 0.78, 0, Math.PI * 2)
            ctx.stroke()
          }
        }
      } else if (skin === 'fire') {
        if (!impactDone) {
          impactDone = true
          spawnImpact()
        }
        const fg = ctx.createLinearGradient(0, h, 0, h * 0.25)
        fg.addColorStop(0, 'rgba(220, 38, 38, 0.72)')
        fg.addColorStop(0.5, 'rgba(234, 88, 12, 0.3)')
        fg.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = fg
        ctx.fillRect(-30, -30, w + 60, h + 60)

        if (t < 0.75) {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const rad = t * Math.max(w, h) * 0.95
          const a = Math.max(0, 1 - t / 0.75)
          ctx.strokeStyle = `rgba(249, 115, 22, ${a})`
          ctx.lineWidth = 18 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }
      } else if (skin === 'thor') {
        // Dark storm sky backdrop
        const skyAlpha = Math.min(0.75, t * 4.0)
        const sky = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(w, h) * 0.8)
        sky.addColorStop(0, `rgba(14, 116, 144, ${skyAlpha * 0.55})`)
        sky.addColorStop(1, `rgba(2, 6, 23, ${skyAlpha})`)
        ctx.fillStyle = sky
        ctx.fillRect(-40, -40, w + 80, h + 80)

        if (t < 0.24) {
          // Stage 1: Dramatic overhead swing arc ("舉鎚高高扑落去!") with electric trail!
          const p = t / 0.24
          const ease = p * p * p // accelerating heavy smash!
          const startX = cx + w * 0.28
          const startY = -65
          const hx = startX + (cx - startX) * ease
          const hy = startY + (cy - startY) * ease
          const swingAngle = 1.45 - ease * 1.95 // swings from raised-back (+83deg) slamming down to -28deg!
          const scale = 0.85 + ease * 0.65 // zooms huge as it smashes the table!

          // Electric motion-blur arc trail behind the swinging hammer
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const trail = ctx.createLinearGradient(startX, startY, hx, hy)
          trail.addColorStop(0, 'rgba(56, 189, 248, 0)')
          trail.addColorStop(1, 'rgba(186, 230, 253, 0.95)')
          ctx.strokeStyle = trail
          ctx.lineWidth = 28 * ease
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(startX, startY)
          ctx.quadraticCurveTo(cx + w * 0.22, cy * 0.35, hx, hy)
          ctx.stroke()
          ctx.restore()

          drawMjolnir(hx, hy, swingAngle, scale, 0.6 + ease * 0.4)
        } else {
          // Stage 2: MASSIVE IMPACT! Sky Lightning Pillar + Cracked Crater + Dual Shockwaves + 12 Jagged Arcs!
          if (!impactDone) {
            impactDone = true
            spawnImpact()
          }
          const tt = t - 0.24

          // 1) Vertical Sky-to-Hammer Lightning Pillar crashing from top of screen!
          if (tt < 0.55) {
            const pA = Math.max(0, 1 - tt / 0.55)
            ctx.save()
            ctx.globalCompositeOperation = 'lighter'
            const pw = 64 * pA + 16
            const pil = ctx.createLinearGradient(cx - pw, 0, cx + pw, 0)
            pil.addColorStop(0, 'rgba(56, 189, 248, 0)')
            pil.addColorStop(0.35, `rgba(56, 189, 248, ${0.8 * pA})`)
            pil.addColorStop(0.5, `rgba(255, 255, 255, ${pA})`)
            pil.addColorStop(0.65, `rgba(56, 189, 248, ${0.8 * pA})`)
            pil.addColorStop(1, 'rgba(56, 189, 248, 0)')
            ctx.fillStyle = pil
            ctx.fillRect(cx - pw, 0, pw * 2, cy + 20)
            ctx.restore()
          }

          // 2) Glowing blue-white shattered table crater cracks
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.translate(cx, cy + 8)
          const crackProg = Math.min(1, tt / 0.18)
          for (const ray of craterRays) {
            ctx.beginPath()
            ctx.moveTo(0, 0)
            const count = Math.max(2, Math.floor(ray.length * crackProg))
            for (let i = 1; i < count; i++) ctx.lineTo(ray[i].x, ray[i].y)
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)'
            ctx.lineWidth = 4.2
            ctx.stroke()
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
            ctx.lineWidth = 1.4
            ctx.stroke()
          }
          ctx.restore()

          // 3) Dual Supersonic Electric Shockwave Rings
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ;[0, 0.12].forEach((delay, idx) => {
            const rt = tt - delay
            if (rt > 0 && rt < 0.85) {
              const a = Math.max(0, 1 - rt / 0.85)
              const rad = rt * Math.max(w, h) * 1.08
              ctx.strokeStyle = idx === 0 ? `rgba(224, 242, 254, ${a})` : `rgba(56, 189, 248, ${a * 0.9})`
              ctx.lineWidth = (idx === 0 ? 18 : 10) * a
              ctx.beginPath()
              ctx.arc(cx, cy, rad, 0, Math.PI * 2)
              ctx.stroke()
            }
          })

          // 4) 12 Live Crackling Jagged Lightning Bolts lashing outward from hammer!
          const arcFade = Math.max(0, 1 - tt / 1.05)
          for (let k = 0; k < 12; k++) {
            const baseAng = (k / 12) * Math.PI * 2 + Math.sin(t * 20) * 0.08
            ctx.beginPath()
            ctx.moveTo(cx, cy)
            let px = cx
            let py = cy
            for (let step = 1; step <= 5; step++) {
              const dist = step * Math.min(w, h) * 0.13 * Math.min(1, tt * 7)
              const jitter = (Math.random() - 0.5) * 0.42
              px = cx + Math.cos(baseAng + jitter) * dist
              py = cy + Math.sin(baseAng + jitter) * dist
              ctx.lineTo(px, py)
            }
            ctx.strokeStyle = `rgba(37, 99, 235, ${0.85 * arcFade})`
            ctx.lineWidth = 8 * arcFade
            ctx.stroke()
            ctx.strokeStyle = `rgba(224, 242, 254, ${arcFade})`
            ctx.lineWidth = 2.4 * arcFade
            ctx.stroke()
          }
          ctx.restore()

          // 5) Heavy Mjolnir embedded into the shattered table with elastic impact recoil!
          const recoil = Math.exp(-tt * 9) * Math.cos(tt * 34)
          drawMjolnir(cx, cy + recoil * 10, -0.42 + recoil * 0.08, 1.38 + recoil * 0.12, 1.0)

          // 6) Blinding Cyan-White Hitstop Flash (0..0.14s)
          if (tt < 0.14) {
            ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, 1 - tt / 0.14) * 0.92})`
            ctx.fillRect(-40, -40, w + 80, h + 80)
          }
        }
      } else if (skin === 'parlor_bell') {
        if (!impactDone) {
          impactDone = true
          spawnImpact()
        }
        // Brass service bell pressed down + neon magenta/cyan shockwaves!
        const rad = t * Math.max(w, h) * 0.85
        const a = Math.max(0, 1 - t / 0.72)
        if (a > 0) {
          ctx.strokeStyle = `rgba(244, 63, 94, ${a})`
          ctx.lineWidth = 10 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.stroke()
          ctx.strokeStyle = `rgba(34, 211, 238, ${a * 0.85})`
          ctx.lineWidth = 6 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad * 0.72, 0, Math.PI * 2)
          ctx.stroke()
        }
        const bounce = Math.exp(-t * 7) * Math.cos(t * 28)
        ctx.save()
        ctx.translate(cx, cy + bounce * 10)
        ctx.scale(1 + bounce * 0.18, 1 - bounce * 0.14)
        // Brass dome
        const bg = ctx.createRadialGradient(-16, -24, 5, 0, -10, 60)
        bg.addColorStop(0, '#fef08a')
        bg.addColorStop(0.55, '#d97706')
        bg.addColorStop(1, '#78350f')
        ctx.fillStyle = bg
        ctx.beginPath()
        ctx.arc(0, 10, 56, Math.PI, 0)
        ctx.closePath()
        ctx.fill()
        // Base & top button
        ctx.fillStyle = '#451a03'
        ctx.fillRect(-64, 10, 128, 14)
        ctx.fillStyle = '#fde047'
        ctx.fillRect(-14, -56, 28, 12)
        ctx.restore()
      } else if (skin === 'emp_pulse') {
        if (!impactDone) {
          impactDone = true
          spawnImpact()
        }
        // Cyberpunk EMP concentric cyan/purple rings + glitch scanline bars!
        const rad = t * Math.max(w, h) * 0.95
        const a = Math.max(0, 1 - t / 0.8)
        if (a > 0) {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          for (let r = 0; r < 3; r++) {
            ctx.strokeStyle = r % 2 === 0 ? `rgba(34, 211, 238, ${a})` : `rgba(192, 132, 252, ${a * 0.85})`
            ctx.lineWidth = (12 - r * 3) * a
            ctx.beginPath()
            ctx.arc(cx, cy, Math.max(4, rad - r * 42), 0, Math.PI * 2)
            ctx.stroke()
          }
          // Digital glitch bars
          for (let g = 0; g < 8; g++) {
            const gy = ((g * 97 + Math.floor(t * 480)) % h)
            ctx.fillStyle = g % 2 === 0 ? `rgba(34, 211, 238, ${a * 0.4})` : `rgba(168, 85, 247, ${a * 0.35})`
            ctx.fillRect(0, gy, w, 4 + (g % 3) * 4)
          }
          ctx.restore()
        }
      } else if (skin === 'buddha_palm') {
        // SSR Kung-fu Golden Buddha Palm descending from sky (0..0.20s) -> Ground crater + Radiant Golden Ink Palm above toast!
        const palmY = cy - Math.min(95, h * 0.16)
        const dropT = 0.2
        if (t < dropT) {
          const p = t / dropT
          const ease = p * p
          const py = -120 + (palmY + 120) * ease
          const sc = 2.4 - ease * 1.15
          ctx.save()
          ctx.translate(cx, py)
          ctx.scale(sc, sc)
          const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 80)
          halo.addColorStop(0, 'rgba(254, 240, 138, 0.9)')
          halo.addColorStop(0.5, 'rgba(245, 158, 11, 0.45)')
          halo.addColorStop(1, 'rgba(0, 0, 0, 0)')
          ctx.fillStyle = halo
          ctx.beginPath()
          ctx.arc(0, 0, 80, 0, Math.PI * 2)
          ctx.fill()
          ctx.font = 'bold 90px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.shadowColor = '#facc15'
          ctx.shadowBlur = 32
          ctx.fillStyle = '#fef08a'
          ctx.fillText('🖐️', 0, 0)
          ctx.restore()
        } else {
          if (!impactDone) {
            impactDone = true
            spawnImpact()
          }
          const tt = t - dropT
          // Glowing golden crater cracks
          ctx.save()
          ctx.translate(cx, palmY)
          ctx.globalCompositeOperation = 'lighter'
          const crackFade = Math.max(0, 1 - tt / 1.2)
          for (const ray of craterRays) {
            ctx.beginPath()
            for (let j = 0; j < ray.length; j++) {
              const px = ray[j].x * Math.min(1, tt * 6)
              const py = ray[j].y * Math.min(1, tt * 6)
              if (j === 0) ctx.moveTo(px, py)
              else ctx.lineTo(px, py)
            }
            ctx.strokeStyle = `rgba(250, 204, 21, ${crackFade * 0.9})`
            ctx.lineWidth = 4.5 * crackFade
            ctx.stroke()
          }
          ctx.restore()
          // Shockwave ring + dharma seal ring
          const rad = tt * Math.max(w, h) * 0.95
          const sa = Math.max(0, 1 - tt / 0.72)
          if (sa > 0) {
            ctx.strokeStyle = `rgba(254, 240, 138, ${sa})`
            ctx.lineWidth = 14 * sa
            ctx.beginPath()
            ctx.arc(cx, palmY, rad, 0, Math.PI * 2)
            ctx.stroke()
          }
          // Golden ink dharma seal circle behind palm
          const recoil = Math.exp(-tt * 7) * Math.cos(tt * 30)
          const sealAlpha = Math.max(0, 1 - tt / 1.35)
          ctx.save()
          ctx.translate(cx, palmY)
          ctx.globalAlpha = sealAlpha
          ctx.strokeStyle = '#fbbf24'
          ctx.lineWidth = 4
          ctx.beginPath()
          ctx.arc(0, 0, 86, 0, Math.PI * 2)
          ctx.stroke()
          ctx.strokeStyle = '#fef08a'
          ctx.lineWidth = 2
          ctx.setLineDash([8, 6])
          ctx.beginPath()
          ctx.arc(0, 0, 98, 0, Math.PI * 2)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.scale(1.25 + recoil * 0.14, 1.25 - recoil * 0.1)
          ctx.font = 'bold 96px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.shadowColor = '#f59e0b'
          ctx.shadowBlur = 36
          ctx.fillStyle = '#fef08a'
          ctx.fillText('🖐️', 0, 0)
          ctx.restore()
          if (tt < 0.14) {
            ctx.fillStyle = `rgba(254, 249, 195, ${Math.max(0, 1 - tt / 0.14) * 0.75})`
            ctx.fillRect(-40, -40, w + 80, h + 80)
          }
        }
      } else if (skin === 'gold_bars') {
        if (!impactDone) {
          impactDone = true
          spawnImpact()
        }
        // Stack of gleaming gold bullion bars slamming table + golden shockwave!
        const rad = t * Math.max(w, h) * 0.82
        const a = Math.max(0, 1 - t / 0.7)
        if (a > 0) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${a})`
          ctx.lineWidth = 11 * a
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.stroke()
        }
        const bounce = Math.exp(-t * 8) * Math.cos(t * 28)
        ctx.save()
        ctx.translate(cx, cy + bounce * 10)
        ctx.scale(1 + bounce * 0.15, 1 - bounce * 0.12)
        // Draw 3 stacked gold bullion bars
        const bars = [
          { x: -46, y: 12 },
          { x: 46, y: 12 },
          { x: 0, y: -22 },
        ]
        for (const b of bars) {
          const g = ctx.createLinearGradient(b.x - 40, b.y - 16, b.x + 40, b.y + 16)
          g.addColorStop(0, '#fef08a')
          g.addColorStop(0.5, '#eab308')
          g.addColorStop(1, '#a16207')
          ctx.fillStyle = g
          ctx.strokeStyle = '#fef9c3'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(b.x - 36, b.y - 14)
          ctx.lineTo(b.x + 36, b.y - 14)
          ctx.lineTo(b.x + 44, b.y + 14)
          ctx.lineTo(b.x - 44, b.y + 14)
          ctx.closePath()
          ctx.fill()
          ctx.stroke()
        }
        ctx.restore()
      } else if (skin === 'cha_chaan_teng') {
        // Flying Pineapple Bun & Iced Lemon Tea smashing the table!
        const dropT = 0.18
        if (t < dropT) {
          const p = t / dropT
          const py = -90 + (cy + 90) * p * p
          ctx.save()
          ctx.translate(cx, py)
          ctx.font = 'bold 84px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('🧋', -26, 0)
          ctx.fillText('🥐', 32, -8)
          ctx.restore()
        } else {
          if (!impactDone) {
            impactDone = true
            spawnImpact()
          }
          const tt = t - dropT
          const rad = tt * Math.max(w, h) * 0.78
          const a = Math.max(0, 1 - tt / 0.65)
          if (a > 0) {
            ctx.strokeStyle = `rgba(251, 191, 36, ${a})`
            ctx.lineWidth = 9 * a
            ctx.beginPath()
            ctx.arc(cx, cy, rad, 0, Math.PI * 2)
            ctx.stroke()
          }
          const sq = Math.exp(-tt * 7) * Math.cos(tt * 24)
          ctx.save()
          ctx.translate(cx, cy)
          ctx.scale(1.15 + sq * 0.25, 1.15 - sq * 0.2)
          ctx.font = 'bold 86px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('🧋', -28, 0)
          ctx.fillText('🥐', 32, 4)
          ctx.restore()
        }
      }

      // Draw particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          particles.splice(i, 1)
          continue
        }
        const alpha = Math.max(0, 1 - p.life / p.maxLife)
        if (p.kind === 'mini_duck') {
          p.vy += 880 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt
          if (p.y > h - 22 && p.vy > 0) {
            p.y = h - 22
            p.vy = -p.vy * 0.55
          }
          ctx.globalAlpha = masterAlpha * alpha
          drawRubberDuck(p.x, p.y, p.size, 1, 1, p.rot)
        } else if (p.kind === 'bubble') {
          p.vy += 120 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          ctx.save()
          ctx.globalAlpha = masterAlpha * alpha * 0.88
          ctx.strokeStyle = p.color || '#e0f2fe'
          ctx.lineWidth = 2.2
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.stroke()
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
          ctx.beginPath()
          ctx.arc(p.x - p.size * 0.3, p.y - p.size * 0.3, p.size * 0.24, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        } else if (p.kind === 'heart') {
          p.vy += 320 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot * 0.3)
          ctx.globalAlpha = masterAlpha * alpha * 0.92
          ctx.fillStyle = p.color
          const s = p.size * 0.65
          ctx.beginPath()
          ctx.moveTo(0, s * 0.4)
          ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.7, 0, s * 1.35)
          ctx.bezierCurveTo(s * 1.1, s * 0.7, s, -s * 0.4, 0, s * 0.4)
          ctx.fill()
          ctx.restore()
        } else if (p.kind === 'flame') {
          p.x += p.vx * dt
          p.y += p.vy * dt
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = masterAlpha * alpha * 0.8
          const fg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.size)
          fg.addColorStop(0, '#fef08a')
          fg.addColorStop(0.5, '#f97316')
          fg.addColorStop(1, 'rgba(220, 38, 38, 0)')
          ctx.fillStyle = fg
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        } else if (p.kind === 'shard') {
          p.vy += 760 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vrot * dt
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.globalAlpha = masterAlpha * alpha
          ctx.fillStyle = p.color
          ctx.strokeStyle = skin === 'thor' ? '#38bdf8' : '#fde047'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(-p.size, -p.size * 0.4)
          ctx.lineTo(p.size * 0.8, -p.size * 0.7)
          ctx.lineTo(p.size * 0.5, p.size * 0.8)
          ctx.lineTo(-p.size * 0.6, p.size * 0.5)
          ctx.closePath()
          ctx.fill()
          ctx.stroke()
          ctx.restore()
        } else {
          if (p.kind === 'dust' || p.kind === 'ember') p.vy += 450 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = masterAlpha * alpha
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }

      ctx.restore()
      if (t < endAt + 0.08) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [skin])

  return <canvas ref={canvasRef} className="slam-fx-canvas" />
}
