import type { GameVariant, GameView } from './api'

export interface AchievementDef {
  id: string
  icon: string
  name: string
  title: string
  category: '通用' | '香港麻雀' | '跑馬仔' | '台灣16張'
  desc: string
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_win',
    icon: '🀄',
    name: '初試啼聲',
    title: '雀壇新星',
    category: '通用',
    desc: '喺對戰模式首次食糊或自摸',
  },
  {
    id: 'self_draw_3',
    icon: '✨',
    name: '摸牌聖手',
    title: '自摸王',
    category: '通用',
    desc: '累計自摸食糊 3 次',
  },
  {
    id: 'streak_3',
    icon: '👑',
    name: '三連霸',
    title: '連莊霸主',
    category: '通用',
    desc: '連續 3 局由你食糊',
  },
  {
    id: 'iron_defense',
    icon: '🛡️',
    name: '鐵壁防禦',
    title: '鐵壁防線',
    category: '通用',
    desc: '連續完成 4 局零出銃',
  },
  {
    id: 'rob_kong',
    icon: '⚔️',
    name: '截殺搶槓',
    title: '搶槓刺客',
    category: '通用',
    desc: '成功搶槓食糊 1 次',
  },
  {
    id: 'veteran_20',
    icon: '🎖️',
    name: '身經百戰',
    title: '麻雀老手',
    category: '通用',
    desc: '累計完成 20 局對戰',
  },
  {
    id: 'all_variants',
    icon: '🌍',
    name: '三棲雀聖',
    title: '三棲雀聖',
    category: '通用',
    desc: '喺香港麻雀、跑馬仔、台灣 16 張各食糊至少 1 局',
  },
  {
    id: 'flush_master',
    icon: '🌊',
    name: '一色宗師',
    title: '清一色宗師',
    category: '香港麻雀',
    desc: '香港麻雀食出清一色或字一色',
  },
  {
    id: 'dragon_wind',
    icon: '🐉',
    name: '三元四喜',
    title: '三元大帝',
    category: '香港麻雀',
    desc: '香港麻雀食出小三元、大三元、小四喜或大四喜',
  },
  {
    id: 'kong_flower',
    icon: '🌸',
    name: '嶺上開花',
    title: '嶺上奇才',
    category: '香港麻雀',
    desc: '香港麻雀槓上開花自摸食糊',
  },
  {
    id: 'limit_god',
    icon: '⚡',
    name: '紫金天雷',
    title: '爆棚雀神',
    category: '香港麻雀',
    desc: '香港麻雀食出爆棚上限番數或十三么／九蓮寶燈／天地人糊',
  },
  {
    id: 'pmz_speed',
    icon: '🚀',
    name: '閃電快槍手',
    title: '極速快槍手',
    category: '跑馬仔',
    desc: '跑馬仔喺牌牆仲剩 ≥ 50 隻牌時極速食糊',
  },
  {
    id: 'pmz_horse_king',
    icon: '🐴',
    name: '一馬當先',
    title: '跑馬仔馬王',
    category: '跑馬仔',
    desc: '跑馬仔單局自摸中 2 隻馬或以上',
  },
  {
    id: 'pmz_kong_tycoon',
    icon: '💸',
    name: '槓錢收割機',
    title: '槓錢大亨',
    category: '跑馬仔',
    desc: '跑馬仔單局靠槓牌淨收 ≥ $30',
  },
  {
    id: 'pmz_big_pot',
    icon: '💰',
    name: '滿載而歸',
    title: '銅鑼灣雀神',
    category: '跑馬仔',
    desc: '跑馬仔單局總結算淨贏 ≥ $60',
  },
  {
    id: 'tw_16_master',
    icon: '🏮',
    name: '寶島大牌',
    title: '寶島雀王',
    category: '台灣16張',
    desc: '台灣 16 張單局食出 ≥ 5 台',
  },
]

