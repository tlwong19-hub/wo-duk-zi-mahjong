import type { GameVariant, Hints, MoveStats } from '../api'
import type { CoachBreakdown } from '../strategyAdvisor'
import { planName, tileName } from '../tiles'

export type StudyMode = 'off' | 'hints' | 'quiz'

interface Props {
  mode: StudyMode
  setMode: (m: StudyMode) => void
  hints: Hints | null
  loading: boolean
  variant?: GameVariant
  recommendedAction?: number | null
  strategyTag?: string | null
  coach?: CoachBreakdown | null
  showDanger: boolean
  setShowDanger: (b: boolean) => void
  quizFeedback: QuizFeedback | null
  onPick: (action: number) => void
}

export interface QuizFeedback {
  chosen: string
  best: MoveStats
  chosenStats: MoveStats | null
  critique?: string
}

const pct = (x: number) => `${Math.round(x * 100)}%`

function fmtEv(x: number, variant?: GameVariant): string {
  if (variant === 'paomazai') {
    return x >= 0 ? `+$${x.toFixed(1)}` : `-$${Math.abs(x).toFixed(1)}`
  }
  if (variant === 'riichi') {
    return `${x >= 0 ? '+' : ''}${Math.round(x)}`
  }
  return `${x >= 0 ? '+' : ''}${x.toFixed(1)}`
}

function fmtCi(x: number, variant?: GameVariant): string {
  if (variant === 'riichi') return `${Math.round(x)}`
  return x.toFixed(1)
}

