import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import blackholeUrl from '../assets/vfx/squeeze_blackhole_sheet.webp'
import defaultUrl from '../assets/vfx/squeeze_default_sheet.webp'
import dragonUrl from '../assets/vfx/squeeze_dragon_sheet.webp'
import flameUrl from '../assets/vfx/squeeze_flame_sheet.webp'
import swordQiUrl from '../assets/vfx/squeeze_sword_qi_sheet.webp'
import type { SqueezeFxSkin } from '../shop'
import type { VfxQuality } from '../skins/registry'

export const ALL_GODOT_SQUEEZES: readonly SqueezeFxSkin[] = [
  'default',
  'flame',
  'blackhole',
  'sword_qi',
  'dragon',
]

interface SqueezeThemeSpec {
  url: string
  vignetteOuter: string
  vignettePulse: string
  ringOuter: string
  ringInner: string
  flashColor: string
  particleColors: string[]
  mistColor: string
}

const SPECS: Record<SqueezeFxSkin, SqueezeThemeSpec> = {
  default: {
    url: defaultUrl,
    vignetteOuter: '14, 8, 32',
    vignettePulse: '126, 34, 206',
    ringOuter: '250, 204, 21',
    ringInner: '192, 132, 252',
    flashColor: 'rgba(255, 245, 200, 0.42)',
    particleColors: ['#fef08a', '#f6d98b', '#c084fc', '#e9d5ff'],
    mistColor: '192, 132, 252',
  },
  flame: {
    url: flameUrl,
    vignetteOuter: '28, 6, 4',
    vignettePulse: '220, 38, 38',
    ringOuter: '253, 224, 71',
    ringInner: '249, 115, 22',
    flashColor: 'rgba(255, 236, 179, 0.48)',
    particleColors: ['#fef08a', '#fb923c', '#ef4444', '#ffffff'],
    mistColor: '249, 115, 22',
  },
  blackhole: {
    url: blackholeUrl,
    vignetteOuter: '6, 4, 22',
    vignettePulse: '147, 51, 234',
    ringOuter: '103, 232, 249',
    ringInner: '244, 114, 182',
    flashColor: 'rgba(224, 242, 254, 0.45)',
    particleColors: ['#67e8f9', '#f472b6', '#c084fc', '#e0f2fe'],
    mistColor: '168, 85, 247',
  },
  sword_qi: {
    url: swordQiUrl,
    vignetteOuter: '4, 16, 28',
    vignettePulse: '6, 182, 212',
    ringOuter: '103, 232, 249',
    ringInner: '253, 224, 71',
    flashColor: 'rgba(236, 254, 255, 0.50)',
    particleColors: ['#a5f3fc', '#22d3ee', '#fde047', '#ffffff'],
    mistColor: '103, 232, 249',
  },
  dragon: {
    url: dragonUrl,
    vignetteOuter: '4, 20, 14',
    vignettePulse: '185, 28, 28',
    ringOuter: '250, 204, 21',
    ringInner: '52, 211, 153',
    flashColor: 'rgba(255, 251, 220, 0.52)',
    particleColors: ['#fef08a', '#facc15', '#6ee7b7', '#10b981'],
    mistColor: '52, 211, 153',
  },
}

const COLS = 8
const LOOP_FRAMES = 32
const BURST_START = 32
const TOTAL_FRAMES = 48
const FRAME_W = 416
const FRAME_H = 416
const LOOP_FPS_BASE = 18
const BURST_FPS = 26

const MAX_CACHED_SHEETS = 4
const sheetCache = new Map<SqueezeFxSkin, Promise<HTMLImageElement>>()
const decodedCache = new Map<SqueezeFxSkin, HTMLImageElement>()
const activeSkins = new Map<SqueezeFxSkin, number>()

function touchCache(skin: SqueezeFxSkin) {
  const p = sheetCache.get(skin)
  if (p) {
    sheetCache.delete(skin)
    sheetCache.set(skin, p)
  }
  const d = decodedCache.get(skin)
  if (d) {
    decodedCache.delete(skin)
    decodedCache.set(skin, d)
  }
}

