import { useEffect, useRef, useState } from 'react'
import { pickAiChatReply } from '../aiPersonas'
import type { TableTheme } from '../prefs'
import type { GachaPullOutcome, ShopCategory, ShopItem, ShopStore, SlamFxSkin, SqueezeFxSkin, TileFaceSkin, WinFxSkin } from '../shop'
import {
  SHOP_ITEMS,
  sortShopItems,
} from '../shop'
import { getDefaultShopPricing, getEffectiveItemPrice } from '../shopPricing'
import type { ShopPricingConfig } from '../shopPricing'
import { DEEP_MALE_VOICE, afterCurrentVoiceEnds, playTableSlamSound, speakCantonese } from '../tableFx'
import type { ActiveFx } from './ActionFx'
import { ActionFxOverlay } from './ActionFx'
import { GachaAnimModal } from './GachaAnimModal'
import { SantaSleighSlamCanvas, preloadSantaSleighSlam } from './SantaSleighSlamCanvas'
import { GodotSlamCanvas, ALL_GODOT_SLAMS, isGodotSlam, preloadGodotSlam } from './GodotSlamCanvas'
import { ALL_GODOT_WINS, isGodotWinFx, preloadGodotWinFx } from './GodotWinFxCanvas'
import { ALL_GODOT_SQUEEZES, preloadGodotSqueeze } from './GodotSqueezeCanvas'
import { SlamFxCanvas } from './SlamFxCanvas'
import { SqueezeDrawModal } from './SqueezeDrawModal'
import { TableThemeCanvas } from './TableThemeCanvas'
import type { CrystalWinTier, VfxQuality } from '../skins/registry'
import { Tile } from './Tile'

