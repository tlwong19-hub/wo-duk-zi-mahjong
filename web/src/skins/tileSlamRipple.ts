/**
 * Propagate a damped-spring upward hop across nearby DOM `.tile` elements on the table
 * (closest tiles hop 8–12px with micro tilt; outer tiles gently shudder).
 * Returns a cleanup callback to cancel pending rAFs/timers and clear inline CSS vars.
 */
export function triggerDistanceAttenuatedTileRipple(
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
