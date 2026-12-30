import { useEffect, useRef } from 'react'
import bubbleHeartUrl from '../assets/vfx/slam_bubble_heart_sheet.webp'
import buddhaPalmUrl from '../assets/vfx/slam_buddha_palm_sheet.webp'
import chaChaanTengUrl from '../assets/vfx/slam_cha_chaan_teng_sheet.webp'
import crystalXmasUrl from '../assets/vfx/slam_crystal_xmas_sheet.webp'
import defaultSlamUrl from '../assets/vfx/slam_default_sheet.webp'
import duckUrl from '../assets/vfx/slam_duck_sheet.webp'
import empPulseUrl from '../assets/vfx/slam_emp_pulse_sheet.webp'
import fireSlamUrl from '../assets/vfx/slam_fire_sheet.webp'
import goldBarsUrl from '../assets/vfx/slam_gold_bars_sheet.webp'
import parlorBellUrl from '../assets/vfx/slam_parlor_bell_sheet.webp'
import type { SlamFxSkin } from '../shop'
import { playCrystalSlamContact, playCrystalTileClatter } from '../skins/crystalXmasSfx'
import type { VfxQuality } from '../skins/registry'
import { triggerDistanceAttenuatedTileRipple } from '../skins/tileSlamRipple'

export type GodotSlamId =
  | 'default'
  | 'bubble_heart'
  | 'fire'
  | 'parlor_bell'
  | 'emp_pulse'
  | 'buddha_palm'
  | 'gold_bars'
  | 'cha_chaan_teng'
  | 'duck'
  | 'crystal_xmas'

export const ALL_GODOT_SLAMS: readonly GodotSlamId[] = [
  'default',
  'bubble_heart',
  'fire',
  'parlor_bell',
  'emp_pulse',
  'buddha_palm',
  'gold_bars',
  'cha_chaan_teng',
  'duck',
  'crystal_xmas',
]

interface GodotSlamSpec {
  url: string
  impactMs: number
  shakeMs: number
  shakeAmpY: number
  shakeAmpX: number
  shakeRotDeg: number
  rippleScale: number
  calloutText: string
  calloutInner: string
  calloutMid: string
  calloutOuter: string
  calloutStroke: string
  ringOuter: string
  ringInner: string
  particleColors: string[]
  particleKind: 'ember' | 'drop' | 'bubble' | 'spark'
  totalMs: number
}

