import type { HandResult } from './api'

export interface RecentOpponent {
  uid?: string
  name: string
  title?: string
  variant: string
  lastPlayedMs: number
}

export interface PlayerStats {
  totalHands: number
  wins: number
  selfDraws: number
  dealIns: number
  highestFaan: number
  winStreak: number
  bestWinStreak: number
  lastHandAtMs?: number
  onlineHands: number
  onlineWins: number
  recentOpponents: RecentOpponent[]
}

const KEY_PLAYER_STATS = 'wo_duk_zi_player_stats_v1'

export function emptyPlayerStats(): PlayerStats {
  return {
    totalHands: 0,
    wins: 0,
    selfDraws: 0,
    dealIns: 0,
    highestFaan: 0,
    winStreak: 0,
    bestWinStreak: 0,
    lastHandAtMs: 0,
    onlineHands: 0,
    onlineWins: 0,
    recentOpponents: [],
  }
}

export function loadPlayerStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(KEY_PLAYER_STATS)
    if (!raw) return emptyPlayerStats()
    const p = JSON.parse(raw) as Partial<PlayerStats>
    return {
      totalHands: Number(p.totalHands || 0),
      wins: Number(p.wins || 0),
      selfDraws: Number(p.selfDraws || 0),
      dealIns: Number(p.dealIns || 0),
      highestFaan: Number(p.highestFaan || 0),
      winStreak: Number(p.winStreak || 0),
      bestWinStreak: Number(p.bestWinStreak || 0),
      lastHandAtMs: Number(p.lastHandAtMs || 0),
      onlineHands: Number(p.onlineHands || 0),
      onlineWins: Number(p.onlineWins || 0),
      recentOpponents: Array.isArray(p.recentOpponents) ? p.recentOpponents.slice(0, 12) : [],
    }
  } catch {
    return emptyPlayerStats()
  }
}

export function savePlayerStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(KEY_PLAYER_STATS, JSON.stringify(stats))
  } catch {
    // ignore
  }
}

/** Merge local + cloud PlayerStats safely (never loses progress on device switch, keeps winStreak accurate via lastHandAtMs). */
export function mergePlayerStats(local: PlayerStats, cloud?: Partial<PlayerStats> | null): PlayerStats {
  if (!cloud) return local
  const mergedOppMap = new Map<string, RecentOpponent>()
  for (const opp of [...(cloud.recentOpponents ?? []), ...local.recentOpponents]) {
    const key = opp.uid || opp.name
    const prev = mergedOppMap.get(key)
    if (!prev || opp.lastPlayedMs > prev.lastPlayedMs) {
      mergedOppMap.set(key, opp)
    }
  }
  const recentOpponents = Array.from(mergedOppMap.values())
    .sort((a, b) => b.lastPlayedMs - a.lastPlayedMs)
    .slice(0, 12)

  const localTs = Number(local.lastHandAtMs || 0)
  const cloudTs = Number(cloud.lastHandAtMs || 0)
  const winStreak =
    cloudTs > localTs
      ? Number(cloud.winStreak || 0)
      : localTs > cloudTs
        ? local.winStreak
        : Math.max(local.winStreak, Number(cloud.winStreak || 0))
  const totalHands = Math.max(local.totalHands, Number(cloud.totalHands || 0))
  const wins = Math.min(totalHands, Math.max(local.wins, Number(cloud.wins || 0)))
  const selfDraws = Math.min(wins, Math.max(local.selfDraws, Number(cloud.selfDraws || 0)))
  const dealIns = Math.min(totalHands, Math.max(local.dealIns, Number(cloud.dealIns || 0)))

  return {
    totalHands,
    wins,
    selfDraws,
    dealIns,
    highestFaan: Math.max(local.highestFaan, Number(cloud.highestFaan || 0)),
    winStreak,
    bestWinStreak: Math.max(local.bestWinStreak, Number(cloud.bestWinStreak || 0), winStreak),
    lastHandAtMs: Math.max(localTs, cloudTs),
    onlineHands: Math.max(local.onlineHands, Number(cloud.onlineHands || 0)),
    onlineWins: Math.max(local.onlineWins, Number(cloud.onlineWins || 0)),
    recentOpponents,
  }
}

