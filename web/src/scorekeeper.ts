export type ScoreVariant = 'hk' | 'taiwan' | 'paomazai' | 'riichi'

export interface ScoreRules {
  variant: ScoreVariant
  playerCount: 2 | 3 | 4
  minFaan: number
  maxFaan: number
  /** Custom payout amount per faan/han (discard total in HK/Riichi). */
  faanTable: Record<number, number>
  /** Self-draw per-payer ratio relative to faanTable[faan] (0.5 = HK half-each, 1.0 = full-each). */
  selfDrawRatio: number
  /** When hitting maxFaan (e.g. 10番爆棚), discard win automatically pays out from ALL other players! */
  limitAllPay: boolean
  /** Taiwan Mahjong base + per-tai + dealer streak bonus. */
  taiwanBase: number
  taiwanPerTai: number
  taiwanDealerBonus: number
  /** Paomazai cash settings (default HK $5/$10). */
  pmzDiscard: number
  pmzSelfDraw: number
  pmzHorsePerPayer: number
  pmzKongOpen: number
  pmzKongAdded: number
  pmzKongConcealed: number
  pmzRobKong: number
  /** Whether an exhaustive draw passes the dealer to the next player. */
  drawPassesDealer: boolean
  /** Amount each player puts into the Draw Jackpot pool on a draw (0 = off). */
  drawJackpotPerPlayer: number
  /** False win (炸糊) penalty paid to EACH other player. */
  falseWinPenaltyPerPlayer: number
}

export type ScoreEventKind = 'ron' | 'self_draw' | 'multi_ron' | 'false_win' | 'draw' | 'kong'

export interface ScoreLogEntry {
  id: string
  timestamp: number
  roundWind: number
  handInRound: number
  dealerIdx: number
  kind: ScoreEventKind
  summary: string
  deltas: number[]
  winners: number[]
  loserIdx: number | null
  baoIdx: number | null
  faanList: number[]
  horsesHit: number
  jackpotPaid: number
  /** Snapshot of table state BEFORE this event so Undo restores everything cleanly. */
  prevState: {
    dealerIdx: number
    roundWind: number
    handInRound: number
    dealerStreak: number
    jackpot: number
  }
}

export interface ScoreSession {
  rules: ScoreRules
  players: string[]
  dealerIdx: number
  roundWind: number
  handInRound: number
  dealerStreak: number
  jackpot: number
  logs: ScoreLogEntry[]
}

export const SCORE_WINDS = ['東', '南', '西', '北']

export function defaultFaanTable(variant: ScoreVariant): Record<number, number> {
  if (variant === 'riichi') {
    return {
      1: 10,
      2: 20,
      3: 40,
      4: 80,
      5: 80,
      6: 120,
      7: 120,
      8: 160,
      9: 160,
      10: 160,
      11: 240,
      12: 240,
      13: 320,
    }
  }
  // HK Mahjong standard half-spicy (半辣上) 0..13 faan
  return {
    0: 2,
    1: 4,
    2: 8,
    3: 16,
    4: 32,
    5: 48,
    6: 64,
    7: 96,
    8: 128,
    9: 192,
    10: 256,
    11: 384,
    12: 512,
    13: 768,
  }
}

export type HkPresetId = '25_chicken' | '8_64' | '10_128' | '10_256'

