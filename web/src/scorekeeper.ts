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
  /** Player IDs seated at index 0..n-1 when this entry was recorded. */
  seatPlayerIds?: string[]
  /** Player names seated at index 0..n-1 when this entry was recorded. */
  seatPlayerNames?: string[]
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

export interface RetiredPlayer {
  id: string
  name: string
  seatWind: number
  leftAt: number
}

export interface ScoreSession {
  rules: ScoreRules
  players: string[]
  /** Unique ID per active seat (tracks each person across seat swaps & substitutions). */
  seatPlayerIds?: string[]
  /** Players who were substituted out; kept so final settlement includes everyone! */
  retiredPlayers?: RetiredPlayer[]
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

export function ensureSeatPlayerIds(session: ScoreSession): string[] {
  const n = session.rules.playerCount
  if (session.seatPlayerIds && session.seatPlayerIds.length === n) {
    return session.seatPlayerIds
  }
  return Array.from({ length: n }, (_, i) => `seat_${i}`)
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
  const seatIds = ensureSeatPlayerIds(session)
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

  // Paomazai dealer rule: winner becomes dealer; on multi-ron, the discarder (出銃者) becomes dealer!
  let next: { dealerIdx: number; roundWind: number; handInRound: number; dealerStreak: number }
  if (rules.variant === 'paomazai') {
    const nextDealerIdx =
      input.winners.length > 1
        ? (input.loserIdx ?? session.dealerIdx)
        : (winnerIndices[0] ?? session.dealerIdx)
    const stayedDealer = nextDealerIdx === session.dealerIdx
    const nextHand = stayedDealer ? session.handInRound : session.handInRound >= n ? 1 : session.handInRound + 1
    const nextWind = !stayedDealer && session.handInRound >= n ? (session.roundWind + 1) % 4 : session.roundWind
    next = {
      dealerIdx: nextDealerIdx,
      roundWind: nextWind,
      handInRound: nextHand,
      dealerStreak: stayedDealer ? session.dealerStreak + 1 : 0,
    }
  } else {
    const dealerWon = winnerIndices.includes(session.dealerIdx)
    next = advanceDealer(session, dealerWon, false)
  }

  const entry: ScoreLogEntry = {
    id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    roundWind: session.roundWind,
    handInRound: session.handInRound,
    dealerIdx: session.dealerIdx,
    kind: input.winners.length > 1 ? 'multi_ron' : input.mode,
    summary,
    deltas,
    seatPlayerIds: [...seatIds],
    seatPlayerNames: [...session.players],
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
    seatPlayerIds: seatIds,
    ...next,
    jackpot: 0,
    logs: [entry, ...session.logs],
  }
}

export function applyFalseWin(session: ScoreSession, offenderIdx: number, penaltyPerPlayer: number): ScoreSession {
  const n = session.rules.playerCount
  const seatIds = ensureSeatPlayerIds(session)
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
    seatPlayerIds: [...seatIds],
    seatPlayerNames: [...session.players],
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
    seatPlayerIds: seatIds,
    logs: [entry, ...session.logs],
  }
}

export function applyDraw(session: ScoreSession): ScoreSession {
  const n = session.rules.playerCount
  const seatIds = ensureSeatPlayerIds(session)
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
    seatPlayerIds: [...seatIds],
    seatPlayerNames: [...session.players],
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
    seatPlayerIds: seatIds,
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
  const seatIds = ensureSeatPlayerIds(session)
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
    seatPlayerIds: [...seatIds],
    seatPlayerNames: [...session.players],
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
    seatPlayerIds: seatIds,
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
  playerId: string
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
  isRetired?: boolean
}

function emptyStats(idx: number, playerId: string, name: string, isRetired = false): ScorePlayerStats {
  return {
    idx,
    playerId,
    name,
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
    isRetired,
  }
}

/** Backfill legacy logs without seatPlayerIds using the session's current seat IDs before mutating seats. */
function backfillLogPlayerIds(session: ScoreSession, seatIds: string[]): ScoreLogEntry[] {
  return session.logs.map((log) =>
    log.seatPlayerIds && log.seatPlayerIds.length === session.rules.playerCount
      ? log
      : { ...log, seatPlayerIds: [...seatIds], seatPlayerNames: [...session.players] },
  )
}

/** Swap two players' seats (東/南/西/北) while keeping each person's money & stats intact! */
export function swapSeats(session: ScoreSession, a: number, b: number): ScoreSession {
  const n = session.rules.playerCount
  if (a === b || a < 0 || b < 0 || a >= n || b >= n) return session
  const seatIds = ensureSeatPlayerIds(session)
  const logs = backfillLogPlayerIds(session, seatIds)
  const nextPlayers = [...session.players]
  const nextIds = [...seatIds]
  ;[nextPlayers[a], nextPlayers[b]] = [nextPlayers[b], nextPlayers[a]]
  ;[nextIds[a], nextIds[b]] = [nextIds[b], nextIds[a]]
  const nextDealer = session.dealerIdx === a ? b : session.dealerIdx === b ? a : session.dealerIdx
  return {
    ...session,
    players: nextPlayers,
    seatPlayerIds: nextIds,
    dealerIdx: nextDealer,
    logs,
  }
}

