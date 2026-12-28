// Types and calls for the FastAPI server (python/mahjong/server/app.py).

export interface Meld {
  kind: 'chow' | 'pung' | 'kong'
  tile: number
  tiles: number[]
  concealed: boolean
  from: number | null
}

export interface Observation {
  seat: number
  phase: 'turn' | 'claim' | 'rob' | 'flower' | 'over'
  current_player: number | null
  turn: number
  wall_remaining: number
  hand: number[]
  last_drawn: number | null
  melds: Meld[][]
  bonus: number[][]
  concealed_counts: number[]
  river: [number, number, boolean][]
  claim: [number, number] | null
  liable: (number | null)[]
  legal: number[]
  unseen: number[]
}

export interface Score {
  faan: number
  total: number
  /** Faan without bonus tiles: what must reach the minimum. */
  qualifying: number
  limit: boolean
  patterns: [number, number][]
}

export interface WinRecord {
  seat: number
  score: Score
  self_drawn: boolean
  from: number | null
  win_tile: number | null
  paid_by: number[]
  liable: number | null
  robbed: boolean
}

export type HorseMode = 'none' | 'per_kong' | 'fixed_2' | 'fixed_4'

export interface HorseTileResult {
  tile: number | null
  label: string
  hit: boolean
}

export interface HorseResult {
  seat: number
  count: number
  hits: number
  bonus_total: number
  tiles: HorseTileResult[]
}

export interface HorseSummary {
  mode: HorseMode
  seat: number
  count: number
  hit_prob: number
  expected_hits: number
  expected_self_draw: number
  horse_bonus_ev: number
}

export interface HandResult {
  wins: WinRecord[]
  deltas: number[]
  kong_deltas?: number[]
  horses?: HorseResult | null
}

export type GameVariant = 'hk' | 'paomazai' | 'taiwan' | 'two_player' | 'riichi'

export interface Rules {
  variant?: GameVariant
  flowers: boolean
  min_faan: number
  faan_cap: number
  payout: string
  multiple_winners: string
  twelve_tile_liability: boolean
  prevailing_wind: number
  allow_chow?: boolean
  horse_mode?: HorseMode
  self_draw_only?: boolean
}

export interface WaitTileInfo {
  tile: number
  label: string
  left: number
  faan: number
  self_only: boolean
}

export interface GameView {
  id: string
  seed: number
  level: string
  human: number
  /** `benchmark` for the owner's benchmark hands (no hints, no review). */
  tag: string | null
  /** The bots' agent spec. */
  opponents: string
  benchmark_index: number | null
  rules: Rules
  observation: Observation
  legal: { action: number; label: string }[]
  bot_to_act: boolean
  events: Record<string, unknown>[]
  result: HandResult | null
  kong_deltas?: number[] | null
  horse_ev?: HorseSummary | null
  waits?: WaitTileInfo[]
  discard_waits?: Record<string, WaitTileInfo[]>
  hands?: number[][]
}

export interface MoveStats {
  action: number
  text: string
  label: string
  n: number
  mean: number
  ci95: number
  win_rate: number
  deal_in_rate: number
  draw_rate: number
  /** Mean of (this move − the heuristic's move) over the same samples, and its standard error. */
  diff: number
  diff_se: number
  /** Paomazai immediate 明槓 feed rate (-$60 package penalty). */
  kong_feed_rate?: number
  /** The solver's pick (listed first). */
  recommended?: boolean
}

export interface Target {
  plan: string
  structure: string
  pungs: number[]
  faan: number
  limit: boolean
}

export interface DiscardRow {
  tile: number
  shanten: number
  ukeire: number
  faan_shanten: number
  faan_ukeire: number
  target: Target | null
  solo: { win_rate: number; mean_faan: number; mean_draws: number } | null
}

export interface CoachMeta {
  variant?: GameVariant
  menzen?: boolean
  min_faan?: number
  faan_cap?: number
  // HK 13-tile
  twelve_tile_liability?: boolean
  liability_risk?: number[]
  liability_alerts?: { seat: number; pattern: string; melds: number; danger_suit: string }[]
  safety_tags?: string[]
  call_diagnosis?: {
    chicken_trap?: boolean
    breaks_menzen?: boolean
    before_faan_shanten?: number
    after_faan_shanten?: number
    warning?: string
  } | null
  // Paomazai
  self_draw_only?: boolean
  horse_mode?: string
  horse_summary?: HorseSummary
  kong_feed_risk?: number[]
  pair_count?: number
  my_kongs?: number
  // Taiwan 16-tile
  is_dealer?: boolean
  estimated_tai?: number
  route_name?: string
  menzen_call_warning?: { breaks_menzen_tsumo?: boolean; message?: string } | null
  // Two-Player 64-tile
  opponent_archetype?: string
  // Japanese Riichi
  dora_tile?: number
  dora_label?: string
  dora_count?: number
  is_furiten?: boolean
  current_waits?: number[]
  furiten_discards?: number[]
  open_yaku_ok?: boolean
  open_yaku_route?: string
  defense_tags?: string[]
  yaku_warning?: {
    yaku_less_risk?: boolean
    breaks_menzen?: boolean
    route?: string
    message?: string
  } | null
}

