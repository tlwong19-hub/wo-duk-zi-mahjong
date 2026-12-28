import { useEffect, useState } from 'react'
import type { GameView, Meta, ReviewItem } from '../api'
import { api } from '../api'
import type { CrucialTurnSnapshot, CrucialTurnSummary, SoloTurnRecord } from '../crucialTurn'
import { analyzeOnlineCrucialTurn, summarizeRecordedSoloTurns, summarizeSoloReview } from '../crucialTurn'
import type { AutoNextDelay } from '../prefs'
import { WINDS, tileName } from '../tiles'
import { MeldView } from './Seat'
import { Tile } from './Tile'

/** Faan-table rows for bonus tiles: added on top, not toward the minimum. */
const BONUS_PATTERNS = [3, 4, 5]

export interface SeriesSummary {
  handNumber: number
  totalHands: number | null
  totals: [number, number, number, number]
  modeLabel: string
  finished: boolean
}

export interface OnlinePostHandState {
  postHandPrompt: 'quick_ready' | 'host_decide' | null
  readyDeadlineMs: number | null
  readyCount: number
  totalHumans: number
  isReady: boolean
  isHost: boolean
  onReadyNext: () => void
  onHostFillAi: () => void
  onHostWaitPlayers: () => void
}

interface Props {
  view: GameView
  meta: Meta
  onNewGame: () => void
  onNextHand?: () => void
  seriesInfo?: SeriesSummary | null
  onClose: () => void
  /** Benchmark hands: the next benchmark hand (absent once all 400 are played). */
  onNextBenchmark?: () => void
  /** Benchmark hands: the button text with the count; also hides the review. */
  benchmarkLabel?: string
  /** Replay the Prize Horse single-pull gacha animation. */
  onReplayHorses?: () => void
  /** Auto-next-hand countdown setting (0 = off, 5/10/15/30 seconds). */
  autoNextDelay?: AutoNextDelay
  onChangeAutoNextDelay?: (sec: AutoNextDelay) => void
  /** Live Online crystal balance and solo match reward info. */
  crystals?: number
  soloReward?: { reward: number; capped?: boolean; dailyBonusAwarded?: number; dailyHandsCount?: number } | null
  isOnlineAuthed?: boolean
  onOpenOnlineLogin?: () => void
  /** Online post-hand ready countdown or mid-game leaver host decision. */
  onlinePostHand?: OnlinePostHandState | null
  /** Recorded human decisions & exact advice from solo play for instant review. */
  soloTurnRecords?: SoloTurnRecord[]
  /** Recorded human discard snapshots from an Online match for post-hand Crucial Turn analysis. */
  onlineSnapshots?: CrucialTurnSnapshot[]
  /** Explicit leave match / exit room callback for Online & LAN games. */
  onLeaveMatch?: () => void
}

const SLOT_LABELS = ['你', '下家', '對家', '上家']
const AUTO_NEXT_OPTIONS: AutoNextDelay[] = [0, 5, 10, 15, 30]

/** The end of a hand: every hand revealed, each win's faan breakdown, payments,
 * cumulative series totals, and the post-hand review (not after benchmark hands). */