export interface PlayerStats {
  handsPlayed: number
  handsWon: number
  selfDraws: number
  dealIns: number
  winStreak: number
  bestWinStreak: number
  safeStreak: number
  maxHkFaan: number
  maxTwTai: number
  maxPmzWin: number
  totalHorsesHit: number
  winsByVariant: Record<GameVariant, number>
}

export interface AchievementStore {
  unlocked: Record<string, number> // achievement id -> timestamp ms
  equippedTitle: string | null
  stats: PlayerStats
  recordedGameIds: string[]
}

const KEY_ACH = 'mahjong_achievements_v1'

const DEFAULT_STATS: PlayerStats = {
  handsPlayed: 0,
  handsWon: 0,
  selfDraws: 0,
  dealIns: 0,
  winStreak: 0,
  bestWinStreak: 0,
  safeStreak: 0,
  maxHkFaan: 0,
  maxTwTai: 0,
  maxPmzWin: 0,
  totalHorsesHit: 0,
  winsByVariant: { hk: 0, paomazai: 0, taiwan: 0, two_player: 0, riichi: 0 },
}

export function loadAchievements(): AchievementStore {
  try {
    const raw = localStorage.getItem(KEY_ACH)
    if (!raw) {
      return { unlocked: {}, equippedTitle: null, stats: { ...DEFAULT_STATS, winsByVariant: { hk: 0, paomazai: 0, taiwan: 0, two_player: 0, riichi: 0 } }, recordedGameIds: [] }
    }
    const parsed = JSON.parse(raw) as Partial<AchievementStore>
    return {
      unlocked: parsed.unlocked && typeof parsed.unlocked === 'object' ? parsed.unlocked : {},
      equippedTitle: typeof parsed.equippedTitle === 'string' ? parsed.equippedTitle : null,
      stats: {
        ...DEFAULT_STATS,
        ...(parsed.stats ?? {}),
        winsByVariant: {
          hk: parsed.stats?.winsByVariant?.hk ?? 0,
          paomazai: parsed.stats?.winsByVariant?.paomazai ?? 0,
          taiwan: parsed.stats?.winsByVariant?.taiwan ?? 0,
          two_player: parsed.stats?.winsByVariant?.two_player ?? 0,
          riichi: parsed.stats?.winsByVariant?.riichi ?? 0,
        },
      },
      recordedGameIds: Array.isArray(parsed.recordedGameIds) ? parsed.recordedGameIds.slice(-200) : [],
    }
  } catch {
    return { unlocked: {}, equippedTitle: null, stats: { ...DEFAULT_STATS, winsByVariant: { hk: 0, paomazai: 0, taiwan: 0, two_player: 0, riichi: 0 } }, recordedGameIds: [] }
  }
}

export function saveAchievements(store: AchievementStore): void {
  try {
    localStorage.setItem(KEY_ACH, JSON.stringify(store))
  } catch {
    // ignore
  }
}

/** Synthesize crisp golden achievement unlock fanfare via Web Audio API. */
export function playAchievementSound(muted: boolean): void {
  if (muted || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    const now = ctx.currentTime
    const notes = [587.33, 739.99, 880.0, 1174.66] // D5 - F#5 - A5 - D6
    notes.forEach((freq, i) => {
      const t = now + i * 0.08
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.24, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.52)
    })
    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1000)
  } catch {
    // ignore
  }
}

/**
 * Evaluate a finished hand against all achievements & stats.
 * Returns `{ store, newlyUnlocked }` without double-counting the same game ID.
 */
