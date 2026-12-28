import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAdminShopPricing, updateAdminShopPricing } from '../adminApi'
import { auth } from '../firebase'
import { SHOP_ITEMS } from '../shop'
import type { ShopCategory } from '../shop'
import {
  DEFAULT_SHOP_ECONOMY,
  isEditableShopPriceItem,
  saveCachedShopPricing,
} from '../shopPricing'
import type { ShopEconomyConfig, ShopPricingConfig } from '../shopPricing'

const CATEGORY_LABELS: { id: 'all' | ShopCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'theme', label: '牌枱' },
  { id: 'tile_skin', label: '牌面' },
  { id: 'win_fx', label: '食糊特效' },
  { id: 'slam_fx', label: '拍枱特效' },
  { id: 'squeeze_fx', label: '咪牌特效' },
  { id: 'voice_pack', label: '語音包' },
  { id: 'boss_ai', label: '雀神 AI' },
]

const ECONOMY_FIELDS: {
  key: keyof ShopEconomyConfig
  label: string
  min: number
  max: number
  step: number
  hint: string
}[] = [
  { key: 'gachaSingleCost', label: '扭蛋單抽價 (💎)', min: 100, max: 50000, step: 100, hint: '預設 1,200' },
  { key: 'gachaTenCost', label: '扭蛋十連抽價 (💎)', min: 500, max: 500000, step: 100, hint: '預設 10,800' },
  { key: 'gachaOnlyDupRefund', label: '限定重複返還 (💎)', min: 0, max: 50000, step: 100, hint: '預設 2,400' },
  { key: 'gachaSsrPityMax', label: 'SSR 硬保底抽數', min: 5, max: 200, step: 1, hint: '預設 50' },
  { key: 'checkinReward', label: '每日簽到獎賞 (💎)', min: 0, max: 50000, step: 100, hint: '預設 1,200' },
  { key: 'dailyActiveTarget', label: '每日活躍局數', min: 1, max: 50, step: 1, hint: '預設 3' },
  { key: 'dailyActiveBonus', label: '每日活躍獎賞 (💎)', min: 0, max: 10000, step: 50, hint: '預設 300' },
]

interface Props {
  onStatusMsg: (msg: string | null) => void
}