const SPECS: Record<GodotSlamId, GodotSlamSpec> = {
  default: {
    url: defaultSlamUrl,
    impactMs: 167,
    shakeMs: 480,
    shakeAmpY: 14,
    shakeAmpX: 5.0,
    shakeRotDeg: 2.0,
    rippleScale: 1.15,
    calloutText: '拍！',
    calloutInner: '#fffbeb',
    calloutMid: '#facc15',
    calloutOuter: '#15803d',
    calloutStroke: '#14532d',
    ringOuter: '253, 224, 71',
    ringInner: '110, 231, 183',
    particleColors: ['#fef08a', '#6ee7b7', '#ffffff'],
    particleKind: 'spark',
    totalMs: 1460,
  },
  bubble_heart: {
    url: bubbleHeartUrl,
    impactMs: 167,
    shakeMs: 440,
    shakeAmpY: 12,
    shakeAmpX: 4.5,
    shakeRotDeg: 1.8,
    rippleScale: 1.0,
    calloutText: '啵！',
    calloutInner: '#fff1f2',
    calloutMid: '#f472b6',
    calloutOuter: '#9333ea',
    calloutStroke: '#831843',
    ringOuter: '244, 114, 182',
    ringInner: '186, 230, 253',
    particleColors: ['#fbcfe8', '#bae6fd', '#ddd6fe', '#fef08a'],
    particleKind: 'bubble',
    totalMs: 1460,
  },
  fire: {
    url: fireSlamUrl,
    impactMs: 167,
    shakeMs: 540,
    shakeAmpY: 16,
    shakeAmpX: 6.0,
    shakeRotDeg: 2.4,
    rippleScale: 1.28,
    calloutText: '焚！',
    calloutInner: '#fef9c3',
    calloutMid: '#f97316',
    calloutOuter: '#b91c1c',
    calloutStroke: '#7f1d1d',
    ringOuter: '253, 186, 116',
    ringInner: '239, 68, 68',
    particleColors: ['#fef08a', '#fb923c', '#ef4444'],
    particleKind: 'ember',
    totalMs: 1460,
  },
  parlor_bell: {
    url: parlorBellUrl,
    impactMs: 167,
    shakeMs: 490,
    shakeAmpY: 14.5,
    shakeAmpX: 5.2,
    shakeRotDeg: 2.0,
    rippleScale: 1.18,
    calloutText: '噹！',
    calloutInner: '#fefce8',
    calloutMid: '#facc15',
    calloutOuter: '#0891b2',
    calloutStroke: '#713f12',
    ringOuter: '253, 224, 71',
    ringInner: '103, 232, 249',
    particleColors: ['#fef08a', '#67e8f9', '#f9a8d4'],
    particleKind: 'spark',
    totalMs: 1460,
  },
  emp_pulse: {
    url: empPulseUrl,
    impactMs: 167,
    shakeMs: 520,
    shakeAmpY: 15,
    shakeAmpX: 6.2,
    shakeRotDeg: 2.2,
    rippleScale: 1.22,
    calloutText: '滋！',
    calloutInner: '#ecfeff',
    calloutMid: '#22d3ee',
    calloutOuter: '#7e22ce',
    calloutStroke: '#164e63',
    ringOuter: '103, 232, 249',
    ringInner: '192, 132, 252',
    particleColors: ['#a5f3fc', '#d8b4fe', '#ffffff'],
    particleKind: 'spark',
    totalMs: 1460,
  },
  buddha_palm: {
    url: buddhaPalmUrl,
    impactMs: 200,
    shakeMs: 620,
    shakeAmpY: 18,
    shakeAmpX: 6.5,
    shakeRotDeg: 2.6,
    rippleScale: 1.35,
    calloutText: '轟！',
    calloutInner: '#fffbe6',
    calloutMid: '#fbbf24',
    calloutOuter: '#b45309',
    calloutStroke: '#78350f',
    ringOuter: '255, 224, 102',
    ringInner: '239, 68, 68',
    particleColors: ['#fef08a', '#f59e0b', '#fbbf24'],
    particleKind: 'ember',
    totalMs: 1540,
  },
  cha_chaan_teng: {
    url: chaChaanTengUrl,
    impactMs: 167,
    shakeMs: 460,
    shakeAmpY: 13,
    shakeAmpX: 4.8,
    shakeRotDeg: 1.9,
    rippleScale: 1.1,
    calloutText: '凍！',
    calloutInner: '#f0f9ff',
    calloutMid: '#38bdf8',
    calloutOuter: '#0369a1',
    calloutStroke: '#0c4a6e',
    ringOuter: '186, 230, 253',
    ringInner: '253, 224, 71',
    particleColors: ['#e0f2fe', '#fef08a', '#f59e0b'],
    particleKind: 'drop',
    totalMs: 1460,
  },
  duck: {
    url: duckUrl,
    impactMs: 167,
    shakeMs: 450,
    shakeAmpY: 12.5,
    shakeAmpX: 5.0,
    shakeRotDeg: 2.1,
    rippleScale: 1.05,
    calloutText: '嘎！',
    calloutInner: '#fef9c3',
    calloutMid: '#facc15',
    calloutOuter: '#ea580c',
    calloutStroke: '#7c2d12',
    ringOuter: '254, 240, 138',
    ringInner: '125, 211, 252',
    particleColors: ['#bae6fd', '#fbcfe8', '#fef08a', '#ddd6fe'],
    particleKind: 'bubble',
    totalMs: 1460,
  },
  gold_bars: {
    url: goldBarsUrl,
    impactMs: 167,
    shakeMs: 520,
    shakeAmpY: 15.5,
    shakeAmpX: 5.5,
    shakeRotDeg: 2.2,
    rippleScale: 1.25,
    calloutText: '發！',
    calloutInner: '#fffbeb',
    calloutMid: '#facc15',
    calloutOuter: '#dc2626',
    calloutStroke: '#7f1d1d',
    ringOuter: '253, 224, 71',
    ringInner: '244, 63, 94',
    particleColors: ['#fff7cc', '#facc15', '#f59e0b'],
    particleKind: 'spark',
    totalMs: 1460,
  },
  crystal_xmas: {
    url: crystalXmasUrl,
    impactMs: 167,
    shakeMs: 480,
    shakeAmpY: 13.5,
    shakeAmpX: 4.6,
    shakeRotDeg: 1.8,
    rippleScale: 1.18,
    calloutText: '凜！',
    calloutInner: '#eef7ff',
    calloutMid: '#aee0ff',
    calloutOuter: '#1d4ed8',
    calloutStroke: '#0b162c',
    ringOuter: '174, 224, 255',
    ringInner: '230, 198, 124',
    particleColors: ['#eef7ff', '#aee0ff', '#fff1c4'],
    particleKind: 'spark',
    totalMs: 1460,
  },
}

const COLS = 7
const ROWS = 6
const TOTAL_FRAMES = 42
const FRAME_W = 448
const FRAME_H = 336
const FPS = 30

// Spam guardrail: soften shake/burst intensity during rapid repeated slams
let lastGodotSlamMs = 0

