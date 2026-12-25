import type { TableTheme } from './prefs'

export type WinFxSkin =
  | 'default'
  | 'dragon_ascend'
  | 'nuke_table'
  | 'shadow_monarch'
  | 'golden_rain'
  | 'cosmic_burst'
  | 'bubble_pop'
  | 'sakura_magic'
export type TileFaceSkin = 'default' | 'imperial_jade' | 'obsidian_gold' | 'sakura_pearl'
export type SlamFxSkin = 'default' | 'duck' | 'fire' | 'thor' | 'bubble_heart'
export type SqueezeFxSkin = 'default' | 'flame' | 'blackhole' | 'dragon'
export type BossAiId = 'default' | 'landlady' | 'assassin' | 'god'
export type ShopCategory =
  | 'win_fx'
  | 'voice_pack'
  | 'slam_fx'
  | 'squeeze_fx'
  | 'boss_ai'
  | 'theme'
  | 'tile_skin'

export type ShopRarity = 'common' | 'epic' | 'mythic' | 'ssr'

export interface ShopItem {
  id: string
  category: ShopCategory
  name: string
  icon: string
  desc: string
  price: number
  rarity: ShopRarity
  /** Value applied when equipped. */
  value: string
  /** Phrases unlocked when this voice_pack is owned. */
  phrases?: string[]
  /** Sample line spoken when user taps "▶ 預覽／試聽". */
  previewVoice?: string
  previewDeepMale?: boolean
  /** True if exclusive to the Gacha machine (cannot be bought directly). */
  gachaOnly?: boolean
  swatch?: string
}