export const HK_PAYOUT_PRESETS: {
  id: HkPresetId
  label: string
  minFaan: number
  maxFaan: number
  table: Record<number, number>
}[] = [
  {
    id: '25_chicken',
    label: '二五雞 (3番$4 / 8番$32)',
    minFaan: 3,
    maxFaan: 8,
    table: { 0: 0.5, 1: 1, 2: 2, 3: 4, 4: 8, 5: 12, 6: 16, 7: 24, 8: 32, 9: 48, 10: 64, 11: 96, 12: 128, 13: 192 },
  },
  {
    id: '8_64',
    label: '8番 64 (3番$8)',
    minFaan: 3,
    maxFaan: 8,
    table: { 0: 1, 1: 2, 2: 4, 3: 8, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64, 9: 96, 10: 128, 11: 192, 12: 256, 13: 384 },
  },
  {
    id: '10_128',
    label: '10番 128 (3番$8)',
    minFaan: 3,
    maxFaan: 10,
    table: { 0: 1, 1: 2, 2: 4, 3: 8, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64, 9: 96, 10: 128, 11: 192, 12: 256, 13: 384 },
  },
  {
    id: '10_256',
    label: '10番 256 (3番$16)',
    minFaan: 3,
    maxFaan: 10,
    table: { 0: 2, 1: 4, 2: 8, 3: 16, 4: 32, 5: 48, 6: 64, 7: 96, 8: 128, 9: 192, 10: 256, 11: 384, 12: 512, 13: 768 },
  },
]

export function createPresetRules(variant: ScoreVariant, playerCount: 2 | 3 | 4 = 4): ScoreRules {
  const base: ScoreRules = {
    variant,
    playerCount,
    minFaan: variant === 'hk' ? 3 : variant === 'riichi' ? 1 : 0,
    maxFaan: variant === 'hk' ? 10 : variant === 'riichi' ? 13 : variant === 'taiwan' ? 16 : 0,
    faanTable: defaultFaanTable(variant),
    selfDrawRatio: 0.5,
    limitAllPay: variant === 'hk', // 10番爆棚默認支援可勾選自動全派
    taiwanBase: 100,
    taiwanPerTai: 20,
    taiwanDealerBonus: 1,
    pmzDiscard: 10,
    pmzSelfDraw: 10,
    pmzHorsePerPayer: 10,
    pmzKongOpen: 15,
    pmzKongAdded: 5,
    pmzKongConcealed: 10,
    pmzRobKong: 30,
    drawPassesDealer: false,
    drawJackpotPerPlayer: 0,
    falseWinPenaltyPerPlayer: variant === 'hk' ? 128 : variant === 'taiwan' ? 100 : variant === 'riichi' ? 80 : 30,
  }
  return base
}

export function unitLabel(v: ScoreVariant): string {
  if (v === 'taiwan') return '台'
  if (v === 'riichi') return '飜'
  return '番'
}

export function variantLabel(v: ScoreVariant): string {
  switch (v) {
    case 'hk':
      return '香港麻雀'
    case 'taiwan':
      return '台灣麻雀'
    case 'paomazai':
      return '跑馬仔'
    case 'riichi':
      return '日本麻雀'
  }
}

/** Calculate single-winner discard amount & per-payer self-draw amount for a given faan/tai. */
export function calcWinAmounts(
  rules: ScoreRules,
  faan: number,
  isDealerInvolved: boolean,
  dealerStreak: number,
): { discardTotal: number; selfDrawPerPayer: number } {
  if (rules.variant === 'paomazai') {
    return {
      discardTotal: rules.pmzDiscard,
      selfDrawPerPayer: rules.pmzSelfDraw,
    }
  }
  if (rules.variant === 'taiwan') {
    const streakTai = isDealerInvolved ? rules.taiwanDealerBonus * (1 + dealerStreak * 2) : 0
    const amt = rules.taiwanBase + (faan + streakTai) * rules.taiwanPerTai
    return { discardTotal: amt, selfDrawPerPayer: amt }
  }
  const clamped = Math.max(0, Math.min(rules.maxFaan, faan))
  const tableVal = rules.faanTable[clamped] ?? rules.faanTable[rules.maxFaan] ?? 16
  const mult = rules.variant === 'riichi' && isDealerInvolved ? 1.5 : 1
  const discardTotal = Math.round(tableVal * mult)
  const selfDrawPerPayer = Math.round(discardTotal * rules.selfDrawRatio)
  return { discardTotal, selfDrawPerPayer }
}

