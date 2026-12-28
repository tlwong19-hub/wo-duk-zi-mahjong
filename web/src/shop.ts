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
  | 'neon_hk'
  | 'cyber_overload'
  | 'ink_taiji'
  | 'casino_jackpot'
  | 'lucky_cat'
  | 'crystal_xmas'
export type TileFaceSkin = 'default' | 'imperial_jade' | 'obsidian_gold' | 'sakura_pearl' | 'crystal_xmas'
export type SlamFxSkin =
  | 'default'
  | 'duck'
  | 'fire'
  | 'thor'
  | 'bubble_heart'
  | 'parlor_bell'
  | 'emp_pulse'
  | 'buddha_palm'
  | 'gold_bars'
  | 'cha_chaan_teng'
  | 'crystal_xmas'
export type SqueezeFxSkin = 'default' | 'flame' | 'blackhole' | 'dragon' | 'sword_qi'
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
  /** If set, this item is unlocked together when purchasing the specified flagship bundle item ID. */
  bundleRootId?: string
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
  {
    id: 'fx_neon_hk',
    category: 'win_fx',
    name: '旺角霓虹爆燈',
    icon: '🏮',
    desc: '香港復古霓虹！紅藍綠霓虹燈牌全場閃爆＋夜雨流光衝擊波！',
    price: 8800,
    rarity: 'ssr',
    value: 'neon_hk',
  },
  {
    id: 'fx_cyber_overload',
    category: 'win_fx',
    name: '駭客過載・全息爆破',
    icon: '🤖',
    desc: 'Cyberpunk 2099！數碼故障撕裂＋青紫雷射掃描＋全息數據大爆發！',
    price: 9800,
    rarity: 'ssr',
    value: 'cyber_overload',
  },
  {
    id: 'fx_ink_taiji',
    category: 'win_fx',
    name: '水墨太極破陣',
    icon: '🐉',
    desc: '功夫武俠宗師！黑白金毛筆墨龍掃屏＋巨型鎏金「胡」字印章蓋落！',
    price: 10800,
    rarity: 'ssr',
    value: 'ink_taiji',
  },
  {
    id: 'fx_casino_jackpot',
    category: 'win_fx',
    name: '籌碼瀑布・Jackpot 777',
    icon: '🎰',
    desc: '澳門豪門賭神！紅黑金籌碼瀑布＋777 霓虹狂閃＋金幣瘋狂彈跳！',
    price: 10800,
    rarity: 'ssr',
    value: 'casino_jackpot',
  },
  {
    id: 'fx_lucky_cat',
    category: 'win_fx',
    name: '3D 土豪純金巨型招財貓',
    icon: '🐱',
    desc: '旗艦級真 3D WebGL 實時建模！純金招財貓高空墜落震碎牌枱＋囂張眨眼招手＋3D 翻滾金元寶金幣噴泉！',
    price: 12800,
    rarity: 'ssr',
    value: 'lucky_cat',
  },
  {
    id: 'fx_crystal_xmas',
    category: 'win_fx',
    name: '冰晶聖誕・3 級雪花食糊（旗艦套裝）',
    icon: '❄️',
    desc: '購買「冰晶聖誕 · 奢華雪殿」全套解鎖！按番數自動切換 3 級 Swarovski 切面雪花爆發、香檳箔光字體與散景星芒！',
    price: 0,
    rarity: 'ssr',
    value: 'crystal_xmas',
    bundleRootId: 'theme_crystal_xmas',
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
    desc: '解鎖 3 句暗影霸氣語錄入快速聊天清單＋AI 專屬吐槽回嘴！',
    price: 2200,
    rarity: 'epic',
    value: 'vp_shadow',
    phrases: ['凡人，跪低迎接天雷吧', '呢張牌已經寫咗你個名', '全場已經入咗我嘅領域'],
    previewVoice: '全場已經入咗我嘅領域！',
  },
  {
    id: 'vp_hk_parlor',
    category: 'voice_pack',
    name: '屋邨師奶／雀館老鬼包',
    icon: '🏮',
    desc: '地道九龍雀館對白！解鎖 3 句貼地廣東話＋AI 專屬爆笑回嘴！',
    price: 3000,
    rarity: 'epic',
    value: 'voice_hk_parlor',
    phrases: [
      '喂！行快兩步啦，雀館就打烊喇！',
      '咪再摸啦，隻牌畀你摸到甩色呀！',
      '三姑六婆都知你做緊清一色啦！',
    ],
    previewVoice: '喂！行快兩步啦，雀館就打烊喇！',
  },
  {
    id: 'vp_cha_chaan',
    category: 'voice_pack',
    name: '茶記伙記搞笑包',
    icon: '🧋',
    desc: '港式茶餐廳惡搞語錄！解鎖 3 句茶記金句＋AI 專屬回嘴！',
    price: 2600,
    rarity: 'epic',
    value: 'voice_cha_chaan',
    phrases: [
      '靚仔，凍檸茶少甜走冰，順便出銃啦！',
      '菠蘿油新鮮出爐，你副牌就凍過水！',
      '伙記！呢位師兄叫糊叫到茶都涼晒！',
    ],
    previewVoice: '靚仔，凍檸茶少甜走冰，順便出銃啦！',
  },

  // 3. Exclusive Table Slam FX (LAN & Online synced!)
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
    desc: '搞笑滿分！拍枱變成尖叫膠鴨仔聲＋全房黃鴨震屏（LAN / Online 同步）',
    price: 900,
    rarity: 'common',
    value: 'duck',
  },
  {
    id: 'slam_bubble_heart',
    category: 'slam_fx',
    name: '泡泡心心拍枱',
    icon: '🫧',
    desc: '巨型粉紅愛心氣泡砸落「啵！」爆開＋漫天彩虹泡泡同飛舞心心（LAN / Online 同步）',
    price: 1400,
    rarity: 'common',
    value: 'bubble_heart',
  },
  {
    id: 'slam_fire',
    category: 'slam_fx',
    name: '烈火翻枱',
    icon: '🔥',
    desc: '火海爆鳴衝擊波＋熾焰震屏，全房感受你嘅怒火（LAN / Online 同步）',
    price: 2400,
    rarity: 'epic',
    value: 'fire',
  },
  {
    id: 'slam_thor',
    category: 'slam_fx',
    name: '雷神劈枱（神話）',
    icon: '⚡',
    desc: '神話級天雷直劈麻雀枱＋電光暴鳴＋極限震動（LAN / Online 同步）',
    price: 5500,
    rarity: 'mythic',
    value: 'thor',
  },
  {
    id: 'slam_parlor_bell',
    category: 'slam_fx',
    name: '麻雀館拍鐘震枱',
    icon: '🔔',
    desc: '香港懷舊銅鐘噹一聲拍落＋霓虹衝擊波震動全枱（LAN / Online 同步）',
    price: 3200,
    rarity: 'epic',
    value: 'parlor_bell',
  },
  {
    id: 'slam_emp_pulse',
    category: 'slam_fx',
    name: 'EMP 電磁脈衝震波',
    icon: '📡',
    desc: 'Cyberpunk 重低音電磁波擴散＋青紫數碼干擾掃描線（LAN / Online 同步）',
    price: 3500,
    rarity: 'epic',
    value: 'emp_pulse',
  },
  {
    id: 'slam_buddha_palm',
    category: 'slam_fx',
    name: '如來神掌・震碎八方',
    icon: '🖐️',
    desc: 'SSR 功夫宗師級！萬丈金光巨掌由天而降印落牌枱＋地裂金紋狂震！',
    price: 6800,
    rarity: 'ssr',
    value: 'buddha_palm',
  },
  {
    id: 'slam_gold_bars',
    category: 'slam_fx',
    name: 'All-In 砸金磚',
    icon: '🪙',
    desc: '澳門豪門霸氣！一疊純金磚同籌碼重擊牌枱＋金花四濺（LAN / Online 同步）',
    price: 3800,
    rarity: 'epic',
    value: 'gold_bars',
  },
  {
    id: 'slam_cha_chaan_teng',
    category: 'slam_fx',
    name: '菠蘿油飛彈／凍檸茶爆冰',
    icon: '🧋',
    desc: '茶記惡搞必備！熱辣辣菠蘿油＋凍檸茶冰塊爆裂砸枱（LAN / Online 同步）',
    price: 2800,
    rarity: 'epic',
    value: 'cha_chaan_teng',
  },
  {
    id: 'slam_crystal_xmas',
    category: 'slam_fx',
    name: '冰晶聖誕・寒霜震波拍枱（旗艦套裝）',
    icon: '🧊',
    desc: '購買「冰晶聖誕 · 奢華雪殿」全套解鎖！三拍式 Hitstop 冰晶衝擊波＋附近麻雀牌距離彈跳＋雙段瓷牌水晶音效！',
    price: 0,
    rarity: 'ssr',
    value: 'crystal_xmas',
    bundleRootId: 'theme_crystal_xmas',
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
  {
    id: 'sq_sword_qi',
    category: 'squeeze_fx',
    name: '劍氣開牌',
    icon: '⚔️',
    desc: '武俠青金劍氣隨搓牌力度暴漲，開牌一刻劍光斬出！',
    price: 3600,
    rarity: 'epic',
    value: 'sword_qi',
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
    id: 'theme_emerald',
    category: 'theme',
    name: '經典墨綠（預設）',
    icon: '🟩',
    desc: '傳統港式麻雀絨布綠＋翠綠牌背，一鍵還原預設牌枱！',
    price: 0,
    rarity: 'common',
    value: 'emerald' satisfies TableTheme,
    swatch: '#1d5c43',
  },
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
  {
    id: 'theme_neon_rain_hk',
    category: 'theme',
    name: '九龍霓虹夜雨枱',
    icon: '🏮',
    desc: '旺角霓虹燈倒影＋動態雨絲水波紋枱面，港味十足！',
    price: 2800,
    rarity: 'epic',
    value: 'neon_rain_hk' satisfies TableTheme,
    swatch: '#1e1b4b',
  },
  {
    id: 'theme_cyber_matrix',
    category: 'theme',
    name: '賽博電路矩陣枱',
    icon: '🤖',
    desc: 'Cyberpunk 2099 高科脈衝電路網格＋青紫數據流光束',
    price: 3200,
    rarity: 'epic',
    value: 'cyber_matrix' satisfies TableTheme,
    swatch: '#082f49',
  },
  {
    id: 'theme_macau_vip',
    category: 'theme',
    name: '澳門 VIP 翡翠金邊枱',
    icon: '🎰',
    desc: '澳門豪門貴賓廳！翡翠絲絨枱面＋流動金箔射燈',
    price: 3500,
    rarity: 'epic',
    value: 'macau_vip' satisfies TableTheme,
    swatch: '#064e3b',
  },
  {
    id: 'theme_crystal_xmas',
    category: 'theme',
    name: '冰晶聖誕 · 奢華雪殿（SSR 旗艦全套）',
    icon: '❄️',
    desc: '永久上架 SSR 旗艦全套！一次解鎖【午夜天鵝絨香檳金牌枱＋三層切面水晶牌面/視差雪花牌背＋三拍冰晶拍枱＋3 級雪花食糊＋冬日八音盒 BGM】，裝備即自動聯動並支援自由混搭！',
    price: 18000,
    rarity: 'ssr',
    value: 'crystal_xmas' satisfies TableTheme,
    swatch: '#162C52',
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
  {
    id: 'tile_crystal_xmas',
    category: 'tile_skin',
    name: '冰晶聖誕・珠光琺瑯水晶牌（旗艦套裝）',
    icon: '💎',
    desc: '購買「冰晶聖誕 · 奢華雪殿」全套解鎖！緞面珠光象牙白高可讀牌面＋紅寶石/祖母綠/皇家藍琺瑯字色＋三層冰透牌側與斜向掃光！',
    price: 0,
    rarity: 'ssr',
    value: 'crystal_xmas',
    bundleRootId: 'theme_crystal_xmas',
  },
]

export interface ShopStore {
  owned: string[]
  equippedWinFx: WinFxSkin
  equippedTileSkin: TileFaceSkin
  equippedSlamFx: SlamFxSkin
  equippedSqueezeFx: SqueezeFxSkin
  equippedBossAi: BossAiId
  /** Legacy field preserved for localStorage compatibility (gacha uses pure RNG). */
  gachaPity: number
}

const KEY_SHOP = 'wo_duk_zi_shop_v1'
const DEFAULT_OWNED = ['fx_default', 'tile_default', 'slam_default', 'sq_default', 'boss_default', 'theme_emerald']

export const RARITY_ORDER: Record<ShopRarity, number> = {
  common: 0,
  epic: 1,
  mythic: 2,
  ssr: 3,
}

/** Canonical Crystal Shop sorting: free default first → rarity (common→epic→mythic→ssr) → price asc. */
export function sortShopItems(items: ShopItem[]): ShopItem[] {
  return [...items].sort((a, b) => {
    const aFree = !a.gachaOnly && a.price === 0 ? 0 : 1
    const bFree = !b.gachaOnly && b.price === 0 ? 0 : 1
    if (aFree !== bFree) return aFree - bFree
    const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]
    if (rDiff !== 0) return rDiff
    if (a.price !== b.price) return a.price - b.price
    return a.name.localeCompare(b.name, 'zh-Hant')
  })
}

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
    const rawOwned = new Set([...DEFAULT_OWNED, ...(Array.isArray(parsed.owned) ? parsed.owned : [])])
    if (rawOwned.has('theme_crystal_xmas')) {
      rawOwned.add('tile_crystal_xmas')
      rawOwned.add('slam_crystal_xmas')
      rawOwned.add('fx_crystal_xmas')
    }
    const owned = Array.from(rawOwned)
    return {
      owned,
      equippedWinFx: (parsed.equippedWinFx as string) === 'starlight_walnut' ? 'default' : (parsed.equippedWinFx as WinFxSkin) || 'default',
      equippedTileSkin: (parsed.equippedTileSkin as TileFaceSkin) || 'default',
      equippedSlamFx: (parsed.equippedSlamFx as string) === 'starlight_walnut' ? 'default' : (parsed.equippedSlamFx as SlamFxSkin) || 'default',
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
export const GACHA_TEN_COST = 18000 // 10% bundle discount (saves 2,000💎)
export const GACHA_DUP_REFUND = 1000 // Legacy constant; actual refund uses proportional 50% below

/** Proportional duplicate refund = 50% of item price (4,000💎 for gacha-exclusive SSR). */
export function getShopDupRefund(item: ShopItem): number {
  if (item.gachaOnly) return 4000
  return Math.max(400, Math.round(item.price * 0.5))
}

export interface GachaPullOutcome {
  item: ShopItem
  isDuplicate: boolean
  refund: number
  isSsrOrMythic: boolean
}

/** Roll 1 or 10 gacha pulls: 12% SSR/Mythic, 38% Epic, 50% Common, 10-pull guarantees ≥1 Epic+, 50% proportional dup refund. */
export function rollGacha(
  store: ShopStore,
  count: 1 | 10,
): { nextStore: ShopStore; outcomes: GachaPullOutcome[]; totalRefund: number } {
  const ssrPool = SHOP_ITEMS.filter(
    (i) => (i.rarity === 'ssr' || i.rarity === 'mythic') && !i.bundleRootId && i.id !== 'theme_crystal_xmas',
  )
  const epicPool = SHOP_ITEMS.filter((i) => i.rarity === 'epic')
  const commonPool = SHOP_ITEMS.filter((i) => i.rarity === 'common' && i.price > 0)

  const ownedSet = new Set(store.owned)
  const outcomes: GachaPullOutcome[] = []
  let totalRefund = 0
  let hitEpicPlus = false

  const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]

  for (let k = 0; k < count; k++) {
    let item: ShopItem
    const isPitySlot = count === 10 && k === 9 && !hitEpicPlus
    const r = Math.random()
    if (r < 0.12) {
      item = pickOne(ssrPool)
      hitEpicPlus = true
    } else if (isPitySlot || r < 0.50) {
      item = pickOne(epicPool)
      hitEpicPlus = true
    } else {
      item = pickOne(commonPool)
    }

    const isDuplicate = ownedSet.has(item.id)
    const refund = isDuplicate ? getShopDupRefund(item) : 0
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
    nextStore: { ...store, owned: Array.from(ownedSet), gachaPity: 0 },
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
      reason: '⚠️ 每人最多只可兌換 1 張 100 萬水晶禮品碼，你已經領取過啦！',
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


