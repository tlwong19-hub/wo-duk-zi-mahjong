import { useEffect, useRef, useState } from 'react'
import { pickAiChatReply } from '../aiPersonas'
import type { TableTheme } from '../prefs'
import type { GachaPullOutcome, ShopCategory, ShopItem, ShopStore, SlamFxSkin, SqueezeFxSkin, TileFaceSkin, WinFxSkin } from '../shop'
import {
  GACHA_SINGLE_COST,
  GACHA_TEN_COST,
  REDEEM_PER_USER_LIMIT,
  SHOP_ITEMS,
  sortShopItems,
} from '../shop'
import { DEEP_MALE_VOICE, afterCurrentVoiceEnds, playTableSlamSound, speakCantonese } from '../tableFx'
import type { ActiveFx } from './ActionFx'
import { ActionFxOverlay } from './ActionFx'
import { GachaAnimModal } from './GachaAnimModal'
import { CrystalXmasSlamCanvas } from './CrystalXmasSlamCanvas'
import { SlamFxCanvas } from './SlamFxCanvas'
import { SqueezeDrawModal } from './SqueezeDrawModal'
import { TableThemeCanvas } from './TableThemeCanvas'
import { Tile } from './Tile'

interface Props {
  crystals: number
  isOnlineAuthed?: boolean
  shop: ShopStore
  currentTheme: TableTheme
  muted: boolean
  canClaimRelief: boolean
  reliefCountdown: string
  redeemedCount: number
  onBuy: (item: ShopItem) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void
  onEquip: (item: ShopItem) => void
  onRollGacha: (count: 1 | 10) => Promise<{ outcomes: GachaPullOutcome[] | null; error?: string }> | GachaPullOutcome[] | null
  onClaimRelief: () => void
  onRedeemCode: (raw: string) => Promise<{ ok: boolean; message: string; usedCount: number; totalCount: number }> | { ok: boolean; message: string; usedCount: number; totalCount: number }
  onClose: () => void
}