export function GameOver({
  view,
  meta,
  onNewGame,
  onNextHand,
  seriesInfo,
  onClose,
  onNextBenchmark,
  benchmarkLabel,
  onReplayHorses,
  autoNextDelay = 0,
  onChangeAutoNextDelay,
  crystals,
  soloReward,
  isOnlineAuthed = false,
  onOpenOnlineLogin,
  onlinePostHand,
  soloTurnRecords,
  onlineSnapshots,
  onLeaveMatch,
}: Props) {
  const benchmark = benchmarkLabel !== undefined
  const r = view.result!
  const [review, setReview] = useState<ReviewItem[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [crucialTurn, setCrucialTurn] = useState<CrucialTurnSummary | null>(null)
  const [crucialLoading, setCrucialLoading] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(autoNextDelay > 0 && onNextHand && !benchmark ? autoNextDelay : null)
  const [paused, setPaused] = useState(false)
  const [readySec, setReadySec] = useState<number | null>(null)

  useEffect(() => {
    if (benchmark) return
    let cancelled = false
    setCrucialTurn(null)
    if (onlinePostHand) {
      if (!onlineSnapshots || onlineSnapshots.length === 0) return
      setCrucialLoading(true)
      analyzeOnlineCrucialTurn(onlineSnapshots)
        .then((sum) => {
          if (!cancelled) setCrucialTurn(sum)
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setCrucialLoading(false)
        })
    } else if (soloTurnRecords && soloTurnRecords.length > 0) {
      // Instant (<1ms) review consistent with the exact advice shown during play
      setCrucialTurn(summarizeRecordedSoloTurns(soloTurnRecords))
      setCrucialLoading(false)
    } else {
      setCrucialLoading(true)
      api
        .review(view.id)
        .then((res) => {
          if (cancelled) return
          setCrucialTurn(summarizeSoloReview(res.decisions))
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setCrucialLoading(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [benchmark, view.id, onlinePostHand, soloTurnRecords, onlineSnapshots])

  useEffect(() => {
    if (!onlinePostHand || onlinePostHand.postHandPrompt !== 'quick_ready' || !onlinePostHand.readyDeadlineMs) {
      setReadySec(null)
      return
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((onlinePostHand.readyDeadlineMs! - Date.now()) / 1000))
      setReadySec(rem)
    }
    update()
    const iv = window.setInterval(update, 250)
    return () => window.clearInterval(iv)
  }, [onlinePostHand?.postHandPrompt, onlinePostHand?.readyDeadlineMs])

  useEffect(() => {
    if (benchmark || !onNextHand || autoNextDelay <= 0 || paused || crucialLoading || onlinePostHand?.postHandPrompt) {
      setCountdown(null)
      return
    }
    setCountdown(autoNextDelay)
    let rem = autoNextDelay
    const iv = window.setInterval(() => {
      rem -= 1
      if (rem <= 0) {
        window.clearInterval(iv)
        setCountdown(0)
        onNextHand()
      } else {
        setCountdown(rem)
      }
    }, 1000)
    return () => window.clearInterval(iv)
  }, [benchmark, onNextHand, autoNextDelay, paused, crucialLoading, view.id, onlinePostHand?.postHandPrompt])

  const loadReview = async () => {
    setPaused(true)
    setLoading(true)
    try {
      setReview((await api.review(view.id)).decisions)
    } finally {
      setLoading(false)
    }
  }
  const isPaomazai = view.rules.variant === 'paomazai'
  const fmtAmt = (n: number) => (isPaomazai ? `${n > 0 ? '+' : n < 0 ? '-' : ''}$${Math.abs(n)}` : `${n > 0 ? '+' : ''}${n}`)
  const hasKongCash = isPaomazai && Array.isArray(r.kong_deltas) && r.kong_deltas.some((x) => x !== 0)
  const showSeriesTotals = !benchmark && seriesInfo && (seriesInfo.totalHands === null || seriesInfo.totalHands > 1)
  const nextLabel = !seriesInfo
    ? '再來一局'
    : seriesInfo.finished
      ? seriesInfo.totalHands === 1
        ? '再來一局（同設定）'
        : `再打一次（${seriesInfo.modeLabel}）`
      : seriesInfo.totalHands !== null
        ? `下一局（第 ${seriesInfo.handNumber + 1}/${seriesInfo.totalHands} 局）`
        : `下一局（第 ${seriesInfo.handNumber + 1} 局）`

  return (
    <div className="backdrop" onClick={onClose}>
    <div className="game-over" data-testid="game-over" role="dialog" aria-label="結果" onClick={(e) => e.stopPropagation()}>
      <button className="close" aria-label="關閉" title="關閉 (Esc)" onClick={onClose}>
        ✕
      </button>
      <h2>
        {r.wins.length === 0 ? '流局' : '食糊'}
        {isPaomazai && <span className="muted small" style={{ marginLeft: 8, fontWeight: 500 }}>跑馬仔（二十蚊四十蚊）</span>}
        {showSeriesTotals && (
          <span className="muted small" style={{ marginLeft: 8, fontWeight: 500 }}>
            {seriesInfo.totalHands !== null
              ? `第 ${seriesInfo.handNumber}/${seriesInfo.totalHands} 局`
              : `第 ${seriesInfo.handNumber} 局（${seriesInfo.modeLabel}）`}
          </span>
        )}
      </h2>
      {r.wins.map((w) => (
        <div key={w.seat} className="win">
          <div className="win-head">
            {WINDS[w.seat]}家{w.seat === view.human ? '（你）' : ''}
            {w.self_drawn ? '自摸' : `食${WINDS[w.from!]}家${w.robbed ? '（搶槓）' : ''}`}
            {w.win_tile !== null && w.win_tile < 34 && <> {tileName(w.win_tile)}</>}
            {isPaomazai ? (
              <strong>
                {' '}
                +${w.score.total}
                <span className="muted small" style={{ fontWeight: 400 }}>
                  {w.self_drawn ? '（每家 $40）' : w.robbed ? '（搶槓包 $120）' : '（出銃 $40）'}
                </span>
              </strong>
            ) : (
              <>
                <strong>
                  {' '}
                  {w.score.faan} {view.rules.variant === 'taiwan' ? '台' : view.rules.variant === 'riichi' ? '飜' : '番'}
                  {w.score.limit ? '（爆棚）' : ''}
                </strong>
                {!w.score.limit && w.score.faan > w.score.qualifying && (
                  <span className="muted">（其中花 {w.score.faan - w.score.qualifying} 番）</span>
                )}
              </>
            )}
            {w.liable !== null && <span className="badge warn">{WINDS[w.liable]}家包</span>}
          </div>
          <div className="win-hand">
            {view.hands![w.seat].map((t, i) => (
              <Tile key={i} tile={t} size="md" />
            ))}
            {!w.self_drawn && w.win_tile !== null && w.win_tile < 34 && <Tile tile={w.win_tile} size="md" highlight />}
            {view.observation.melds[w.seat].map((m, i) => (
              <MeldView key={i} meld={m} size="md" />
            ))}
          </div>
          {!isPaomazai && (
            <ul className="patterns">
              {w.score.patterns.map(([n, f]) => (
                <li key={n} className={BONUS_PATTERNS.includes(n) ? 'bonus-pattern' : ''}>
                  {meta.patterns[String(n)]} {w.score.limit ? '' : `${f} ${view.rules.variant === 'taiwan' ? '台' : view.rules.variant === 'riichi' ? '飜' : '番'}`}
                  {BONUS_PATTERNS.includes(n) && !w.score.limit && <span className="small">（花，另加）</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {r.horses && r.horses.tiles.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div className="small" style={{ marginBottom: 6, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>
              🐴 獎馬開獎：中 {r.horses.hits} / {r.horses.count} 隻馬
              {r.horses.bonus_total > 0 ? (
                <span className="up">（馬錢 +${r.horses.bonus_total}，每家多俾 ${r.horses.hits * 40}）</span>
              ) : (
                <span className="muted">（未中馬）</span>
              )}
            </span>
            {onReplayHorses && (
              <button
                type="button"
                style={{ padding: '2px 8px', fontSize: 12 }}
                onClick={onReplayHorses}
              >
                🎬 重播神抽
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', paddingTop: 12 }}>
            {r.horses.tiles.map((h, idx) => (
              <span key={idx} className={h.hit ? 'rec-tile-wrap' : undefined}>
                {h.hit && <span className="rec-badge">中馬</span>}
                {h.tile !== null ? (
                  <Tile tile={h.tile} size="md" highlight={h.hit} dim={!h.hit} />
                ) : (
                  <span className="badge warn">{h.label}</span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
      {hasKongCash && r.kong_deltas && (
        <div style={{ marginBottom: 8 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            本局槓牌收支（明槓包 $60 · 加槓每家 $20 · 暗槓每家 $40）
          </div>
          <table className="deltas">
            <tbody>
              <tr>
                {r.kong_deltas.map((kd, s) => (
                  <td key={s} className={kd >= 0 ? 'up' : 'down'}>
                    {WINDS[s]}
                    {s === view.human ? '（你）' : ''} {fmtAmt(kd)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="small muted" style={{ marginBottom: 4 }}>
        {isPaomazai ? '本局總結算（食糊＋槓錢）' : '本局分數'}
      </div>
      <table className="deltas">
        <tbody>
          <tr>
            {r.deltas.map((d, s) => (
              <td key={s} className={d >= 0 ? 'up' : 'down'}>
                {WINDS[s]}
                {s === view.human ? '（你）' : ''} {fmtAmt(d)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {showSeriesTotals && (
        <div style={{ marginTop: 10 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            {seriesInfo.finished ? `🏆 ${seriesInfo.modeLabel} 總結（累積總計）` : `累積總計（${seriesInfo.modeLabel}）`}
          </div>
          <table className="deltas">
            <tbody>
              <tr>
                {seriesInfo.totals.map((tot, idx) => (
                  <td key={idx} className={tot >= 0 ? 'up' : 'down'}>
                    {SLOT_LABELS[idx]} {fmtAmt(tot)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {!benchmark && typeof crystals === 'number' && (
        <div className="crystal-settle-bar" data-testid="crystal-settle-bar">
          {!onlinePostHand && soloReward && (soloReward.reward > 0 || (soloReward.dailyBonusAwarded ?? 0) > 0) ? (
            <span>
              {soloReward.reward > 0 && (
                <>
                  💎 單人獎勵：{' '}
                  <strong className="up">+{soloReward.reward.toLocaleString()}</strong>
                  {soloReward.capped ? '（已達今日上限）' : ''}
                  {' '}
                </>
              )}
              {(soloReward.dailyBonusAwarded ?? 0) > 0 && (
                <strong className="up">
                  🎯 每日活躍滿 3 局獎勵 +{soloReward.dailyBonusAwarded!.toLocaleString()} 💎！{' '}
                </strong>
              )}
              → Online 餘額 <strong>💎 {crystals.toLocaleString()}</strong>
            </span>
          ) : !onlinePostHand ? (
            <span>
              💎 Online 餘額：<strong>{crystals.toLocaleString()}</strong>（單人輸牌唔扣水晶）
            </span>
          ) : (
            <span>
              💎 Online 水晶結算：本局{' '}
              <strong className={(r.deltas[view.human] ?? 0) >= 0 ? 'up' : 'down'}>
                {(r.deltas[view.human] ?? 0) >= 0 ? `+${r.deltas[view.human] ?? 0}` : r.deltas[view.human]}
              </strong>{' '}
              → 餘額 <strong>💎 {crystals.toLocaleString()}</strong>
            </span>
          )}
        </div>
      )}
      {!benchmark && !isOnlineAuthed && (r.deltas[view.human] ?? 0) > 0 && (
        <div className="crystal-settle-bar" data-testid="crystal-settle-bar">
          <span>💎 登入 Online 帳號即可於單人對戰累積水晶</span>
          {onOpenOnlineLogin && (
            <button type="button" className="small primary" onClick={onOpenOnlineLogin}>
              立即登入
            </button>
          )}
        </div>
      )}
      {!benchmark && !onlinePostHand?.postHandPrompt && onNextHand && onChangeAutoNextDelay && (
        <div className="auto-next-bar" data-testid="auto-next-bar">
          <span className="small muted">⏱️ 自動下一局：</span>
          <div className="auto-next-pills">
            {AUTO_NEXT_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                className={autoNextDelay === sec ? 'on' : ''}
                onClick={() => {
                  setPaused(false)
                  onChangeAutoNextDelay(sec)
                }}
              >
                {sec === 0 ? '關' : `${sec}秒`}
              </button>
            ))}
          </div>
        </div>
      )}
      {onlinePostHand?.postHandPrompt === 'quick_ready' && (
        <div
          className="auto-next-bar"
          data-testid="online-quick-ready-bar"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: '#fde047' }}>
              ⏱️ 街場自動準備：{readySec ?? 10} 秒後自動開下一局
            </strong>
            <span className="small muted">
              已準備 {onlinePostHand.readyCount} / {onlinePostHand.totalHumans} 人
            </span>
          </div>
          <button
            type="button"
            className="primary"
            disabled={onlinePostHand.isReady}
            onClick={onlinePostHand.onReadyNext}
            data-testid="online-ready-next-btn"
          >
            {onlinePostHand.isReady ? '✅ 已準備，等待其他玩家…' : '✅ 準備下一局 (Ready)'}
          </button>
        </div>
      )}
      {onlinePostHand?.postHandPrompt === 'host_decide' && (
        <div
          className="auto-next-bar"
          data-testid="online-host-decide-bar"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
        >
          <div className="small" style={{ color: '#fbbf24', fontWeight: 800 }}>
            ⚠️ 有玩家中途離場（本局已由普通託管代打完畢）
          </div>
          {onlinePostHand.isHost ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="primary"
                style={{ flex: 1 }}
                onClick={onlinePostHand.onHostFillAi}
                data-testid="online-host-fill-ai"
              >
                🤖 補 AI 即開下一局
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                onClick={onlinePostHand.onHostWaitPlayers}
                data-testid="online-host-wait-players"
              >
                ⏳ 繼續等人先開波
              </button>
            </div>
          ) : (
            <div className="small muted">⏳ 等待房主決定補 AI 或繼續等人…</div>
          )}
        </div>
      )}
      {!benchmark && (crucialLoading || crucialTurn) && (
        <div
          data-testid="crucial-turn-card"
          style={{
            margin: '10px 0',
            padding: '10px 12px',
            borderRadius: 12,
            background: crucialTurn?.perfectHand
              ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(6, 95, 70, 0.2))'
              : 'linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(120, 53, 15, 0.22))',
            border: crucialTurn?.perfectHand
              ? '1px solid rgba(52, 211, 153, 0.45)'
              : '1px solid rgba(251, 191, 36, 0.45)',
          }}
        >
          {crucialLoading ? (
            <div className="small muted">🔍 正在覆盤分析今局「關鍵一手」…</div>
          ) : crucialTurn?.perfectHand ? (
            <div className="small" style={{ fontWeight: 700, color: '#6ee7b7' }}>
              ✨ 關鍵一手覆盤：{crucialTurn.impactText}
            </div>
          ) : crucialTurn ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13, color: '#fde047' }}>
                  💡 關鍵一手 · 第 {crucialTurn.turnNumber} 手
                </strong>
                <span className="small" style={{ color: '#fca5a5', fontWeight: 700 }}>
                  {crucialTurn.impactText}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="muted">你打咗：</span>
                  {crucialTurn.chosenTile !== null && <Tile tile={crucialTurn.chosenTile} size="sm" />}
                  <strong>{crucialTurn.chosenLabel}</strong>
                </span>
                <span style={{ color: '#94a3b8' }}>→</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#86efac' }}>
                  <span>AI 建議：</span>
                  {crucialTurn.bestTile !== null && <Tile tile={crucialTurn.bestTile} size="sm" />}
                  <strong>{crucialTurn.bestLabel}</strong>
                </span>
              </div>
              {crucialTurn.explanation && (
                <div className="small muted" style={{ marginTop: 4, lineHeight: 1.35 }}>
                  {crucialTurn.explanation}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
      <div className="buttons" style={{ flexWrap: 'wrap' }}>
        {benchmark ? (
          <button className="primary" data-testid="benchmark-next" onClick={onNextBenchmark} disabled={!onNextBenchmark}>
            下一局 · {benchmarkLabel}
          </button>
        ) : (
          <>
            {onNextHand && !onlinePostHand?.postHandPrompt && (
              <button className="primary" data-testid="next-hand" onClick={onNextHand}>
                {countdown !== null && countdown > 0 ? `${nextLabel} (${countdown}s)` : nextLabel}
              </button>
            )}
            {countdown !== null && countdown > 0 && !onlinePostHand?.postHandPrompt && (
              <button type="button" onClick={() => setPaused(true)}>
                ⏸️ 暫停倒數
              </button>
            )}
            {onLeaveMatch ? (
              <button
                type="button"
                onClick={onLeaveMatch}
                data-testid="gameover-leave-match"
                style={{ background: 'rgba(220, 38, 38, 0.32)', borderColor: '#f87171', color: '#fecaca', fontWeight: 800 }}
              >
                🚪 退出房間（走場）
              </button>
            ) : (
              <button onClick={onNewGame}>🏠 返回主頁</button>
            )}
          </>
        )}
        <button onClick={onClose}>關閉</button>
        {!benchmark && !onlinePostHand && (
          <button onClick={loadReview} disabled={loading || review !== null}>
            {loading ? '檢討中…' : '檢討'}
          </button>
        )}
      </div>
      {review && <Review items={review} />}
    </div>
    </div>
  )
}

function Review({ items }: { items: ReviewItem[] }) {
  const costly = items.filter((i) => (i.loss ?? 0) > 0.5)
  const total = items.reduce((s, i) => s + Math.max(0, i.loss ?? 0), 0)
  return (
    <div className="review" data-testid="review">
      <p>
        共 {items.length} 個決定，與電腦首選不同而期望分差逾半分的有 {costly.length} 個（合共 {total.toFixed(1)} 分）。
      </p>
      <ol>
        {costly.map((i) => (
          <li key={i.index}>
            第 {i.index + 1} 手：你「{i.chosen_label}」，電腦首選「{i.best.label}」，相差 {(i.loss ?? 0).toFixed(1)} 分
          </li>
        ))}
      </ol>
    </div>
  )
}