/** Substitute a player at `seatIdx`: archive the outgoing player's balance for settlement, start the new player at $0! */
export function substitutePlayer(session: ScoreSession, seatIdx: number, newNameRaw: string): ScoreSession {
  const n = session.rules.playerCount
  if (seatIdx < 0 || seatIdx >= n) return session
  const newName = newNameRaw.trim()
  if (!newName) return session
  const seatIds = ensureSeatPlayerIds(session)
  const logs = backfillLogPlayerIds(session, seatIds)
  const outgoingId = seatIds[seatIdx]
  const outgoingName = session.players[seatIdx] || `${SCORE_WINDS[seatIdx]}家`
  const retired: RetiredPlayer[] = [
    ...(session.retiredPlayers ?? []),
    { id: outgoingId, name: outgoingName, seatWind: seatIdx, leftAt: Date.now() },
  ]
  const nextPlayers = [...session.players]
  const nextIds = [...seatIds]
  nextPlayers[seatIdx] = newName
  nextIds[seatIdx] = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  return {
    ...session,
    players: nextPlayers,
    seatPlayerIds: nextIds,
    retiredPlayers: retired,
    logs,
  }
}

function accumulateAllPlayerStats(session: ScoreSession): Map<string, ScorePlayerStats> {
  const n = session.rules.playerCount
  const curIds = ensureSeatPlayerIds(session)
  const byId = new Map<string, ScorePlayerStats>()

  for (let i = 0; i < n; i++) {
    byId.set(curIds[i], emptyStats(i, curIds[i], session.players[i] || `玩家 ${i + 1}`, false))
  }
  for (const r of session.retiredPlayers ?? []) {
    if (!byId.has(r.id)) {
      byId.set(r.id, emptyStats(r.seatWind, r.id, r.name, true))
    }
  }

  for (const log of session.logs) {
    const logIds = log.seatPlayerIds && log.seatPlayerIds.length === n ? log.seatPlayerIds : curIds
    const getTarget = (seatIdx: number) => {
      const pid = logIds[seatIdx]
      return pid ? byId.get(pid) : undefined
    }

    for (let i = 0; i < n; i++) {
      const d = log.deltas[i] ?? 0
      const st = getTarget(i)
      if (st) {
        st.net += d
        if (d > st.maxSingleWin) st.maxSingleWin = d
      }
    }
    if (log.kind === 'self_draw') {
      const w = log.winners[0]
      const st = w !== undefined ? getTarget(w) : undefined
      if (st) {
        st.wins += 1
        st.selfDraws += 1
        st.horsesHit += log.horsesHit
        const f = log.faanList[0] ?? 0
        if (f > st.maxFaan) st.maxFaan = f
      }
      if (log.baoIdx !== null) {
        const bst = getTarget(log.baoIdx)
        if (bst) bst.baoCount += 1
      }
    } else if (log.kind === 'ron' || log.kind === 'multi_ron') {
      log.winners.forEach((w, k) => {
        const st = getTarget(w)
        if (st) {
          st.wins += 1
          st.ronWins += 1
          const f = log.faanList[k] ?? 0
          if (f > st.maxFaan) st.maxFaan = f
        }
      })
      if (log.loserIdx !== null) {
        const lst = getTarget(log.loserIdx)
        if (lst) lst.dealIns += 1
      }
    } else if (log.kind === 'false_win') {
      if (log.loserIdx !== null) {
        const lst = getTarget(log.loserIdx)
        if (lst) lst.falseWins += 1
      }
    } else if (log.kind === 'kong') {
      const w = log.winners[0]
      const st = w !== undefined ? getTarget(w) : undefined
      if (st) st.kongs += 1
    }
  }

  return byId
}

export function computeTotalsAndStats(session: ScoreSession): ScorePlayerStats[] {
  const n = session.rules.playerCount
  const curIds = ensureSeatPlayerIds(session)
  const byId = accumulateAllPlayerStats(session)
  return Array.from({ length: n }, (_, i) => byId.get(curIds[i]) ?? emptyStats(i, curIds[i], session.players[i] || `玩家 ${i + 1}`, false))
}

export function computeAllParticipantStats(session: ScoreSession): ScorePlayerStats[] {
  const active = computeTotalsAndStats(session)
  const byId = accumulateAllPlayerStats(session)
  const retired = (session.retiredPlayers ?? []).map(
    (r) => byId.get(r.id) ?? emptyStats(r.seatWind, r.id, r.name, true),
  )
  return [...active, ...retired]
}

export interface SettlementTransfer {
  fromId: string
  fromName: string
  fromRetired: boolean
  toId: string
  toName: string
  toRetired: boolean
  amount: number
}

export interface SettlementResult {
  participants: ScorePlayerStats[]
  transfers: SettlementTransfer[]
  jackpotRemaining: number
}

/** Greedy minimum-transfer settlement calculator (includes both active & substituted-out players). */
export function computeSettlement(session: ScoreSession): SettlementResult {
  const participants = computeAllParticipantStats(session)
  const debtors = participants
    .filter((p) => p.net < -0.001)
    .map((p) => ({ ...p, rem: Math.round(Math.abs(p.net) * 100) / 100 }))
    .sort((a, b) => b.rem - a.rem)
  const creditors = participants
    .filter((p) => p.net > 0.001)
    .map((p) => ({ ...p, rem: Math.round(p.net * 100) / 100 }))
    .sort((a, b) => b.rem - a.rem)

  const transfers: SettlementTransfer[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]
    const c = creditors[j]
    const amt = Math.round(Math.min(d.rem, c.rem) * 100) / 100
    if (amt > 0) {
      transfers.push({
        fromId: d.playerId,
        fromName: d.name,
        fromRetired: Boolean(d.isRetired),
        toId: c.playerId,
        toName: c.name,
        toRetired: Boolean(c.isRetired),
        amount: amt,
      })
    }
    d.rem = Math.round((d.rem - amt) * 100) / 100
    c.rem = Math.round((c.rem - amt) * 100) / 100
    if (d.rem <= 0.001) i++
    if (c.rem <= 0.001) j++
  }

  return {
    participants,
    transfers,
    jackpotRemaining: session.jackpot,
  }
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
