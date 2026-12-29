import { useEffect, useRef } from 'react'
import santaSlamSheetUrl from '../assets/vfx/santa_sleigh_slam_sheet.webp'
import type { VfxQuality } from '../skins/registry'
import { triggerDistanceAttenuatedTileRipple } from '../skins/tileSlamRipple'
import {
  playSantaSleighApproachAudio,
  playSantaSleighClatterAudio,
  playSantaSleighImpactAudio,
} from '../tableFx'

interface Props {
  muted?: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
  /** Disable mutating the background .table transform (e.g. inside ShopModal preview overlay). */
  disableTableShake?: boolean
}

interface BurstParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  rot: number
  vrot: number
  kind: 'snow' | 'spark' | 'shard'
  color: string
  life: number
  maxLife: number
}

const COLS = 7
const ROWS = 6
const TOTAL_FRAMES = 42
const FRAME_W = 448
const FRAME_H = 336
const FPS = 30
const IMPACT_MS = 367
const CLATTER_MS = 435
const SHAKE_END_MS = 847
const TOTAL_MS = 1480

// Spam guardrail: soften shake/burst intensity if triggered within 450ms
let lastSantaSlamMs = 0

let cachedSheet: HTMLImageElement | null = null
let preloadStarted = false

function ensureSheetLoaded(): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null
  if (!cachedSheet) {
    const img = new Image()
    img.decoding = 'async'
    img.src = santaSlamSheetUrl
    cachedSheet = img
  }
  return cachedSheet
}

/** Pre-decode the Godot 3D sprite atlas so the first slam plays with zero pop-in. */
export function preloadSantaSleighSlam(): void {
  if (preloadStarted) return
  preloadStarted = true
  const img = ensureSheetLoaded()
  if (img && typeof img.decode === 'function') {
    img.decode().catch(() => {})
  }
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return 1 - Math.pow(1 - t, 3)
}

function easeOutBack(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

function drawStarburstPaa(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  intensityScale: number,
) {
  const scaleIn = progress < 0.28 ? easeOutBack(progress / 0.28) : 1 + (progress - 0.28) * 0.14
  const fadeOut = progress < 0.62 ? 1 : 1 - easeOutCubic((progress - 0.62) / 0.38)
  const s = scaleIn * (0.9 + 0.15 * intensityScale)
  if (fadeOut <= 0.01 || s <= 0.01) return

  ctx.save()
  ctx.translate(x, y - progress * 24)
  ctx.rotate(-0.14 + Math.sin(progress * 9) * 0.04)
  ctx.scale(s, s)
  ctx.globalAlpha = fadeOut

  // Jagged comic-luxury starburst behind 「啪！」
  const spikes = 10
  ctx.beginPath()
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI * 0.5
    const r = i % 2 === 0 ? 54 : 31
    const px = Math.cos(a) * r
    const py = Math.sin(a) * r * 0.86
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  const burstGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, 56)
  burstGrad.addColorStop(0, '#fff7cc')
  burstGrad.addColorStop(0.55, '#fbbf24')
  burstGrad.addColorStop(1, '#dc2626')
  ctx.fillStyle = burstGrad
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#fef08a'
  ctx.stroke()

  // Crisp bold 「啪！」 calligraphy text
  ctx.font = '900 44px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 7
  ctx.strokeStyle = '#7f1d1d'
  ctx.strokeText('啪！', 2, 2)
  ctx.fillStyle = '#fffef5'
  ctx.fillText('啪！', 0, 0)

  ctx.restore()
}

/**
 * Godot 4.8 3D rendered Santa-on-Rudolph Table Slam VFX composited at 60fps with
 * synchronized「啪！」starburst impact, directional .table trauma shake, tile hop ripple,
 * and 3-stage Web Audio SFX + haptics.
 */