export interface Hints {
  solver: { seat: number; samples: number; elapsed_ms: number; moves: MoveStats[] }
  danger: { tiles: number[]; threat: number[] }
  progress: { shanten: number; faan_shanten: number; target: Target | null }
  discards?: DiscardRow[]
  coach_meta?: CoachMeta
}

export interface ReviewItem {
  index: number
  phase: string
  observation: Observation
  chosen: number
  chosen_label: string
  best: MoveStats
  chosen_stats: MoveStats | null
  loss: number | null
}

export interface BenchmarkProgress {
  played: number
  total: number
  next: number | null
  in_progress: number | null
  opponents: string
}

export interface Meta {
  levels: Record<string, { label: string; spec: string; about: string }>
  patterns: Record<string, string>
  tiles: string[]
}

const OFFLINE = import.meta.env.VITE_OFFLINE !== '0'

let worker: Worker | null = null
let nextReqId = 1
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const entry = pending.get(e.data.id)
      if (!entry) return
      pending.delete(e.data.id)
      if (e.data.ok) entry.resolve(e.data.result)
      else entry.reject(new Error(e.data.error ?? 'engine error'))
    }
    worker.onerror = (e) => {
      for (const [, entry] of pending) entry.reject(new Error(e.message || 'worker error'))
      pending.clear()
    }
  }
  return worker
}

function callWorker<T>(method: string, ...args: unknown[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextReqId++
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
    getWorker().postMessage({ id, method, args })
  })
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return (await res.json()) as T
}

export interface LiveUsefulTile {
  tile: number
  label: string
  left: number
}

export interface LiveDiscardOption {
  tile: number
  label: string
  shanten: number
  ukeire: number
  faan_shanten: number
  faan_ukeire: number
  ev?: number
  target: Target | null
  useful: LiveUsefulTile[]
}

export interface LiveAnalysisRequest {
  variant: GameVariant
  hand: number[]
  seen: number[]
  min_faan: number
  seat_wind: number
  prevailing_wind: number
  flowers: number
  horse_mode?: HorseMode
}

export interface LiveWinPattern {
  name: string
  faan: number
}

export interface LiveWinDetail {
  faan: number
  total: number
  qualifying: number
  limit: boolean
  meets_min: boolean
  patterns: LiveWinPattern[]
}

export interface LiveAnalysis {
  mode: 'discard' | 'wait' | 'win'
  shanten: number
  faan_shanten: number
  target: Target | null
  seen_count: number
  horse?: HorseSummary | null
  best: LiveDiscardOption | null
  discards: LiveDiscardOption[]
  useful?: LiveUsefulTile[]
  total_left?: number
  win?: {
    unit: string
    min_faan: number
    self_drawn: LiveWinDetail
    discard_win: LiveWinDetail
  } | null
}

export const api = {
  meta: () => (OFFLINE ? callWorker<Meta>('meta') : call<Meta>('GET', '/api/meta')),
  newGame: (level: string, seat: number | null, rules: Rules) =>
    OFFLINE
      ? callWorker<GameView>('newGame', level, seat, rules)
      : call<GameView>('POST', '/api/games', { level, seat, rules }),
  act: (id: string, action: number) =>
    OFFLINE
      ? callWorker<GameView>('act', id, action)
      : call<GameView>('POST', `/api/games/${id}/act`, { action }),
  step: (id: string) =>
    OFFLINE ? callWorker<GameView>('step', id) : call<GameView>('POST', `/api/games/${id}/step`),
  hints: (id: string, ms: number) =>
    OFFLINE
      ? callWorker<Hints>('hints', id, ms)
      : call<Hints>('GET', `/api/games/${id}/hints?ms=${ms}`),
  review: (id: string) =>
    OFFLINE
      ? callWorker<{ decisions: ReviewItem[] }>('review', id)
      : call<{ decisions: ReviewItem[] }>('GET', `/api/games/${id}/review`),
  analyzeLive: (req: LiveAnalysisRequest) => callWorker<LiveAnalysis>('analyzeLive', req),
  viewForSeat: (id: string, seat: number) => callWorker<GameView>('viewForSeat', id, seat),
  actAsSeat: (id: string, seat: number, action: number) =>
    callWorker<GameView>('actAsSeat', id, seat, action),
  stepAnyBot: (id: string) => callWorker<GameView>('stepAnyBot', id),
  benchmarkNext: () =>
    OFFLINE
      ? Promise.reject(new Error('離線模式不提供基準測試'))
      : call<GameView>('POST', '/api/benchmark/next'),
  benchmarkProgress: () =>
    OFFLINE
      ? Promise.reject(new Error('offline'))
      : call<BenchmarkProgress>('GET', '/api/benchmark/progress'),
}

export const DEFAULT_RULES: Rules = {
  variant: 'hk',
  flowers: true,
  min_faan: 3,
  faan_cap: 13,
  payout: 'half_spicy',
  multiple_winners: 'all',
  twelve_tile_liability: true,
  prevailing_wind: 0,
  allow_chow: true,
  horse_mode: 'per_kong',
}
