import { CRYSTAL_XMAS_SKIN } from './registry'

/**
 * Pre-baked procedural sprite atlases & surface patterns for《冰晶聖誕 · 奢華雪殿》(crystal_xmas).
 * Cached once per session to guarantee steady 60fps on mobile with zero per-frame allocations.
 */

export interface CrystalXmasSprites {
  velvetTile: HTMLCanvasElement
  snowflakes: HTMLCanvasElement[]
  starburst: HTMLCanvasElement
  bokehBlue: HTMLCanvasElement
  bokehGold: HTMLCanvasElement
  frostNoise: HTMLCanvasElement
}

let cachedSprites: CrystalXmasSprites | null = null

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) {
    throw new Error('2D Canvas context unavailable')
  }
  return [c, ctx]
}

/** Deterministic fast hash for woven micro-normal velvet & frost noise. */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

/** Tileable 128x128 fine-grain woven velvet felt micro-normal texture. */
function buildVelvetPattern(): HTMLCanvasElement {
  const size = 128
  const [c, ctx] = createCanvas(size, size)
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Subtle diagonal twill weave + fine velvet pile grain (lit from upper-left 45deg)
      const weave = Math.sin((x + y) * 0.78) * 0.35 + Math.cos((x - y) * 1.1) * 0.25
      const grain = (hash2(x, y) - 0.5) * 0.9
      const lum = Math.max(0, Math.min(255, Math.round(128 + (weave + grain) * 26)))
      const idx = (y * size + x) * 4
      d[idx] = Math.round(lum * 0.55)
      d[idx + 1] = Math.round(lum * 0.78)
      d[idx + 2] = Math.min(255, Math.round(lum * 1.05))
      d[idx + 3] = 20 // ultra-subtle micro-normal overlay
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/**
 * Swarovski-cut beveled dendritic crystal snowflake sprite (variant 0, 1, 2).
 * Sharp beveled facets, translucent interior, icy Fresnel rim, subtle prismatic edge glint.
 */
function buildSnowflakeSprite(variant: number): HTMLCanvasElement {
  const size = 128
  const half = size / 2
  const [c, ctx] = createCanvas(size, size)
  const { crystalPrimary, crystalRefraction, champagneHighlight } = CRYSTAL_XMAS_SKIN.palette

  ctx.translate(half, half)

  // Subtle prismatic edge dispersion halo (faint cyan / violet / champagne)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 52)
  halo.addColorStop(0, 'rgba(238, 247, 255, 0.28)')
  halo.addColorStop(0.55, 'rgba(174, 224, 255, 0.14)')
  halo.addColorStop(0.82, 'rgba(230, 198, 124, 0.06)')
  halo.addColorStop(1, 'rgba(174, 224, 255, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(0, 0, 52, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 6-fold cut crystal arms with beveled light/shadow facets
  const armLen = variant === 0 ? 50 : variant === 1 ? 46 : 42
  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.rotate((i * Math.PI) / 3)

    // Left bevel facet (lit from upper-left)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(-3.4, -armLen * 0.34)
    ctx.lineTo(-1.8, -armLen * 0.84)
    ctx.lineTo(0, -armLen)
    ctx.closePath()
    const gLeft = ctx.createLinearGradient(-4, 0, 0, -armLen)
    gLeft.addColorStop(0, 'rgba(238, 247, 255, 0.72)')
    gLeft.addColorStop(0.65, 'rgba(174, 224, 255, 0.42)')
    gLeft.addColorStop(1, 'rgba(255, 241, 196, 0.85)')
    ctx.fillStyle = gLeft
    ctx.fill()

    // Right bevel facet (cooler sapphire refraction shadow)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(3.4, -armLen * 0.34)
    ctx.lineTo(1.8, -armLen * 0.84)
    ctx.lineTo(0, -armLen)
    ctx.closePath()
    const gRight = ctx.createLinearGradient(4, 0, 0, -armLen)
    gRight.addColorStop(0, 'rgba(120, 185, 245, 0.38)')
    gRight.addColorStop(0.7, 'rgba(174, 224, 255, 0.25)')
    gRight.addColorStop(1, 'rgba(238, 247, 255, 0.65)')
    ctx.fillStyle = gRight
    ctx.fill()

    // Dendritic beveled side branches (2 tiers)
    const branches = variant === 2 ? [0.46, 0.74] : [0.38, 0.62, 0.82]
    for (const frac of branches) {
      const y = -armLen * frac
      const bLen = (1 - frac * 0.72) * (variant === 1 ? 20 : 17)
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(side * bLen * 0.82, y - bLen * 0.66)
        ctx.lineTo(side * bLen, y - bLen * 0.84)
        ctx.lineTo(side * bLen * 0.62, y - bLen * 0.76)
        ctx.lineTo(0, y - 2.6)
        ctx.closePath()
        ctx.fillStyle = side < 0 ? 'rgba(238, 247, 255, 0.68)' : 'rgba(174, 224, 255, 0.42)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(238, 247, 255, 0.82)'
        ctx.lineWidth = 0.7
        ctx.stroke()
      }
    }

    // Sharp Fresnel ridge spine + prismatic micro-edge
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -armLen)
    ctx.strokeStyle = crystalPrimary
    ctx.lineWidth = 1.15
    ctx.stroke()

    // Faint prismatic dispersion edge glint (violet/champagne)
    ctx.beginPath()
    ctx.moveTo(1.2, -armLen * 0.25)
    ctx.lineTo(0.7, -armLen * 0.92)
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 241, 196, 0.52)' : 'rgba(198, 174, 255, 0.42)'
    ctx.lineWidth = 0.65
    ctx.stroke()

    ctx.restore()
  }

  // Central hexagonal cut-crystal jewel core
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6
    const r = variant === 1 ? 11.5 : 9.5
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  const coreGrad = ctx.createLinearGradient(-10, -10, 10, 10)
  coreGrad.addColorStop(0, crystalPrimary)
  coreGrad.addColorStop(0.5, 'rgba(174, 224, 255, 0.45)')
  coreGrad.addColorStop(1, champagneHighlight)
  ctx.fillStyle = coreGrad
  ctx.fill()
  ctx.strokeStyle = crystalRefraction
  ctx.lineWidth = 1.1
  ctx.stroke()

  return c
}

