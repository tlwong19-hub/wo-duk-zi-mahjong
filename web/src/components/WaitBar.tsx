import type { GameVariant, WaitTileInfo } from '../api'
import { tileName } from '../tiles'
import { Tile } from './Tile'

interface Props {
  variant: GameVariant
  /** Current waits when holding 13 (or 16) tiles. */
  waits?: WaitTileInfo[]
  /** Discard -> waits map when holding 14 (or 17) tiles on player's turn. */
  discardWaits?: Record<string, WaitTileInfo[]>
  /** Currently selected tile in hand (0..33) on player's discard turn. */
  selectedTile: number | null
}

/**
 * Compact Tenpai (叫糊) & remaining live tile count strip shown right above the player's hand.
 */
export function WaitBar({ variant, waits, discardWaits, selectedTile }: Props) {
  const unit = variant === 'taiwan' ? '台' : variant === 'riichi' ? '飜' : '番'
  const showFaan = variant !== 'paomazai'

  // Case 1: Currently in Tenpai (13 tiles in HK/Paomazai, 16 tiles in Taiwan)
  if (waits && waits.length > 0) {
    const totalLeft = waits.reduce((acc, w) => acc + w.left, 0)
    return (
      <div className="wait-bar" data-testid="wait-bar">
        <span className="wait-head">
          👀 <strong>叫糊</strong>
          <span className="wait-total">共剩 {totalLeft} 隻</span>
        </span>
        <div className="wait-tiles">
          {waits.map((w) => (
            <span key={w.tile} className={`wait-chip ${w.left === 0 ? 'dead' : ''}`}>
              <Tile tile={w.tile} size="sm" dim={w.left === 0} highlight={w.left > 0} />
              <span className="wait-meta">
                <span className={`wait-count ${w.left === 0 ? 'zero' : ''}`}>
                  {w.left === 0 ? '絕張' : `剩${w.left}`}
                </span>
                {showFaan && (
                  <span className="wait-faan">
                    {w.faan}
                    {unit}
                  </span>
                )}
                {w.self_only && <span className="wait-self">自摸</span>}
              </span>
            </span>
          ))}
        </div>
      </div>
    )
  }

  // Case 2: Player's discard turn (14 / 17 tiles) and at least one discard reaches Tenpai
  const entries = discardWaits ? Object.entries(discardWaits) : []
  if (entries.length === 0) return null

  const previewList = selectedTile !== null ? discardWaits?.[String(selectedTile)] : undefined
  if (previewList && previewList.length > 0) {
    const totalLeft = previewList.reduce((acc, w) => acc + w.left, 0)
    return (
      <div className="wait-bar preview" data-testid="wait-bar-preview">
        <span className="wait-head">
          👀 打 <strong>{tileName(selectedTile!)}</strong> 叫糊
          <span className="wait-total">共剩 {totalLeft} 隻</span>
        </span>
        <div className="wait-tiles">
          {previewList.map((w) => (
            <span key={w.tile} className={`wait-chip ${w.left === 0 ? 'dead' : ''}`}>
              <Tile tile={w.tile} size="sm" dim={w.left === 0} highlight={w.left > 0} />
              <span className="wait-meta">
                <span className={`wait-count ${w.left === 0 ? 'zero' : ''}`}>
                  {w.left === 0 ? '絕張' : `剩${w.left}`}
                </span>
                {showFaan && (
                  <span className="wait-faan">
                    {w.faan}
                    {unit}
                  </span>
                )}
                {w.self_only && <span className="wait-self">自摸</span>}
              </span>
            </span>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="wait-bar ready-hint" data-testid="wait-bar-ready">
      <span className="wait-head">
        ✨ <strong>可叫糊</strong>
        <span className="muted small">（點選手牌即可預覽聽邊隻同剩餘張數）</span>
      </span>
    </div>
  )
}