/** Auto-fill all 7 Paomazai cash rules from just 2 numbers: winBase (食糊) and kongBase (槓牌底). */
export function applyPaomazaiRates(rules: ScoreRules, winBase: number, kongBase: number): ScoreRules {
  const w = Math.max(0, Math.round(winBase))
  const k = Math.max(0, Math.round(kongBase))
  return {
    ...rules,
    pmzDiscard: w,
    pmzSelfDraw: w,
    pmzHorsePerPayer: w,
    pmzRobKong: w * 3,
    pmzKongAdded: k,
    pmzKongOpen: k * 3,
    pmzKongConcealed: k * 2,
  }
}

/** Automatic false-win penalty per other player: directly uses the table's cap (封頂) payout! */
export function calcCapFalseWinPenalty(rules: ScoreRules): number {
  if (rules.variant === 'paomazai') {
    return rules.pmzSelfDraw
  }
  if (rules.variant === 'taiwan') {
    return rules.taiwanBase + 8 * rules.taiwanPerTai
  }
  return rules.faanTable[rules.maxFaan] ?? rules.faanTable[10] ?? 128
}

function advanceDealer(
  session: ScoreSession,
  dealerWon: boolean,
  isDraw: boolean,
): { dealerIdx: number; roundWind: number; handInRound: number; dealerStreak: number } {
  const n = session.rules.playerCount
  if (dealerWon || (isDraw && !session.rules.drawPassesDealer)) {
    return {
      dealerIdx: session.dealerIdx,
      roundWind: session.roundWind,
      handInRound: session.handInRound,
      dealerStreak: session.dealerStreak + 1,
    }
  }
  const nextDealer = (session.dealerIdx + 1) % n
  const nextHand = session.handInRound >= n ? 1 : session.handInRound + 1
  const nextWind = session.handInRound >= n ? (session.roundWind + 1) % 4 : session.roundWind
  return {
    dealerIdx: nextDealer,
    roundWind: nextWind,
    handInRound: nextHand,
    dealerStreak: 0,
  }
}

export interface RecordWinInput {
  mode: 'ron' | 'self_draw' | 'multi_ron'
  /** For ron / self_draw: 1 item; for multi_ron: 2-3 items. */
  winners: { idx: number; faan: number }[]
  loserIdx: number | null
  baoIdx: number | null
  horsesHit: number
  robbedKong?: boolean
}

