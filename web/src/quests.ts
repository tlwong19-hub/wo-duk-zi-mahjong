import { SHOP_ITEMS } from './shop'
import type { PlayerStats } from './playerProfile'

export type QuestMetric =
  | 'totalHands'
  | 'wins'
  | 'selfDraws'
  | 'highestFaan'
  | 'bestWinStreak'
  | 'onlineHands'
  | 'onlineWins'
  | 'hasCheckin'
  | 'paidCosmeticsCount'
  | 'completedOtherQuests'

export interface QuestTierInfo {
  id: 1 | 2 | 3 | 4 | 5
  key: string
  label: string
  shortLabel: string
  pool: number
}

export interface QuestItem {
  id: string
  tier: 1 | 2 | 3 | 4 | 5
  title: string
  desc: string
  metric: QuestMetric
  target: number
  reward: number
}

export interface QuestStatusRow {
  id: string
  progress: number
  target: number
  completed: boolean
  claimed: boolean
  claimable: boolean
}

export interface QuestsResponse {
  ok: boolean
  quests: QuestStatusRow[]
  claimedQuests: string[]
  totalClaimedReward: number
  claimableCount: number
  totalPool: number
  error?: string
}

export const QUEST_TOTAL_POOL = 30000

export const QUEST_TIERS: QuestTierInfo[] = [
  { id: 1, key: 'starter', label: '新手啟程', shortLabel: '新手', pool: 2500 },
  { id: 2, key: 'regular', label: '雀館常客', shortLabel: '常客', pool: 4000 },
  { id: 3, key: 'pro', label: '牌桌高手', shortLabel: '高手', pool: 6000 },
  { id: 4, key: 'master', label: '雀壇宗師', shortLabel: '宗師', pool: 7500 },
  { id: 5, key: 'legend', label: '傳說雀神', shortLabel: '雀神', pool: 10000 },
]

/**
 * Canonical 30-Quest Catalog mirrored 100% from online-server/questCatalog.js.
 * Exact Total Pool = 30,000 Online Crystals.
 */
export const QUEST_CATALOG: QuestItem[] = [
  // Tier 1: 新手啟程 (2,500)
  { id: 'q01_first_hand', tier: 1, title: '初試啼聲', desc: '完成第 1 局對局', metric: 'totalHands', target: 1, reward: 300 },
  { id: 'q02_first_checkin', tier: 1, title: '每日打卡', desc: '完成 1 次雲端每日簽到', metric: 'hasCheckin', target: 1, reward: 300 },
  { id: 'q03_first_win', tier: 1, title: '開張大吉', desc: '累計食糊 1 次', metric: 'wins', target: 1, reward: 400 },
  { id: 'q04_first_self_draw', tier: 1, title: '摸牌有運', desc: '完成 1 次自摸食糊', metric: 'selfDraws', target: 1, reward: 500 },
  { id: 'q05_first_online', tier: 1, title: '踏入雀館', desc: '完成 1 局 Online 對戰', metric: 'onlineHands', target: 1, reward: 500 },
  { id: 'q06_first_shop', tier: 1, title: '換件新衫', desc: '擁有 1 件付費商城外觀（直購或扭蛋）', metric: 'paidCosmeticsCount', target: 1, reward: 500 },

  // Tier 2: 雀館常客 (4,000)
  { id: 'q07_hands_10', tier: 2, title: '熱身完畢', desc: '累計完成 10 局對局', metric: 'totalHands', target: 10, reward: 500 },
  { id: 'q08_wins_5', tier: 2, title: '小試牛刀', desc: '累計食糊 5 次', metric: 'wins', target: 5, reward: 600 },
  { id: 'q09_faan_5', tier: 2, title: '中牌發威', desc: '單局食出 5 番或以上', metric: 'highestFaan', target: 5, reward: 700 },
  { id: 'q10_streak_2', tier: 2, title: '梅開二度', desc: '達成 2 連勝', metric: 'bestWinStreak', target: 2, reward: 700 },
  { id: 'q11_online_5', tier: 2, title: '線上常客', desc: '累計完成 5 局 Online 對戰', metric: 'onlineHands', target: 5, reward: 700 },
  { id: 'q12_self_draw_5', tier: 2, title: '右手磁鐵', desc: '累計自摸 5 次', metric: 'selfDraws', target: 5, reward: 800 },

  // Tier 3: 牌桌高手 (6,000)
  { id: 'q13_hands_30', tier: 3, title: '雀館熟客', desc: '累計完成 30 局對局', metric: 'totalHands', target: 30, reward: 900 },
  { id: 'q14_wins_15', tier: 3, title: '越戰越勇', desc: '累計食糊 15 次', metric: 'wins', target: 15, reward: 1000 },
  { id: 'q15_online_wins_5', tier: 3, title: '線上初捷', desc: 'Online 對戰累計食糊 5 次', metric: 'onlineWins', target: 5, reward: 1000 },
  { id: 'q16_faan_7', tier: 3, title: '氣勢如虹', desc: '單局食出 7 番或以上', metric: 'highestFaan', target: 7, reward: 1000 },
  { id: 'q17_streak_3', tier: 3, title: '連中三元', desc: '達成 3 連勝', metric: 'bestWinStreak', target: 3, reward: 1000 },
  { id: 'q18_shop_5', tier: 3, title: '造型達人', desc: '累計擁有 5 件付費商城外觀', metric: 'paidCosmeticsCount', target: 5, reward: 1100 },

  // Tier 4: 雀壇宗師 (7,500)
  { id: 'q19_hands_100', tier: 4, title: '百戰老將', desc: '累計完成 100 局對局', metric: 'totalHands', target: 100, reward: 1100 },
  { id: 'q20_wins_40', tier: 4, title: '橫掃牌枱', desc: '累計食糊 40 次', metric: 'wins', target: 40, reward: 1200 },
  { id: 'q21_self_draw_20', tier: 4, title: '自摸專家', desc: '累計自摸 20 次', metric: 'selfDraws', target: 20, reward: 1200 },
  { id: 'q22_online_hands_30', tier: 4, title: '連線狂熱', desc: '累計完成 30 局 Online 對戰', metric: 'onlineHands', target: 30, reward: 1200 },
  { id: 'q23_faan_8', tier: 4, title: '滿糊威震', desc: '單局食出 8 番或以上（滿糊）', metric: 'highestFaan', target: 8, reward: 1400 },
  { id: 'q24_streak_5', tier: 4, title: '五連斬將', desc: '達成 5 連勝', metric: 'bestWinStreak', target: 5, reward: 1400 },

  // Tier 5: 傳說雀神 (10,000)
  { id: 'q25_online_wins_25', tier: 5, title: '線上霸主', desc: 'Online 對戰累計食糊 25 次', metric: 'onlineWins', target: 25, reward: 1500 },
  { id: 'q26_self_draw_50', tier: 5, title: '狂暴自摸王', desc: '累計自摸 50 次', metric: 'selfDraws', target: 50, reward: 1500 },
  { id: 'q27_faan_10', tier: 5, title: '爆棚神牌', desc: '單局食出 10 番或以上（爆棚／例牌）', metric: 'highestFaan', target: 10, reward: 1600 },
  { id: 'q28_wins_100', tier: 5, title: '百勝雀聖', desc: '累計食糊 100 次', metric: 'wins', target: 100, reward: 1600 },
  { id: 'q29_hands_300', tier: 5, title: '終極長勝將', desc: '累計完成 300 局對局', metric: 'totalHands', target: 300, reward: 1800 },
  { id: 'q30_master_all', tier: 5, title: '雀神大滿貫', desc: '完成其餘全部 29 個任務', metric: 'completedOtherQuests', target: 29, reward: 2000 },
]