export const SHOP_ITEMS: ShopItem[] = [
  // 1. Exclusive Win FX Skins
  {
    id: 'fx_default',
    category: 'win_fx',
    name: '經典雷電裂枱',
    icon: '⚡',
    desc: '預設港式電光裂枱特效',
    price: 0,
    rarity: 'common',
    value: 'default',
  },
  {
    id: 'fx_dragon_ascend',
    category: 'win_fx',
    name: '天龍降世',
    icon: '🐉',
    desc: '翠金盤龍衝天光柱＋龍嘯和弦，霸氣全場！',
    price: 1200,
    rarity: 'common',
    value: 'dragon_ascend',
  },
  {
    id: 'fx_golden_rain',
    category: 'win_fx',
    name: '黃金暴雨',
    icon: '💰',
    desc: '漫天金元寶＋金幣雨飄落＋叮噹發財連響！',
    price: 1500,
    rarity: 'common',
    value: 'golden_rain',
  },
  {
    id: 'fx_nuke_table',
    category: 'win_fx',
    name: '核爆牌枱',
    icon: '☢️',
    desc: '烈日核爆強光＋橙紅衝擊波＋極限碎枱震屏！',
    price: 2200,
    rarity: 'epic',
    value: 'nuke_table',
  },
  {
    id: 'fx_shadow_monarch',
    category: 'win_fx',
    name: '暗影君王・唔好意思又賺一筆',
    icon: '👑',
    desc: '獨家專屬！食糊自動講「唔好意思又賺一筆」，AI用雄厚男聲回「叻啦叻啦，微臣董超先行告退！」',
    price: 2500,
    rarity: 'epic',
    value: 'shadow_monarch',
    previewVoice: '唔好意思又賺一筆！叻啦叻啦，微臣董超先行告退！',
    previewDeepMale: true,
  },
  {
    id: 'fx_bubble_pop',
    category: 'win_fx',
    name: '夢幻彩泡爆發',
    icon: '🫧',
    desc: '彩虹肥皂泡從底湧上＋中心巨型彩泡「啵！」爆開，濺出滿屏彩虹水珠同閃星！',
    price: 1600,
    rarity: 'common',
    value: 'bubble_pop',
  },
  {
    id: 'fx_sakura_magic',
    category: 'win_fx',
    name: '櫻花魔法變身',
    icon: '🌸',
    desc: '粉紅魔法陣展開＋光絲旋渦衝天光柱＋漫天粉紅心心同櫻花花瓣雨！',
    price: 3200,
    rarity: 'epic',
    value: 'sakura_magic',
  },
  {
    id: 'fx_cosmic_burst',
    category: 'win_fx',
    name: '創世星爆（SSR 扭蛋限定）',
    icon: '🌌',
    desc: '扭蛋機限定神話級！銀河超新星大爆炸＋星塵雨＋全場震懾！',
    price: 0,
    rarity: 'ssr',
    value: 'cosmic_burst',
    gachaOnly: true,
  },

  // 2. Exclusive Voice Packs (unlock into Quick Chat list!)
  {
    id: 'vp_hk_classic',
    category: 'voice_pack',
    name: '港產經典金句包',
    icon: '🎬',
    desc: '解鎖 3 句港產神級語錄入快速聊天清單＋AI 專屬回嘴！',
    price: 1200,
    rarity: 'common',
    value: 'vp_hk_classic',
    phrases: ['我一秒鐘幾十萬上落', '唔好同我講耶穌', '做人冇公關食得屎'],
    previewVoice: '我一秒鐘幾十萬上落！',
  },
  {
    id: 'vp_rich',
    category: 'voice_pack',
    name: '富豪炫富包',
    icon: '💰',
    desc: '解鎖 3 句土豪串嘴語錄入快速聊天清單＋AI 專屬回嘴！',
    price: 1500,
    rarity: 'common',
    value: 'vp_rich',
    phrases: ['錢唔係問題，問題係你冇錢', '今晚全場我請，但你哋找數', '贏到數錢數到手軟'],
    previewVoice: '今晚全場我請，但你哋找數！',
  },
  {
    id: 'vp_sweet_princess',
    category: 'voice_pack',
    name: '甜美千金粵語包',
    icon: '💖',
    desc: '解鎖 3 句港式傲嬌可愛廣東話，每句都配 3 種唔同 AI 獨立爆笑回覆！',
    price: 1500,
    rarity: 'common',
    value: 'vp_sweet_princess',
    phrases: [
      '人哋唔小心又食糊啦，唔好嬲豬呀～',
      '打咁慢嘅，人哋敷完面膜都未到我！',
      '呢隻牌好靚呀，唔捨得打俾你呀嘛～',
    ],
    previewVoice: '人哋唔小心又食糊啦，唔好嬲豬呀～',
  },
  {
    id: 'vp_shadow',
    category: 'voice_pack',
    name: '暗影中二病包',
    icon: '🗡️',
    desc: '解鎖 3 句暗影霸氣語錄入快速聊天清單！',
    price: 2200,
    rarity: 'epic',
    value: 'vp_shadow',
    phrases: ['凡人，跪低迎接天雷吧', '呢張牌已經寫咗你個名', '全場已經入咗我嘅領域'],
    previewVoice: '全場已經入咗我嘅領域！',
  },

  // 3. Exclusive Table Slam FX (LAN synced!)
  {
    id: 'slam_default',
    category: 'slam_fx',
    name: '經典重擊拍枱',
    icon: '💥',
    desc: '預設重低音木枱拍擊＋麻雀牌震散聲',
    price: 0,
    rarity: 'common',
    value: 'default',
  },
  {
    id: 'slam_duck',
    category: 'slam_fx',
    name: '尖叫膠鴨拍枱',
    icon: '🦆',
    desc: '搞笑滿分！拍枱變成尖叫膠鴨仔聲＋全房黃鴨震屏（LAN 同步）',
    price: 900,
    rarity: 'common',
    value: 'duck',
  },
  {
    id: 'slam_bubble_heart',
    category: 'slam_fx',
    name: '泡泡心心拍枱',
    icon: '🫧',
    desc: '巨型粉紅愛心氣泡砸落「啵！」爆開＋漫天彩虹泡泡同飛舞心心（LAN 同步）',
    price: 1400,
    rarity: 'common',
    value: 'bubble_heart',
  },
  {
    id: 'slam_fire',
    category: 'slam_fx',
    name: '烈火翻枱',
    icon: '🔥',
    desc: '火海爆鳴衝擊波＋熾焰震屏，全房感受你嘅怒火（LAN 同步）',
    price: 2400,
    rarity: 'epic',
    value: 'fire',
  },
  {
    id: 'slam_thor',
    category: 'slam_fx',
    name: '雷神劈枱（神話）',
    icon: '⚡',
    desc: '神話級天雷直劈麻雀枱＋電光暴鳴＋極限震動（LAN 同步）',
    price: 5500,
    rarity: 'mythic',
    value: 'thor',
  },

  // 4. Exclusive Squeeze Draw (甩牌) Skins
  {
    id: 'sq_default',
    category: 'squeeze_fx',
    name: '經典暗金甩牌',
    icon: '✋',
    desc: '預設深紫暗金邊框搓牌光環',
    price: 0,
    rarity: 'common',
    value: 'default',
  },
  {
    id: 'sq_flame',
    category: 'squeeze_fx',
    name: '烈焰燃燒甩牌',
    icon: '🔥',
    desc: '赤紅熔岩烈焰牌背＋熾熱搓牌光環',
    price: 1400,
    rarity: 'common',
    value: 'flame',
  },
  {
    id: 'sq_blackhole',
    category: 'squeeze_fx',
    name: '黑洞星雲甩牌',
    icon: '🌌',
    desc: '深空引力漩渦黑洞牌背＋神秘電紫光環',
    price: 2800,
    rarity: 'epic',
    value: 'blackhole',
  },
  {
    id: 'sq_dragon',
    category: 'squeeze_fx',
    name: '金龍纏繞甩牌（神話）',
    icon: '🐉',
    desc: '神話級帝皇金龍翡翠牌背＋萬丈金光搓牌氣場！',
    price: 6000,
    rarity: 'mythic',
    value: 'dragon',
  },

  // 5. Hidden Boss AI Opponents (Invite to table!)
  {
    id: 'boss_default',
    category: 'boss_ai',
    name: '大牌雀聖（預設）',
    icon: '👑',
    desc: '預設對家 AI 對手',
    price: 0,
    rarity: 'common',
    value: 'default',
  },
  {
    id: 'boss_landlady',
    category: 'boss_ai',
    name: '包租婆（隱藏 Boss）',
    icon: '👵',
    desc: '邀請包租婆坐對面！自帶獅吼功港式鬧人廣東話語音',
    price: 1800,
    rarity: 'common',
    value: 'landlady',
    previewVoice: '唔交租仲喺度打麻雀？快啲打牌啦！',
  },
  {
    id: 'boss_assassin',
    category: 'boss_ai',
    name: '暗影刺客（隱藏 Boss）',
    icon: '🥷',
    desc: '邀請冷酷暗影刺客坐對面！低沉冷血殺氣語音',
    price: 3200,
    rarity: 'epic',
    value: 'assassin',
    previewVoice: '你嘅破綻，我已經睇穿晒。',
    previewDeepMale: true,
  },
  {
    id: 'boss_god',
    category: 'boss_ai',
    name: '賭神高進（神話 Boss）',
    icon: '🕶️',
    desc: '神話級賭神親臨對面！雄厚男聲＋朱古力賭神氣場',
    price: 6800,
    rarity: 'mythic',
    value: 'god',
    previewVoice: '俾塊朱古力我，呢舖我已經睇透晒你副牌！',
    previewDeepMale: true,
  },

  // 6. Premium Table Themes
  {
    id: 'theme_cyber_hk',
    category: 'theme',
    name: '九龍賽博霓虹',
    icon: '🌃',
    desc: '香港雨夜紫粉霓虹招牌光暈枱面＋賽博電路牌背',
    price: 1000,
    rarity: 'common',
    value: 'cyber_hk' satisfies TableTheme,
    swatch: '#3b0764',
  },
  {
    id: 'theme_starry_galaxy',
    category: 'theme',
    name: '銀河星海',
    icon: '🌌',
    desc: '深空星塵藍紫星雲枱面＋星辰琉璃牌背',
    price: 1400,
    rarity: 'common',
    value: 'starry_galaxy' satisfies TableTheme,
    swatch: '#172554',
  },
  {
    id: 'theme_imperial_gold',
    category: 'theme',
    name: '紫禁皇朝金殿',
    icon: '🏯',
    desc: '皇室深紅絲絨＋鎏金祥雲枱面＋御用龍紋金背',
    price: 2000,
    rarity: 'epic',
    value: 'imperial_gold' satisfies TableTheme,
    swatch: '#7f1d1d',
  },
  {
    id: 'theme_royal_violet',
    category: 'theme',
    name: '紫晶皇室玫瑰',
    icon: '💜',
    desc: '高貴深紫絲絨＋飄浮紫水晶碎片＋柔和紫金玫瑰星塵微光',
    price: 2400,
    rarity: 'epic',
    value: 'royal_violet' satisfies TableTheme,
    swatch: '#4c1d95',
  },

  // 7. Exclusive Tile Face Skins
  {
    id: 'tile_default',
    category: 'tile_skin',
    name: '經典象牙白',
    icon: '🀄',
    desc: '傳統清脆象牙白麻雀牌面',
    price: 0,
    rarity: 'common',
    value: 'default',
  },
  {
    id: 'tile_sakura_pearl',
    category: 'tile_skin',
    name: '櫻花貝母牌',
    icon: '🌸',
    desc: '淡粉珍珠貝母光澤牌面，優雅護眼',
    price: 1100,
    rarity: 'common',
    value: 'sakura_pearl',
  },
  {
    id: 'tile_imperial_jade',
    category: 'tile_skin',
    name: '翡翠玉石牌',
    icon: '🟢',
    desc: '溫潤淡翡翠玉石質感牌面，富貴吉祥',
    price: 1400,
    rarity: 'common',
    value: 'imperial_jade',
  },
  {
    id: 'tile_obsidian_gold',
    category: 'tile_skin',
    name: '黑曜鎏金牌',
    icon: '🖤',
    desc: '暗黑曜石牌面＋鎏金邊框，至尊暗影限定質感！',
    price: 2600,
    rarity: 'epic',
    value: 'obsidian_gold',
  },
]

