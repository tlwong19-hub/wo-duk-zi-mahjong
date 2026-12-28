import { useEffect, useRef } from 'react'
import { CRYSTAL_XMAS_SKIN } from '../skins/registry'
import type { VfxQuality } from '../skins/registry'
import { playCrystalSlamContact, playCrystalTileClatter } from '../skins/crystalXmasSfx'
import { getCrystalXmasSprites } from '../skins/crystalXmasTextures'

interface Props {
  muted?: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
  /** Disable mutating the background .table transform (e.g. inside ShopModal preview overlay). */
  disableTableShake?: boolean
  /** Optional normalized impact coordinates (0..1); defaults to table center (0.5, 0.54). */
  originX?: number
  originY?: number
  onSlamContact?: () => void
  onTileClatter?: () => void
}

interface IceShard {
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vrot: number
  len: number
  w: number
  isGold: boolean
  life: number
  maxLife: number
}

interface Stardust {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  phase: number
  life: number
  maxLife: number
}

// Spam guardrail: soft intensity cap during rapid repeated slams (420ms blend window)
let lastSlamTimestamp = 0

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return 1 - Math.pow(1 - t, 3)
}

/**
 * Propagate a damped-spring upward hop across nearby DOM `.tile` elements on the table
 * (closest tiles hop 8–12px with micro tilt; outer tiles gently shudder).
 * Returns a cleanup callback to cancel pending rAFs/timers and clear inline CSS vars.
 */
function triggerDistanceAttenuatedTileRipple(
  impactClientX: number,
  impactClientY: number,
  intensityScale: number,
  reducedMotion: boolean,
): () => void {
  if (reducedMotion || typeof document === 'undefined') return () => {}
  const nodeList = document.querySelectorAll<HTMLElement>('.table .hand .tile, .table .river .tile')
  if (!nodeList.length) return () => {}
  const maxDist = Math.max(window.innerWidth, window.innerHeight) * 0.55

  // Phase 1: single batched layout read across foreground tiles
  const measured: { el: HTMLElement; dist: number }[] = []
  nodeList.forEach((el) => {
    const r = el.getBoundingClientRect()
    const tx = r.left + r.width * 0.5
    const ty = r.top + r.height * 0.5
    measured.push({ el, dist: Math.hypot(tx - impactClientX, ty - impactClientY) })
  })
  measured.sort((a, b) => a.dist - b.dist)
  const picked = measured.slice(0, 32)
  const touched = picked.map((p) => p.el)

  // Phase 2: single batched style write + single rAF + single cleanup timeout
  let rafId = 0
  let timeoutId = 0
  rafId = requestAnimationFrame(() => {
    rafId = 0
    for (const { el, dist } of picked) {
      const atten = Math.max(0.12, 1 - dist / maxDist)
      const hopPx = -(2.5 + atten * atten * 9.5) * intensityScale
      const tiltDeg = (Math.random() - 0.5) * 6.5 * atten * intensityScale
      const delayMs = Math.min(80, Math.round((dist / maxDist) * 75))
      el.style.setProperty('--slam-hop', `${hopPx.toFixed(1)}px`)
      el.style.setProperty('--slam-tilt', `${tiltDeg.toFixed(2)}deg`)
      el.style.setProperty('--slam-delay', `${delayMs}ms`)
      el.classList.remove('tile-slam-ripple')
      el.classList.add('tile-slam-ripple')
    }
    timeoutId = window.setTimeout(() => {
      timeoutId = 0
      for (const el of touched) {
        el.classList.remove('tile-slam-ripple')
        el.style.removeProperty('--slam-hop')
        el.style.removeProperty('--slam-tilt')
        el.style.removeProperty('--slam-delay')
      }
    }, 540)
  })

  return () => {
    if (rafId) cancelAnimationFrame(rafId)
    if (timeoutId) window.clearTimeout(timeoutId)
    for (const el of touched) {
      el.classList.remove('tile-slam-ripple')
      el.style.removeProperty('--slam-hop')
      el.style.removeProperty('--slam-tilt')
      el.style.removeProperty('--slam-delay')
    }
  }
}

/**
 * 3-Beat Tactile Weight & Icy Shockwave Table Slam VFX (~540ms).
 */
