import type { TableTheme } from './prefs'

export type WinFxSkin = 'default' | 'dragon_ascend' | 'nuke_table' | 'shadow_monarch' | 'golden_rain'
export type TileFaceSkin = 'default' | 'imperial_jade' | 'obsidian_gold' | 'sakura_pearl'
export type ShopCategory = 'win_fx' | 'theme' | 'tile_skin'

export interface ShopItem {
  id: string
  category: ShopCategory
  name: string
  icon: string
  desc: string
  price: number
  /** Value applied when equipped (for theme: TableTheme id; for win_fx: WinFxSkin; for tile_skin: TileFaceSkin). */
  value: string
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
    value: 'default',
  },
  {
    id: 'fx_dragon_ascend',
    category: 'win_fx',
    name: '天龍降世',
    icon: '🐉',
    desc: '翠金盤龍衝天光柱＋龍嘯和弦，霸氣全場！',
    price: 1200,
    value: 'dragon_ascend',
  },
  {
    id: 'fx_golden_rain',
    category: 'win_fx',
    name: '黃金暴雨',
    icon: '💰',
    desc: '漫天金元寶＋金幣雨飄落＋叮噹發財連響！',
    price: 1500,
    value: 'golden_rain',
  },
  {
    id: 'fx_nuke_table',
    category: 'win_fx',
    name: '核爆牌枱',
    icon: '☢️',
    desc: '烈日核爆強光＋橙紅衝擊波＋極限碎枱震屏！',
    price: 1800,
    value: 'nuke_table',
  },
  {
    id: 'fx_shadow_monarch',
    category: 'win_fx',
    name: '暗影君王・唔好意思又賺一筆',
    icon: '👑',
    desc: '深紫暗影領域＋語音「唔好意思又賺一筆」，AI會用雄厚男聲回「叻啦叻啦，微臣董超先行告退！」',
    price: 2500,
    value: 'shadow_monarch',
  },

  // 2. Premium Table Themes
  {
    id: 'theme_cyber_hk',
    category: 'theme',
    name: '九龍賽博霓虹',
    icon: '🌃',
    desc: '香港雨夜紫粉霓虹招牌光暈枱面＋賽博電路牌背',
    price: 1000,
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
    value: 'starry_galaxy' satisfies TableTheme,
    swatch: '#172554',
  },
  {
    id: 'theme_imperial_gold',
    category: 'theme',
    name: '紫禁皇朝金殿',
    icon: '🏯',
    desc: '皇室深紅絲絨＋鎏金祥雲枱面＋御用龍紋金背',
    price: 1600,
    value: 'imperial_gold' satisfies TableTheme,
    swatch: '#7f1d1d',
  },

  // 3. Exclusive Tile Face Skins
  {
    id: 'tile_default',
    category: 'tile_skin',
    name: '經典象牙白',
    icon: '🀄',
    desc: '傳統清脆象牙白麻雀牌面',
    price: 0,
    value: 'default',
  },
  {
    id: 'tile_sakura_pearl',
    category: 'tile_skin',
    name: '櫻花貝母牌',
    icon: '🌸',
    desc: '淡粉珍珠貝母光澤牌面，優雅護眼',
    price: 1100,
    value: 'sakura_pearl',
  },
  {
    id: 'tile_imperial_jade',
    category: 'tile_skin',
    name: '翡翠玉石牌',
    icon: '🟢',
    desc: '溫潤淡翡翠玉石質感牌面，富貴吉祥',
    price: 1200,
    value: 'imperial_jade',
  },
  {
    id: 'tile_obsidian_gold',
    category: 'tile_skin',
    name: '黑曜鎏金牌',
    icon: '🖤',
    desc: '暗黑曜石牌面＋鎏金邊框，獨自升級限定質感！',
    price: 2000,
    value: 'obsidian_gold',
  },
]

export interface ShopStore {
  owned: string[]
  equippedWinFx: WinFxSkin
  equippedTileSkin: TileFaceSkin
}

const KEY_SHOP = 'wo_duk_zi_shop_v1'
const DEFAULT_OWNED = ['fx_default', 'tile_default']

export function loadShopStore(): ShopStore {
  try {
    const raw = localStorage.getItem(KEY_SHOP)
    if (!raw) {
      return { owned: [...DEFAULT_OWNED], equippedWinFx: 'default', equippedTileSkin: 'default' }
    }
    const parsed = JSON.parse(raw) as Partial<ShopStore>
    const owned = Array.from(new Set([...DEFAULT_OWNED, ...(Array.isArray(parsed.owned) ? parsed.owned : [])]))
    const equippedWinFx = (parsed.equippedWinFx as WinFxSkin) || 'default'
    const equippedTileSkin = (parsed.equippedTileSkin as TileFaceSkin) || 'default'
    return { owned, equippedWinFx, equippedTileSkin }
  } catch {
    return { owned: [...DEFAULT_OWNED], equippedWinFx: 'default', equippedTileSkin: 'default' }
  }
}

export function saveShopStore(store: ShopStore): void {
  try {
    localStorage.setItem(KEY_SHOP, JSON.stringify(store))
  } catch {
    // ignore
  }
}
