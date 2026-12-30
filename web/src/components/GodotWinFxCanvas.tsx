import { useEffect, useRef } from 'react'
import bubblePopUrl from '../assets/vfx/win_bubble_pop_sheet.webp'
import casinoJackpotUrl from '../assets/vfx/win_casino_jackpot_sheet.webp'
import cosmicBurstUrl from '../assets/vfx/win_cosmic_burst_sheet.webp'
import crystalXmasUrl from '../assets/vfx/win_crystal_xmas_sheet.webp'
import cyberOverloadUrl from '../assets/vfx/win_cyber_overload_sheet.webp'
import defaultWinUrl from '../assets/vfx/win_default_sheet.webp'
import dragonAscendUrl from '../assets/vfx/win_dragon_ascend_sheet.webp'
import goldenRainUrl from '../assets/vfx/win_golden_rain_sheet.webp'
import inkTaijiUrl from '../assets/vfx/win_ink_taiji_sheet.webp'
import luckyCatUrl from '../assets/vfx/win_lucky_cat_sheet.webp'
import neonHkUrl from '../assets/vfx/win_neon_hk_sheet.webp'
import nukeTableUrl from '../assets/vfx/win_nuke_table_sheet.webp'
import sakuraMagicUrl from '../assets/vfx/win_sakura_magic_sheet.webp'
import type { WinFxSkin } from '../shop'
import { playCrystalWinAudio } from '../skins/crystalXmasSfx'
import type { CrystalWinTier, VfxQuality } from '../skins/registry'
import { playSkinWinSound } from './WinFxCanvas'

export type GodotWinFxId =
  | 'lucky_cat'
  | 'crystal_xmas'
  | 'ink_taiji'
  | 'casino_jackpot'
  | 'neon_hk'
  | 'cyber_overload'
  | 'cosmic_burst'
  | 'sakura_magic'
  | 'nuke_table'
  | 'dragon_ascend'
  | 'golden_rain'
  | 'bubble_pop'
  | 'default'

export const ALL_GODOT_WINS: readonly GodotWinFxId[] = [
  'lucky_cat',
  'crystal_xmas',
  'ink_taiji',
  'casino_jackpot',
  'neon_hk',
  'cyber_overload',
  'cosmic_burst',
  'sakura_magic',
  'nuke_table',
  'dragon_ascend',
  'golden_rain',
  'bubble_pop',
  'default',
]

interface WinFxThemeSpec {
  url: string
  bgTint: string
  rayColor: string
  flashColor: string
  ringOuter: string
  ringInner: string
  particleColors: string[]
  bokehColor: string
  particleKind: 'coin' | 'snow' | 'ink' | 'spark' | 'prism' | 'voxel' | 'petal' | 'bubble'
  heroScale: number
  heroOffsetY: number
}