export interface ShopStore {
  owned: string[]
  equippedWinFx: WinFxSkin
  equippedTileSkin: TileFaceSkin
  equippedSlamFx: SlamFxSkin
  equippedSqueezeFx: SqueezeFxSkin
  equippedBossAi: BossAiId
  /** Pity counter toward guaranteed SSR/Mythic at 10 pulls (0..9). */
  gachaPity: number
}

const KEY_SHOP = 'wo_duk_zi_shop_v1'
const DEFAULT_OWNED = ['fx_default', 'tile_default', 'slam_default', 'sq_default', 'boss_default']

export function loadShopStore(): ShopStore {
  try {
    const raw = localStorage.getItem(KEY_SHOP)
    if (!raw) {
      return {
        owned: [...DEFAULT_OWNED],
        equippedWinFx: 'default',
        equippedTileSkin: 'default',
        equippedSlamFx: 'default',
        equippedSqueezeFx: 'default',
        equippedBossAi: 'default',
        gachaPity: 0,
      }
    }
    const parsed = JSON.parse(raw) as Partial<ShopStore>
    const owned = Array.from(new Set([...DEFAULT_OWNED, ...(Array.isArray(parsed.owned) ? parsed.owned : [])]))
    return {
      owned,
      equippedWinFx: (parsed.equippedWinFx as WinFxSkin) || 'default',
      equippedTileSkin: (parsed.equippedTileSkin as TileFaceSkin) || 'default',
      equippedSlamFx: (parsed.equippedSlamFx as SlamFxSkin) || 'default',
      equippedSqueezeFx: (parsed.equippedSqueezeFx as SqueezeFxSkin) || 'default',
      equippedBossAi: (parsed.equippedBossAi as BossAiId) || 'default',
      gachaPity: typeof parsed.gachaPity === 'number' && Number.isFinite(parsed.gachaPity) ? Math.max(0, Math.min(9, Math.floor(parsed.gachaPity))) : 0,
    }
  } catch {
    return {
      owned: [...DEFAULT_OWNED],
      equippedWinFx: 'default',
      equippedTileSkin: 'default',
      equippedSlamFx: 'default',
      equippedSqueezeFx: 'default',
      equippedBossAi: 'default',
      gachaPity: 0,
    }
  }
}