function evictOldSheets(keepSkin: SqueezeFxSkin) {
  while (sheetCache.size > MAX_CACHED_SHEETS) {
    let victim: SqueezeFxSkin | null = null
    for (const key of sheetCache.keys()) {
      if (key === keepSkin || (activeSkins.get(key) ?? 0) > 0) continue
      victim = key
      break
    }
    if (!victim) break
    sheetCache.delete(victim)
    const oldImg = decodedCache.get(victim)
    if (oldImg) {
      decodedCache.delete(victim)
      oldImg.src = ''
    }
  }
}

export function preloadGodotSqueeze(skin: SqueezeFxSkin | undefined): Promise<HTMLImageElement> | null {
  if (!skin || !(skin in SPECS)) return null
  const existing = sheetCache.get(skin)
  if (existing) {
    touchCache(skin)
    return existing
  }
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (sheetCache.get(skin) !== promise) {
        img.src = ''
        reject(new Error('evicted'))
        return
      }
      decodedCache.set(skin, img)
      evictOldSheets(skin)
      resolve(img)
    }
    img.onerror = (err) => {
      if (sheetCache.get(skin) === promise) sheetCache.delete(skin)
      reject(err)
    }
    img.src = SPECS[skin].url
  })
  sheetCache.set(skin, promise)
  evictOldSheets(skin)
  return promise
}

interface Mote {
  ang: number
  dist: number
  speed: number
  size: number
  color: string
  alpha: number
}

interface BurstParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  maxLife: number
  color: string
  isMist: boolean
}

interface Props {
  skin: SqueezeFxSkin
  progressRef: RefObject<number>
  beatPulseRef: RefObject<number>
  cardZoneRef: RefObject<HTMLDivElement | null>
  revealed: boolean
  isWin: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
}

