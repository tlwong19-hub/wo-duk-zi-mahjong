import { useState } from 'react'
import type { TableTheme } from '../prefs'
import type { GachaPullOutcome, ShopCategory, ShopItem, ShopStore } from '../shop'
import { GACHA_DUP_REFUND, GACHA_FIVE_COST, GACHA_SINGLE_COST, SHOP_ITEMS } from '../shop'

interface Props {
  crystals: number
  shop: ShopStore
  currentTheme: TableTheme
  canClaimRelief: boolean
  reliefCountdown: string
  onBuy: (item: ShopItem) => void
  onEquip: (item: ShopItem) => void
  onPreview: (item: ShopItem) => void
  onRollGacha: (count: 1 | 5) => GachaPullOutcome[] | null
  onClaimRelief: () => void
  onClose: () => void
}

type ShopTab = 'gacha' | ShopCategory

const TABS: { id: ShopTab; label: string }[] = [
  { id: 'gacha', label: '🎰 扭蛋機' },
  { id: 'win_fx', label: '✨ 食糊特效' },
  { id: 'voice_pack', label: '💬 語音包' },
  { id: 'slam_fx', label: '💥 拍枱特效' },
  { id: 'squeeze_fx', label: '✋ 甩牌光環' },
  { id: 'boss_ai', label: '🎭 隱藏Boss' },
  { id: 'theme', label: '🎨 稀有牌枱' },
  { id: 'tile_skin', label: '🀄 牌面質感' },
]

const RARITY_TAG: Record<ShopItem['rarity'], { label: string; cls: string }> = {
  common: { label: '精選', cls: 'rar-common' },
  epic: { label: '史詩', cls: 'rar-epic' },
  mythic: { label: '神話', cls: 'rar-mythic' },
  ssr: { label: 'SSR 限定', cls: 'rar-ssr' },
}