export function CrystalXmasSlamCanvas({
  muted = false,
  quality = 'high',
  reducedMotion = false,
  disableTableShake = false,
  originX = 0.5,
  originY = 0.54,
  onSlamContact,
  onTileClatter,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const nowMs = performance.now()
    const sinceLast = nowMs - lastSlamTimestamp
    lastSlamTimestamp = nowMs
    // Spam guardrail: soften intensity if triggered within 420ms blend window
    const intensityScale = sinceLast < 420 ? 0.55 : 1.0

    const sprites = getCrystalXmasSprites()
    const { crystalPrimary, crystalRefraction, champagneGold, champagneHighlight } = CRYSTAL_XMAS_SKIN.palette
    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.25 : 1.0)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth))
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight))
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w * originX
    const cy = h * originY
    const allowTableShake = !reducedMotion && !disableTableShake
    const tableEl = allowTableShake ? document.querySelector<HTMLElement>('.table') : null
    let cleanupRipple: (() => void) | null = null

    // Pre-allocate pools
    const shardCount = reducedMotion ? 4 : quality === 'high' ? 10 : 6
    const shards: IceShard[] = []
    const dustCount = reducedMotion ? 6 : quality === 'high' ? 16 : 10
    const stardust: Stardust[] = []

    const mistCount = quality === 'high' ? 7 : 4
    const mistPuffs = Array.from({ length: mistCount }, (_, i) => ({
      angle: (i / mistCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25,
      spin: (Math.random() - 0.5) * 1.4,
      rot: Math.random() * Math.PI * 2,
      scale: 0.72 + Math.random() * 0.55,
    }))

    let impactFired = false
    let clatterFired = false
    let rafId = 0
    const startTime = performance.now()
    let prevTime = startTime
    const TOTAL_MS = 560

    const render = (now: number) => {
      const elapsed = now - startTime
      const rawDt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      if (elapsed > TOTAL_MS) {
        if (tableEl) tableEl.style.transform = ''
        ctx.clearRect(0, 0, w, h)
        return
      }

      // Beat 1: Anticipation (0–60ms) — subtle scale 1.0 -> 1.015 (Ease-Out Cubic)
      if (elapsed < 60 && tableEl) {
        const p = easeOutCubic(elapsed / 60)
        const s = 1 + 0.015 * p * intensityScale
        tableEl.style.transform = `scale(${s.toFixed(4)})`
      }

      // Beat 2: Impact Climax trigger at 60ms
      if (elapsed >= 60 && !impactFired) {
        impactFired = true
        playCrystalSlamContact(muted)
        onSlamContact?.()

        for (let i = 0; i < shardCount; i++) {
          const a = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45
          const spd = (240 + Math.random() * 280) * intensityScale
          shards.push({
            x: cx + Math.cos(a) * 10,
            y: cy + Math.sin(a) * 8,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd * 0.78,
            rot: a,
            vrot: (Math.random() - 0.5) * 10,
            len: 9 + Math.random() * 11,
            w: 3.2 + Math.random() * 3.4,
            isGold: i % 3 === 0,
            life: 0,
            maxLife: 0.34 + Math.random() * 0.14,
          })
        }

        for (let i = 0; i < dustCount; i++) {
          const a = Math.random() * Math.PI * 2
          const spd = (55 + Math.random() * 155) * intensityScale
          stardust.push({
            x: cx + (Math.random() - 0.5) * 24,
            y: cy + (Math.random() - 0.5) * 18,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd * 0.72 - 22,
            r: 1.1 + Math.random() * 1.9,
            phase: Math.random() * Math.PI * 2,
            life: 0,
            maxLife: 0.42 + Math.random() * 0.12,
          })
        }
      }

      // Fire tile clatter & distance-attenuated tile ripple right after contact (85ms)
      if (elapsed >= 85 && !clatterFired) {
        clatterFired = true
        playCrystalTileClatter(muted)
        onTileClatter?.()
        if (!disableTableShake) {
          cleanupRipple = triggerDistanceAttenuatedTileRipple(
            rect.left + cx,
            rect.top + cy,
            intensityScale,
            reducedMotion,
          )
        }
      }

      // Hitstop micro-pause (3 frames ~50ms: 60ms..110ms) freezes particle motion to sell physical force
      const inHitstop = !reducedMotion && elapsed >= 60 && elapsed < 110
      const simDt = inHitstop ? 0 : rawDt

      // Directional Trauma Shake — strictly skipped when reducedMotion or disableTableShake is true
      if (tableEl && elapsed >= 60) {
        if (elapsed < 340) {
          const trauma = Math.max(0, 1 - (elapsed - 60) / 280)
          const shake = trauma * trauma * 11.5 * intensityScale
          const sy = Math.sin((elapsed - 60) * 0.14) * shake
          const sx = Math.cos((elapsed - 60) * 0.21) * shake * 0.32
          const sc = 1 - trauma * trauma * 0.012 * intensityScale
          tableEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${sc.toFixed(4)})`
        } else {
          tableEl.style.transform = ''
        }
      }

      ctx.clearRect(0, 0, w, h)

      if (elapsed >= 60) {
        const postMs = elapsed - 60
        const postP = Math.min(1, postMs / 490)
        const maxR = Math.min(w, h) * 0.44

        // 1. Transient radial crystal glint ring at impact center (softened/no spikes in reducedMotion)
        if (postMs < 220) {
          const gP = postMs / 220
          const gAlpha = (1 - easeOutCubic(gP)) * (reducedMotion ? 0.28 : 0.72) * intensityScale
          const gR = 14 + easeOutCubic(gP) * (reducedMotion ? 48 : 68)
          ctx.save()
          ctx.translate(cx, cy)
          ctx.strokeStyle = `rgba(255, 241, 196, ${gAlpha})`
          ctx.lineWidth = 2.0 * (1 - gP * 0.7)
          ctx.beginPath()
          ctx.arc(0, 0, gR, 0, Math.PI * 2)
          ctx.stroke()

          if (!reducedMotion) {
            ctx.strokeStyle = `rgba(238, 247, 255, ${gAlpha * 0.9})`
            ctx.lineWidth = 1.4
            for (let i = 0; i < 6; i++) {
              const a = (i * Math.PI) / 3 + 0.2
              ctx.beginPath()
              ctx.moveTo(Math.cos(a) * gR * 0.45, Math.sin(a) * gR * 0.45)
              ctx.lineTo(Math.cos(a) * (gR * 1.25), Math.sin(a) * (gR * 1.25))
              ctx.stroke()
            }
          }
          ctx.restore()
        }

        // 2. Refractive Shockwave & Frost Pulse ring (skipped in reducedMotion)
        if (!reducedMotion && postMs < 360) {
          const sP = easeOutCubic(postMs / 360)
          const r = 18 + sP * maxR
          const alpha = (1 - sP) * 0.78 * intensityScale
          ctx.save()
          ctx.beginPath()
          ctx.ellipse(cx, cy, r, r * 0.78, 0, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(174, 224, 255, ${alpha})`
          ctx.lineWidth = Math.max(1.2, 6 * (1 - sP))
          ctx.stroke()
          ctx.beginPath()
          ctx.ellipse(cx, cy, Math.max(4, r - 5), Math.max(3, (r - 5) * 0.78), 0, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(11, 22, 44, ${alpha * 0.55})`
          ctx.lineWidth = Math.max(1, 3.5 * (1 - sP))
          ctx.stroke()
          ctx.restore()
        }

        // 3. Beat 3: Alpha-eroded cold frost-mist puff ring (140–550ms)
        if (elapsed >= 120) {
          const mP = Math.min(1, (elapsed - 120) / 430)
          const ringR = 26 + easeOutCubic(mP) * maxR * 0.88
          // Non-linear noise-like erosion curve: crisp puff -> fractured wisps -> vanish
          const erosion = Math.pow(1 - mP, 1.65)
          ctx.save()
          for (const puff of mistPuffs) {
            const px = cx + Math.cos(puff.angle) * ringR
            const py = cy + Math.sin(puff.angle) * ringR * 0.78
            const drawSize = (46 + mP * 42) * puff.scale * (0.65 + erosion * 0.35)
            ctx.save()
            ctx.translate(px, py)
            ctx.rotate(puff.rot + mP * puff.spin)
            ctx.globalAlpha = erosion * 0.55 * intensityScale
            ctx.drawImage(sprites.frostNoise, -drawSize / 2, -drawSize / 2, drawSize, drawSize)
            ctx.restore()
          }
          ctx.restore()
        }

        // 4. Directional angular beveled crystal shards
        for (const s of shards) {
          s.life += simDt
          if (s.life >= s.maxLife) continue
          s.x += s.vx * simDt
          s.y += s.vy * simDt
          s.vx *= Math.pow(0.08, simDt)
          s.vy *= Math.pow(0.08, simDt)
          s.rot += s.vrot * simDt
          const k = 1 - s.life / s.maxLife
          ctx.save()
          ctx.translate(s.x, s.y)
          ctx.rotate(s.rot)
          ctx.globalAlpha = Math.min(1, k * 1.35)
          // Two-facet beveled diamond shard
          ctx.beginPath()
          ctx.moveTo(s.len, 0)
          ctx.lineTo(0, -s.w)
          ctx.lineTo(-s.len * 0.55, 0)
          ctx.closePath()
          ctx.fillStyle = s.isGold ? champagneHighlight : crystalPrimary
          ctx.fill()
          ctx.beginPath()
          ctx.moveTo(s.len, 0)
          ctx.lineTo(0, s.w)
          ctx.lineTo(-s.len * 0.55, 0)
          ctx.closePath()
          ctx.fillStyle = s.isGold ? champagneGold : crystalRefraction
          ctx.fill()
          ctx.restore()
        }

        // 5. Curl-noise champagne stardust settling gently downward
        for (const d of stardust) {
          d.life += simDt
          if (d.life >= d.maxLife) continue
          const curl = Math.sin(postP * 8 + d.phase) * 34
          d.x += (d.vx + curl) * simDt
          d.y += (d.vy + 45 * postP) * simDt
          d.vx *= Math.pow(0.14, simDt)
          d.vy *= Math.pow(0.18, simDt)
          const alpha = Math.pow(1 - d.life / d.maxLife, 1.4) * 0.85
          ctx.fillStyle = `rgba(255, 241, 196, ${alpha})`
          ctx.beginPath()
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      cleanupRipple?.()
      if (tableEl) tableEl.style.transform = ''
    }
  }, [muted, quality, reducedMotion, disableTableShake, originX, originY, onSlamContact, onTileClatter])

  return (
    <canvas
      ref={canvasRef}
      className="slam-fx-canvas crystal-xmas-slam-canvas"
      aria-hidden="true"
    />
  )
}