const SPECS: Record<GodotWinFxId, WinFxThemeSpec> = {
  lucky_cat: {
    url: luckyCatUrl,
    bgTint: 'rgba(38, 12, 6, 0.72)',
    rayColor: 'rgba(253, 224, 71, 0.16)',
    flashColor: 'rgba(255, 245, 190, 0.52)',
    ringOuter: '250, 204, 21',
    ringInner: '239, 68, 68',
    particleColors: ['#fef08a', '#facc15', '#fb923c', '#ef4444'],
    bokehColor: '253, 224, 71',
    particleKind: 'coin',
    heroScale: 1.06,
    heroOffsetY: -0.02,
  },
  crystal_xmas: {
    url: crystalXmasUrl,
    bgTint: 'rgba(8, 18, 38, 0.74)',
    rayColor: 'rgba(174, 224, 255, 0.15)',
    flashColor: 'rgba(238, 247, 255, 0.50)',
    ringOuter: '174, 224, 255',
    ringInner: '230, 198, 124',
    particleColors: ['#eef7ff', '#aee0ff', '#e6c67c', '#ffffff'],
    bokehColor: '174, 224, 255',
    particleKind: 'snow',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
  ink_taiji: {
    url: inkTaijiUrl,
    bgTint: 'rgba(16, 18, 24, 0.74)',
    rayColor: 'rgba(248, 250, 252, 0.12)',
    flashColor: 'rgba(254, 243, 199, 0.45)',
    ringOuter: '230, 198, 124',
    ringInner: '248, 250, 252',
    particleColors: ['#f8fafc', '#e6c67c', '#dc2626', '#94a3b8'],
    bokehColor: '230, 198, 124',
    particleKind: 'ink',
    heroScale: 1.06,
    heroOffsetY: -0.01,
  },
  casino_jackpot: {
    url: casinoJackpotUrl,
    bgTint: 'rgba(34, 8, 14, 0.74)',
    rayColor: 'rgba(250, 204, 21, 0.17)',
    flashColor: 'rgba(255, 243, 176, 0.52)',
    ringOuter: '250, 204, 21',
    ringInner: '239, 68, 68',
    particleColors: ['#fef08a', '#facc15', '#ef4444', '#14b8a6'],
    bokehColor: '250, 204, 21',
    particleKind: 'coin',
    heroScale: 1.06,
    heroOffsetY: -0.02,
  },
  neon_hk: {
    url: neonHkUrl,
    bgTint: 'rgba(14, 10, 28, 0.76)',
    rayColor: 'rgba(34, 211, 238, 0.15)',
    flashColor: 'rgba(244, 114, 182, 0.45)',
    ringOuter: '34, 211, 238',
    ringInner: '244, 114, 182',
    particleColors: ['#67e8f9', '#f472b6', '#6ee7b7', '#fde047'],
    bokehColor: '244, 114, 182',
    particleKind: 'spark',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
  cyber_overload: {
    url: cyberOverloadUrl,
    bgTint: 'rgba(8, 12, 28, 0.78)',
    rayColor: 'rgba(56, 189, 248, 0.16)',
    flashColor: 'rgba(224, 242, 254, 0.52)',
    ringOuter: '56, 189, 248',
    ringInner: '244, 114, 182',
    particleColors: ['#67e8f9', '#38bdf8', '#f472b6', '#c4b5fd'],
    bokehColor: '56, 189, 248',
    particleKind: 'voxel',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
  cosmic_burst: {
    url: cosmicBurstUrl,
    bgTint: 'rgba(10, 8, 28, 0.80)',
    rayColor: 'rgba(196, 181, 253, 0.16)',
    flashColor: 'rgba(254, 240, 138, 0.48)',
    ringOuter: '253, 224, 71',
    ringInner: '232, 121, 249',
    particleColors: ['#fef08a', '#e879f9', '#67e8f9', '#a78bfa'],
    bokehColor: '232, 121, 249',
    particleKind: 'prism',
    heroScale: 1.10,
    heroOffsetY: -0.02,
  },
  sakura_magic: {
    url: sakuraMagicUrl,
    bgTint: 'rgba(42, 12, 28, 0.72)',
    rayColor: 'rgba(251, 207, 232, 0.16)',
    flashColor: 'rgba(255, 241, 242, 0.48)',
    ringOuter: '244, 114, 182',
    ringInner: '253, 224, 71',
    particleColors: ['#fbcfe8', '#f472b6', '#fff1f2', '#fde047'],
    bokehColor: '249, 168, 212',
    particleKind: 'petal',
    heroScale: 1.08,
    heroOffsetY: -0.01,
  },
  nuke_table: {
    url: nukeTableUrl,
    bgTint: 'rgba(42, 14, 4, 0.78)',
    rayColor: 'rgba(251, 146, 60, 0.18)',
    flashColor: 'rgba(255, 251, 235, 0.62)',
    ringOuter: '250, 204, 21',
    ringInner: '239, 68, 68',
    particleColors: ['#fef08a', '#fb923c', '#ef4444', '#10b981'],
    bokehColor: '251, 146, 60',
    particleKind: 'spark',
    heroScale: 1.08,
    heroOffsetY: -0.01,
  },
  dragon_ascend: {
    url: dragonAscendUrl,
    bgTint: 'rgba(6, 30, 22, 0.76)',
    rayColor: 'rgba(110, 231, 183, 0.15)',
    flashColor: 'rgba(236, 253, 245, 0.48)',
    ringOuter: '52, 211, 153',
    ringInner: '250, 204, 21',
    particleColors: ['#6ee7b7', '#10b981', '#fde047', '#facc15'],
    bokehColor: '52, 211, 153',
    particleKind: 'prism',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
  golden_rain: {
    url: goldenRainUrl,
    bgTint: 'rgba(38, 22, 4, 0.74)',
    rayColor: 'rgba(253, 224, 71, 0.18)',
    flashColor: 'rgba(255, 251, 235, 0.56)',
    ringOuter: '250, 204, 21',
    ringInner: '245, 158, 11',
    particleColors: ['#fef08a', '#facc15', '#f59e0b', '#dc2626'],
    bokehColor: '253, 224, 71',
    particleKind: 'coin',
    heroScale: 1.08,
    heroOffsetY: -0.01,
  },
  bubble_pop: {
    url: bubblePopUrl,
    bgTint: 'rgba(14, 20, 42, 0.70)',
    rayColor: 'rgba(125, 211, 252, 0.15)',
    flashColor: 'rgba(240, 249, 255, 0.48)',
    ringOuter: '103, 232, 249',
    ringInner: '244, 114, 182',
    particleColors: ['#7dd3fc', '#f9a8d4', '#c4b5fd', '#fef08a', '#6ee7b7'],
    bokehColor: '186, 230, 253',
    particleKind: 'bubble',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
  default: {
    url: defaultWinUrl,
    bgTint: 'rgba(22, 10, 38, 0.76)',
    rayColor: 'rgba(192, 132, 252, 0.16)',
    flashColor: 'rgba(245, 243, 255, 0.54)',
    ringOuter: '192, 132, 252',
    ringInner: '250, 204, 21',
    particleColors: ['#c084fc', '#fde047', '#f5f3ff', '#a855f7'],
    bokehColor: '192, 132, 252',
    particleKind: 'prism',
    heroScale: 1.08,
    heroOffsetY: -0.02,
  },
}

const COLS = 8
const TOTAL_FRAMES = 48
const FRAME_W = 448
const FRAME_H = 336
const FPS = 20
const CLIMAX_MS = 350
const TOTAL_MS = 2500

const MAX_CACHED_SHEETS = 4
const sheetCache = new Map<GodotWinFxId, Promise<HTMLImageElement>>()
const decodedCache = new Map<GodotWinFxId, HTMLImageElement>()
const activeSkins = new Map<GodotWinFxId, number>()

function touchCache(skin: GodotWinFxId) {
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

function evictOldSheets(keepSkin: GodotWinFxId) {
  while (sheetCache.size > MAX_CACHED_SHEETS) {
    let victim: GodotWinFxId | null = null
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

export function isGodotWinFx(skin: WinFxSkin | undefined): skin is GodotWinFxId {
  return Boolean(skin && skin in SPECS)
}

export function preloadGodotWinFx(skin: WinFxSkin | undefined): Promise<HTMLImageElement> | null {
  if (!isGodotWinFx(skin)) return null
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

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  color: string
  life: number
  maxLife: number
  phase: number
}

interface BokehOrb {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  alpha: number
}

interface Props {
  skin: GodotWinFxId
  tier?: CrystalWinTier
  muted: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
}

export function GodotWinFxCanvas({
  skin,
  tier = 2,
  muted,
  quality = 'high',
  reducedMotion = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (skin === 'crystal_xmas') {
      playCrystalWinAudio(tier, muted)
    } else {
      playSkinWinSound(skin, muted)
    }
  }, [skin, tier, muted])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const spec = SPECS[skin]
    activeSkins.set(skin, (activeSkins.get(skin) ?? 0) + 1)
    touchCache(skin)
    let img: HTMLImageElement | null = decodedCache.get(skin) ?? null
    let cancelled = false

    if (!img) {
      const p = preloadGodotWinFx(skin)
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

    // Tier-scaled particle counts (1 = Small, 2 = Big, 3 = Limit)
    const tierMul = tier === 3 ? 1.55 : tier === 2 ? 1.0 : 0.62
    const qualMul = quality === 'high' ? 1.0 : 0.65
    const baseParticles = Math.round((reducedMotion ? 16 : 42) * tierMul * qualMul)
    const bokehCount = reducedMotion ? 0 : Math.min(5, tier + (quality === 'high' ? 1 : 0))

    const particles: Particle[] = []
    const bokeh: BokehOrb[] = []
    let burstSpawned = false

    const spawnParticles = () => {
      const cx = w * 0.5
      const cy = h * 0.46
      for (let i = 0; i < baseParticles; i++) {
        const ang = (Math.PI * 2 * i) / baseParticles + (Math.random() - 0.5) * 0.35
        const speed = (140 + Math.random() * 340) * (tier === 3 ? 1.2 : 1.0)
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.78 - 60,
          size: 3.5 + Math.random() * (tier === 3 ? 8 : 6),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 7.5,
          color: spec.particleColors[i % spec.particleColors.length],
          life: 0,
          maxLife: 1.15 + Math.random() * 0.95,
          phase: Math.random() * Math.PI * 2,
        })
      }
      for (let i = 0; i < bokehCount; i++) {
        const edgeX = i % 2 === 0 ? w * (0.08 + Math.random() * 0.16) : w * (0.76 + Math.random() * 0.16)
        const edgeY = h * (0.14 + Math.random() * 0.72)
        bokeh.push({
          x: edgeX,
          y: edgeY,
          r: 42 + Math.random() * 48,
          vx: (Math.random() - 0.5) * 26,
          vy: -14 - Math.random() * 20,
          alpha: 0.14 + Math.random() * 0.12,
        })
      }
    }

    let rafId = 0
    const startMs = performance.now()
    let prevMs = startMs

    const drawFrame = (nowMs: number) => {
      if (cancelled) return
      const elapsedMs = nowMs - startMs
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000))
      prevMs = nowMs

      if (elapsedMs >= TOTAL_MS) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        return
      }

      if (!burstSpawned && elapsedMs >= CLIMAX_MS) {
        burstSpawned = true
        spawnParticles()
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const fadeIn = Math.min(1, elapsedMs / 210)
      const fadeOut = elapsedMs > TOTAL_MS - 420 ? Math.max(0, (TOTAL_MS - elapsedMs) / 420) : 1
      const envAlpha = fadeIn * fadeOut

      // 1. Full-screen spotlight vignette
      const cx = w * 0.5
      const cy = h * 0.46
      const outerR = Math.hypot(w, h) * 0.62
      const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.12, cx, cy, outerR)
      vig.addColorStop(0, 'rgba(0,0,0,0.08)')
      vig.addColorStop(1, spec.bgTint)
      ctx.save()
      ctx.globalAlpha = envAlpha * (tier === 3 ? 0.96 : tier === 2 ? 0.86 : 0.72)
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)
      ctx.restore()

      // 2. Rotating theme rays behind hero
      if (!reducedMotion && elapsedMs >= 140) {
        const rayCount = tier === 3 ? 16 : tier === 2 ? 12 : 8
        const rayRot = elapsedMs * 0.00045
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(rayRot)
        ctx.globalAlpha = envAlpha * (elapsedMs >= CLIMAX_MS ? 0.95 : 0.55)
        ctx.fillStyle = spec.rayColor
        for (let i = 0; i < rayCount; i++) {
          ctx.beginPath()
          const a0 = (i / rayCount) * Math.PI * 2
          const half = Math.PI / (rayCount * 2.6)
          ctx.moveTo(0, 0)
          ctx.lineTo(Math.cos(a0 - half) * outerR, Math.sin(a0 - half) * outerR)
          ctx.lineTo(Math.cos(a0 + half) * outerR, Math.sin(a0 + half) * outerR)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }

      // 3. Expanding climax shockwave rings
      if (elapsedMs >= CLIMAX_MS && elapsedMs < CLIMAX_MS + 920) {
        const p = (elapsedMs - CLIMAX_MS) / 920
        const ep = 1 - Math.pow(1 - p, 3)
        const maxR = Math.min(w, h) * (tier === 3 ? 0.64 : tier === 2 ? 0.54 : 0.44)
        ctx.save()
        ctx.lineWidth = Math.max(1.5, (1 - p) * (tier === 3 ? 10 : 7))
        ctx.strokeStyle = `rgba(${spec.ringOuter}, ${(1 - p) * 0.86})`
        ctx.beginPath()
        ctx.arc(cx, cy, maxR * (0.2 + ep * 0.8), 0, Math.PI * 2)
        ctx.stroke()

        if (p > 0.12) {
          const p2 = (p - 0.12) / 0.88
          const ep2 = 1 - Math.pow(1 - p2, 3)
          ctx.lineWidth = Math.max(1, (1 - p2) * 5)
          ctx.strokeStyle = `rgba(${spec.ringInner}, ${(1 - p2) * 0.72})`
          ctx.beginPath()
          ctx.arc(cx, cy, maxR * (0.14 + ep2 * 0.74), 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.restore()
      }

      // 4. Godot 4.8 3D Hero Sprite Sheet (48 frames @ 20fps)
      if (img) {
        const frameIdx = Math.min(TOTAL_FRAMES - 1, Math.floor((elapsedMs / 1000) * FPS))
        const col = frameIdx % COLS
        const row = Math.floor(frameIdx / COLS)
        const sx = col * FRAME_W
        const sy = row * FRAME_H
        const targetW = Math.min(w * 0.92, h * 1.18, 720) * spec.heroScale * (tier === 3 ? 1.06 : 1.0)
        const targetH = targetW * (FRAME_H / FRAME_W)
        const dx = cx - targetW * 0.5
        const dy = h * (0.48 + spec.heroOffsetY) - targetH * 0.5
        ctx.drawImage(img, sx, sy, FRAME_W, FRAME_H, dx, dy, targetW, targetH)
      }

      // 5. Tier-scaled full-screen particles
      for (const p of particles) {
        p.life += dt
        if (p.life >= p.maxLife) continue
        const drag = Math.pow(0.28, dt)
        p.vx *= drag
        p.vy = p.vy * drag + 95 * dt
        p.x += p.vx * dt + Math.sin(p.life * 4 + p.phase) * 14 * dt
        p.y += p.vy * dt
        p.rot += p.vrot * dt
        const a = Math.max(0, 1 - p.life / p.maxLife) * envAlpha

        ctx.save()
        ctx.globalAlpha = a
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color

        if (spec.particleKind === 'coin') {
          ctx.beginPath()
          ctx.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, Math.PI * 2)
          ctx.fill()
        } else if (spec.particleKind === 'snow') {
          ctx.fillRect(-p.size * 0.9, -1.2, p.size * 1.8, 2.4)
          ctx.fillRect(-1.2, -p.size * 0.9, 2.4, p.size * 1.8)
        } else if (spec.particleKind === 'prism') {
          ctx.beginPath()
          ctx.moveTo(0, -p.size)
          ctx.lineTo(p.size * 0.62, 0)
          ctx.lineTo(0, p.size)
          ctx.lineTo(-p.size * 0.62, 0)
          ctx.closePath()
          ctx.fill()
        } else if (spec.particleKind === 'ink') {
          ctx.beginPath()
          ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.52, 0, 0, Math.PI * 2)
          ctx.fill()
        } else if (spec.particleKind === 'petal') {
          ctx.beginPath()
          ctx.moveTo(0, -p.size * 1.15)
          ctx.quadraticCurveTo(p.size * 0.85, -p.size * 0.25, 0, p.size * 0.95)
          ctx.quadraticCurveTo(-p.size * 0.85, -p.size * 0.25, 0, -p.size * 1.15)
          ctx.closePath()
          ctx.fill()
        } else if (spec.particleKind === 'bubble') {
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 0.95, 0, Math.PI * 2)
          ctx.globalAlpha = a * 0.36
          ctx.fill()
          ctx.globalAlpha = a * 0.88
          ctx.lineWidth = 1.4
          ctx.strokeStyle = p.color
          ctx.stroke()
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(-p.size * 0.32, -p.size * 0.32, p.size * 0.22, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size)
        }
        ctx.restore()
      }

      // 6. Soft foreground bokeh orbs for depth
      for (const b of bokeh) {
        b.x += b.vx * dt
        b.y += b.vy * dt
        ctx.save()
        const grad = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r)
        grad.addColorStop(0, `rgba(${spec.bokehColor}, ${b.alpha * envAlpha})`)
        grad.addColorStop(1, `rgba(${spec.bokehColor}, 0)`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      // 7. Crisp climax exposure flash (disabled under reducedMotion)
      if (!reducedMotion && elapsedMs >= CLIMAX_MS && elapsedMs < CLIMAX_MS + 180) {
        const fp = 1 - (elapsedMs - CLIMAX_MS) / 180
        ctx.save()
        ctx.globalAlpha = fp * fp * (tier === 3 ? 0.95 : tier === 2 ? 0.72 : 0.42)
        ctx.fillStyle = spec.flashColor
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      rafId = window.requestAnimationFrame(drawFrame)
    }

    rafId = window.requestAnimationFrame(drawFrame)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      const nextActive = (activeSkins.get(skin) ?? 1) - 1
      if (nextActive <= 0) activeSkins.delete(skin)
      else activeSkins.set(skin, nextActive)
      if (sheetCache.size > MAX_CACHED_SHEETS) evictOldSheets(skin)
    }
  }, [skin, tier, quality, reducedMotion])

  return (
    <canvas
      ref={canvasRef}
      className="godot-win-canvas"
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