function MoveTable({
  moves,
  variant,
  recommendedAction,
  onPick,
}: {
  moves: MoveStats[]
  variant?: GameVariant
  recommendedAction?: number | null
  onPick: (a: number) => void
}) {
  const sorted = [...moves].sort((a, b) => b.mean - a.mean)
  const topMove = sorted[0]
  const topAction = topMove?.action
  const solverRec = sorted.find((m) => m.recommended)
  const displayRecAction =
    recommendedAction !== undefined && recommendedAction !== null && sorted.some((m) => m.action === recommendedAction)
      ? recommendedAction
      : solverRec &&
          topMove &&
          solverRec.action !== topMove.action &&
          solverRec.mean < topMove.mean &&
          solverRec.deal_in_rate >= topMove.deal_in_rate
        ? topMove.action
        : (solverRec?.action ?? topAction)

  // Always show recommended move + top EV alternatives (up to 4 rows)
  const visible: MoveStats[] = []
  const recMove = sorted.find((m) => m.action === displayRecAction)
  if (recMove) visible.push(recMove)
  for (const m of sorted) {
    if (visible.length >= 4) break
    if (!visible.some((v) => v.action === m.action)) visible.push(m)
  }

  return (
    <table className="moves" data-testid="hint-moves">
      <thead>
        <tr>
          <th>著法</th>
          <th>{variant === 'paomazai' ? '期望收益' : variant === 'riichi' ? '期望點' : '期望分'}</th>
          <th>勝率</th>
          <th>{variant === 'paomazai' ? '銃/放槓' : '出銃率'}</th>
        </tr>
      </thead>
      <tbody>
        {visible.map((m) => {
          const isRec = m.action === displayRecAction
          return (
            <tr key={m.action} className={isRec ? 'best' : ''} onClick={() => onPick(m.action)} title="按此選擇">
              <td>
                {isRec && (
                  <span title={m.action === topAction ? '期望最高且教練首選' : '教練按攻守風險優先推薦'}>
                    {m.action === topAction ? '★ ' : '🛡️ '}
                  </span>
                )}
                {m.label}
                {isRec && m.action !== topAction && (
                  <span className="small muted" style={{ marginLeft: 4, whiteSpace: 'nowrap' }}>
                    （攻守首選）
                  </span>
                )}
              </td>
              <td>
                {fmtEv(m.mean, variant)} <span className="ci">±{fmtCi(m.ci95, variant)}</span>
              </td>
              <td>{pct(m.win_rate)}</td>
              <td>{pct(m.deal_in_rate)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Study mode: 提示 shows the solver's top moves + deep coach analysis; 測驗 grades & critiques your move. */
export function StudyPanel({
  mode,
  setMode,
  hints,
  loading,
  variant,
  recommendedAction,
  strategyTag,
  coach,
  showDanger,
  setShowDanger,
  quizFeedback,
  onPick,
}: Props) {
  return (
    <aside className="study" data-testid="study">
      <div className="study-modes">
        {(['off', 'hints', 'quiz'] as StudyMode[]).map((m) => (
          <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {{ off: '關', hints: '提示', quiz: '測驗' }[m]}
          </button>
        ))}
      </div>
      <label className="toggle">
        <input type="checkbox" checked={showDanger} onChange={(e) => setShowDanger(e.target.checked)} /> 顯示危險度
      </label>
      {mode !== 'off' && loading && <p className="muted">教練深度模擬分析中…</p>}
      {mode === 'hints' && hints && !loading && (
        <>
          {strategyTag && (
            <div style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className="rec-strategy-tag">{strategyTag}</span>
            </div>
          )}
          {coach && (
            <div
              className="coach-card"
              data-testid="study-coach-card"
              style={{
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(250, 204, 21, 0.35)',
                borderRadius: 8,
                padding: '8px 10px',
                marginBottom: 8,
                fontSize: 12.5,
                lineHeight: 1.5,
              }}
            >
              <div style={{ fontWeight: 700, color: '#fef08a', marginBottom: 4 }}>
                💡 {coach.headline}
              </div>
              {coach.warnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    background: 'rgba(220, 38, 38, 0.22)',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    color: '#fecaca',
                    borderRadius: 6,
                    padding: '4px 7px',
                    marginBottom: 4,
                    fontSize: 12,
                  }}
                >
                  {w}
                </div>
              ))}
              <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 3 }}>
                <li>
                  <strong>牌效進張：</strong>
                  {coach.efficiency}
                </li>
                <li>
                  <strong>做牌路線：</strong>
                  {coach.route}
                </li>
                <li>
                  <strong>防守讀牌：</strong>
                  {coach.defense}
                </li>
                {coach.comparison && (
                  <li>
                    <strong>首選優勢：</strong>
                    {coach.comparison}
                  </li>
                )}
              </ul>
            </div>
          )}
          <MoveTable
            moves={hints.solver.moves}
            variant={variant}
            recommendedAction={recommendedAction}
            onPick={onPick}
          />
          <p className="muted small">
            蒙地卡羅模擬 {hints.solver.samples} 局 · {Math.round(hints.solver.elapsed_ms)} 毫秒（± 為 95% 信賴區間）。
          </p>
          <Progress hints={hints} variant={variant} />
          {hints.discards && <DiscardTable hints={hints} variant={variant} />}
        </>
      )}
      {mode === 'quiz' && quizFeedback && (
        <div className="quiz" data-testid="quiz-feedback">
          {quizFeedback.chosenStats && quizFeedback.chosenStats.action === quizFeedback.best.action ? (
            <p className="good">
              ✅ 你的「{quizFeedback.chosen}」與教練首選一致！
              {quizFeedback.critique && (
                <span style={{ display: 'block', marginTop: 4, fontSize: 12, opacity: 0.92 }}>
                  {quizFeedback.critique}
                </span>
              )}
            </p>
          ) : (
            <div className="bad">
              <p style={{ margin: 0 }}>
                你選「{quizFeedback.chosen}」；教練首選「{quizFeedback.best.label}」
                {quizFeedback.chosenStats && (
                  <>
                    （期望相差 {fmtEv(quizFeedback.best.mean - quizFeedback.chosenStats.mean, variant)}）
                  </>
                )}
                。
              </p>
              {quizFeedback.critique && (
                <p style={{ margin: '5px 0 0', fontSize: 12.5, lineHeight: 1.45 }}>
                  {quizFeedback.critique}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {mode === 'quiz' && !quizFeedback && !loading && <p className="muted">出牌後即時顯示教練評分與牌理點評。</p>}
      <details className="help">
        <summary>點樣睇教練分析</summary>
        <ul>
          <li>期望分／收益：以專屬規則蒙地卡羅模擬打到完局嘅平均得失（已計各 Mode 番數、獎馬、明暗槓錢、ドラ寶牌及包牌風險）。</li>
          <li>勝率：自己食糊／自摸嘅機會；出銃率：打出後被人食糊（或跑馬仔放明槓）嘅風險。</li>
          <li>防守讀牌：自動識別現物（0% 即時銃率）、四枚壁（No-Chance）、筋牌、熟張字牌、三副露包十二張及振聽警告。</li>
        </ul>
      </details>
    </aside>
  )
}

function Progress({ hints, variant }: { hints: Hints; variant?: GameVariant }) {
  const p = hints.progress
  const show = (n: number) => (n < 0 ? '已糊' : n >= 20 ? '未有夠番路線' : String(n))
  const showFaan = variant === 'hk' || variant === 'two_player'
  const unit = variant === 'taiwan' ? '台' : variant === 'riichi' ? '飜' : '番'
  return (
    <div className="progress">
      <span>向聽 {show(p.shanten)}</span>
      {showFaan && <span>番數向聽 {show(p.faan_shanten)}</span>}
      {p.target && (
        <span>
          目標：{planName(p.target)}（保底 {p.target.faan} {unit}）
        </span>
      )}
    </div>
  )
}

function DiscardTable({ hints, variant }: { hints: Hints; variant?: GameVariant }) {
  const useFaan = variant === 'hk' || variant === 'two_player'
  const isPao = variant === 'paomazai'
  const rows = [...(hints.discards ?? [])].sort((a, b) =>
    useFaan
      ? a.faan_shanten - b.faan_shanten || b.faan_ukeire - a.faan_ukeire || a.shanten - b.shanten || b.ukeire - a.ukeire
      : a.shanten - b.shanten || b.faan_ukeire - a.faan_ukeire || b.ukeire - a.ukeire,
  )
  return (
    <table className="discards">
      <thead>
        <tr>
          <th>打</th>
          {useFaan && <th>番向聽</th>}
          {useFaan && <th>夠番張</th>}
          <th>向聽</th>
          <th>{isPao ? '真進張' : '進張'}</th>
          {isPao ? <th>碰加權</th> : <th>自摸率</th>}
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 8).map((r) => (
          <tr key={r.tile}>
            <td>{tileName(r.tile)}</td>
            {useFaan && <td>{r.faan_shanten >= 20 ? '–' : r.faan_shanten}</td>}
            {useFaan && <td>{r.faan_ukeire}</td>}
            <td>{r.shanten}</td>
            <td>{r.ukeire}</td>
            <td>{isPao ? r.faan_ukeire : r.solo ? pct(r.solo.win_rate) : '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