const PAID_ROOT_IDS = new Set(
  SHOP_ITEMS.filter((item) => !item.bundleRootId && (item.price > 0 || item.gachaOnly)).map((item) => item.id),
)

export function countPaidCosmeticsLocal(ownedCosmetics: string[]): number {
  const seen = new Set<string>()
  for (const id of ownedCosmetics) {
    if (PAID_ROOT_IDS.has(id)) seen.add(id)
  }
  return seen.size
}

/**
 * Preview quest progress for unauthenticated guests using local PlayerStats.
 * Guests cannot claim Online crystals until signed in with Google.
 */
export function computeGuestQuestStatuses(
  stats: PlayerStats,
  ownedCosmetics: string[],
  hasCheckin = false,
): QuestsResponse {
  const metrics: Record<QuestMetric, number> = {
    totalHands: Math.max(0, stats.totalHands || 0),
    wins: Math.max(0, stats.wins || 0),
    selfDraws: Math.max(0, stats.selfDraws || 0),
    highestFaan: Math.max(0, stats.highestFaan || 0),
    bestWinStreak: Math.max(0, stats.bestWinStreak || 0),
    onlineHands: Math.max(0, stats.onlineHands || 0),
    onlineWins: Math.max(0, stats.onlineWins || 0),
    hasCheckin: hasCheckin ? 1 : 0,
    paidCosmeticsCount: countPaidCosmeticsLocal(ownedCosmetics),
    completedOtherQuests: 0,
  }

  const quests: QuestStatusRow[] = QUEST_CATALOG.map((q) => {
    const progress = Math.min(q.target, Math.max(0, Math.floor(metrics[q.metric] || 0)))
    const completed = progress >= q.target
    return {
      id: q.id,
      progress,
      target: q.target,
      completed,
      claimed: false,
      claimable: completed,
    }
  })

  return {
    ok: true,
    quests,
    claimedQuests: [],
    totalClaimedReward: 0,
    claimableCount: quests.filter((q) => q.claimable).length,
    totalPool: QUEST_TOTAL_POOL,
  }
}
