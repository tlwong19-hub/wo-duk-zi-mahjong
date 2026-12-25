import { useState } from 'react'
import type { TableTheme } from '../prefs'
import type { ShopCategory, ShopItem, ShopStore } from '../shop'
import { SHOP_ITEMS } from '../shop'

interface Props {
  crystals: number
  shop: ShopStore
  currentTheme: TableTheme
  onBuy: (item: ShopItem) => void
  onEquip: (item: ShopItem) => void
  onRefillCrystals: () => void
  onClose: () => void
}

const CATS: { id: ShopCategory; label: string }[] = [
  { id: 'win_fx', label: '✨ 食糊特效' },
  { id: 'theme', label: '🎨 稀有牌枱' },
  { id: 'tile_skin', label: '🀄 牌面質感' },
]

export function ShopModal({
  crystals,
  shop,
  currentTheme,
  onBuy,
  onEquip,
  onRefillCrystals,
  onClose,
}: Props) {
  const [cat, setCat] = useState<ShopCategory>('win_fx')
  const items = SHOP_ITEMS.filter((i) => i.category === cat)

  const isOwned = (item: ShopItem) => item.price === 0 || shop.owned.includes(item.id)
  const isEquipped = (item: ShopItem) => {
    if (item.category === 'win_fx') return shop.equippedWinFx === item.value
    if (item.category === 'tile_skin') return shop.equippedTileSkin === item.value
    return currentTheme === item.value
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="settings-modal shop-modal"
        data-testid="shop-modal"
        role="dialog"
        aria-label="水晶商城"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <div className="shop-head">
          <h2 style={{ margin: 0 }}>🛒 水晶商城</h2>
          <div className="shop-balance">
            <span>💎 {crystals.toLocaleString()}</span>
            {crystals < 500 && (
              <button type="button" className="small primary" onClick={onRefillCrystals}>
                🎁 補滿 5,000
              </button>
            )}
          </div>
        </div>
        <p className="muted small" style={{ margin: '4px 0 10px' }}>
          用打牌贏返嚟嘅水晶解鎖稀有食糊終結特效、霓虹／皇朝牌枱同限定牌面質感！
        </p>

        <div className="sk-seg" style={{ marginBottom: 12 }}>
          {CATS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={cat === c.id ? 'on' : ''}
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="shop-grid">
          {items.map((item) => {
            const owned = isOwned(item)
            const equipped = isEquipped(item)
            const canAfford = crystals >= item.price
            return (
              <div key={item.id} className={`shop-item ${equipped ? 'equipped' : ''}`}>
                <div className="shop-item-top">
                  <span className="shop-item-icon">{item.icon}</span>
                  <div className="shop-item-info">
                    <strong>{item.name}</strong>
                    <div className="small muted">{item.desc}</div>
                  </div>
                </div>
                <div className="shop-item-foot">
                  {equipped ? (
                    <span className="shop-badge on">✅ 裝備中</span>
                  ) : owned ? (
                    <button type="button" className="small primary" onClick={() => onEquip(item)}>
                      裝備使用
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="small shop-buy-btn"
                      disabled={!canAfford}
                      onClick={() => onBuy(item)}
                      data-testid={`shop-buy-${item.id}`}
                    >
                      💎 {item.price.toLocaleString()} 解鎖
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