export function GodotSqueezeCanvas({
  skin,
  progressRef,
  beatPulseRef,
  cardZoneRef,
  revealed,
  isWin,
  quality = 'high',
  reducedMotion = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const revealedRef = useRef(revealed)
  const isWinRef = useRef(isWin)

  useEffect(() => {
    revealedRef.current = revealed
  }, [revealed])

  useEffect(() => {
    isWinRef.current = isWin
  }, [isWin])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const spec = SPECS[skin] ?? SPECS.default
    activeSkins.set(skin, (activeSkins.get(skin) ?? 0) + 1)
    touchCache(skin)
    let img: HTMLImageElement | null = decodedCache.get(skin) ?? null
    let cancelled = false

    if (!img) {
      const p = preloadGodotSqueeze(skin)
      if (p) {
        p.then((loaded) => {
          if (!cancelled) img = loaded
        }).catch(() => {})
      }
    }

    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5)
    let w = window.innerWidth
    let h = window.innerHeight
    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.max(1, Math.floor(w * dpr))
      canvas.height = Math.max(1, Math.floor(h * dpr))
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
    }
    resize()
    window.addEventListener('resize', resize)

    // Pre-reveal converging mystic motes
    const moteCount = reducedMotion ? 10 : quality === 'high' ? 26 : 16
    const motes: Mote[] = Array.from({ length: moteCount }, (_, i) => ({
      ang: (i / moteCount) * Math.PI * 2 + Math.random() * 0.4,
      dist: 120 + Math.random() * 240,
      speed: 55 + Math.random() * 90,
      size: 2 + Math.random() * 3.5,
      color: spec.particleColors[i % spec.particleColors.length],
      alpha: 0.35 + Math.random() * 0.45,
    }))

    const burstParticles: BurstParticle[] = []
    let loopCursor = 0
    let revealElapsed = 0
    let revealTriggered = false
    let frozenLoopFrame = 0
    let prevNow = performance.now()
    let rafId = 0

    const spawnRevealParticles = (cx: number, cy: number, win: boolean) => {
      if (win) {
        const count = reducedMotion ? 22 : quality === 'high' ? 62 : 40
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28
          const spd = 150 + Math.random() * 360
          burstParticles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 3 + Math.random() * 6,
            life: 0,
            maxLife: 0.58 + Math.random() * 0.38,
            color: spec.particleColors[i % spec.particleColors.length],
            isMist: false,
          })
        }
      } else {
        // Non-winning draw: gentle low-opacity smoky mist orbs dissipating outward
        const count = reducedMotion ? 6 : 14
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3
          const spd = 38 + Math.random() * 68
          burstParticles.push({
            x: cx + Math.cos(ang) * 40,
            y: cy + Math.sin(ang) * 52,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 14,
            size: 26 + Math.random() * 26,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.22,
            color: spec.mistColor,
            isMist: true,
          })
        }
      }
    }

    const draw = (now: number) => {
      if (cancelled) return
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000))
      prevNow = now

      const progress = Math.max(0, Math.min(1, progressRef.current ?? 0))
      const beat = Math.max(0, Math.min(1, beatPulseRef.current ?? 0))
      const isRev = revealedRef.current
      const win = isWinRef.current

      // Measure live card center so portrait & landscape both align perfectly
      const rect = cardZoneRef.current?.getBoundingClientRect()
      const cx = rect ? rect.left + rect.width * 0.5 : w * 0.5
      const cy = rect ? rect.top + rect.height * 0.5 : h * 0.48
      const cardH = rect?.height ?? 224
      const auraBase = Math.min(Math.max(cardH * 2.55, 420), Math.min(w, h) * 0.96)

      if (isRev && !revealTriggered) {
        revealTriggered = true
        frozenLoopFrame = Math.floor(loopCursor) % LOOP_FRAMES
        revealElapsed = 0
        spawnRevealParticles(cx, cy, win)
      }
      if (isRev) {
        revealElapsed += dt
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // 1. Heartbeat-pulsing corner vignette (tightens & throbs crimson-obsidian on every lub-dub)
      const outerR = Math.hypot(w, h) * 0.62
      const vigInner = Math.min(w, h) * (0.20 - progress * 0.045 - (reducedMotion ? 0 : beat * 0.025))
      const vig = ctx.createRadialGradient(cx, cy, Math.max(30, vigInner), cx, cy, outerR)
      vig.addColorStop(0, 'rgba(0,0,0,0)')
      const pulseAlpha = isRev
        ? win
          ? Math.max(0, 0.35 * (1 - revealElapsed / 0.55))
          : Math.max(0, 0.25 * (1 - revealElapsed / 0.38))
        : 0.42 + progress * 0.28 + (reducedMotion ? 0 : beat * 0.22)
      const edgeMix = !isRev && beat > 0.2 && !reducedMotion ? spec.vignettePulse : spec.vignetteOuter
      vig.addColorStop(0.68, `rgba(${spec.vignetteOuter}, ${pulseAlpha * 0.55})`)
      vig.addColorStop(1, `rgba(${edgeMix}, ${Math.min(0.92, pulseAlpha)})`)
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)

      // 2. Pre-reveal converging mystic suspense motes
      if (!isRev) {
        const pullMul = 0.5 + progress * 1.85
        for (const m of motes) {
          m.dist -= m.speed * pullMul * dt
          m.ang += (0.5 + progress * 1.4) * dt
          if (m.dist < 76) {
            m.dist = 200 + Math.random() * 180
            m.ang = Math.random() * Math.PI * 2
          }
          const px = cx + Math.cos(m.ang) * m.dist
          const py = cy + Math.sin(m.ang) * m.dist * 0.88
          const fadeIn = Math.min(1, (360 - m.dist) / 90)
          const fadeOut = Math.min(1, (m.dist - 72) / 38)
          ctx.save()
          ctx.globalAlpha = m.alpha * fadeIn * fadeOut * (0.65 + beat * 0.35)
          ctx.fillStyle = m.color
          ctx.beginPath()
          ctx.arc(px, py, m.size * (0.9 + progress * 0.35), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }

      // 3. Godot 4.8 3D Aura Sprite Sheet
      if (img) {
        if (!isRev) {
          const fpsScale = (reducedMotion ? 0.5 : 0.78 + progress * 1.85)
          loopCursor = (loopCursor + dt * LOOP_FPS_BASE * fpsScale) % LOOP_FRAMES
          const frameIdx = Math.floor(loopCursor)
          const col = frameIdx % COLS
          const row = Math.floor(frameIdx / COLS)
          const beatScale = 1 - progress * 0.045 + (reducedMotion ? 0 : beat * 0.075)
          const sz = auraBase * beatScale
          ctx.drawImage(
            img,
            col * FRAME_W,
            row * FRAME_H,
            FRAME_W,
            FRAME_H,
            cx - sz * 0.5,
            cy - sz * 0.5,
            sz,
            sz,
          )
        } else if (win) {
          const burstIdx = BURST_START + Math.floor(revealElapsed * BURST_FPS)
          if (burstIdx < TOTAL_FRAMES) {
            const col = burstIdx % COLS
            const row = Math.floor(burstIdx / COLS)
            const sz = auraBase * 1.08
            ctx.drawImage(
              img,
              col * FRAME_W,
              row * FRAME_H,
              FRAME_W,
              FRAME_H,
              cx - sz * 0.5,
              cy - sz * 0.5,
              sz,
              sz,
            )
          }
        } else {
          // Non-winning reveal: smoothly fade & gently expand the loop aura without burst flash
          const p = Math.min(1, revealElapsed / 0.36)
          if (p < 1) {
            const col = frozenLoopFrame % COLS
            const row = Math.floor(frozenLoopFrame / COLS)
            const sz = auraBase * (1 + p * 0.12)
            ctx.save()
            ctx.globalAlpha = Math.max(0, 1 - p) * 0.75
            ctx.drawImage(
              img,
              col * FRAME_W,
              row * FRAME_H,
              FRAME_W,
              FRAME_H,
              cx - sz * 0.5,
              cy - sz * 0.5,
              sz,
              sz,
            )
            ctx.restore()
          }
        }
      }

      // 4. Win-only expanding double shockwave ring
      if (isRev && win && revealElapsed < 0.62) {
        const p = revealElapsed / 0.62
        const ep = 1 - Math.pow(1 - p, 3)
        const maxR = Math.min(w, h) * 0.52
        ctx.save()
        ctx.lineWidth = Math.max(1.5, (1 - p) * 7.5)
        ctx.strokeStyle = `rgba(${spec.ringOuter}, ${(1 - p) * 0.88})`
        ctx.beginPath()
        ctx.arc(cx, cy, 70 + ep * maxR, 0, Math.PI * 2)
        ctx.stroke()

        if (p > 0.12) {
          const p2 = (p - 0.12) / 0.88
          const ep2 = 1 - Math.pow(1 - p2, 3)
          ctx.lineWidth = Math.max(1, (1 - p2) * 4.5)
          ctx.strokeStyle = `rgba(${spec.ringInner}, ${(1 - p2) * 0.74})`
          ctx.beginPath()
          ctx.arc(cx, cy, 55 + ep2 * maxR * 0.85, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.restore()
      }

      // 5. Burst particles (win) or soft dissipating mist orbs (miss)
      for (const p of burstParticles) {
        p.life += dt
        if (p.life >= p.maxLife) continue
        const drag = Math.pow(p.isMist ? 0.5 : 0.25, dt)
        p.vx *= drag
        p.vy *= drag
        p.x += p.vx * dt
        p.y += p.vy * dt
        const a = Math.max(0, 1 - p.life / p.maxLife)

        ctx.save()
        if (p.isMist) {
          const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.size)
          grad.addColorStop(0, `rgba(${p.color}, ${a * 0.28})`)
          grad.addColorStop(1, `rgba(${p.color}, 0)`)
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.globalAlpha = a
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      // 6. Brief crisp win-only reveal flash (disabled under reducedMotion)
      if (!reducedMotion && isRev && win && revealElapsed < 0.16) {
        const fp = 1 - revealElapsed / 0.16
        ctx.save()
        ctx.globalAlpha = fp * fp * 0.85
        ctx.fillStyle = spec.flashColor
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      rafId = window.requestAnimationFrame(draw)
    }

    rafId = window.requestAnimationFrame(draw)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      const nextActive = (activeSkins.get(skin) ?? 1) - 1
      if (nextActive <= 0) activeSkins.delete(skin)
      else activeSkins.set(skin, nextActive)
      if (sheetCache.size > MAX_CACHED_SHEETS) evictOldSheets(skin)
    }
  }, [skin, quality, reducedMotion, progressRef, beatPulseRef, cardZoneRef])

  return (
    <canvas
      ref={canvasRef}
      className="godot-squeeze-canvas"
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}