// Per-skin lazy LRU image cache so zero bytes are fetched until needed and memory stays bounded on iOS
const MAX_CACHED_SHEETS = 4
const sheetCache = new Map<GodotSlamId, HTMLImageElement>()
const activeSkins = new Map<GodotSlamId, number>()

export function isGodotSlam(skin: SlamFxSkin | undefined): skin is GodotSlamId {
  return Boolean(skin && skin in SPECS)
}

function touchCache(id: GodotSlamId) {
  const existing = sheetCache.get(id)
  if (existing) {
    sheetCache.delete(id)
    sheetCache.set(id, existing)
  }
}

function evictOldSheets(keepId: GodotSlamId) {
  while (sheetCache.size > MAX_CACHED_SHEETS) {
    let victim: GodotSlamId | null = null
    for (const key of sheetCache.keys()) {
      if (key === keepId || (activeSkins.get(key) ?? 0) > 0) continue
      victim = key
      break
    }
    if (!victim) break
    const oldImg = sheetCache.get(victim)
    sheetCache.delete(victim)
    if (oldImg) oldImg.src = ''
  }
}

function ensureLoaded(id: GodotSlamId): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null
  let img = sheetCache.get(id)
  if (img) {
    touchCache(id)
    return img
  }
  img = new Image()
  img.decoding = 'async'
  img.src = SPECS[id].url
  sheetCache.set(id, img)
  evictOldSheets(id)
  return img
}

export function preloadGodotSlam(skin: SlamFxSkin | undefined): void {
  if (!isGodotSlam(skin)) return
  const img = ensureLoaded(skin)
  if (img && typeof img.decode === 'function') {
    img.decode().catch(() => {})
  }
}

interface BurstParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  rot: number
  vrot: number
  color: string
  life: number
  maxLife: number
}