export function recordHandForAchievements(
  prev: AchievementStore,
  view: GameView,
): { store: AchievementStore; newlyUnlocked: AchievementDef[] } {
  const r = view.result
  if (!r || prev.recordedGameIds.includes(view.id)) {
    return { store: prev, newlyUnlocked: [] }
  }

  const variant: GameVariant = view.rules.variant ?? 'hk'
  const me = view.human
  const myWin = r.wins.find((w) => w.seat === me) ?? null
  const dealtIn = r.wins.some((w) => !w.self_drawn && w.from === me)

  const stats: PlayerStats = {
    ...prev.stats,
    winsByVariant: { ...prev.stats.winsByVariant },
  }
  stats.handsPlayed += 1

  if (dealtIn) {
    stats.dealIns += 1
    stats.safeStreak = 0
  } else {
    stats.safeStreak += 1
  }

  if (myWin) {
    stats.handsWon += 1
    stats.winsByVariant[variant] = (stats.winsByVariant[variant] ?? 0) + 1
    stats.winStreak += 1
    if (stats.winStreak > stats.bestWinStreak) stats.bestWinStreak = stats.winStreak
    if (myWin.self_drawn) stats.selfDraws += 1

    if (variant === 'hk' && myWin.score.faan > stats.maxHkFaan) {
      stats.maxHkFaan = myWin.score.faan
    }
    if (variant === 'taiwan' && myWin.score.faan > stats.maxTwTai) {
      stats.maxTwTai = myWin.score.faan
    }
  } else {
    stats.winStreak = 0
  }

  const myDelta = r.deltas[me] ?? 0
  if (variant === 'paomazai' && myDelta > stats.maxPmzWin) {
    stats.maxPmzWin = myDelta
  }
  const myKongDelta = r.kong_deltas?.[me] ?? 0
  if (variant === 'paomazai' && r.horses && r.horses.seat === me) {
    stats.totalHorsesHit += r.horses.hits
  }

  const unlocked = { ...prev.unlocked }
  const newlyUnlocked: AchievementDef[] = []
  const now = Date.now()
  const grant = (id: string) => {
    if (!unlocked[id]) {
      unlocked[id] = now
      const def = ACHIEVEMENTS.find((a) => a.id === id)
      if (def) newlyUnlocked.push(def)
    }
  }

  // General achievements
  if (myWin) grant('first_win')
  if (stats.selfDraws >= 3) grant('self_draw_3')
  if (stats.winStreak >= 3) grant('streak_3')
  if (stats.safeStreak >= 4) grant('iron_defense')
  if (myWin?.robbed) grant('rob_kong')
  if (stats.handsPlayed >= 20) grant('veteran_20')
  if (stats.winsByVariant.hk >= 1 && stats.winsByVariant.paomazai >= 1 && stats.winsByVariant.taiwan >= 1) {
    grant('all_variants')
  }

  // HK 13-tile pattern achievements
  if (myWin && variant === 'hk') {
    const patIds = new Set(myWin.score.patterns.map(([p]) => p))
    if (patIds.has(17) || patIds.has(23)) grant('flush_master') // 清一色(#17) / 字一色(#23)
    if (patIds.has(19) || patIds.has(20) || patIds.has(21) || patIds.has(22)) grant('dragon_wind') // 小大三元 / 小大四喜
    if (patIds.has(7) || patIds.has(8)) grant('kong_flower') // 槓上開花(#7) / 槓上槓(#8)
    if (myWin.score.limit || myWin.score.faan >= view.rules.faan_cap) grant('limit_god')
  }

  // Paomazai achievements
  if (variant === 'paomazai') {
    if (myWin && view.observation.wall_remaining >= 50) grant('pmz_speed')
    if (myWin && r.horses && r.horses.seat === me && r.horses.hits >= 2) grant('pmz_horse_king')
    if (myKongDelta >= 30) grant('pmz_kong_tycoon')
    if (myDelta >= 60) grant('pmz_big_pot')
  }

  // Taiwan 16-tile achievements
  if (myWin && variant === 'taiwan' && myWin.score.faan >= 5) {
    grant('tw_16_master')
  }

  // Auto-equip first unlocked title if user hasn't equipped one yet
  let equippedTitle = prev.equippedTitle
  if (!equippedTitle && newlyUnlocked.length > 0) {
    equippedTitle = newlyUnlocked[newlyUnlocked.length - 1].title
  }

  const nextStore: AchievementStore = {
    unlocked,
    equippedTitle,
    stats,
    recordedGameIds: [...prev.recordedGameIds.slice(-199), view.id],
  }
  saveAchievements(nextStore)
  return { store: nextStore, newlyUnlocked }
}