export function recordHandInPlayerStats(
  prev: PlayerStats,
  result: HandResult,
  humanSeat: number,
  isOnline: boolean,
  opponents?: { uid?: string; name: string; title?: string; variant: string }[],
): PlayerStats {
  const wins = result.wins ?? []
  const myWin = wins.find((w) => w.seat === humanSeat)
  const iDealtIn = !myWin && wins.some((w) => !w.self_drawn && w.from === humanSeat)
  const nextStreak = myWin ? prev.winStreak + 1 : 0
  const nextBest = Math.max(prev.bestWinStreak, nextStreak)
  const nextFaan = myWin ? Math.max(prev.highestFaan, myWin.score?.faan ?? 0) : prev.highestFaan

  const now = Date.now()
  let recentOpponents = prev.recentOpponents
  if (isOnline && opponents && opponents.length > 0) {
    const map = new Map<string, RecentOpponent>()
    for (const o of prev.recentOpponents) map.set(o.uid || o.name, o)
    for (const o of opponents) {
      if (!o.name || o.name.startsWith('AI ')) continue
      map.set(o.uid || o.name, {
        ...(o.uid ? { uid: o.uid } : {}),
        name: o.name,
        title: o.title,
        variant: o.variant,
        lastPlayedMs: now,
      })
    }
    recentOpponents = Array.from(map.values())
      .sort((a, b) => b.lastPlayedMs - a.lastPlayedMs)
      .slice(0, 12)
  }

  return {
    totalHands: prev.totalHands + 1,
    wins: prev.wins + (myWin ? 1 : 0),
    selfDraws: prev.selfDraws + (myWin && myWin.self_drawn ? 1 : 0),
    dealIns: prev.dealIns + (iDealtIn ? 1 : 0),
    highestFaan: nextFaan,
    winStreak: nextStreak,
    bestWinStreak: nextBest,
    lastHandAtMs: now,
    onlineHands: prev.onlineHands + (isOnline ? 1 : 0),
    onlineWins: prev.onlineWins + (isOnline && myWin ? 1 : 0),
    recentOpponents,
  }
}

export interface PlaystyleBadge {
  title: string
  icon: string
  subtitle: string
  accent: string
}

/** Auto-compute the player's signature Cantonese Mahjong playstyle title! */
export function computePlaystyleBadge(s: PlayerStats): PlaystyleBadge {
  if (s.totalHands < 3) {
    return {
      title: '雀壇新星',
      icon: '🌟',
      subtitle: '初試啼聲，打多幾鋪解鎖專屬牌風分析！',
      accent: '#38bdf8',
    }
  }
  const winRate = s.wins / Math.max(1, s.totalHands)
  const selfDrawRatio = s.selfDraws / Math.max(1, s.wins)
  const dealInRate = s.dealIns / Math.max(1, s.totalHands)

  if (s.highestFaan >= 10) {
    return {
      title: '大牌雀聖',
      icon: '👑',
      subtitle: `曾食出 ${s.highestFaan} 番爆棚神牌，全場震懾！`,
      accent: '#facc15',
    }
  }
  if (selfDrawRatio >= 0.52 && s.selfDraws >= 3) {
    return {
      title: '狂暴自摸王',
      icon: '🔥',
      subtitle: '右手自帶磁鐵，唔靠人出銃照樣橫掃三家！',
      accent: '#f97316',
    }
  }
  if (dealInRate <= 0.12 && s.totalHands >= 6) {
    return {
      title: '零出銃鐵壁',
      icon: '🛡️',
      subtitle: '滴水不漏、睇穿危牌，對手想食你糊難過登天！',
      accent: '#34d399',
    }
  }
  if (winRate >= 0.36) {
    return {
      title: '閃電速攻手',
      icon: '⚡',
      subtitle: '手起刀落鬥快食糊，專收慢條斯理嘅對手！',
      accent: '#a855f7',
    }
  }
  return {
    title: '九龍雀館常客',
    icon: '🀄',
    subtitle: '攻守平衡、越戰越勇，隨時準備爆發連莊！',
    accent: '#f472b6',
  }
}