type ShopTab = 'gacha' | ShopCategory
type ShopFilter = 'all' | 'unowned' | 'equipped'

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
  isOnlineAuthed = false,
  shop,
  currentTheme,
  muted,
  canClaimRelief,
  reliefCountdown,
  redeemedCount,
  onBuy,
  onEquip,
  onRollGacha,
  onClaimRelief,
  onRedeemCode,
  onClose,
}: Props) {
  const [tab, setTab] = useState<ShopTab>('win_fx')
  const [filter, setFilter] = useState<ShopFilter>('all')
  const [lastPulls, setLastPulls] = useState<GachaPullOutcome[] | null>(null)
  const [gachaAnimOutcomes, setGachaAnimOutcomes] = useState<GachaPullOutcome[] | null>(null)
  const [codeInput, setCodeInput] = useState('')
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [shopBusy, setShopBusy] = useState(false)
  const [shopError, setShopError] = useState<string | null>(null)

  // Live visual preview states
  const [previewWinFx, setPreviewWinFx] = useState<ActiveFx | null>(null)
  const [previewSlam, setPreviewSlam] = useState<{ skin: SlamFxSkin; label: string; id: number } | null>(null)
  const [previewSqueeze, setPreviewSqueeze] = useState<SqueezeFxSkin | null>(null)
  const [previewVoiceBubble, setPreviewVoiceBubble] = useState<{ sender: string; text: string; id: number } | null>(
    null,
  )
  const [previewBossCard, setPreviewBossCard] = useState<ShopItem | null>(null)
  const [previewFrost, setPreviewFrost] = useState<number>(0.35)
  const [previewVisual, setPreviewVisual] = useState<{
    title: string
    felt: TableTheme
    tileSkin: TileFaceSkin
  } | null>(null)

  const seqRef = useRef(1)
  const timersRef = useRef<number[]>([])

  const clearPreviewTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t))
    timersRef.current = []
  }

  useEffect(() => {
    return () => clearPreviewTimers()
  }, [])

  const schedule = (fn: () => void, ms: number) => {
    const t = window.setTimeout(fn, ms)
    timersRef.current.push(t)
  }

  const isOwned = (item: ShopItem) =>
    (!item.gachaOnly && !item.bundleRootId && item.price === 0) ||
    shop.owned.includes(item.id) ||
    (item.bundleRootId ? shop.owned.includes(item.bundleRootId) : false)
  const isEquipped = (item: ShopItem) => {
    if (item.category === 'win_fx') return shop.equippedWinFx === item.value
    if (item.category === 'tile_skin') return shop.equippedTileSkin === item.value
    if (item.category === 'slam_fx') return shop.equippedSlamFx === item.value
    if (item.category === 'squeeze_fx') return shop.equippedSqueezeFx === item.value
    if (item.category === 'boss_ai') return shop.equippedBossAi === item.value
    if (item.category === 'theme') return currentTheme === item.value
    return false
  }

  const items =
    tab === 'gacha'
      ? []
      : sortShopItems(SHOP_ITEMS.filter((i) => i.category === tab)).filter((i) => {
          if (filter === 'unowned') return !isOwned(i)
          if (filter === 'equipped') return isEquipped(i)
          return true
        })

  const switchTab = (next: ShopTab) => {
    setTab(next)
    setPreviewVisual(null)
    setPreviewBossCard(null)
    setPreviewVoiceBubble(null)
    setShopError(null)
    clearPreviewTimers()
  }

  const handleBuyClick = async (item: ShopItem) => {
    if (shopBusy) return
    setShopBusy(true)
    setShopError(null)
    try {
      const res = await onBuy(item)
      if (res && !res.ok && res.error) {
        setShopError(res.error)
      }
    } finally {
      setShopBusy(false)
    }
  }

  const handlePull = async (count: 1 | 10) => {
    if (shopBusy) return
    setShopBusy(true)
    setShopError(null)
    try {
      const raw = await onRollGacha(count)
      const outcomes = Array.isArray(raw) ? raw : raw?.outcomes ?? null
      const err = !Array.isArray(raw) && raw?.error ? raw.error : null
      if (err) setShopError(err)
      if (outcomes) {
        setLastPulls(outcomes)
        setGachaAnimOutcomes(outcomes)
      }
    } finally {
      setShopBusy(false)
    }
  }

  const handleRedeem = async () => {
    if (shopBusy) return
    setShopBusy(true)
    setCodeFeedback(null)
    try {
      const res = await onRedeemCode(codeInput)
      setCodeFeedback({ ok: res.ok, text: res.message })
      if (res.ok) setCodeInput('')
    } finally {
      setShopBusy(false)
    }
  }

  const handlePreview = (item: ShopItem) => {
    clearPreviewTimers()
    setPreviewWinFx(null)
    setPreviewSlam(null)
    setPreviewSqueeze(null)
    setPreviewVoiceBubble(null)
    setPreviewBossCard(null)
    setPreviewVisual(null)

    const id = seqRef.current++

    if (item.category === 'win_fx') {
      const skin = item.value as WinFxSkin
      const label =
        skin === 'cosmic_burst'
          ? '🌌 創世星爆 · 預覽！'
          : skin === 'shadow_monarch'
            ? '👑 唔好意思又賺一筆！'
            : skin === 'dragon_ascend'
              ? '🐉 青龍出海 · 預覽！'
              : skin === 'nuke_table'
                ? '☢️ 核爆清枱 · 預覽！'
                : skin === 'golden_rain'
                  ? '💰 黃金暴雨 · 預覽！'
                  : skin === 'bubble_pop'
                    ? '🫧 夢幻彩泡爆發 · 預覽！'
                    : skin === 'sakura_magic'
                      ? '🌸 櫻花魔法變身 · 預覽！'
                      : skin === 'neon_hk'
                        ? '🏮 旺角霓虹爆燈 · 預覽！'
                        : skin === 'cyber_overload'
                          ? '🤖 駭客過載爆破 · 預覽！'
                          : skin === 'ink_taiji'
                            ? '🐉 水墨太極破陣 · 預覽！'
                            : skin === 'casino_jackpot'
                              ? '🎰 籌碼瀑布 Jackpot · 預覽！'
                              : skin === 'lucky_cat'
                                ? '🐱 招財貓爆金巴掌 · 預覽！'
                                : '⚡ 經典紫金天雷！'
      setPreviewWinFx({
        id,
        kind:
          skin === 'cosmic_burst' ||
          skin === 'nuke_table' ||
          skin === 'neon_hk' ||
          skin === 'cyber_overload' ||
          skin === 'ink_taiji' ||
          skin === 'casino_jackpot' ||
          skin === 'lucky_cat'
            ? 'divine_win'
            : 'self_draw',
        label,
        sub: `特效預覽 · ${item.name}`,
        skin,
      })
      if (skin === 'shadow_monarch') {
        const b1 = seqRef.current++
        setPreviewVoiceBubble({ sender: '你', text: '唔好意思又賺一筆！', id: b1 })
        speakCantonese('唔好意思又賺一筆', muted)
        afterCurrentVoiceEnds(
          1500,
          () => {
            const b2 = seqRef.current++
            setPreviewVoiceBubble({ sender: '👑 大牌雀聖', text: '叻啦叻啦，微臣董超先行告退！', id: b2 })
            speakCantonese('叻啦叻啦，微臣董超先行告退！', muted, DEEP_MALE_VOICE)
            schedule(() => setPreviewVoiceBubble((cur) => (cur?.id === b2 ? null : cur)), 3800)
          },
          3050,
        )
      }
      schedule(() => setPreviewWinFx((cur) => (cur?.id === id ? null : cur)), 3350)
    } else if (item.category === 'slam_fx') {
      const skin = item.value as SlamFxSkin
      const label =
        skin === 'duck'
          ? '🦆 你 撳爆尖叫鴨！（預覽）'
          : skin === 'bubble_heart'
            ? '🫧 你 拍出泡泡心心！（預覽）'
            : skin === 'fire'
              ? '🔥 你 烈火翻枱！（預覽）'
              : skin === 'thor'
                ? '⚡ 你 雷神劈枱！（預覽）'
                : skin === 'parlor_bell'
                  ? '🔔 你 拍響麻雀館銅鐘！（預覽）'
                  : skin === 'emp_pulse'
                    ? '📡 你 釋放 EMP 震波！（預覽）'
                    : skin === 'buddha_palm'
                      ? '🖐️ 你 使出如來神掌！（預覽）'
                      : skin === 'gold_bars'
                        ? '🪙 你 All-In 砸金磚！（預覽）'
                        : skin === 'cha_chaan_teng'
                          ? '🧋 你 飛出菠蘿油凍檸茶！（預覽）'
                          : skin === 'crystal_xmas'
                            ? '❄️ 你 擊出冰晶寒霜震波！（預覽）'
                            : '💥 你 狠狠拍枱！（預覽）'
      setPreviewSlam({ skin, label, id })
      playTableSlamSound(muted, skin)
      schedule(
        () => setPreviewSlam((cur) => (cur?.id === id ? null : cur)),
        skin === 'crystal_xmas' ? 680 : skin === 'thor' || skin === 'buddha_palm' ? 1560 : 1380,
      )
    } else if (item.category === 'squeeze_fx') {
      setPreviewSqueeze(item.value as SqueezeFxSkin)
    } else if (item.category === 'theme') {
      setPreviewVisual({
        title: `${item.icon} 牌枱預覽：${item.name}`,
        felt: item.value as TableTheme,
        tileSkin: item.value === 'crystal_xmas' ? 'crystal_xmas' : shop.equippedTileSkin,
      })
    } else if (item.category === 'tile_skin') {
      setPreviewVisual({
        title: `${item.icon} 牌面預覽：${item.name}`,
        felt: item.value === 'crystal_xmas' ? 'crystal_xmas' : currentTheme,
        tileSkin: item.value as TileFaceSkin,
      })
    } else if (item.category === 'boss_ai') {
      const text = item.previewVoice ?? item.name
      setPreviewBossCard(item)
      setPreviewVoiceBubble({ sender: `${item.icon} ${item.name}`, text, id })
      speakCantonese(text, muted, item.previewDeepMale ? DEEP_MALE_VOICE : undefined)
      schedule(() => setPreviewVoiceBubble((cur) => (cur?.id === id ? null : cur)), 4200)
    } else if (item.category === 'voice_pack') {
      const lines = item.phrases && item.phrases.length > 0 ? item.phrases : [item.previewVoice ?? item.name]
      const playLine = (idx: number) => {
        const line = lines[idx]
        const bid = seqRef.current++
        setPreviewVoiceBubble({ sender: `${item.icon} ${item.name} (${idx + 1}/${lines.length})`, text: line, id: bid })
        speakCantonese(line, muted, item.previewDeepMale ? DEEP_MALE_VOICE : undefined)
        afterCurrentVoiceEnds(
          900,
          () => {
            if (idx + 1 < lines.length) {
              playLine(idx + 1)
            } else {
              const ai = pickAiChatReply(0, false, line, shop.equippedBossAi)
              const rid = seqRef.current++
              setPreviewVoiceBubble({
                sender: `AI 回嘴 · ${ai.persona.icon} ${ai.persona.name}`,
                text: ai.text,
                id: rid,
              })
              speakCantonese(ai.text, muted, ai.deepMale ? DEEP_MALE_VOICE : undefined)
              schedule(() => setPreviewVoiceBubble((cur) => (cur?.id === rid ? null : cur)), 3600)
            }
          },
          2600,
        )
      }
      playLine(0)
    }
  }

  return (
    <div className="backdrop" onClick={onClose}>
      {/* Fullscreen 60fps Starry Mahjong Gacha Animation + SSR Live Preview */}
      {gachaAnimOutcomes && (
        <GachaAnimModal
          outcomes={gachaAnimOutcomes}
          muted={muted}
          onFinish={() => setGachaAnimOutcomes(null)}
        />
      )}

      {/* Full-screen Win FX live preview above Shop Modal */}
      {previewWinFx && (
        <div className="shop-fx-preview-stage" onClick={(e) => { e.stopPropagation(); setPreviewWinFx(null) }}>
          <ActionFxOverlay fx={previewWinFx} muted={muted} onSkip={() => setPreviewWinFx(null)} />
        </div>
      )}

      {/* Interactive Squeeze Draw live preview above Shop Modal */}
      {previewSqueeze && (
        <SqueezeDrawModal
          tile={31}
          isLan={false}
          muted={muted}
          skin={previewSqueeze}
          previewMode
          onClosePreview={() => setPreviewSqueeze(null)}
          onRevealWin={() => setPreviewSqueeze(null)}
        />
      )}

      {/* Slam FX 60fps Canvas + dark backdrop + toast preview */}
      {previewSlam && (
        <div
          className="shop-fx-preview-stage"
          onClick={(e) => {
            e.stopPropagation()
            setPreviewSlam(null)
          }}
        >
          {previewSlam.skin === 'crystal_xmas' ? (
            <CrystalXmasSlamCanvas key={previewSlam.id} muted={muted} />
          ) : (
            <SlamFxCanvas key={previewSlam.id} skin={previewSlam.skin} />
          )}
          <div
            className={`slam-banner-toast slam-${previewSlam.skin} shop-preview-toast`}
            data-testid="shop-slam-preview"
          >
            {previewSlam.label}
          </div>
        </div>
      )}

      {/* Voice / Boss preview bubble */}
      {previewVoiceBubble && (
        <div className="chat-bubble-toast shop-preview-toast" data-testid="shop-voice-preview">
          <span className="chat-bubble-sender">💬 {previewVoiceBubble.sender}：</span>
          <span>{previewVoiceBubble.text}</span>
        </div>
      )}

      <div
        className={`settings-modal shop-modal ${previewSlam ? (previewSlam.skin === 'thor' ? 'shake-slam-thor' : 'shake-slam') : ''}`}
        data-testid="shop-modal"
        role="dialog"
        aria-label="水晶商城"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <div className="shop-head">
          <h2 style={{ margin: 0 }}>
            🛒 水晶商城 {isOnlineAuthed && <span className="small" style={{ opacity: 0.85, fontWeight: 600 }}>（🌐 Online 伺服器認證）</span>}
          </h2>
          <div className="shop-balance">
            <span>💎 {crystals.toLocaleString()} {isOnlineAuthed ? 'Online 水晶' : '單機水晶'}</span>
            {!isOnlineAuthed && crystals < 200 && (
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
          {isOnlineAuthed
            ? '已登入 Online 帳號：所有商城購買、扭蛋同兌換碼均由雲端伺服器驗證並同步到你嘅帳號！'
            : '贏牌＋24小時簽到儲水晶！登入 Online 帳號即可於雲端伺服器認證商城永久保存皮膚同特效！'}
        </p>

        {shopError && (
          <div className="error small" style={{ marginBottom: 8 }}>
            {shopError}
          </div>
        )}

        {/* Server-Verified Promo Code Bar */}
        <div className="shop-redeem-bar" data-testid="shop-redeem-bar">
          <div className="shop-redeem-head">
            <span>
              🎁 官方禮品兌換碼（{isOnlineAuthed ? '🌐 伺服器即時驗證發放' : '🔐 需先登入 Online 帳號兌換'}）
            </span>
            {!isOnlineAuthed && (
              <span className="shop-redeem-count">
                未登入 Online
              </span>
            )}
          </div>
          <div className="shop-redeem-row">
            <input
              type="text"
              value={codeInput}
              disabled={shopBusy || (!isOnlineAuthed && redeemedCount >= REDEEM_PER_USER_LIMIT)}
              onChange={(e) => setCodeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRedeem()
              }}
              placeholder={isOnlineAuthed ? '輸入官方兌換碼（如 WELCOME2026）' : '請先登入 Online 帳號使用兌換碼'}
              data-testid="shop-redeem-input"
            />
            <button
              type="button"
              className="primary small"
              disabled={shopBusy || !codeInput.trim()}
              onClick={() => void handleRedeem()}
              data-testid="shop-redeem-btn"
            >
              {shopBusy ? '驗證中…' : '兌換'}
            </button>
          </div>
          {codeFeedback && (
            <div className={`small ${codeFeedback.ok ? 'up' : 'down'}`} style={{ marginTop: 4, fontWeight: 700 }}>
              {codeFeedback.text}
            </div>
          )}
        </div>

        {/* Inline Live Animated Table Felt & Tile Skin Preview Stage */}
        {previewVisual && (
          <div
            className="shop-visual-preview"
            data-felt={previewVisual.felt}
            data-tile-skin={previewVisual.tileSkin}
            data-testid="shop-visual-preview"
          >
            <TableThemeCanvas
              theme={previewVisual.felt}
              preview
              tableFrostIntensity={previewVisual.felt === 'crystal_xmas' ? previewFrost : 0}
            />
            <div className="shop-visual-preview-head">
              <strong>{previewVisual.title}</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {previewVisual.felt === 'crystal_xmas' && (
                  <>
                    <button
                      type="button"
                      className={previewFrost < 0.2 ? 'small primary' : 'small'}
                      onClick={() => setPreviewFrost(0)}
                    >
                      靜謐
                    </button>
                    <button
                      type="button"
                      className={previewFrost >= 0.2 && previewFrost < 0.8 ? 'small primary' : 'small'}
                      onClick={() => setPreviewFrost(0.55)}
                    >
                      聽牌寒霜
                    </button>
                    <button
                      type="button"
                      className={previewFrost >= 0.8 ? 'small primary' : 'small'}
                      onClick={() => setPreviewFrost(1)}
                    >
                      食糊極霜
                    </button>
                  </>
                )}
                <button type="button" className="small" onClick={() => setPreviewVisual(null)}>
                  ✕ 收起
                </button>
              </div>
            </div>
            <div className="shop-visual-preview-tiles">
              <Tile size="lg" faceDown />
              <Tile tile={27} size="lg" />
              <Tile tile={32} size="lg" />
              <Tile tile={31} size="lg" highlight />
            </div>
          </div>
        )}

        {/* Boss Character Aura Portrait Preview Card */}
        {previewBossCard && (
          <div className={`shop-boss-preview rarity-${previewBossCard.rarity}`} data-testid="shop-boss-preview">
            <div className="shop-boss-aura" />
            <div className="shop-boss-avatar">{previewBossCard.icon}</div>
            <div className="shop-boss-meta">
              <strong>{previewBossCard.name}</strong>
              <div className="small" style={{ opacity: 0.9 }}>{previewBossCard.desc}</div>
              {previewBossCard.previewVoice && (
                <div className="small" style={{ color: '#fde047', marginTop: 3 }}>
                  「{previewBossCard.previewVoice}」
                </div>
              )}
            </div>
            <button type="button" className="small" onClick={() => setPreviewBossCard(null)}>
              ✕
            </button>
          </div>
        )}

        <div className="shop-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'shop-tab active' : 'shop-tab'}
              onClick={() => switchTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Filter pills for non-gacha categories */}
        {tab !== 'gacha' && (
          <div className="shop-filter-row" data-testid="shop-filter-row">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'unowned', label: '未擁有' },
                { id: 'equipped', label: '已裝備' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={filter === f.id ? 'shop-filter-pill on' : 'shop-filter-pill'}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {/* GACHA MACHINE TAB */}
        {tab === 'gacha' ? (
          <div className="gacha-shop-box" data-testid="shop-gacha-box">
            <div className="gacha-banner">
              <div style={{ fontSize: 20, fontWeight: 900 }}>🎰 星空麻雀扭蛋機（保底升級）</div>
              <div className="small" style={{ opacity: 0.92, marginTop: 4 }}>
                全場 <strong>SSR / 神話</strong>（旺角霓虹、駭客過載、水墨太極、籌碼 777、3D 招財貓、如來神掌、創世星爆等）通通入池！中 SSR / 神話即播 <strong>七彩雷電偽裝反轉＋60fps 實機 Preview</strong>！
              </div>
              <div className="small" style={{ opacity: 0.88, marginTop: 4 }}>
                🎲 機率：SSR/神話 <strong>12%</strong> · 史詩 <strong>38%</strong> · 精選 <strong>50%</strong>｜<strong>10 連抽 9 折（18,000💎）＋保底必中史詩+</strong>｜重複退還 <strong>50% 原價</strong>（SSR 限定退 4,000💎）
              </div>
              <div className="gacha-pull-btns">
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={shopBusy || crystals < GACHA_SINGLE_COST}
                  onClick={() => void handlePull(1)}
                  data-testid="gacha-pull-1"
                >
                  🎲 單抽（💎 {GACHA_SINGLE_COST.toLocaleString()}）
                </button>
                <button
                  type="button"
                  className="gacha-five-btn"
                  disabled={shopBusy || crystals < GACHA_TEN_COST}
                  onClick={() => void handlePull(10)}
                  data-testid="gacha-pull-10"
                >
                  ✨ 十連抽（💎 {GACHA_TEN_COST.toLocaleString()} · 9折保底）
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
              const rar = RARITY_TAG[item.rarity]
              const previewLabel =
                item.category === 'voice_pack' || item.category === 'boss_ai'
                  ? '▶ 試聽'
                  : item.category === 'theme' || item.category === 'tile_skin'
                    ? '👁️ 預覽'
                    : '▶ 試睇動畫'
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
                    <button
                      type="button"
                      className="shop-preview-btn"
                      onClick={() => handlePreview(item)}
                      title="即時預覽效果"
                      data-testid={`shop-preview-${item.id}`}
                    >
                      {previewLabel}
                    </button>
                    {item.category === 'voice_pack' ? (
                      owned ? (
                        <span className="shop-badge on">✅ 已加入聊天</span>
                      ) : (
                        <button
                          type="button"
                          className="small shop-buy-btn"
                          disabled={shopBusy || !canAfford}
                          onClick={() => void handleBuyClick(item)}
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
                    ) : item.bundleRootId ? (
                      <button type="button" className="small" onClick={() => setTab('theme')}>
                        ❄️ 前往旗艦全套
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="small shop-buy-btn"
                        disabled={shopBusy || !canAfford}
                        onClick={() => void handleBuyClick(item)}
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