export function applyWin(session: ScoreSession, input: RecordWinInput): ScoreSession {
  const n = session.rules.playerCount
  const deltas = new Array<number>(n).fill(0)
  const rules = session.rules
  const u = unitLabel(rules.variant)
  const prevState = {
    dealerIdx: session.dealerIdx,
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerStreak: session.dealerStreak,
    jackpot: session.jackpot,
  }

  let summary = ''
  const winnerIndices = input.winners.map((w) => w.idx)
  const faanList = input.winners.map((w) => w.faan)

  if (input.mode === 'self_draw' && input.winners.length === 1) {
    const w = input.winners[0]
    const isDealer = w.idx === session.dealerIdx
    const { selfDrawPerPayer } = calcWinAmounts(rules, w.faan, isDealer, session.dealerStreak)
    const horseBonus = input.horsesHit > 0 ? input.horsesHit * rules.pmzHorsePerPayer : 0
    const perPayer = selfDrawPerPayer + horseBonus
    const othersCount = n - 1
    const totalWin = perPayer * othersCount

    if (input.baoIdx !== null && input.baoIdx !== w.idx) {
      deltas[input.baoIdx] -= totalWin
      deltas[w.idx] += totalWin
      summary = `${session.players[w.idx]} 自摸${rules.variant !== 'paomazai' ? ` ${w.faan}${u}` : ''}${input.horsesHit > 0 ? ` 🐴中${input.horsesHit}馬` : ''}（${session.players[input.baoIdx]} 包自摸 -$${totalWin}）`
    } else {
      for (let i = 0; i < n; i++) {
        if (i === w.idx) deltas[i] += totalWin
        else deltas[i] -= perPayer
      }
      summary = `${session.players[w.idx]} 自摸${rules.variant !== 'paomazai' ? ` ${w.faan}${u}` : ''}${input.horsesHit > 0 ? ` 🐴中${input.horsesHit}馬` : ''}（每家 -$${perPayer}）`
    }
  } else {
    // ron or multi_ron
    const loser = input.loserIdx ?? 0
    const parts: string[] = []
    for (const w of input.winners) {
      const isDealerInvolved = w.idx === session.dealerIdx || loser === session.dealerIdx
      const { discardTotal, selfDrawPerPayer } = calcWinAmounts(rules, w.faan, isDealerInvolved, session.dealerStreak)
      const isLimitFull =
        rules.limitAllPay &&
        rules.variant !== 'paomazai' &&
        rules.maxFaan > 0 &&
        w.faan >= rules.maxFaan

      if (rules.variant === 'paomazai' && input.robbedKong) {
        deltas[loser] -= rules.pmzRobKong
        deltas[w.idx] += rules.pmzRobKong
        parts.push(`${session.players[w.idx]} 搶槓(+$${rules.pmzRobKong})`)
      } else if (isLimitFull) {
        // Limit hand auto full-payout: all other players pay selfDrawPerPayer (or full)
        const eachPay = Math.max(selfDrawPerPayer, Math.round(discardTotal * 0.5))
        for (let i = 0; i < n; i++) {
          if (i === w.idx) deltas[i] += eachPay * (n - 1)
          else deltas[i] -= eachPay
        }
        parts.push(`${session.players[w.idx]} ${w.faan}${u}封頂全派(各-$${eachPay})`)
      } else {
        deltas[loser] -= discardTotal
        deltas[w.idx] += discardTotal
        parts.push(`${session.players[w.idx]}${rules.variant !== 'paomazai' ? ` ${w.faan}${u}` : ''}(+$${discardTotal})`)
      }
    }
    summary =
      input.winners.length > 1
        ? `⚡ 一炮${input.winners.length}響！${session.players[loser]} 出銃 → ${parts.join('、')}`
        : `${parts[0]} 食 ${session.players[loser]} 出銃`
  }

  // Payout accumulated Jackpot to winner(s)
  let jackpotPaid = 0
  if (session.jackpot > 0 && winnerIndices.length > 0) {
    jackpotPaid = session.jackpot
    const share = Math.floor(jackpotPaid / winnerIndices.length)
    const rem = jackpotPaid - share * winnerIndices.length
    winnerIndices.forEach((wi, idx) => {
      deltas[wi] += share + (idx === 0 ? rem : 0)
    })
    summary += ` · 🎰獨贏彩池 +$${jackpotPaid}`
  }

  const dealerWon = winnerIndices.includes(session.dealerIdx)
  const next = advanceDealer(session, dealerWon, false)
  const entry: ScoreLogEntry = {
    id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerIdx: session.dealerIdx,
    kind: input.winners.length > 1 ? 'multi_ron' : input.mode,
    summary,
    deltas,
    winners: winnerIndices,
    loserIdx: input.mode === 'self_draw' ? null : input.loserIdx,
    baoIdx: input.mode === 'self_draw' ? input.baoIdx : null,
    faanList,
    horsesHit: input.horsesHit,
    jackpotPaid,
    prevState,
  }

  return {
    ...session,
    ...next,
    jackpot: 0,
    logs: [entry, ...session.logs],
  }
}