export function saveShopStore(store: ShopStore): void {
  try {
    localStorage.setItem(KEY_SHOP, JSON.stringify(store))
  } catch {
    // ignore
  }
}

/** Return all extra quick-chat phrases unlocked by owned Voice Packs. */
export function unlockedVoicePackPhrases(store: ShopStore): { packName: string; icon: string; phrases: string[] }[] {
  return SHOP_ITEMS.filter((i) => i.category === 'voice_pack' && store.owned.includes(i.id) && i.phrases?.length).map(
    (i) => ({ packName: i.name, icon: i.icon, phrases: i.phrases! }),
  )
}

export const GACHA_SINGLE_COST = 2000
export const GACHA_TEN_COST = 20000
export const GACHA_DUP_REFUND = 1000

export interface GachaPullOutcome {
  item: ShopItem
  isDuplicate: boolean
  refund: number
  isSsrOrMythic: boolean
}

/** Roll 1 or 10 gacha pulls with 10-pull guaranteed SSR/Mythic pity and 500-crystal duplicate refund! */
export function rollGacha(
  store: ShopStore,
  count: 1 | 10,
): { nextStore: ShopStore; outcomes: GachaPullOutcome[]; totalRefund: number } {
  const ssrPool = SHOP_ITEMS.filter((i) => i.rarity === 'ssr' || i.rarity === 'mythic')
  const epicPool = SHOP_ITEMS.filter((i) => i.rarity === 'epic')
  const commonPool = SHOP_ITEMS.filter((i) => i.rarity === 'common' && i.price > 0)

  const ownedSet = new Set(store.owned)
  let pity = store.gachaPity
  const outcomes: GachaPullOutcome[] = []
  let totalRefund = 0

  const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]

  for (let k = 0; k < count; k++) {
    pity += 1
    let item: ShopItem
    const r = Math.random()
    if (pity >= 10 || r < 0.14) {
      // Prioritize unowned SSR/Mythic first on pity!
      const unownedSsr = ssrPool.filter((i) => !ownedSet.has(i.id))
      item = unownedSsr.length > 0 ? pickOne(unownedSsr) : pickOne(ssrPool)
      pity = 0
    } else if (r < 0.45) {
      item = pickOne(epicPool)
    } else {
      item = pickOne(commonPool)
    }

    const isDuplicate = ownedSet.has(item.id)
    const refund = isDuplicate ? GACHA_DUP_REFUND : 0
    if (isDuplicate) {
      totalRefund += refund
    } else {
      ownedSet.add(item.id)
    }
    outcomes.push({
      item,
      isDuplicate,
      refund,
      isSsrOrMythic: item.rarity === 'ssr' || item.rarity === 'mythic',
    })
  }

  return {
    nextStore: { ...store, owned: Array.from(ownedSet), gachaPity: pity },
    outcomes,
    totalRefund,
  }
}

