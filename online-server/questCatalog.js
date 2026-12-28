'use strict'

const { DEFAULT_OWNED, SHOP_CATALOG } = require('./shopCatalog')

const DEFAULT_OWNED_SET = new Set(DEFAULT_OWNED)
const PAID_ROOT_IDS = new Set(
  SHOP_CATALOG.filter((item) => !DEFAULT_OWNED_SET.has(item.id) && !item.bundleRootId).map((item) => item.id),
)

const QUEST_TOTAL_POOL = 30000

const QUEST_TIERS = [
  { id: 1, key: 'starter', label: '新手啟程', shortLabel: '新手', pool: 2500 },
  { id: 2, key: 'regular', label: '雀館常客', shortLabel: '常客', pool: 4000 },
  { id: 3, key: 'pro', label: '牌桌高手', shortLabel: '高手', pool: 6000 },
  { id: 4, key: 'master', label: '雀壇宗師', shortLabel: '宗師', pool: 7500 },
  { id: 5, key: 'legend', label: '傳說雀神', shortLabel: '雀神', pool: 10000 },
]

/**
 * Canonical server-authoritative 30-Quest Catalog (Exact Total Pool = 30,000 Online Crystals).
 * Must stay 100% synced with web/src/quests.ts.
 */
const QUEST_CATALOG = [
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

const QUEST_BY_ID = new Map(QUEST_CATALOG.map((q) => [q.id, q]))

function countPaidCosmetics(ownedCosmetics) {
  if (!Array.isArray(ownedCosmetics)) return 0
  const seen = new Set()
  for (const id of ownedCosmetics) {
    if (typeof id === 'string' && PAID_ROOT_IDS.has(id)) seen.add(id)
  }
  return seen.size
}

function getQuestMetricValues(userDoc, claimedSet) {
  const qs = userDoc && typeof userDoc.questStats === 'object' && userDoc.questStats ? userDoc.questStats : {}
  const onlineHands = Math.max(Number(qs.onlineHands || 0), Number(userDoc?.handsPlayed || 0))
  const onlineWins = Math.max(Number(qs.onlineWins || 0), Number(userDoc?.wins || 0))
  const totalHands = Math.max(Number(qs.totalHands || 0), onlineHands)
  const wins = Math.max(Number(qs.wins || 0), onlineWins)
  const selfDraws = Number(qs.selfDraws || 0)
  const highestFaan = Number(qs.highestFaan || 0)
  const bestWinStreak = Number(qs.bestWinStreak || 0)
  const hasCheckin = Number(userDoc?.lastCheckinMs || 0) > 0 ? 1 : 0
  const paidCosmeticsCount = countPaidCosmetics(userDoc?.ownedCosmetics)
  let completedOtherQuests = 0
  for (const id of claimedSet) {
    if (id !== 'q30_master_all' && QUEST_BY_ID.has(id)) completedOtherQuests += 1
  }
  return {
    totalHands,
    wins,
    selfDraws,
    highestFaan,
    bestWinStreak,
    onlineHands,
    onlineWins,
    hasCheckin,
    paidCosmeticsCount,
    completedOtherQuests,
  }
}

function computeUserQuestStatuses(userDoc) {
  const rawClaimed = Array.isArray(userDoc?.claimedQuests) ? userDoc.claimedQuests : []
  const claimedSet = new Set(rawClaimed.filter((id) => typeof id === 'string' && QUEST_BY_ID.has(id)))
  const metrics = getQuestMetricValues(userDoc, claimedSet)

  let totalClaimedReward = 0
  let claimableCount = 0

  const quests = QUEST_CATALOG.map((q) => {
    const rawVal = Number(metrics[q.metric] || 0)
    const progress = Math.min(q.target, Math.max(0, Math.floor(rawVal)))
    const completed = progress >= q.target
    const claimed = claimedSet.has(q.id)
    const claimable = completed && !claimed
    if (claimed) totalClaimedReward += q.reward
    if (claimable) claimableCount += 1
    return {
      id: q.id,
      progress,
      target: q.target,
      completed,
      claimed,
      claimable,
    }
  })

  return {
    quests,
    claimedQuests: Array.from(claimedSet),
    totalClaimedReward,
    claimableCount,
    totalPool: QUEST_TOTAL_POOL,
  }
}

/**
 * Determine which quests can be claimed atomically for a single claim or claimAll request.
 * For claimAll, if claiming the remaining non-master quests satisfies q30_master_all,
 * q30_master_all is included in the same atomic batch.
 */
function resolveClaimableQuests(userDoc, { questId, claimAll } = {}) {
  const rawClaimed = Array.isArray(userDoc?.claimedQuests) ? userDoc.claimedQuests : []
  const claimedSet = new Set(rawClaimed.filter((id) => typeof id === 'string' && QUEST_BY_ID.has(id)))
  const toClaim = []

  if (claimAll) {
    const metrics = getQuestMetricValues(userDoc, claimedSet)
    for (const q of QUEST_CATALOG) {
      if (q.id === 'q30_master_all' || claimedSet.has(q.id)) continue
      if (Number(metrics[q.metric] || 0) >= q.target) {
        toClaim.push(q)
        claimedSet.add(q.id)
      }
    }
    const master = QUEST_BY_ID.get('q30_master_all')
    if (master && !claimedSet.has(master.id)) {
      let otherCount = 0
      for (const id of claimedSet) {
        if (id !== 'q30_master_all' && QUEST_BY_ID.has(id)) otherCount += 1
      }
      if (otherCount >= master.target) {
        toClaim.push(master)
        claimedSet.add(master.id)
      }
    }
  } else if (typeof questId === 'string' && QUEST_BY_ID.has(questId)) {
    const q = QUEST_BY_ID.get(questId)
    if (!claimedSet.has(q.id)) {
      const metrics = getQuestMetricValues(userDoc, claimedSet)
      if (Number(metrics[q.metric] || 0) >= q.target) {
        toClaim.push(q)
        claimedSet.add(q.id)
      }
    }
  }

  const totalReward = toClaim.reduce((sum, q) => sum + q.reward, 0)
  return {
    toClaim,
    nextClaimed: Array.from(claimedSet),
    totalReward,
  }
}

module.exports = {
  QUEST_TOTAL_POOL,
  QUEST_TIERS,
  QUEST_CATALOG,
  QUEST_BY_ID,
  countPaidCosmetics,
  computeUserQuestStatuses,
  resolveClaimableQuests,
}