export function applyFalseWin(session: ScoreSession, offenderIdx: number, penaltyPerPlayer: number): ScoreSession {
  const n = session.rules.playerCount
  const deltas = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) {
    if (i === offenderIdx) deltas[i] -= penaltyPerPlayer * (n - 1)
    else deltas[i] += penaltyPerPlayer
  }
  const entry: ScoreLogEntry = {
    id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerIdx: session.dealerIdx,
    kind: 'false_win',
    summary: `💥 ${session.players[offenderIdx]} 炸糊！賠每家 $${penaltyPerPlayer}（共 -$${penaltyPerPlayer * (n - 1)}）`,
    deltas,
    winners: [],
    loserIdx: offenderIdx,
    baoIdx: null,
    faanList: [],
    horsesHit: 0,
    jackpotPaid: 0,
    prevState: {
      dealerIdx: session.dealerIdx,
      roundWind: session.roundWind,
      handInRound: session.handInRound,
      dealerStreak: session.dealerStreak,
      jackpot: session.jackpot,
    },
  }
  return {
    ...session,
    logs: [entry, ...session.logs],
  }
}

export function applyDraw(session: ScoreSession): ScoreSession {
  const n = session.rules.playerCount
  const jpEach = session.rules.drawJackpotPerPlayer
  const deltas = new Array<number>(n).fill(jpEach > 0 ? -jpEach : 0)
  const nextJackpot = session.jackpot + jpEach * n
  const next = advanceDealer(session, false, true)
  const entry: ScoreLogEntry = {
    id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerIdx: session.dealerIdx,
    kind: 'draw',
    summary: `🌊 流局（${session.rules.drawPassesDealer ? '過莊' : '連莊'}）${jpEach > 0 ? ` · 每人夾 $${jpEach} 入彩池（累積 $${nextJackpot}）` : ''}`,
    deltas,
    winners: [],
    loserIdx: null,
    baoIdx: null,
    faanList: [],
    horsesHit: 0,
    jackpotPaid: 0,
    prevState: {
      dealerIdx: session.dealerIdx,
      roundWind: session.roundWind,
      handInRound: session.handInRound,
      dealerStreak: session.dealerStreak,
      jackpot: session.jackpot,
    },
  }
  return {
    ...session,
    ...next,
    jackpot: nextJackpot,
    logs: [entry, ...session.logs],
  }
}

export function applyKongCash(
  session: ScoreSession,
  kind: 'open' | 'added' | 'concealed',
  winnerIdx: number,
  fromIdx: number | null,
): ScoreSession {
  const n = session.rules.playerCount
  const deltas = new Array<number>(n).fill(0)
  const rules = session.rules
  let summary = ''
  if (kind === 'open' && fromIdx !== null && fromIdx !== winnerIdx) {
    deltas[fromIdx] -= rules.pmzKongOpen
    deltas[winnerIdx] += rules.pmzKongOpen
    summary = `⚡ ${session.players[winnerIdx]} 明槓 ${session.players[fromIdx]}（包收 +$${rules.pmzKongOpen}）`
  } else {
    const each = kind === 'concealed' ? rules.pmzKongConcealed : rules.pmzKongAdded
    for (let i = 0; i < n; i++) {
      if (i === winnerIdx) deltas[i] += each * (n - 1)
      else deltas[i] -= each
    }
    summary = `⚡ ${session.players[winnerIdx]} ${kind === 'concealed' ? '暗槓' : '加槓'}（每家 -$${each}，共 +$${each * (n - 1)}）`
  }
  const entry: ScoreLogEntry = {
    id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerIdx: session.dealerIdx,
    kind: 'kong',
    summary,
    deltas,
    winners: [winnerIdx],
    loserIdx: fromIdx,
    baoIdx: null,
    faanList: [],
    horsesHit: 0,
    jackpotPaid: 0,
    prevState: {
      dealerIdx: session.dealerIdx,
      roundWind: session.roundWind,
      handInRound: session.handInRound,
      dealerStreak: session.dealerStreak,
      jackpot: session.jackpot,
    },
  }
  return {
    ...session,
    logs: [entry, ...session.logs],
  }
}