// ===== Limited 6-Ticket 1,000,000-Diamond Gift Codes =====
export const REDEEM_REWARD = 1_000_000
const KEY_REDEEMED_CODES = 'mahjong_redeemed_codes_v1'

/** 6 limited-edition VIP gift codes (normalized without hyphen/spaces). */
const VALID_GIFT_CODES = [
  'WODUK8816',
  'WODUK9327',
  'WODUK6458',
  'WODUK7192',
  'WODUK5083',
  'WODUK3749',
] as const

export const REDEEM_TOTAL_LIMIT = VALID_GIFT_CODES.length
export const REDEEM_PER_USER_LIMIT = 1

function normalizeGiftCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '')
}

export function loadRedeemedCodes(): string[] {
  try {
    const raw = localStorage.getItem(KEY_REDEEMED_CODES)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string')
  } catch {
    return []
  }
}

export function redeemGiftCode(
  rawInput: string,
):
  | { ok: true; reward: number; usedCount: number; totalCount: number }
  | { ok: false; reason: string; usedCount: number; totalCount: number } {
  const used = loadRedeemedCodes()
  if (used.length >= REDEEM_PER_USER_LIMIT) {
    return {
      ok: false,
      reason: '⚠️ 每人最多只可兌換 1 張 100 萬鑽石禮品碼，你已經領取過啦！',
      usedCount: used.length,
      totalCount: REDEEM_PER_USER_LIMIT,
    }
  }
  const code = normalizeGiftCode(rawInput)
  if (!code) {
    return { ok: false, reason: '請先輸入兌換碼！', usedCount: used.length, totalCount: REDEEM_PER_USER_LIMIT }
  }
  if (!(VALID_GIFT_CODES as readonly string[]).includes(code)) {
    return { ok: false, reason: '❌ 無效兌換碼，請檢查有冇打錯字。', usedCount: used.length, totalCount: REDEEM_PER_USER_LIMIT }
  }
  if (used.includes(code)) {
    return {
      ok: false,
      reason: '⚠️ 呢張兌換碼已經換領過。',
      usedCount: used.length,
      totalCount: REDEEM_PER_USER_LIMIT,
    }
  }
  const nextUsed = [...used, code]
  try {
    localStorage.setItem(KEY_REDEEMED_CODES, JSON.stringify(nextUsed))
  } catch {
    // ignore
  }
  return { ok: true, reward: REDEEM_REWARD, usedCount: nextUsed.length, totalCount: REDEEM_PER_USER_LIMIT }
}