/** Crisp 4-point anisotropic starburst glint sprite. */
function buildStarburstSprite(): HTMLCanvasElement {
  const size = 96
  const half = size / 2
  const [c, ctx] = createCanvas(size, size)
  ctx.translate(half, half)

  // Soft diamond core glow
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 18)
  core.addColorStop(0, 'rgba(255, 252, 240, 0.98)')
  core.addColorStop(0.35, 'rgba(238, 247, 255, 0.65)')
  core.addColorStop(1, 'rgba(174, 224, 255, 0)')
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.arc(0, 0, 18, 0, Math.PI * 2)
  ctx.fill()

  // 4 anisotropic sharp spikes
  const spikes = [
    { a: 0, len: 44, w: 2.2 },
    { a: Math.PI / 2, len: 44, w: 2.2 },
    { a: Math.PI / 4, len: 16, w: 1.1 },
    { a: (Math.PI * 3) / 4, len: 16, w: 1.1 },
  ]
  for (const s of spikes) {
    ctx.save()
    ctx.rotate(s.a)
    const g = ctx.createLinearGradient(-s.len, 0, s.len, 0)
    g.addColorStop(0, 'rgba(174, 224, 255, 0)')
    g.addColorStop(0.38, 'rgba(238, 247, 255, 0.72)')
    g.addColorStop(0.5, 'rgba(255, 248, 224, 1)')
    g.addColorStop(0.62, 'rgba(238, 247, 255, 0.72)')
    g.addColorStop(1, 'rgba(174, 224, 255, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(-s.len, 0)
    ctx.quadraticCurveTo(0, -s.w, s.len, 0)
    ctx.quadraticCurveTo(0, s.w, -s.len, 0)
    ctx.fill()
    ctx.restore()
  }
  return c
}

/** Soft out-of-focus foreground bokeh orb sprite (icy cyan or champagne gold). */
function buildBokehSprite(rgb: string, rimRgb: string): HTMLCanvasElement {
  const size = 140
  const half = size / 2
  const [c, ctx] = createCanvas(size, size)
  const g = ctx.createRadialGradient(half, half, 6, half, half, 64)
  g.addColorStop(0, `rgba(${rgb}, 0.08)`)
  g.addColorStop(0.68, `rgba(${rgb}, 0.14)`)
  g.addColorStop(0.88, `rgba(${rimRgb}, 0.24)`)
  g.addColorStop(1, `rgba(${rgb}, 0)`)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(half, half, 64, 0, Math.PI * 2)
  ctx.fill()
  return c
}

/** Organic wispy frost-mist sprite for noise-eroded dissipation rings. */
function buildFrostNoiseSprite(): HTMLCanvasElement {
  const size = 128
  const half = size / 2
  const [c, ctx] = createCanvas(size, size)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + hash2(i, 3) * 0.4
    const dist = 10 + hash2(i, 7) * 28
    const r = 14 + hash2(i, 11) * 22
    const x = half + Math.cos(a) * dist
    const y = half + Math.sin(a) * dist
    const g = ctx.createRadialGradient(x, y, 1, x, y, r)
    g.addColorStop(0, 'rgba(218, 240, 255, 0.24)')
    g.addColorStop(0.55, 'rgba(174, 224, 255, 0.1)')
    g.addColorStop(1, 'rgba(174, 224, 255, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  return c
}

export function getCrystalXmasSprites(): CrystalXmasSprites {
  if (cachedSprites) return cachedSprites
  cachedSprites = {
    velvetTile: buildVelvetPattern(),
    snowflakes: [buildSnowflakeSprite(0), buildSnowflakeSprite(1), buildSnowflakeSprite(2)],
    starburst: buildStarburstSprite(),
    bokehBlue: buildBokehSprite('174, 224, 255', '238, 247, 255'),
    bokehGold: buildBokehSprite('230, 198, 124', '255, 241, 196'),
    frostNoise: buildFrostNoiseSprite(),
  }
  return cachedSprites
}