export function AdminShopPricingTab({ onStatusMsg }: Props) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [serverPricing, setServerPricing] = useState<ShopPricingConfig | null>(null)
  const [econDraft, setEconDraft] = useState<ShopEconomyConfig>({ ...DEFAULT_SHOP_ECONOMY })
  const [priceDraft, setPriceDraft] = useState<Record<string, number>>({})
  const [catFilter, setCatFilter] = useState<'all' | ShopCategory>('all')
  const [query, setQuery] = useState('')
  const [showConfirm, setShowConfirm] = useState(false)

  const getToken = async () => {
    const user = auth?.currentUser
    if (!user) return null
    return user.getIdToken().catch(() => null)
  }

  const load = useCallback(async () => {
    setLoading(true)
    const t = await getToken()
    if (!t) {
      setLoading(false)
      return
    }
    const res = await fetchAdminShopPricing(t)
    if (res?.pricing) {
      const p = res.pricing
      setServerPricing(p)
      setEconDraft({ ...DEFAULT_SHOP_ECONOMY, ...p.economy })
      setPriceDraft({ ...(p.itemPrices || {}) })
      saveCachedShopPricing(p)
    } else {
      onStatusMsg('❌ 讀取商城定價失敗，請重試')
    }
    setLoading(false)
  }, [onStatusMsg])

  useEffect(() => {
    void load()
  }, [load])

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return SHOP_ITEMS.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false
      if (!q) return true
      return item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
    })
  }, [catFilter, query])

  const diffs = useMemo(() => {
    const econChanges: { label: string; oldVal: number; newVal: number }[] = []
    const itemChanges: { id: string; name: string; oldVal: number; newVal: number }[] = []
    const curEcon = serverPricing?.economy ?? DEFAULT_SHOP_ECONOMY
    const curPrices = serverPricing?.itemPrices ?? {}

    for (const f of ECONOMY_FIELDS) {
      const oldVal = curEcon[f.key]
      const newVal = econDraft[f.key]
      if (oldVal !== newVal) econChanges.push({ label: f.label, oldVal, newVal })
    }

    for (const item of SHOP_ITEMS) {
      if (!isEditableShopPriceItem(item)) continue
      const oldVal = curPrices[item.id] ?? item.price
      const newVal = priceDraft[item.id] ?? item.price
      if (oldVal !== newVal) {
        itemChanges.push({ id: item.id, name: item.name, oldVal, newVal })
      }
    }
    return { econChanges, itemChanges, total: econChanges.length + itemChanges.length }
  }, [econDraft, priceDraft, serverPricing])

  const applyDiscount = (multiplier: number, scope: 'all' | 'filtered') => {
    setPriceDraft((prev) => {
      const next = { ...prev }
      const targetList = scope === 'all' ? SHOP_ITEMS : filteredItems
      for (const item of targetList) {
        if (!isEditableShopPriceItem(item)) continue
        const discounted = Math.max(100, Math.round((item.price * multiplier) / 50) * 50)
        if (discounted === item.price) delete next[item.id]
        else next[item.id] = discounted
      }
      return next
    })
    onStatusMsg(`已套用 ${Math.round(multiplier * 10)} 折預覽（${scope === 'all' ? '全部商品' : '目前分類'}），記得儲存並廣播。`)
  }

  const resetAllToDefault = () => {
    setEconDraft({ ...DEFAULT_SHOP_ECONOMY })
    setPriceDraft({})
    onStatusMsg('已重設為預設經濟與物價草稿，按「檢視變更並儲存」才會正式套用。')
  }

  const handleSave = async () => {
    const t = await getToken()
    if (!t) return
    setSaving(true)
    try {
      const cleanPrices: Record<string, number> = {}
      for (const item of SHOP_ITEMS) {
        if (!isEditableShopPriceItem(item)) continue
        const v = priceDraft[item.id]
        if (typeof v === 'number' && v > 0 && Math.round(v) !== item.price) {
          cleanPrices[item.id] = Math.round(v)
        }
      }
      const res = await updateAdminShopPricing(t, { economy: econDraft, itemPrices: cleanPrices })
      if (res.ok && res.data?.pricing) {
        const p = res.data.pricing
        setServerPricing(p)
        setEconDraft({ ...DEFAULT_SHOP_ECONOMY, ...p.economy })
        setPriceDraft({ ...(p.itemPrices || {}) })
        saveCachedShopPricing(p)
        setShowConfirm(false)
        onStatusMsg(`✅ 商城定價與經濟參數已儲存並即時廣播至在線玩家！（共變更 ${diffs.total} 項）`)
      } else {
        onStatusMsg(`❌ 儲存失敗：${res.error || '未知錯誤'}`)
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="muted small">讀取商城定價設定中…</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="admin-pricing-tab">
      {/* Top Card: Global Economy */}
      <div className="admin-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h4 style={{ margin: 0 }}>⚙️ 全服經濟參數</h4>
          <button type="button" className="small" onClick={() => setEconDraft({ ...DEFAULT_SHOP_ECONOMY })}>
            還原預設經濟
          </button>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap: 8,
            marginTop: 8,
          }}
        >
          {ECONOMY_FIELDS.map((f) => (
            <label key={f.key} className="small" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span>
                {f.label}{' '}
                <span className="muted">({f.hint})</span>
              </span>
              <input
                type="number"
                min={f.min}
                max={f.max}
                step={f.step}
                value={econDraft[f.key]}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value) || 0)
                  setEconDraft((prev) => ({ ...prev, [f.key]: val }))
                }}
                style={{ width: '100%' }}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Bottom Card: Batch Item Pricing */}
      <div className="admin-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h4 style={{ margin: 0 }}>🏷️ 商城商品物價表</h4>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="small" onClick={() => applyDiscount(0.9, 'filtered')}>
              目前分類 9 折
            </button>
            <button type="button" className="small" onClick={() => applyDiscount(0.8, 'filtered')}>
              目前分類 8 折
            </button>
            <button type="button" className="small" onClick={() => applyDiscount(0.7, 'all')}>
              全場 7 折
            </button>
            <button type="button" className="small" onClick={resetAllToDefault}>
              全部重設預設
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
          <input
            type="text"
            placeholder="搜尋商品名 / ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: '1 1 160px', minWidth: 140 }}
          />
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {CATEGORY_LABELS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={catFilter === c.id ? 'small primary' : 'small'}
                onClick={() => setCatFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '6px 4px' }}>商品</th>
                <th style={{ textAlign: 'left', padding: '6px 4px' }}>分類</th>
                <th style={{ textAlign: 'right', padding: '6px 4px' }}>預設價</th>
                <th style={{ textAlign: 'right', padding: '6px 4px' }}>目前售價</th>
                <th style={{ textAlign: 'center', padding: '6px 4px' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const editable = isEditableShopPriceItem(item)
                const curVal = editable ? (priceDraft[item.id] ?? item.price) : item.price
                const changed = editable && curVal !== item.price
                const isSale = editable && curVal < item.price
                return (
                  <tr key={item.id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                    <td style={{ padding: '6px 4px' }}>
                      <div style={{ fontWeight: 700 }}>
                        {item.name} {isSale && <span className="shop-sale-tag">特價</span>}
                      </div>
                      <div className="muted" style={{ fontSize: 10 }}>
                        {item.id}
                      </div>
                    </td>
                    <td style={{ padding: '6px 4px' }} className="muted">
                      {item.category}
                    </td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                      {editable ? `${item.price.toLocaleString()}💎` : '—'}
                    </td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                      {editable ? (
                        <input
                          type="number"
                          min={50}
                          max={200000}
                          step={50}
                          value={curVal}
                          onChange={(e) => {
                            const val = Math.max(0, Math.round(Number(e.target.value) || 0))
                            setPriceDraft((prev) => {
                              const next = { ...prev }
                              if (val === item.price) delete next[item.id]
                              else next[item.id] = val
                              return next
                            })
                          }}
                          style={{
                            width: 92,
                            textAlign: 'right',
                            borderColor: changed ? '#f59e0b' : undefined,
                          }}
                        />
                      ) : (
                        <span className="muted">
                          {item.gachaOnly ? '扭蛋限定' : item.bundleRootId ? '套裝附屬' : '免費預設'}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                      {editable && changed ? (
                        <button
                          type="button"
                          className="small"
                          onClick={() =>
                            setPriceDraft((prev) => {
                              const next = { ...prev }
                              delete next[item.id]
                              return next
                            })
                          }
                        >
                          還原
                        </button>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginTop: 10,
            paddingTop: 10,
            borderTop: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div className="small muted">
            待儲存變更：<strong>{diffs.total}</strong> 項
            {serverPricing?.updatedAtMs
              ? ` · 上次更新：${new Date(serverPricing.updatedAtMs).toLocaleString('zh-HK', { hour12: false })}`
              : ''}
          </div>
          <button
            type="button"
            className="primary"
            disabled={saving || diffs.total === 0}
            onClick={() => setShowConfirm(true)}
          >
            {saving ? '儲存中…' : `💾 檢視變更並儲存 (${diffs.total})`}
          </button>
        </div>
      </div>

      {/* Diff Confirmation Modal */}
      {showConfirm && (
        <div className="backdrop" onClick={() => !saving && setShowConfirm(false)}>
          <div className="settings-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>確認更新商城定價？</h3>
            <p className="small muted" style={{ marginTop: 0 }}>
              儲存後會即時寫入 Firestore 並廣播給所有在線玩家；舊價購買請求會被伺服器安全攔截。
            </p>
            <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {diffs.econChanges.map((c) => (
                <div key={c.label} className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{c.label}</span>
                  <span>
                    <span className="muted" style={{ textDecoration: 'line-through' }}>
                      {c.oldVal.toLocaleString()}
                    </span>{' '}
                    → <strong style={{ color: '#fbbf24' }}>{c.newVal.toLocaleString()}</strong>
                  </span>
                </div>
              ))}
              {diffs.itemChanges.map((c) => (
                <div key={c.id} className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{c.name}</span>
                  <span>
                    <span className="muted" style={{ textDecoration: 'line-through' }}>
                      {c.oldVal.toLocaleString()}💎
                    </span>{' '}
                    → <strong style={{ color: '#fbbf24' }}>{c.newVal.toLocaleString()}💎</strong>
                  </span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" disabled={saving} onClick={() => setShowConfirm(false)}>
                取消
              </button>
              <button type="button" className="primary" disabled={saving} onClick={() => void handleSave()}>
                {saving ? '廣播中…' : '✅ 確認儲存並廣播'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