interface Props {
  skin: GodotSlamId
  muted?: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
  /** Disable mutating the background .table transform (e.g. inside ShopModal preview overlay). */
  disableTableShake?: boolean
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

function drawCallout(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  spec: GodotSlamSpec,
  intensityScale: number,
) {
  const scaleIn = progress < 0.28 ? easeOutBack(progress / 0.28) : 1 + (progress - 0.28) * 0.14
  const fadeOut = progress < 0.62 ? 1 : 1 - easeOutCubic((progress - 0.62) / 0.38)
  const s = scaleIn * (0.9 + 0.14 * intensityScale)
  if (fadeOut <= 0.01 || s <= 0.01) return

  ctx.save()
  ctx.translate(x, y - progress * 24)
  ctx.rotate(-0.12 + Math.sin(progress * 9) * 0.04)
  ctx.scale(s, s)
  ctx.globalAlpha = fadeOut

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
  burstGrad.addColorStop(0, spec.calloutInner)
  burstGrad.addColorStop(0.55, spec.calloutMid)
  burstGrad.addColorStop(1, spec.calloutOuter)
  ctx.fillStyle = burstGrad
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = spec.calloutInner
  ctx.stroke()

  ctx.font = '900 44px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 7
  ctx.strokeStyle = spec.calloutStroke
  ctx.strokeText(spec.calloutText, 2, 2)
  ctx.fillStyle = '#fffef5'
  ctx.fillText(spec.calloutText, 0, 0)
  ctx.restore()
}

/**
 * Unified lazy-loaded 60fps Canvas player for all 10 Godot 4.8 3D rendered table slam atlases.
 * Audio stays driven by existing SFX (playTableSlamSound in tableFx.ts; crystal_xmas triggers crystalXmasSfx hooks).
 */
export function GodotSlamCanvas({
  skin,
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

    const spec = SPECS[skin]
    activeSkins.set(skin, (activeSkins.get(skin) ?? 0) + 1)
    const sheet = ensureLoaded(skin)
    const nowMs = performance.now()
    const sinceLast = nowMs - lastGodotSlamMs
    lastGodotSlamMs = nowMs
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

    const spawnBurst = () => {
      const count = reducedMotion ? 6 : quality === 'high' ? 24 : 14
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2
        const spd = (140 + Math.random() * 310) * intensityScale
        particles.push({
          x: cx + (Math.random() - 0.5) * 42,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd * 0.6 - 90 - Math.random() * 75,
          r: spec.particleKind === 'bubble' ? 6 + Math.random() * 9 : 3.5 + Math.random() * 5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          color: spec.particleColors[i % spec.particleColors.length],
          life: 0,
          maxLife: 0.52 + Math.random() * 0.34,
        })
      }
    }

    const render = (now: number) => {
      const elapsed = now - startTime
      const dt = Math.min(0.05, (now - prevTime) / 1000)
      prevTime = now

      if (elapsed > spec.totalMs) {
        if (tableEl) tableEl.style.transform = ''
        ctx.clearRect(0, 0, w, h)
        return
      }

      if (elapsed >= spec.impactMs && !impactFired) {
        impactFired = true
        if (skin === 'crystal_xmas') playCrystalSlamContact(muted)
        spawnBurst()
        if (!disableTableShake) {
          cleanupRipple = triggerDistanceAttenuatedTileRipple(
            rect.left + cx,
            rect.top + cy,
            spec.rippleScale * intensityScale,
            reducedMotion,
          )
        }
      }

      if (skin === 'crystal_xmas' && elapsed >= spec.impactMs + 25 && !clatterFired) {
        clatterFired = true
        playCrystalTileClatter(muted)
      }

      if (tableEl && elapsed >= spec.impactMs) {
        const shakeElapsed = elapsed - spec.impactMs
        if (shakeElapsed < spec.shakeMs) {
          const trauma = Math.max(0, 1 - shakeElapsed / spec.shakeMs)
          const t2 = trauma * trauma * intensityScale
          const sy = Math.sin(shakeElapsed * 0.13) * spec.shakeAmpY * t2
          const sx = Math.cos(shakeElapsed * 0.19) * spec.shakeAmpX * t2
          const rot = Math.sin(shakeElapsed * 0.11) * spec.shakeRotDeg * t2
          const sc = 1 - 0.015 * t2
          tableEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`
        } else {
          tableEl.style.transform = ''
        }
      }

      ctx.clearRect(0, 0, w, h)

      // Twin 60fps canvas shockwave rings synced to impact frame
      if (!reducedMotion && elapsed >= spec.impactMs && elapsed < spec.impactMs + 320) {
        const sp = easeOutCubic((elapsed - spec.impactMs) / 320)
        const maxR = Math.min(w, h) * 0.48
        const r = 24 + sp * maxR
        const alpha = (1 - sp) * 0.82 * intensityScale

        ctx.save()
        ctx.beginPath()
        ctx.ellipse(cx, cy + 8, r, r * 0.62, 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${spec.ringOuter}, ${alpha})`
        ctx.lineWidth = Math.max(1.5, 7.5 * (1 - sp))
        ctx.stroke()

        ctx.beginPath()
        ctx.ellipse(cx, cy + 8, r * 0.72, r * 0.45, 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${spec.ringInner}, ${alpha * 0.9})`
        ctx.lineWidth = Math.max(1.2, 5.2 * (1 - sp))
        ctx.stroke()
        ctx.restore()
      }

      // Draw Godot 4.8 3D rendered frame (30fps source, composited in 60fps loop)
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

      // Live 60fps impact burst particles
      for (const p of particles) {
        p.life += dt
        if (p.life >= p.maxLife) continue
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += (spec.particleKind === 'bubble' ? 95 : 330) * dt
        p.vx *= Math.pow(0.18, dt)
        p.rot += p.vrot * dt
        const k = 1 - p.life / p.maxLife
        ctx.save()
        ctx.globalAlpha = Math.pow(k, 1.15)
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        if (spec.particleKind === 'bubble') {
          ctx.strokeStyle = p.color
          ctx.lineWidth = 2
          ctx.fillStyle = `${p.color}55`
          ctx.beginPath()
          ctx.arc(0, 0, p.r * (0.75 + k * 0.35), 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        } else if (spec.particleKind === 'spark') {
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.moveTo(p.r * 2.1, 0)
          ctx.lineTo(0, -p.r * 0.65)
          ctx.lineTo(-p.r * 2.1, 0)
          ctx.lineTo(0, p.r * 0.65)
          ctx.closePath()
          ctx.fill()
        } else {
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(0, 0, p.r * (0.65 + k * 0.45), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      // Bespoke comic-luxury starburst callout glyph
      if (!reducedMotion && elapsed >= spec.impactMs && elapsed < spec.impactMs + 500) {
        const bp = (elapsed - spec.impactMs) / 500
        drawCallout(ctx, cx + drawW * 0.16, cy - drawH * 0.12, bp, spec, intensityScale)
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      cleanupRipple?.()
      if (tableEl) tableEl.style.transform = ''
      const nextActive = (activeSkins.get(skin) ?? 1) - 1
      if (nextActive <= 0) activeSkins.delete(skin)
      else activeSkins.set(skin, nextActive)
      if (sheetCache.size > MAX_CACHED_SHEETS) evictOldSheets(skin)
    }
  }, [skin, muted, quality, reducedMotion, disableTableShake])

  return (
    <canvas
      ref={canvasRef}
      className={`slam-fx-canvas godot-slam-canvas godot-slam-${skin}`}
      aria-hidden="true"
    />
  )
}
