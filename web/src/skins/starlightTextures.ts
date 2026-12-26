import { FLAGSHIP_SKINS } from './registry'

/**
 * Procedural texture generator for《星夜工坊 · 冰晶胡桃》(starlight_walnut).
 * Produces crisp offscreen Canvas textures on demand so the skin works 100% offline
 * with zero 404 risk, and can later be swapped to external WebP files via registry.ts.
 */

export function createStarlightFeltCanvas(w = 1024, h = 640): HTMLCanvasElement {
  const { feltBase, frameObsidian, champagneGold, velvetWine, auroraCyan } = FLAGSHIP_SKINS.starlight_walnut.palette
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!

  // Midnight sapphire radial felt
  const rg = ctx.createRadialGradient(w * 0.5, h * 0.48, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.65)
  rg.addColorStop(0, '#163159')
  rg.addColorStop(0.55, feltBase)
  rg.addColorStop(1, '#08111F')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, w, h)

  // Subtle felt weave grain
  ctx.save()
  ctx.globalAlpha = 0.045
  ctx.fillStyle = auroraCyan
  for (let i = 0; i < 420; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2)
  }
  ctx.restore()

  // Obsidian lacquer frame border
  const pad = Math.round(Math.min(w, h) * 0.032)
  ctx.strokeStyle = frameObsidian
  ctx.lineWidth = pad * 2
  ctx.strokeRect(0, 0, w, h)

  // Brushed champagne gold double trim
  ctx.strokeStyle = champagneGold
  ctx.lineWidth = 3
  ctx.strokeRect(pad + 6, pad + 6, w - (pad + 6) * 2, h - (pad + 6) * 2)
  ctx.globalAlpha = 0.45
  ctx.lineWidth = 1.2
  ctx.strokeRect(pad + 14, pad + 14, w - (pad + 14) * 2, h - (pad + 14) * 2)
  ctx.globalAlpha = 1

  // Wine velvet corner accents
  const corners: [number, number][] = [
    [pad + 14, pad + 14],
    [w - (pad + 14), pad + 14],
    [pad + 14, h - (pad + 14)],
    [w - (pad + 14), h - (pad + 14)],
  ]
  for (const [cx, cy] of corners) {
    const wg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 88)
    wg.addColorStop(0, velvetWine)
    wg.addColorStop(1, 'rgba(110, 22, 36, 0)')
    ctx.fillStyle = wg
    ctx.beginPath()
    ctx.arc(cx, cy, 88, 0, Math.PI * 2)
    ctx.fill()
  }

  return c
}

export function createBrassTurntableCanvas(size = 512): HTMLCanvasElement {
  const { champagneGold, feltBase, auroraCyan } = FLAGSHIP_SKINS.starlight_walnut.palette
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const cx = size / 2
  const cy = size / 2
  const r = size * 0.46

  // Brushed champagne gold disc
  const g = ctx.createRadialGradient(cx * 0.85, cy * 0.8, 12, cx, cy, r)
  g.addColorStop(0, '#F5E4B8')
  g.addColorStop(0.55, champagneGold)
  g.addColorStop(1, '#7A5D28')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()

  // Inner midnight sapphire compass ring
  ctx.fillStyle = feltBase
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = champagneGold
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2)
  ctx.stroke()

  // Snowflake star rays
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = auroraCyan
  ctx.globalAlpha = 0.65
  ctx.lineWidth = 2.5
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4)
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.14)
    ctx.lineTo(0, -r * 0.46)
    ctx.stroke()
  }
  ctx.restore()

  // Engraved winds
  const winds = ['東', '南', '西', '北']
  ctx.fillStyle = champagneGold
  ctx.font = `900 ${Math.round(size * 0.08)}px serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  winds.forEach((w, idx) => {
    const a = (idx * Math.PI) / 2 - Math.PI / 2
    ctx.fillText(w, cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56)
  })

  return c
}

export function createTileBackSapphireCanvas(w = 256, h = 384): HTMLCanvasElement {
  const { feltBase, champagneGold, auroraCyan } = FLAGSHIP_SKINS.starlight_walnut.palette
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!

  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#1D3C6A')
  g.addColorStop(0.5, feltBase)
  g.addColorStop(1, '#091529')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  // Gold foil border
  ctx.strokeStyle = champagneGold
  ctx.lineWidth = 10
  ctx.strokeRect(14, 14, w - 28, h - 28)
  ctx.lineWidth = 3
  ctx.strokeRect(28, 28, w - 56, h - 56)

  // Center crystal snowflake crest
  ctx.save()
  ctx.translate(w / 2, h / 2)
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3)
    ctx.strokeStyle = i % 2 === 0 ? champagneGold : auroraCyan
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(0, -18)
    ctx.lineTo(0, -76)
    ctx.moveTo(0, -48)
    ctx.lineTo(-16, -64)
    ctx.moveTo(0, -48)
    ctx.lineTo(16, -64)
    ctx.stroke()
  }
  ctx.fillStyle = champagneGold
  ctx.beginPath()
  ctx.arc(0, 0, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  return c
}

export function createStarlightMatcapCanvas(size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const cx = size / 2
  const cy = size / 2

  const bg = ctx.createRadialGradient(cx * 0.68, cy * 0.62, 6, cx, cy, cx)
  bg.addColorStop(0, '#FFFFFF')
  bg.addColorStop(0.28, '#F6E6BD')
  bg.addColorStop(0.58, '#D6B46C')
  bg.addColorStop(0.84, '#2A4F7A')
  bg.addColorStop(1, '#7CE7FF')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)
  return c
}
