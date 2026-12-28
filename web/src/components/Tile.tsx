import { tileName } from '../tiles'
import { TileFace } from './TileFace'

export type TileSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZES: Record<TileSize, [number, number]> = { xs: [13, 17], sm: [26, 35], md: [36, 48], lg: [46, 62], xl: [72, 96] }

interface Props {
  tile?: number
  size?: TileSize
  faceDown?: boolean
  selected?: boolean
  dim?: boolean
  highlight?: boolean
  /** 0–1: drawn as a coloured bar under the tile (full width at 15%). */
  danger?: number
  /** Turn the tile on its side: 90 = top to the right, -90 = top to the left. */
  rotate?: 0 | 90 | -90
  onClick?: () => void
  testId?: string
  /** Keep the danger bar's space even when no danger is shown. */
  reserveDanger?: boolean
}

/** One tile, drawn as SVG so it scales cleanly. */
export function Tile({ tile, size = 'md', faceDown, selected, dim, highlight, danger, rotate = 0, onClick, testId, reserveDanger }: Props) {
  const [w, h] = SIZES[size]
  const name = faceDown || tile === undefined ? '牌背' : tileName(tile)
  const label = danger !== undefined ? `${name}（危險度 ${(danger * 100).toFixed(1)}%）` : name
  // A sideways tile is drawn in a swapped box, so it takes up its real space.
  const turned = rotate !== 0
  const group = rotate === 90 ? 'translate(48,0) rotate(90)' : rotate === -90 ? 'translate(0,36) rotate(-90)' : undefined
  return (
    <span
      className={`tile${selected ? ' selected' : ''}${dim ? ' dim' : ''}${onClick ? ' clickable' : ''}`}
      onClick={onClick}
      title={label}
      aria-label={label}
      role={onClick ? 'button' : 'img'}
      data-testid={testId}
      data-tile={tile}
    >
      <svg
        style={{ width: `calc(${turned ? h : w}px * var(--s, 1))`, height: `calc(${turned ? w : h}px * var(--s, 1))` }}
        viewBox={turned ? '0 0 48 36' : '0 0 36 48'}>
        <g transform={group}>
        <rect
          x="1"
          y="1"
          width="34"
          height="46"
          rx="5"
          fill={faceDown ? 'var(--tile-back, #2f7d5b)' : 'var(--tile-face, #fbf7ec)'}
          stroke={highlight ? '#e0a100' : faceDown ? 'var(--tile-back-stroke, #1b4d37)' : 'var(--tile-stroke, #7a7468)'}
          strokeWidth={highlight ? 3 : 1.5}
        />
        {faceDown || tile === undefined ? (
          <g className="tile-back-ornament" pointerEvents="none">
            {/* Void (虛空): starry arcane diamond & corner stars */}
            <g className="tp-motif tp-void">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.7" />
              <circle cx="18" cy="24" r="9.5" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.8" strokeDasharray="2 1.5" opacity="0.8" />
              <polygon points="18,12 24,24 18,36 12,24" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="1.1" opacity="0.95" />
              <polygon points="18,16 21.5,24 18,32 14.5,24" fill="var(--tile-back-stroke)" opacity="0.28" />
              <circle cx="8" cy="8" r="1.1" fill="var(--tile-back-stroke)" opacity="0.85" />
              <circle cx="28" cy="8" r="1.1" fill="var(--tile-back-stroke)" opacity="0.85" />
              <circle cx="8" cy="40" r="1.1" fill="var(--tile-back-stroke)" opacity="0.85" />
              <circle cx="28" cy="40" r="1.1" fill="var(--tile-back-stroke)" opacity="0.85" />
            </g>
            {/* Fire (烈火): rising twin flame emblem */}
            <g className="tp-motif tp-fire">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.7" />
              <path d="M18 11 C23 17, 26 21, 25 27 C24.5 32, 21.5 35, 18 36 C14.5 35, 11.5 32, 11 27 C10 21, 13 17, 18 11 Z" fill="var(--tile-back-stroke)" opacity="0.26" stroke="var(--tile-back-stroke)" strokeWidth="1.1" />
              <path d="M18 18 C20.5 22, 22 25, 21.2 29 C20.6 31.8, 19.3 33, 18 33.5 C16.7 33, 15.4 31.8, 14.8 29 C14 25, 15.5 22, 18 18 Z" fill="var(--tile-back-stroke)" opacity="0.75" />
              <path d="M7 9 Q10 6 13 9 M23 9 Q26 6 29 9 M7 39 Q10 42 13 39 M23 39 Q26 42 29 39" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.75" />
            </g>
            {/* Water (深水): Japanese Seigaiha waves */}
            <g className="tp-motif tp-water">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.65" />
              <path d="M6 17 Q12 11 18 17 Q24 11 30 17" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="1.1" opacity="0.8" />
              <path d="M6 23 Q12 17 18 23 Q24 17 30 23" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="1.2" opacity="0.95" />
              <path d="M6 29 Q12 23 18 29 Q24 23 30 29" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="1.1" opacity="0.8" />
              <path d="M6 35 Q12 29 18 35 Q24 29 30 35" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.65" />
              <circle cx="18" cy="10" r="1.4" fill="var(--tile-back-stroke)" opacity="0.75" />
            </g>
            {/* Thunder (雷電): electric bolt & corner arcs */}
            <g className="tp-motif tp-thunder">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.7" />
              <polygon points="20,9 11,25 17.5,25 15.5,39 25,22 18.5,22" fill="var(--tile-back-stroke)" opacity="0.88" />
              <path d="M6 12 L9 9 L6 9 M30 12 L27 9 L30 9 M6 36 L9 39 L6 39 M30 36 L27 39 L30 39" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.7" />
            </g>
            {/* Ingot (金元寶): golden sycee ingot & auspicious clouds */}
            <g className="tp-motif tp-ingot">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="1" opacity="0.8" />
              <ellipse cx="18" cy="21" rx="5.5" ry="3.5" fill="var(--tile-back-stroke)" opacity="0.82" />
              <path d="M8 21 C9 29, 12 32, 18 32 C24 32, 27 29, 28 21 C24 24.5, 12 24.5, 8 21 Z" fill="var(--tile-back-stroke)" opacity="0.35" stroke="var(--tile-back-stroke)" strokeWidth="1.2" />
              <path d="M9 11 Q13 8 18 11 Q23 8 27 11 M9 37 Q13 40 18 37 Q23 40 27 37" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.75" />
            </g>
            {/* Coin (古銅錢): ancient square-hole bronze coin */}
            <g className="tp-motif tp-coin">
              <rect x="4" y="4" width="28" height="40" rx="3" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.75" />
              <circle cx="18" cy="24" r="10" fill="var(--tile-back-stroke)" opacity="0.22" stroke="var(--tile-back-stroke)" strokeWidth="1.3" />
              <circle cx="18" cy="24" r="7.2" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.7" opacity="0.7" />
              <rect x="14.5" y="20.5" width="7" height="7" fill="var(--tile-back)" stroke="var(--tile-back-stroke)" strokeWidth="1.2" />
              <path d="M18 7 L18 11 M18 37 L18 41" stroke="var(--tile-back-stroke)" strokeWidth="1" opacity="0.7" />
            </g>
            {/* Classic (翡翠／午夜／朱紅／紫檀): traditional double border + diamond */}
            <g className="tp-motif tp-classic">
              <rect x="4.5" y="4.5" width="27" height="39" rx="2.5" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.65" />
              <polygon points="18,16 23,24 18,32 13,24" fill="none" stroke="var(--tile-back-stroke)" strokeWidth="0.9" opacity="0.55" />
            </g>
            {/* Luxury Crystal Christmas (冰晶聖誕): beveled glacial sapphire crystal + champagne-gold inlay + parallax laser-etched snowflake */}
            <g className="tp-motif tp-crystal-xmas">
              {/* Sharp beveled chamfered facet highlight (upper-left 45deg key light) */}
              <path d="M3 7 Q3 3 7 3 L29 3 Q31 3 32 4.5" fill="none" stroke="#EEF7FF" strokeWidth="1.15" opacity="0.82" />
              <path d="M4 43 Q3 42 3 40 L3 7" fill="none" stroke="#AEE0FF" strokeWidth="0.9" opacity="0.55" />
              {/* Brushed champagne-gold inner inlay frame */}
              <rect x="4.4" y="4.4" width="27.2" height="39.2" rx="2.8" fill="none" stroke="#E6C67C" strokeWidth="0.95" opacity="0.88" />
              {/* Diagonal cut-crystal facet sheen */}
              <polygon points="5,5 21,5 5,25" fill="#EEF7FF" opacity="0.14" />
              <polygon points="31,43 16,43 31,24" fill="#0B162C" opacity="0.22" />
              {/* Parallax laser-etched geometric snowflake inside crystal slab */}
              <g className="crystal-back-parallax">
                <g stroke="#EEF7FF" strokeWidth="0.85" strokeLinecap="round" opacity="0.86">
                  <line x1="18" y1="12.5" x2="18" y2="35.5" />
                  <line x1="8" y1="18.2" x2="28" y2="29.8" />
                  <line x1="28" y1="18.2" x2="8" y2="29.8" />
                </g>
                <g stroke="#AEE0FF" strokeWidth="0.7" fill="none" opacity="0.78">
                  <path d="M15.6 15.2 L18 17.4 L20.4 15.2 M15.6 32.8 L18 30.6 L20.4 32.8" />
                  <path d="M11.6 17.5 L12.4 20.8 L9.6 22.1 M24.4 30.5 L23.6 27.2 L26.4 25.9" />
                  <path d="M24.4 17.5 L23.6 20.8 L26.4 22.1 M11.6 30.5 L12.4 27.2 L9.6 25.9" />
                  <polygon points="18,20.2 21.3,22.1 21.3,25.9 18,27.8 14.7,25.9 14.7,22.1" fill="#AEE0FF" fillOpacity="0.22" />
                </g>
                <circle cx="18" cy="24" r="1.45" fill="#FFF1C4" opacity="0.92" />
              </g>
              {/* Subtle champagne corner micro-facets */}
              <circle cx="7" cy="7" r="0.85" fill="#FFF1C4" opacity="0.78" />
              <circle cx="29" cy="7" r="0.85" fill="#E6C67C" opacity="0.65" />
              <circle cx="7" cy="41" r="0.85" fill="#E6C67C" opacity="0.65" />
              <circle cx="29" cy="41" r="0.85" fill="#FFF1C4" opacity="0.78" />
            </g>
          </g>
        ) : (
          <>
            <g className="tile-face-ornament" pointerEvents="none">
              <g className="tp-motif tp-void">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#8b5cf6" strokeWidth="0.7" opacity="0.34" />
                <path d="M5.5 6.5 L7.5 6.5 M6.5 5.5 L6.5 7.5 M28.5 6.5 L30.5 6.5 M29.5 5.5 L29.5 7.5 M5.5 41.5 L7.5 41.5 M6.5 40.5 L6.5 42.5 M28.5 41.5 L30.5 41.5 M29.5 40.5 L29.5 42.5" stroke="#7c3aed" strokeWidth="0.75" opacity="0.45" />
              </g>
              <g className="tp-motif tp-fire">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#ea580c" strokeWidth="0.7" opacity="0.32" />
                <path d="M4.5 9 Q6 5 9.5 4.5 M31.5 9 Q30 5 26.5 4.5 M4.5 39 Q6 43 9.5 43.5 M31.5 39 Q30 43 26.5 43.5" fill="none" stroke="#dc2626" strokeWidth="0.85" opacity="0.42" />
              </g>
              <g className="tp-motif tp-water">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#0284c7" strokeWidth="0.7" opacity="0.3" />
                <path d="M5 42.5 Q11.5 39 18 42.5 Q24.5 39 31 42.5" fill="none" stroke="#0284c7" strokeWidth="0.85" opacity="0.36" />
              </g>
              <g className="tp-motif tp-thunder">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#2563eb" strokeWidth="0.7" opacity="0.32" />
                <path d="M5 9 L7.5 6.5 L6 6.5 L8.5 4.5 M31 39 L28.5 41.5 L30 41.5 L27.5 43.5" fill="none" stroke="#0284c7" strokeWidth="0.85" opacity="0.45" />
              </g>
              <g className="tp-motif tp-ingot">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#d97706" strokeWidth="0.8" opacity="0.38" />
                <path d="M13 4.8 C15 6.5 21 6.5 23 4.8 M13 43.2 C15 41.5 21 41.5 23 43.2" fill="none" stroke="#b45309" strokeWidth="0.85" opacity="0.45" />
              </g>
              <g className="tp-motif tp-coin">
                <rect x="3" y="3" width="30" height="42" rx="3.5" fill="none" stroke="#92400e" strokeWidth="0.75" opacity="0.34" />
                <circle cx="6.5" cy="6.5" r="1.8" fill="none" stroke="#92400e" strokeWidth="0.65" opacity="0.4" />
                <circle cx="29.5" cy="6.5" r="1.8" fill="none" stroke="#92400e" strokeWidth="0.65" opacity="0.4" />
                <circle cx="6.5" cy="41.5" r="1.8" fill="none" stroke="#92400e" strokeWidth="0.65" opacity="0.4" />
                <circle cx="29.5" cy="41.5" r="1.8" fill="none" stroke="#92400e" strokeWidth="0.65" opacity="0.4" />
              </g>
              <g className="tp-motif tp-classic">
                <rect x="3.2" y="3.2" width="29.6" height="41.6" rx="3.2" fill="none" stroke="var(--tile-stroke, #7a7468)" strokeWidth="0.55" opacity="0.2" />
              </g>
              {/* Crystal Christmas Satin Pearlescent Ivory Front Bevel & Champagne Micro-Dots */}
              <g className="tp-motif tp-crystal-xmas">
                <rect x="2.6" y="2.6" width="30.8" height="42.8" rx="3.6" fill="none" stroke="#AEE0FF" strokeWidth="0.7" opacity="0.52" />
                <path d="M4 5.5 Q4 3.5 6 3.5 L30 3.5" fill="none" stroke="#FFFFFF" strokeWidth="0.9" opacity="0.85" />
                <circle cx="5.2" cy="5.2" r="0.7" fill="#E6C67C" opacity="0.75" />
                <circle cx="30.8" cy="5.2" r="0.7" fill="#E6C67C" opacity="0.75" />
                <circle cx="5.2" cy="42.8" r="0.7" fill="#E6C67C" opacity="0.75" />
                <circle cx="30.8" cy="42.8" r="0.7" fill="#E6C67C" opacity="0.75" />
              </g>
            </g>
            <TileFace t={tile} />
          </>
        )}
        </g>
      </svg>
      {danger === undefined && reserveDanger && <span className="danger-bar danger-bar-empty" />}
      {danger !== undefined && (
        <span className="danger-bar danger-bar-track">
          <span
            className="danger-bar-fill"
            style={{
              width: `${danger > 0 ? Math.max(12, Math.round(Math.min(1, danger / 0.15) * 100)) : 0}%`,
              background: dangerColour(danger),
            }}
          />
        </span>
      )}
    </span>
  )
}

/** Green (< 1%) → amber (< 4%) → red as the deal-in estimate grows. */
export function dangerColour(d: number): string {
  if (d < 0.01) return '#3c9a5f'
  if (d < 0.04) return '#d8a106'
  return '#c8412b'
}