export function ShopModal({
  crystals,
  shop,
  currentTheme,
  canClaimRelief,
  reliefCountdown,
  onBuy,
  onEquip,
  onPreview,
  onRollGacha,
  onClaimRelief,
  onClose,
}: Props) {
  const [tab, setTab] = useState<ShopTab>('win_fx')
  const [lastPulls, setLastPulls] = useState<GachaPullOutcome[] | null>(null)
  const items = tab === 'gacha' ? [] : SHOP_ITEMS.filter((i) => i.category === tab)

  const isOwned = (item: ShopItem) => (!item.gachaOnly && item.price === 0) || shop.owned.includes(item.id)
  const isEquipped = (item: ShopItem) => {
    if (item.category === 'win_fx') return shop.equippedWinFx === item.value
    if (item.category === 'tile_skin') return shop.equippedTileSkin === item.value
    if (item.category === 'slam_fx') return shop.equippedSlamFx === item.value
    if (item.category === 'squeeze_fx') return shop.equippedSqueezeFx === item.value
    if (item.category === 'boss_ai') return shop.equippedBossAi === item.value
    if (item.category === 'theme') return currentTheme === item.value
    return false
  }

  const handlePull = (count: 1 | 5) => {
    const res = onRollGacha(count)
    if (res) setLastPulls(res)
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
          <h2 style={{ margin: 0 }}>🛒 鑽石商城 2.0</h2>
          <div className="shop-balance">
            <span>💎 {crystals.toLocaleString()}</span>
            {crystals < 200 && (
              <button
                type="button"
                className="small primary"
                disabled={!canClaimRelief}
                onClick={onClaimRelief}
              >
                {canClaimRelief ? '🆘 領救濟 +1,000' : `⏳ ${reliefCountdown}`}
              </button>
            )}
          </div>
        </div>
        <p className="muted small" style={{ margin: '4px 0 8px' }}>
          贏牌＋24小時簽到儲鑽石！解鎖專屬食糊特效、限定串嘴語音包、拍枱特效、甩牌光環同隱藏 Boss！
        </p>

        <div className="shop-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'on' : ''}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* GACHA MACHINE TAB */}
        {tab === 'gacha' ? (
          <div className="gacha-shop-box" data-testid="shop-gacha-box">
            <div className="gacha-banner">
              <div style={{ fontSize: 20, fontWeight: 900 }}>🎰 神秘雀神扭蛋機</div>
              <div className="small" style={{ opacity: 0.92, marginTop: 4 }}>
                有機會抽中扭蛋限定 <strong>🌌 創世星爆 (SSR)</strong>、<strong>🕶️ 賭神高進</strong>、<strong>⚡ 雷神劈枱</strong>、<strong>🐉 金龍甩牌</strong>！
              </div>
              <div className="gacha-pity-bar">
                <span>🎯 SSR／神話保底進度：<strong>{shop.gachaPity} / 10</strong>（滿 10 抽必中！）</span>
                <div className="gacha-pity-track">
                  <div className="gacha-pity-fill" style={{ width: `${Math.min(100, (shop.gachaPity / 10) * 100)}%` }} />
                </div>
              </div>
              <div className="small" style={{ opacity: 0.85 }}>
                重複抽中已擁有商品，自動退還 <strong>+{GACHA_DUP_REFUND} 💎</strong>！
              </div>
              <div className="gacha-pull-btns">
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={crystals < GACHA_SINGLE_COST}
                  onClick={() => handlePull(1)}
                  data-testid="gacha-pull-1"
                >
                  🎲 單抽（💎 {GACHA_SINGLE_COST}）
                </button>
                <button
                  type="button"
                  className="gacha-five-btn"
                  disabled={crystals < GACHA_FIVE_COST}
                  onClick={() => handlePull(5)}
                  data-testid="gacha-pull-5"
                >
                  ✨ 五連抽 9折（💎 {GACHA_FIVE_COST.toLocaleString()}）
                </button>
              </div>
            </div>

            {lastPulls && (
              <div className="gacha-results">
                <div className="small" style={{ fontWeight: 800, marginBottom: 6 }}>
                  🎉 本次抽獎結果：
                </div>
                {lastPulls.map((o, idx) => (
                  <div key={idx} className={`gacha-res-row ${o.isSsrOrMythic ? 'ssr' : ''}`}>
                    <span>
                      {o.item.icon} <strong>{o.item.name}</strong>{' '}
                      <span className={`shop-rar ${RARITY_TAG[o.item.rarity].cls}`}>
                        {RARITY_TAG[o.item.rarity].label}
                      </span>
                    </span>
                    <span className="small">
                      {o.isDuplicate ? (
                        <span className="muted">重複退回 +{o.refund} 💎</span>
                      ) : (
                        <strong className="up">🆕 已解鎖！</strong>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="shop-grid">
            {items.map((item) => {
              const owned = isOwned(item)
              const equipped = isEquipped(item)
              const canAfford = crystals >= item.price
              const canPreview =
                Boolean(item.previewVoice) || item.category === 'slam_fx' || item.category === 'win_fx'
              const rar = RARITY_TAG[item.rarity]
              return (
                <div key={item.id} className={`shop-item ${equipped ? 'equipped' : ''}`}>
                  <div className="shop-item-top">
                    <span className="shop-item-icon">{item.icon}</span>
                    <div className="shop-item-info">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong>{item.name}</strong>
                        <span className={`shop-rar ${rar.cls}`}>{rar.label}</span>
                      </div>
                      <div className="small muted">{item.desc}</div>
                      {item.phrases && (
                        <div className="small" style={{ marginTop: 3, color: '#f59e0b' }}>
                          語錄：「{item.phrases.join('」/「')}」
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="shop-item-foot">
                    {canPreview && (
                      <button
                        type="button"
                        className="small"
                        onClick={() => onPreview(item)}
                        title="預覽／試聽"
                      >
                        ▶ 試聽
                      </button>
                    )}
                    {item.category === 'voice_pack' ? (
                      owned ? (
                        <span className="shop-badge on">✅ 已加入聊天</span>
                      ) : (
                        <button
                          type="button"
                          className="small shop-buy-btn"
                          disabled={!canAfford}
                          onClick={() => onBuy(item)}
                          data-testid={`shop-buy-${item.id}`}
                        >
                          💎 {item.price.toLocaleString()}
                        </button>
                      )
                    ) : equipped ? (
                      <span className="shop-badge on">✅ 裝備中</span>
                    ) : owned ? (
                      <button type="button" className="small primary" onClick={() => onEquip(item)}>
                        {item.category === 'boss_ai' ? '邀請上枱' : '裝備使用'}
                      </button>
                    ) : item.gachaOnly ? (
                      <button type="button" className="small" onClick={() => setTab('gacha')}>
                        🎰 去扭蛋抽
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="small shop-buy-btn"
                        disabled={!canAfford}
                        onClick={() => onBuy(item)}
                        data-testid={`shop-buy-${item.id}`}
                      >
                        💎 {item.price.toLocaleString()}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