interface Props {
  crystals: number
  isOnlineAuthed?: boolean
  shop: ShopStore
  shopPricing?: ShopPricingConfig
  currentTheme: TableTheme
  muted: boolean
  quality?: VfxQuality
  reducedMotion?: boolean
  /** Optional read-only preview skin triggered by URL ?previewSkin=... (never writes owned/localStorage). */
  initialPreviewSkin?: string | null
  onBuy: (item: ShopItem) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void
  onEquip: (item: ShopItem) => void
  onRollGacha: (count: 1 | 10) => Promise<{ outcomes: GachaPullOutcome[] | null; error?: string }> | GachaPullOutcome[] | null
  onRedeemCode: (raw: string) => Promise<{ ok: boolean; message: string; usedCount: number; totalCount: number }> | { ok: boolean; message: string; usedCount: number; totalCount: number }
  onOpenOnlineLogin?: () => void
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
  shopPricing,
  currentTheme,
  muted,
  quality = 'high',
  reducedMotion = false,
  initialPreviewSkin = null,
  onBuy,
  onEquip,
  onRollGacha,
  onRedeemCode,
  onOpenOnlineLogin,
  onClose,
}: Props) {
  const activePricing = shopPricing ?? getDefaultShopPricing()
  const singleCost = activePricing.economy.gachaSingleCost
  const tenCost = activePricing.economy.gachaTenCost
  const pityMax = activePricing.economy.gachaSsrPityMax
  const dupRefund = activePricing.economy.gachaOnlyDupRefund
  const [tab, setTab] = useState<ShopTab>(initialPreviewSkin === 'crystal_xmas' ? 'theme' : 'win_fx')
  const [filter, setFilter] = useState<ShopFilter>('all')
  const [lastPulls, setLastPulls] = useState<GachaPullOutcome[] | null>(null)
  const [gachaAnimOutcomes, setGachaAnimOutcomes] = useState<GachaPullOutcome[] | null>(null)
  const [codeInput, setCodeInput] = useState('')
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [shopBusy, setShopBusy] = useState(false)
  const [shopError, setShopError] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'buy'; item: ShopItem }
    | { kind: 'gacha10' }
    | null
  >(null)

  // Live visual preview states
  const [previewWinFx, setPreviewWinFx] = useState<ActiveFx | null>(null)
  const [previewWinTier, setPreviewWinTier] = useState<CrystalWinTier>(3)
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
  } | null>(() =>
    initialPreviewSkin === 'crystal_xmas'
      ? {
          title: '❄️ 只讀預覽：冰晶聖誕 · 奢華雪殿（未解鎖）',
          felt: 'crystal_xmas',
          tileSkin: 'crystal_xmas',
        }
      : null,
  )

  const seqRef = useRef(1)
  const timersRef = useRef<number[]>([])
  const mountedRef = useRef(true)
  const scrollBodyRef = useRef<HTMLDivElement | null>(null)

  const clearPreviewTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t))
    timersRef.current = []
  }

  useEffect(() => {
    if (tab === 'slam_fx') {
      preloadSantaSleighSlam()
      ALL_GODOT_SLAMS.slice(0, 3).forEach((s) => preloadGodotSlam(s))
    } else if (tab === 'win_fx') {
      ALL_GODOT_WINS.slice(0, 3).forEach((w) => preloadGodotWinFx(w))
    } else if (tab === 'squeeze_fx') {
      ALL_GODOT_SQUEEZES.slice(0, 3).forEach((s) => preloadGodotSqueeze(s))
    }
  }, [tab])

  useEffect(() => {
    mountedRef.current = true
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmAction) setConfirmAction(null)
      else if (previewWinFx) setPreviewWinFx(null)
      else if (previewSlam) setPreviewSlam(null)
      else if (previewSqueeze) setPreviewSqueeze(null)
      else if (previewVisual) setPreviewVisual(null)
      else onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      mountedRef.current = false
      window.removeEventListener('keydown', onKeyDown)
      clearPreviewTimers()
    }
  }, [confirmAction, previewWinFx, previewSlam, previewSqueeze, previewVisual, onClose])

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
      if (isGodotWinFx(skin)) preloadGodotWinFx(skin)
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
                                : skin === 'crystal_xmas'
                                  ? '❄️ 冰晶聖誕 · 雪花食糊！'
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
          skin === 'lucky_cat' ||
          skin === 'crystal_xmas'
            ? 'divine_win'
            : 'self_draw',
        label,
        sub: skin === 'crystal_xmas' ? `Tier ${previewWinTier} · ${item.name}` : `特效預覽 · ${item.name}`,
        skin,
        winTier: previewWinTier,
      })
      if (skin === 'shadow_monarch') {
        const b1 = seqRef.current++
        setPreviewVoiceBubble({ sender: '你', text: '唔好意思又賺一筆！', id: b1 })
        speakCantonese('唔好意思又賺一筆', muted)
        afterCurrentVoiceEnds(
          1500,
          () => {
            if (!mountedRef.current) return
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
                            : skin === 'santa_sleigh'
                              ? '🎅 你 騎馴鹿「啪！」撞爆麻雀枱！（預覽）'
                              : '💥 你 狠狠拍枱！（預覽）'
      if (isGodotSlam(skin)) preloadGodotSlam(skin)
      setPreviewSlam({ skin, label, id })
      playTableSlamSound(muted, skin)
      schedule(
        () => setPreviewSlam((cur) => (cur?.id === id ? null : cur)),
        skin === 'thor' || skin === 'buddha_palm' || skin === 'santa_sleigh' ? 1560 : isGodotSlam(skin) ? 1480 : 1380,
      )
    } else if (item.category === 'squeeze_fx') {
      const skin = item.value as SqueezeFxSkin
      preloadGodotSqueeze(skin)
      setPreviewSqueeze(skin)
    } else if (item.category === 'theme') {
      setPreviewVisual({
        title: `${item.icon} 牌枱預覽：${item.name}`,
        felt: item.value as TableTheme,
        tileSkin: item.value === 'crystal_xmas' ? 'crystal_xmas' : shop.equippedTileSkin,
      })
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    } else if (item.category === 'tile_skin') {
      setPreviewVisual({
        title: `${item.icon} 牌面預覽：${item.name}`,
        felt: item.value === 'crystal_xmas' ? 'crystal_xmas' : currentTheme,
        tileSkin: item.value as TileFaceSkin,
      })
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    } else if (item.category === 'boss_ai') {
      const text = item.previewVoice ?? item.name
      setPreviewBossCard(item)
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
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

      {/* High-Cost Purchase Confirmation Modal (18,000-crystal bundle or 10-pull gacha) */}
      {confirmAction && (
        <div
          className="backdrop"
          style={{ zIndex: 2800 }}
          onClick={(e) => {
            e.stopPropagation()
            setConfirmAction(null)
          }}
        >
          <div
            className="settings-modal"
            data-testid="shop-confirm-modal"
            style={{ width: 'min(92vw, 400px)', padding: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px' }}>
              {confirmAction.kind === 'gacha10'
                ? '🎰 確認 10 連抽？'
                : confirmAction.item.id === 'theme_crystal_xmas'
                  ? '💎 確認購買旗艦全套？'
                  : '💎 確認購買商品？'}
            </h3>
            {confirmAction.kind === 'gacha10' ? (
              <p className="small" style={{ lineHeight: 1.55 }}>
                消耗 <strong>{tenCost.toLocaleString()} 💎</strong>（剩餘{' '}
                <strong>{Math.max(0, crystals - tenCost).toLocaleString()} 💎</strong>）。
                <br />
                保底必中史詩+，重複退還 50% 原價（註：<code>crystal_xmas</code> 為直購旗艦，不入扭蛋池）。
              </p>
            ) : (() => {
              const effPrice = getEffectiveItemPrice(confirmAction.item, activePricing)
              const isCrystalBundle = confirmAction.item.id === 'theme_crystal_xmas'
              return (
              <p className="small" style={{ lineHeight: 1.55 }}>
                購買 <strong>{confirmAction.item.name}</strong>：消耗{' '}
                <strong>{effPrice.toLocaleString()} 💎</strong>（剩餘{' '}
                <strong>{Math.max(0, crystals - effPrice).toLocaleString()} 💎</strong>）。
                <br />
                {isCrystalBundle ? (
                  <>
                    購買一次<strong>永久擁有</strong>以下 4 件套：
                    <br />
                    • 午夜天鵝絨香檳金牌枱＋冬日八音盒 BGM
                    <br />
                    • 珠光琺瑯三層水晶牌面＋視差雪花牌背
                    <br />
                    • 三拍冰晶寒霜震波拍枱特效
                    <br />
                    • 3 級 Swarovski 切面雪花食糊特效
                  </>
                ) : (
                  <>{confirmAction.item.desc}</>
                )}
              </p>
              )
            })()}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="small" onClick={() => setConfirmAction(null)}>
                取消
              </button>
              <button
                type="button"
                className="small primary"
                data-testid="shop-confirm-ok"
                disabled={shopBusy}
                onClick={() => {
                  const act = confirmAction
                  setConfirmAction(null)
                  if (act.kind === 'gacha10') void handlePull(10)
                  else void handleBuyClick(act.item)
                }}
              >
                ✅ 確認消費
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen Win FX live preview above Shop Modal */}
      {previewWinFx && (
        <div className="shop-fx-preview-stage" onClick={(e) => { e.stopPropagation(); setPreviewWinFx(null) }}>
          <ActionFxOverlay
            fx={previewWinFx}
            muted={muted}
            quality={quality}
            reducedMotion={reducedMotion}
            onSkip={() => setPreviewWinFx(null)}
          />
        </div>
      )}

      {/* Interactive Squeeze Draw live preview above Shop Modal */}
      {previewSqueeze && (
        <SqueezeDrawModal
          tile={31}
          isLan={false}
          muted={muted}
          skin={previewSqueeze}
          quality={quality}
          reducedMotion={reducedMotion}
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
          {previewSlam.skin === 'santa_sleigh' ? (
            <SantaSleighSlamCanvas
              key={previewSlam.id}
              muted={muted}
              quality={quality}
              reducedMotion={reducedMotion}
              disableTableShake
            />
          ) : isGodotSlam(previewSlam.skin) ? (
            <GodotSlamCanvas
              key={previewSlam.id}
              skin={previewSlam.skin}
              muted={muted}
              quality={quality}
              reducedMotion={reducedMotion}
              disableTableShake
            />
          ) : (
            <SlamFxCanvas key={previewSlam.id} skin={previewSlam.skin} />
          )}
          <div
            className={`slam-banner-toast slam-${previewSlam.skin} shop-preview-toast`}
            data-testid="shop-slam-preview"
          >
            {previewSlam.label}
          </div>
          <div className="fx-skip-hint">輕觸任意位置或按 Esc 關閉預覽</div>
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
        className={`settings-modal shop-modal ${
          previewSlam
            ? previewSlam.skin === 'santa_sleigh'
              ? reducedMotion
                ? ''
                : 'shake-slam-santa'
              : isGodotSlam(previewSlam.skin)
                ? reducedMotion
                  ? ''
                  : 'shake-slam-godot'
                : previewSlam.skin === 'thor'
                  ? 'shake-slam-thor'
                  : 'shake-slam'
            : ''
        }`}
        data-testid="shop-modal"
        role="dialog"
        aria-label="水晶商城"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shop-modal-topbar">
          <div className="shop-head">
            <h2 style={{ margin: 0 }}>
              🛒 水晶商城 {isOnlineAuthed && <span className="small" style={{ opacity: 0.85, fontWeight: 600 }}>（🌐 Online 伺服器認證）</span>}
            </h2>
            <div className="shop-balance">
              {isOnlineAuthed ? (
                <span>💎 {crystals.toLocaleString()} Online 水晶</span>
              ) : (
                <>
                  <span>🔒 需登入使用 Online 水晶</span>
                  {onOpenOnlineLogin && (
                    <button
                      type="button"
                      className="small primary"
                      onClick={onOpenOnlineLogin}
                    >
                      立即登入
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          <button className="close" aria-label="關閉" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="shop-scroll-body" ref={scrollBodyRef} data-testid="shop-scroll-body">
        <p className="muted small" style={{ margin: '4px 0 8px' }}>
          {isOnlineAuthed
            ? '所有商城購買、扭蛋同兌換碼均使用 Online 水晶並由雲端伺服器驗證！單人對戰贏牌及每日簽到亦會累積 Online 水晶。'
            : '所有商城購買、扭蛋同兌換碼統一使用 Online 水晶。登入 Online 帳號後，單人對戰贏牌及每日簽到都可以儲水晶，並雲端永久保存全部皮膚同特效！'}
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
              disabled={shopBusy || !isOnlineAuthed}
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
              disabled={shopBusy || !isOnlineAuthed || !codeInput.trim()}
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
              quality={quality}
              reducedMotion={reducedMotion}
            />
            <div className="shop-visual-preview-head">
              <strong>{previewVisual.title}</strong>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {previewVisual.felt === 'crystal_xmas' && (
                  <>
                    <span className="small muted">牌面結霜預覽：</span>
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
              <Tile tile={0} size="lg" />
              <Tile tile={9} size="lg" />
              <Tile tile={18} size="lg" />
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
                🎲 機率：SSR/神話 <strong>12%</strong> · 史詩 <strong>38%</strong> · 精選 <strong>50%</strong>｜<strong>10 連抽（{tenCost.toLocaleString()}💎）＋保底必中史詩+ · {pityMax} 抽硬保底必中 SSR／神話</strong>｜重複退還 <strong>50% 現價</strong>（SSR 限定退 {dupRefund.toLocaleString()}💎）｜<em>註：《冰晶聖誕》為直購旗艦，不入扭蛋池</em>
              </div>
              <div className="small" style={{ marginTop: 6, color: '#fde047', fontWeight: 800 }}>
                🎯 SSR／神話保底進度：{shop.gachaPity} / {pityMax}
              </div>
              <div className="gacha-pull-btns">
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={shopBusy || !isOnlineAuthed || crystals < singleCost}
                  onClick={() => void handlePull(1)}
                  data-testid="gacha-pull-1"
                >
                  {isOnlineAuthed ? `🎲 單抽（💎 ${singleCost.toLocaleString()}）` : '🔒 登入後單抽'}
                </button>
                <button
                  type="button"
                  className="gacha-five-btn"
                  disabled={shopBusy || !isOnlineAuthed || crystals < tenCost}
                  onClick={() => setConfirmAction({ kind: 'gacha10' })}
                  data-testid="gacha-pull-10"
                >
                  {isOnlineAuthed ? `✨ 十連抽（💎 ${tenCost.toLocaleString()} · 保底）` : '🔒 登入後十連抽'}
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
              const effectivePrice = getEffectiveItemPrice(item, activePricing)
              const isSale = item.price > 0 && !item.gachaOnly && !item.bundleRootId && effectivePrice < item.price
              const canAfford = crystals >= effectivePrice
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
                        {isSale && <span className="shop-sale-tag">🏷️ 特價</span>}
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
                    {item.id === 'fx_crystal_xmas' && (
                      <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                        {([1, 2, 3] as const).map((tier) => (
                          <button
                            key={tier}
                            type="button"
                            className={previewWinTier === tier ? 'shop-filter-pill on' : 'shop-filter-pill'}
                            style={{ padding: '2px 6px', fontSize: 11 }}
                            onClick={() => setPreviewWinTier(tier)}
                          >
                            T{tier}
                          </button>
                        ))}
                      </div>
                    )}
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
                          disabled={shopBusy || !isOnlineAuthed || !canAfford}
                          onClick={() => void handleBuyClick(item)}
                          data-testid={`shop-buy-${item.id}`}
                        >
                          {isSale && <span className="shop-orig-price">{item.price.toLocaleString()}</span>}
                          {isOnlineAuthed ? `💎 ${effectivePrice.toLocaleString()}` : `🔒 登入買 (${effectivePrice.toLocaleString()})`}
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
                      <button
                        type="button"
                        className="small"
                        onClick={() => {
                          setFilter('all')
                          setTab('theme')
                        }}
                      >
                        ❄️ 前往旗艦全套
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="small shop-buy-btn"
                        disabled={shopBusy || !isOnlineAuthed || !canAfford}
                        onClick={() => {
                          if (item.id === 'theme_crystal_xmas' || effectivePrice >= 8000) {
                            setConfirmAction({ kind: 'buy', item })
                          } else {
                            void handleBuyClick(item)
                          }
                        }}
                        data-testid={`shop-buy-${item.id}`}
                      >
                        {isSale && <span className="shop-orig-price">{item.price.toLocaleString()}</span>}
                        {!isOnlineAuthed
                          ? `🔒 登入買 (${effectivePrice.toLocaleString()})`
                          : item.id === 'theme_crystal_xmas'
                            ? `💎 ${effectivePrice.toLocaleString()}（4件永久）`
                            : `💎 ${effectivePrice.toLocaleString()}`}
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
    </div>
  )
}
