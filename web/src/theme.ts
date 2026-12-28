import type { RefObject } from 'react'
import { useEffect, useLayoutEffect, useState } from 'react'

/** Colour theme: follow the system, or force light or dark. */
export type Theme = 'auto' | 'light' | 'dark'

const NEXT: Record<Theme, Theme> = { auto: 'dark', dark: 'light', light: 'auto' }
export const THEME_LABEL: Record<Theme, string> = { auto: '自動', light: '淺色', dark: '深色' }

function load(): Theme {
  try {
    const t = localStorage.getItem('theme')
    return t === 'light' || t === 'dark' || t === 'auto' ? t : 'dark'
  } catch {
    return 'dark'
  }
}

/** The current theme (applied as `data-theme` on <html>) and a function that
 * cycles auto → dark → light. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(load)
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'auto') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // storage unavailable: the theme just is not remembered
    }
  }, [theme])
  return [theme, () => setTheme((t) => NEXT[t])]
}

/** Tile scale (the CSS variable `--s`) so the whole table fits the window
 * without scrolling: start from the window size, then shrink until the table's
 * content no longer overflows it. Re-fits on resize and when `key` changes. */
export function useTileScale(table: RefObject<HTMLElement | null>, key: unknown) {
  useLayoutEffect(() => {
    const set = (s: number) => {
      document.documentElement.style.setProperty('--s', s.toFixed(3))
      document.documentElement.style.setProperty('--s-side', (s * 0.76).toFixed(3))
    }
    const fit = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      const isLandscape = w > h
      document.documentElement.setAttribute('data-orientation', isLandscape ? 'landscape' : 'portrait')

      // Landscape phone / compact horizontal screen (e.g. S23 Ultra / iPhone rotated horizontally)
      if (isLandscape && h <= 540) {
        const setLand = (s: number) => {
          set(s)
          const handS = Math.max(s * 1.2, Math.min(s * 1.36, (w - 36) / 690, (h * 0.25) / 62))
          document.documentElement.style.setProperty('--s-hand-land', handS.toFixed(3))
        }
        let s = Math.max(0.56, Math.min(0.84, (h - 14) / 480, (w - 40) / 860))
        setLand(s)
        const el = table.current
        if (el) {
          while ((el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) && s > 0.44) {
            s -= 0.02
            setLand(s)
          }
        }
        return
      }
      if (w <= 900) {
        // Portrait mobile: fit full table + 2-row hand cleanly inside 100dvh with zero vertical scrolling.
        let s = Math.max(0.60, Math.min(0.95, (w - 20) / 440, (h - 24) / 760))
        set(s)
        const el = table.current
        if (el) {
          while ((el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) && s > 0.48) {
            s -= 0.02
            set(s)
          }
        }
        return
      }
      // Desktop / tablet landscape: give more width when Study Panel is collapsed (layout.no-study)
      const el = table.current
      const sidePanelWidth = el?.closest('.layout.no-study') ? 48 : 340
      let s = Math.max(0.58, Math.min(1.45, (h - 16) / 760, (w - sidePanelWidth) / 1020))
      set(s)
      if (!el) return
      // Reading the size forces a layout, so each step sees the new scale.
      while ((el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) && s > 0.46) {
        s -= 0.02
        set(s)
      }
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('orientationchange', fit)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('orientationchange', fit)
    }
  }, [table, key])
}