export function undoLastEntry(session: ScoreSession): ScoreSession {
  if (session.logs.length === 0) return session
  const [latest, ...rest] = session.logs
  return {
    ...session,
    ...latest.prevState,
    logs: rest,
  }
}

export interface ScorePlayerStats {
  idx: number
  name: string
  net: number
  wins: number
  selfDraws: number
  ronWins: number
  dealIns: number
  falseWins: number
  baoCount: number
  horsesHit: number
  kongs: number
  maxSingleWin: number
  maxFaan: number
}

export function computeTotalsAndStats(session: ScoreSession): ScorePlayerStats[] {
  const n = session.rules.playerCount
  const list: ScorePlayerStats[] = Array.from({ length: n }, (_, idx) => ({
    idx,
    name: session.players[idx] || `玩家 ${idx + 1}`,
    net: 0,
    wins: 0,
    selfDraws: 0,
    ronWins: 0,
    dealIns: 0,
    falseWins: 0,
    baoCount: 0,
    horsesHit: 0,
    kongs: 0,
    maxSingleWin: 0,
    maxFaan: 0,
  }))

  for (const log of session.logs) {
    for (let i = 0; i < n; i++) {
      const d = log.deltas[i] ?? 0
      list[i].net += d
      if (d > list[i].maxSingleWin) list[i].maxSingleWin = d
    }
    if (log.kind === 'self_draw') {
      const w = log.winners[0]
      if (w !== undefined && list[w]) {
        list[w].wins += 1
        list[w].selfDraws += 1
        list[w].horsesHit += log.horsesHit
        const f = log.faanList[0] ?? 0
        if (f > list[w].maxFaan) list[w].maxFaan = f
      }
      if (log.baoIdx !== null && list[log.baoIdx]) {
        list[log.baoIdx].baoCount += 1
      }
    } else if (log.kind === 'ron' || log.kind === 'multi_ron') {
      log.winners.forEach((w, k) => {
        if (list[w]) {
          list[w].wins += 1
          list[w].ronWins += 1
          const f = log.faanList[k] ?? 0
          if (f > list[w].maxFaan) list[w].maxFaan = f
        }
      })
      if (log.loserIdx !== null && list[log.loserIdx]) {
        list[log.loserIdx].dealIns += 1
      }
    } else if (log.kind === 'false_win') {
      if (log.loserIdx !== null && list[log.loserIdx]) {
        list[log.loserIdx].falseWins += 1
      }
    } else if (log.kind === 'kong') {
      const w = log.winners[0]
      if (w !== undefined && list[w]) list[w].kongs += 1
    }
  }

  return list
}

const KEY_SK = 'wo_duk_zi_scorekeeper_v1'
const KEY_SK_NAMES = 'wo_duk_zi_scorekeeper_names_v1'

export function loadScoreSession(): ScoreSession | null {
  try {
    const raw = localStorage.getItem(KEY_SK)
    if (!raw) return null
    const parsed = JSON.parse(raw) as ScoreSession
    if (!parsed || !parsed.rules || !Array.isArray(parsed.players)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveScoreSession(session: ScoreSession | null): void {
  try {
    if (!session) localStorage.removeItem(KEY_SK)
    else localStorage.setItem(KEY_SK, JSON.stringify(session))
  } catch {
    // ignore
  }
}

export function loadSavedNames(): string[] {
  try {
    const raw = localStorage.getItem(KEY_SK_NAMES)
    if (!raw) return ['東家', '南家', '西家', '北家']
    const arr = JSON.parse(raw)
    if (Array.isArray(arr) && arr.length >= 3) return arr.map((x) => String(x))
    return ['東家', '南家', '西家', '北家']
  } catch {
    return ['東家', '南家', '西家', '北家']
  }
}

export function saveSavedNames(names: string[]): void {
  try {
    localStorage.setItem(KEY_SK_NAMES, JSON.stringify(names))
  } catch {
    // ignore
  }
}