export function SantaSleighSlamCanvas({
  muted = false,
  quality = 'high',
  reducedMotion = false,
  disableTableShake = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sheet = ensureSheetLoaded()
    const nowMs = performance.now()
    const sinceLast = nowMs - lastSantaSlamMs
    lastSantaSlamMs = nowMs
    const intensityScale = sinceLast < 450 ? 0.65 : 1.0

    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.5 : 1.0)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w * 0.5
    const cy = h * 0.54
    const drawH = Math.min(h * 0.84, w * 0.78 * (FRAME_H / FRAME_W))
    const drawW = drawH * (FRAME_W / FRAME_H)
    const drawX = cx - drawW * 0.5
    const drawY = h * 0.49 - drawH * 0.5

    const allowTableShake = !reducedMotion && !disableTableShake
    const tableEl = allowTableShake ? document.querySelector<HTMLElement>('.table') : null
    let cleanupRipple: (() => void) | null = null

    const particles: BurstParticle[] = []
    let impactFired = false
    let clatterFired = false
    let rafId = 0
    const startTime = performance.now()
    let prevTime = startTime

    playSantaSleighApproachAudio(muted)

    const spawnImpactParticles = () => {
      const snowCount = reducedMotion ? 8 : quality === 'high' ? 24 : 14
      const sparkCount = reducedMotion ? 4 : quality === 'high' ? 18 : 10
      const shardCount = reducedMotion ? 0 : quality === 'high' ? 12 : 7

      for (let i = 0; i < snowCount; i++) {
        const a = Math.random() * Math.PI * 2
        const spd = (120 + Math.random() * 280) * intensityScale
        particles.push({
          x: cx + (Math.random() - 0.5) * 44,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd * 0.55 - 80 - Math.random() * 80,
          r: 4 + Math.random() * 8,
          rot: 0,
          vrot: 0,
          kind: 'snow',
          color: '#f0f9ff',
          life: 0,
          maxLife: 0.55 + Math.random() * 0.35,
        })
      }

      for (let i = 0; i < sparkCount; i++) {
        const a = Math.random() * Math.PI * 2
        const spd = (180 + Math.random() * 340) * intensityScale
        particles.push({
          x: cx,
          y: cy - 8,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd * 0.65 - 110,
          r: 2.2 + Math.random() * 3.0,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 10,
          kind: 'spark',
          color: i % 3 === 0 ? '#fff7cc' : '#facc15',
          life: 0,
          maxLife: 0.48 + Math.random() * 0.32,
        })
      }

      for (let i = 0; i < shardCount; i++) {
        const a = Math.random() * Math.PI * 2
        const spd = (210 + Math.random() * 300) * intensityScale
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd * 0.55 - 95,
          r: 6 + Math.random() * 7,
          rot: a,
          vrot: (Math.random() - 0.5) * 14,
          kind: 'shard',
          color: i % 2 === 0 ? '#ef4444' : '#fde047',
          life: 0,
          maxLife: 0.46 + Math.random() * 0.25,
        })
      }
    }

    const render = (now: number) => {
      const elapsed = now - startTime
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      if (elapsed > TOTAL_MS) {
        if (tableEl) tableEl.style.transform = ''
        ctx.clearRect(0, 0, w, h)
        return
      }

      // Stage 2: Exact frame 11 crash (367ms)
      if (elapsed >= IMPACT_MS && !impactFired) {
        impactFired = true
        playSantaSleighImpactAudio(muted)
        spawnImpactParticles()
        if (!disableTableShake) {
          cleanupRipple = triggerDistanceAttenuatedTileRipple(
            rect.left + cx,
            rect.top + cy,
            1.15 * intensityScale,
            reducedMotion,
          )
        }
      }

      // Stage 3: Tile clatter right after crash (435ms)
      if (elapsed >= CLATTER_MS && !clatterFired) {
        clatterFired = true
        playSantaSleighClatterAudio(muted)
      }

      // Directional trauma shake on .table (strictly disabled in reducedMotion / ShopModal preview)
      if (tableEl && elapsed >= IMPACT_MS) {
        if (elapsed < SHAKE_END_MS) {
          const trauma = Math.max(0, 1 - (elapsed - IMPACT_MS) / (SHAKE_END_MS - IMPACT_MS))
          const t2 = trauma * trauma * intensityScale
          const sy = Math.sin((elapsed - IMPACT_MS) * 0.13) * 15 * t2
          const sx = Math.cos((elapsed - IMPACT_MS) * 0.19) * 5 * t2
          const rot = Math.sin((elapsed - IMPACT_MS) * 0.11) * 2.2 * t2
          const sc = 1 - 0.015 * t2
          tableEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`
        } else {
          tableEl.style.transform = ''
        }
      }

      ctx.clearRect(0, 0, w, h)

      // Live 60fps canvas shockwave rings right behind/at impact (367–680ms)
      if (!reducedMotion && elapsed >= IMPACT_MS && elapsed < IMPACT_MS + 320) {
        const sp = easeOutCubic((elapsed - IMPACT_MS) / 320)
        const maxR = Math.min(w, h) * 0.48
        const r = 24 + sp * maxR
        const alpha = (1 - sp) * 0.85 * intensityScale

        ctx.save()
        ctx.beginPath()
        ctx.ellipse(cx, cy + 8, r, r * 0.62, 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`
        ctx.lineWidth = Math.max(1.5, 8 * (1 - sp))
        ctx.stroke()

        ctx.beginPath()
        ctx.ellipse(cx, cy + 8, r * 0.72, r * 0.45, 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.92})`
        ctx.lineWidth = Math.max(1.2, 5.5 * (1 - sp))
        ctx.stroke()
        ctx.restore()
      }

      // Godot 4.8 3D rendered RGBA sprite frame (30fps source, composited in 60fps loop)
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        const frameIdx = Math.min(TOTAL_FRAMES - 1, Math.floor((elapsed / 1000) * FPS))
        const col = frameIdx % COLS
        const row = Math.min(ROWS - 1, Math.floor(frameIdx / COLS))
        ctx.drawImage(
          sheet,
          col * FRAME_W,
          row * FRAME_H,
          FRAME_W,
          FRAME_H,
          drawX,
          drawY,
          drawW,
          drawH,
        )
      }

      // Live 60fps impact snow puffs, champagne sparks & crimson-gold shards
      for (const p of particles) {
        p.life += dt
        if (p.life >= p.maxLife) continue
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += (p.kind === 'snow' ? 280 : 360) * dt
        p.vx *= Math.pow(0.18, dt)
        p.rot += p.vrot * dt
        const k = 1 - p.life / p.maxLife
        ctx.save()
        ctx.globalAlpha = Math.pow(k, 1.15)
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        if (p.kind === 'snow') {
          ctx.beginPath()
          ctx.arc(0, 0, p.r * (0.65 + k * 0.45), 0, Math.PI * 2)
          ctx.fill()
        } else if (p.kind === 'spark') {
          ctx.beginPath()
          ctx.moveTo(p.r * 2.2, 0)
          ctx.lineTo(0, -p.r * 0.75)
          ctx.lineTo(-p.r * 2.2, 0)
          ctx.lineTo(0, p.r * 0.75)
          ctx.closePath()
          ctx.fill()
        } else {
          ctx.beginPath()
          ctx.moveTo(p.r * 1.4, 0)
          ctx.lineTo(-p.r * 0.7, -p.r * 0.55)
          ctx.lineTo(-p.r * 0.4, p.r * 0.55)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }

      // Festive comic-luxury 「啪！」 starburst callout (367–880ms)
      if (!reducedMotion && elapsed >= IMPACT_MS && elapsed < IMPACT_MS + 520) {
        const bp = (elapsed - IMPACT_MS) / 520
        drawStarburstPaa(ctx, cx + drawW * 0.14, cy - drawH * 0.12, bp, intensityScale)
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      cleanupRipple?.()
      if (tableEl) tableEl.style.transform = ''
    }
  }, [muted, quality, reducedMotion, disableTableShake])

  return (
    <canvas
      ref={canvasRef}
      className="slam-fx-canvas santa-sleigh-slam-canvas"
      aria-hidden="true"
    />
  )
}
