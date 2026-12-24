import { useEffect, useMemo, useState } from 'react'
import type { ScorePlayerStats, ScoreRules, ScoreSession, ScoreVariant } from '../scorekeeper'
import {
  HK_PAYOUT_PRESETS,
  SCORE_WINDS,
  applyDraw,
  applyFalseWin,
  applyKongCash,
  applyPaomazaiRates,
  applyWin,
  calcCapFalseWinPenalty,
  calcWinAmounts,
  computeAllParticipantStats,
  computeSettlement,
  computeTotalsAndStats,
  createPresetRules,
  loadSavedNames,
  loadScoreSession,
  saveSavedNames,
  saveScoreSession,
  substitutePlayer,
  swapSeats,
  undoLastEntry,
  unitLabel,
  variantLabel,
} from '../scorekeeper'
import { FaanTableModal } from './FaanTableModal'

type Step = 'rules' | 'names' | 'play'
type SubPage = 'table' | 'settle' | 'log' | 'stats'
type LayoutMode = 'grid' | 'diamond'

function quickFaanOptions(r: ScoreRules): number[] {
  const start = Math.max(0, r.minFaan)
  const end = r.variant === 'taiwan' ? Math.max(16, r.maxFaan) : Math.max(13, r.maxFaan)
  return Array.from({ length: Math.max(1, end - start + 1) }, (_, i) => start + i)
}

const VARIANTS: { id: ScoreVariant; label: string; desc: string }[] = [
  { id: 'hk', label: '香港麻雀', desc: '半辣上／自訂每番銀碼・10番封頂全派' },
  { id: 'paomazai', label: '跑馬仔', desc: '五蚊十蚊・即時槓錢・贏家做莊（多響銃家莊）' },
  { id: 'taiwan', label: '台灣麻雀', desc: '底＋台計算・莊家連莊加台' },
  { id: 'riichi', label: '日本麻雀', desc: '1–13飜（滿貫至役滿）・莊家1.5倍' },
]

export function Scorekeeper() {
  const existing = useMemo(() => loadScoreSession(), [])
  const [session, setSession] = useState<ScoreSession | null>(existing)
  const [step, setStep] = useState<Step>(existing ? 'play' : 'rules')
  const [subPage, setSubPage] = useState<SubPage>('table')
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(() => {
    try {
      return localStorage.getItem('sk_layout_mode') === 'diamond' ? 'diamond' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const setLayoutMode = (m: LayoutMode) => {
    setLayoutModeState(m)
    try {
      localStorage.setItem('sk_layout_mode', m)
    } catch {
      // ignore
    }
  }
  const [showFaanTable, setShowFaanTable] = useState(false)
  const [copyToast, setCopyToast] = useState(false)

  // Setup draft state
  const [rules, setRules] = useState<ScoreRules>(() => existing?.rules ?? createPresetRules('hk', 4))
  const [pmzPreset, setPmzPreset] = useState<'1_2' | '5_10' | '10_20' | 'custom'>(() => {
    const r = existing?.rules
    if (!r || (r.pmzDiscard === 10 && r.pmzKongAdded === 5)) return '5_10'
    if (r.pmzDiscard === 2 && r.pmzKongAdded === 1) return '1_2'
    if (r.pmzDiscard === 20 && r.pmzKongAdded === 10) return '10_20'
    return 'custom'
  })
  const [names, setNames] = useState<string[]>(() => {
    const saved = loadSavedNames()
    return [saved[0] ?? '東家', saved[1] ?? '南家', saved[2] ?? '西家', saved[3] ?? '北家']
  })

  // Active modals on the scoring table
  const [winModal, setWinModal] = useState<{
    mode: 'ron' | 'self_draw' | 'multi_ron'
    primaryWinner: number
    loserIdx: number
    faanByWinner: Record<number, number>
    multiWinners: number[]
    baoIdx: number | null
    horsesHit: number
    robbedKong: boolean
  } | null>(null)

  const [falseWinModal, setFalseWinModal] = useState<{
    offenderIdx: number
  } | null>(null)

  const [kongModal, setKongModal] = useState<{
    kind: 'open' | 'added' | 'concealed'
    winnerIdx: number
    fromIdx: number
  } | null>(null)

  const [swapModal, setSwapModal] = useState<{ a: number; b: number } | null>(null)
  const [subModal, setSubModal] = useState<{ seatIdx: number; newName: string } | null>(null)

  useEffect(() => {
    saveScoreSession(session)
  }, [session])

  const selectVariant = (v: ScoreVariant) => {
    setRules((prev) => createPresetRules(v, prev.playerCount))
  }

  const updateFaanVal = (f: number, val: number) => {
    setRules((prev) => ({
      ...prev,
      faanTable: { ...prev.faanTable, [f]: Math.max(0, Number.isFinite(val) ? val : 0) },
    }))
  }

  const startSession = () => {
    const n = rules.playerCount
    const finalNames = Array.from({ length: n }, (_, i) => (names[i] || '').trim() || `${SCORE_WINDS[i]}家`)
    saveSavedNames([...finalNames, names[3] ?? '北家'])
    const next: ScoreSession = {
      rules,
      players: finalNames,
      seatPlayerIds: Array.from({ length: n }, (_, i) => `p_${Date.now()}_${i}`),
      retiredPlayers: [],
      dealerIdx: 0,
      roundWind: 0,
      handInRound: 1,
      dealerStreak: 0,
      jackpot: 0,
      logs: [],
    }
    setSession(next)
    setSubPage('table')
    setStep('play')
  }

  const openWinForPlayer = (winnerIdx: number, mode: 'ron' | 'self_draw' | 'multi_ron' = 'ron') => {
    if (!session) return
    const n = session.rules.playerCount
    const defaultLoser = (winnerIdx + n - 1) % n
    const defaultFaan = Math.max(session.rules.minFaan, session.rules.variant === 'hk' ? 3 : session.rules.variant === 'riichi' ? 1 : 0)
    const initialFaanMap: Record<number, number> = {}
    for (let i = 0; i < n; i++) initialFaanMap[i] = defaultFaan
    setWinModal({
      mode,
      primaryWinner: winnerIdx,
      loserIdx: defaultLoser,
      faanByWinner: initialFaanMap,
      multiWinners: [winnerIdx],
      baoIdx: null,
      horsesHit: 0,
      robbedKong: false,
    })
  }

  const submitWin = () => {
    if (!session || !winModal) return
    if (winModal.mode === 'multi_ron') {
      const validWinners = winModal.multiWinners.filter((idx) => idx !== winModal.loserIdx)
      if (validWinners.length === 0) return
      setSession((prev) =>
        prev
          ? applyWin(prev, {
              mode: 'multi_ron',
              winners: validWinners.map((idx) => ({ idx, faan: winModal.faanByWinner[idx] ?? prev.rules.minFaan })),
              loserIdx: winModal.loserIdx,
              baoIdx: null,
              horsesHit: 0,
            })
          : prev,
      )
    } else if (winModal.mode === 'self_draw') {
      setSession((prev) =>
        prev
          ? applyWin(prev, {
              mode: 'self_draw',
              winners: [{ idx: winModal.primaryWinner, faan: winModal.faanByWinner[winModal.primaryWinner] ?? prev.rules.minFaan }],
              loserIdx: null,
              baoIdx: winModal.baoIdx,
              horsesHit: winModal.horsesHit,
            })
          : prev,
      )
    } else {
      if (winModal.loserIdx === winModal.primaryWinner) return
      setSession((prev) =>
        prev
          ? applyWin(prev, {
              mode: 'ron',
              winners: [{ idx: winModal.primaryWinner, faan: winModal.faanByWinner[winModal.primaryWinner] ?? prev.rules.minFaan }],
              loserIdx: winModal.loserIdx,
              baoIdx: null,
              horsesHit: 0,
              robbedKong: winModal.robbedKong,
            })
          : prev,
      )
    }
    setWinModal(null)
  }

  const stats = useMemo(() => (session ? computeTotalsAndStats(session) : []), [session])

  // ===== STEP 1: RULES SETUP =====
  if (step === 'rules') {
    const u = unitLabel(rules.variant)
    const faanRange =
      rules.variant === 'hk' || rules.variant === 'riichi'
        ? Array.from({ length: Math.max(1, rules.maxFaan - rules.minFaan + 1) }, (_, i) => rules.minFaan + i)
        : []

    return (
      <div className="sk-wrap" data-testid="scorekeeper-rules">
        <div className="sk-card">
          <div className="sk-card-head">
            <h2>🧮 麻雀計數機 · 步驟 1/2：規則設定</h2>
            <button
              type="button"
              className="sk-faan-ref-btn"
              onClick={() => setShowFaanTable(true)}
              data-testid="sk-open-faan-table"
            >
              📖 {variantLabel(rules.variant)}計番表
            </button>
          </div>
          {session && (
            <div className="sk-resume-bar">
              <span>有進行中嘅記數場次（{variantLabel(session.rules.variant)} · {session.logs.length} 筆紀錄）</span>
              <button className="primary" onClick={() => setStep('play')}>
                返回記數枱
              </button>
            </div>
          )}

          {/* 1. Variant Preset */}
          <fieldset className="sk-fieldset">
            <legend>選擇玩法</legend>
            <div className="sk-variant-grid">
              {VARIANTS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={rules.variant === v.id ? 'sk-var-btn active' : 'sk-var-btn'}
                  onClick={() => selectVariant(v.id)}
                >
                  <strong>{v.label}</strong>
                  <span className="small muted">{v.desc}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* 2. Player count & Dealer / Jackpot rules */}
          <fieldset className="sk-fieldset">
            <legend>人數、莊家與流局彩池</legend>
            <div className="sk-row">
              <span>人數：</span>
              <div className="sk-seg">
                <button
                  type="button"
                  className={rules.playerCount === 4 ? 'on' : ''}
                  onClick={() => setRules({ ...rules, playerCount: 4 })}
                >
                  4 人麻雀（東南西北）
                </button>
                <button
                  type="button"
                  className={rules.playerCount === 3 ? 'on' : ''}
                  onClick={() => setRules({ ...rules, playerCount: 3 })}
                >
                  3 人麻雀（東南西）
                </button>
                <button
                  type="button"
                  className={rules.playerCount === 2 ? 'on' : ''}
                  onClick={() => setRules({ ...rules, playerCount: 2 })}
                >
                  2 人麻雀（1v1 單挑）
                </button>
              </div>
            </div>

            <div className="sk-row">
              <span>流局過唔過莊：</span>
              <div className="sk-seg">
                <button
                  type="button"
                  className={!rules.drawPassesDealer ? 'on' : ''}
                  onClick={() => setRules({ ...rules, drawPassesDealer: false })}
                >
                  流局連莊（唔過莊）
                </button>
                <button
                  type="button"
                  className={rules.drawPassesDealer ? 'on' : ''}
                  onClick={() => setRules({ ...rules, drawPassesDealer: true })}
                >
                  流局過莊
                </button>
              </div>
            </div>

            <div className="sk-row">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                <span>🎰 流局 Jackpot（每人夾 $）：</span>
                <input
                  type="number"
                  min={0}
                  step={5}
                  style={{ width: 96, padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--paper)', color: 'var(--ink)' }}
                  value={rules.drawJackpotPerPlayer}
                  onChange={(e) => setRules({ ...rules, drawJackpotPerPlayer: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
            </div>
            <div className="small muted">
              💥 炸糊罰款已自動設定為封頂賠其餘 {rules.playerCount - 1} 家（每家 ${calcCapFalseWinPenalty(rules)}，共 -${calcCapFalseWinPenalty(rules) * (rules.playerCount - 1)}），無需手動輸入。
            </div>
          </fieldset>

          {/* 3. Variant-specific customizable payouts */}
          <fieldset className="sk-fieldset">
            <legend>自訂銀碼與封頂規則</legend>

            {(rules.variant === 'hk' || rules.variant === 'riichi') && (
              <>
                {rules.variant === 'hk' && (
                  <div className="sk-row">
                    <span>常用 3 番起糊預設：</span>
                    <div className="sk-seg">
                      {HK_PAYOUT_PRESETS.map((p) => {
                        const isActive =
                          rules.minFaan === p.minFaan &&
                          rules.maxFaan === p.maxFaan &&
                          rules.faanTable[3] === p.table[3] &&
                          rules.faanTable[p.maxFaan] === p.table[p.maxFaan]
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={isActive ? 'on' : ''}
                            onClick={() =>
                              setRules((prev) => ({
                                ...prev,
                                minFaan: p.minFaan,
                                maxFaan: p.maxFaan,
                                faanTable: { ...p.table },
                              }))
                            }
                            data-testid={`hk-preset-${p.id}`}
                          >
                            {p.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <div className="sk-grid-2">
                  <label>
                    起糊（{u}）
                    <select
                      value={rules.minFaan}
                      onChange={(e) => {
                        const nextMin = Number(e.target.value)
                        setRules((prev) => ({
                          ...prev,
                          minFaan: nextMin,
                          maxFaan: Math.max(nextMin, prev.maxFaan),
                        }))
                      }}
                      data-testid="sk-min-faan"
                    >
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} {u}起糊
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    封頂上限（{u}）
                    <select
                      value={rules.maxFaan}
                      onChange={(e) => setRules((prev) => ({ ...prev, maxFaan: Number(e.target.value) }))}
                      data-testid="sk-max-faan"
                    >
                      {[5, 6, 7, 8, 9, 10, 11, 12, 13]
                        .filter((n) => n >= rules.minFaan)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n} {u}封頂
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <label className="sk-check">
                  <input
                    type="checkbox"
                    checked={rules.limitAllPay}
                    onChange={(e) => setRules({ ...rules, limitAllPay: e.target.checked })}
                  />
                  <span>
                    <strong>封頂（{rules.maxFaan}{u}）自動全派</strong>（食出銃時其餘各家一齊派，唔使單一家硬食）
                  </span>
                </label>
                <div className="sk-row">
                  <span>自摸每家俾：</span>
                  <div className="sk-seg">
                    <button
                      type="button"
                      className={rules.selfDrawRatio === 0.5 ? 'on' : ''}
                      onClick={() => setRules({ ...rules, selfDrawRatio: 0.5 })}
                    >
                      每家半份（共 1.5x）
                    </button>
                    <button
                      type="button"
                      className={rules.selfDrawRatio === 1 ? 'on' : ''}
                      onClick={() => setRules({ ...rules, selfDrawRatio: 1 })}
                    >
                      每家全份（共 3x）
                    </button>
                  </div>
                </div>
                <div className="small muted" style={{ marginTop: 6 }}>
                  每{u}出銃銀碼表（可直接輸入修改每{u}幾蚊）：
                </div>
                <div className="sk-faan-table">
                  {faanRange.map((f) => (
                    <label key={f} className="sk-faan-cell">
                      <span>
                        {f}
                        {u}
                        {f === rules.maxFaan ? '封頂' : ''}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={rules.faanTable[f] ?? 0}
                        onChange={(e) => updateFaanVal(f, Number(e.target.value))}
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {rules.variant === 'paomazai' && (
              <>
                <div className="sk-row">
                  <span>銀碼模式：</span>
                  <div className="sk-seg">
                    <button
                      type="button"
                      className={pmzPreset === '1_2' ? 'on' : ''}
                      onClick={() => {
                        setPmzPreset('1_2')
                        setRules((prev) => applyPaomazaiRates(prev, 2, 1))
                      }}
                    >
                      1蚊 / 2蚊
                    </button>
                    <button
                      type="button"
                      className={pmzPreset === '5_10' ? 'on' : ''}
                      onClick={() => {
                        setPmzPreset('5_10')
                        setRules((prev) => applyPaomazaiRates(prev, 10, 5))
                      }}
                    >
                      5蚊 / 10蚊
                    </button>
                    <button
                      type="button"
                      className={pmzPreset === '10_20' ? 'on' : ''}
                      onClick={() => {
                        setPmzPreset('10_20')
                        setRules((prev) => applyPaomazaiRates(prev, 20, 10))
                      }}
                    >
                      10蚊 / 20蚊
                    </button>
                    <button
                      type="button"
                      className={pmzPreset === 'custom' ? 'on' : ''}
                      onClick={() => setPmzPreset('custom')}
                    >
                      自訂銀碼
                    </button>
                  </div>
                </div>
                {pmzPreset === 'custom' && (
                  <div className="sk-grid-2">
                    <label>
                      食糊幾錢（出銃／自摸／獎馬 $）
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={rules.pmzDiscard}
                        onChange={(e) => setRules((prev) => applyPaomazaiRates(prev, Number(e.target.value) || 0, prev.pmzKongAdded))}
                      />
                    </label>
                    <label>
                      槓牌幾錢（加槓底，每家 $）
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={rules.pmzKongAdded}
                        onChange={(e) => setRules((prev) => applyPaomazaiRates(prev, prev.pmzDiscard, Number(e.target.value) || 0))}
                      />
                    </label>
                  </div>
                )}
                <div className="sk-preview-box">
                  自動換算：出銃 ${rules.pmzDiscard}・自摸每家 ${rules.pmzSelfDraw}・每馬每家 ${rules.pmzHorsePerPayer}・搶槓包 ${rules.pmzRobKong}｜明槓包 ${rules.pmzKongOpen}・加槓每家 ${rules.pmzKongAdded}・暗槓每家 ${rules.pmzKongConcealed}
                </div>
              </>
            )}

            {rules.variant === 'taiwan' && (
              <div className="sk-grid-2">
                <label>
                  底分 ($)
                  <input type="number" min={0} value={rules.taiwanBase} onChange={(e) => setRules({ ...rules, taiwanBase: Number(e.target.value) || 0 })} />
                </label>
                <label>
                  每台 ($)
                  <input type="number" min={0} value={rules.taiwanPerTai} onChange={(e) => setRules({ ...rules, taiwanPerTai: Number(e.target.value) || 0 })} />
                </label>
                <label>
                  莊家基本加台
                  <input type="number" min={0} value={rules.taiwanDealerBonus} onChange={(e) => setRules({ ...rules, taiwanDealerBonus: Number(e.target.value) || 0 })} />
                </label>
              </div>
            )}
          </fieldset>

          <div className="buttons" style={{ justifyContent: 'flex-end' }}>
            <button className="primary" onClick={() => setStep('names')} data-testid="sk-next-names">
              下一步：輸入 {rules.playerCount} 位玩家名稱 →
            </button>
          </div>
        </div>
        {showFaanTable && (
          <FaanTableModal initialVariant={rules.variant} onClose={() => setShowFaanTable(false)} />
        )}
      </div>
    )
  }

  // ===== STEP 2: 2P / 3P / 4P DEDICATED NAME ENTRY UI =====
  if (step === 'names') {
    const is3P = rules.playerCount === 3
    const is2P = rules.playerCount === 2
    return (
      <div className="sk-wrap" data-testid="scorekeeper-names">
        <div className="sk-card">
          <h2>👥 步驟 2/2：輸入 {rules.playerCount} 人麻雀座位名稱</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            玩法：{variantLabel(rules.variant)} · {is2P ? '二人麻雀（1v1 對決）' : is3P ? '三人麻雀（東／南／西）' : '四人麻雀（東／南／西／北）'}
          </p>

          {is2P || is3P ? (
            <div className={is2P ? 'sk-grid-2' : 'sk-seats-3p'}>
              {(is2P ? [0, 1] : [0, 1, 2]).map((i) => (
                <div key={i} className={`sk-seat-input seat-${i}`}>
                  <span className="sk-seat-wind">
                    {SCORE_WINDS[i]}位 {i === 0 ? '（首局莊）' : is2P ? '（對手）' : ''}
                  </span>
                  <input
                    type="text"
                    value={names[i] ?? ''}
                    placeholder={`輸入${SCORE_WINDS[i]}家名字`}
                    onChange={(e) => {
                      const next = [...names]
                      next[i] = e.target.value
                      setNames(next)
                    }}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="sk-seats-4p">
              {/* Visual cross-table layout: Top(西2), Left(北3), Right(南1), Bottom(東0 莊) */}
              <div className="sk-seat-input pos-top">
                <span className="sk-seat-wind">西位（對家）</span>
                <input
                  type="text"
                  value={names[2] ?? ''}
                  placeholder="西家名字"
                  onChange={(e) => {
                    const next = [...names]
                    next[2] = e.target.value
                    setNames(next)
                  }}
                />
              </div>
              <div className="sk-seat-input pos-left">
                <span className="sk-seat-wind">北位（上家）</span>
                <input
                  type="text"
                  value={names[3] ?? ''}
                  placeholder="北家名字"
                  onChange={(e) => {
                    const next = [...names]
                    next[3] = e.target.value
                    setNames(next)
                  }}
                />
              </div>
              <div className="sk-seat-center">🀄 四人麻雀枱</div>
              <div className="sk-seat-input pos-right">
                <span className="sk-seat-wind">南位（下家）</span>
                <input
                  type="text"
                  value={names[1] ?? ''}
                  placeholder="南家名字"
                  onChange={(e) => {
                    const next = [...names]
                    next[1] = e.target.value
                    setNames(next)
                  }}
                />
              </div>
              <div className="sk-seat-input pos-bot">
                <span className="sk-seat-wind">東位（首局莊）</span>
                <input
                  type="text"
                  value={names[0] ?? ''}
                  placeholder="東家名字"
                  onChange={(e) => {
                    const next = [...names]
                    next[0] = e.target.value
                    setNames(next)
                  }}
                />
              </div>
            </div>
          )}

          <div className="buttons" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <button onClick={() => setStep('rules')}>← 返回改規則</button>
            <button className="primary" onClick={startSession} data-testid="sk-start-session">
              🀄 開枱記數！
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ===== STEP 3: ACTIVE SCOREKEEPER (TABLE / SETTLE / LOG / STATS SUBPAGES) =====
  if (!session) return null
  const u = unitLabel(session.rules.variant)
  const fmtMoney = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}$${Math.abs(n)}`
  const allStats = computeAllParticipantStats(session)
  const rankedStats = [...allStats].sort((a, b) => b.net - a.net)
  const settlement = computeSettlement(session)

  const renderPlayerCard = (p: ScorePlayerStats, extraClass = '') => {
    const isDealer = p.idx === session.dealerIdx
    return (
      <button
        key={p.playerId}
        type="button"
        className={`sk-player-card ${isDealer ? 'is-dealer' : ''} ${extraClass}`.trim()}
        onClick={() => openWinForPlayer(p.idx, 'ron')}
        data-testid={`sk-player-${p.idx}`}
      >
        <div className="sk-player-top">
          <span className="sk-player-wind">{SCORE_WINDS[p.idx]}</span>
          <span className="sk-player-name">{p.name}</span>
          {isDealer && <span className="badge warn">莊</span>}
        </div>
        <div className={`sk-player-net ${p.net > 0 ? 'up' : p.net < 0 ? 'down' : ''}`}>
          {fmtMoney(p.net)}
        </div>
        <div className="sk-player-mini muted">
          食 {p.wins} · 摸 {p.selfDraws} · 銃 {p.dealIns}
          {p.horsesHit > 0 ? ` · 🐴${p.horsesHit}` : ''}
        </div>
      </button>
    )
  }

  const copySettlementText = () => {
    const lines: string[] = [
      `🀄 我毒至打牌 · ${variantLabel(session.rules.variant)} 結算找數表`,
      ...settlement.participants
        .slice()
        .sort((a, b) => b.net - a.net)
        .map((p) => `${p.name}${p.isRetired ? '(已離場)' : ''}：${fmtMoney(p.net)}`),
      '',
      '💸 建議找數方法（最少轉帳）：',
      ...(settlement.transfers.length === 0
        ? ['大家打和，無需轉帳！']
        : settlement.transfers.map(
            (t, i) =>
              `${i + 1}. ${t.fromName}${t.fromRetired ? '(離場)' : ''} ➔ ${t.toName}${t.toRetired ? '(離場)' : ''}：$${t.amount}`,
          )),
    ]
    if (settlement.jackpotRemaining > 0) {
      lines.push(`（註：枱面仍有未派流局彩池 $${settlement.jackpotRemaining}）`)
    }
    const text = lines.join('\n')
    try {
      navigator.clipboard?.writeText(text)
    } catch {
      // ignore
    }
    setCopyToast(true)
    window.setTimeout(() => setCopyToast(false), 2200)
  }

  // Visual SVG flow diagram coordinates for Settlement page
  const settleDebtors = settlement.participants.filter((p) => p.net < -0.001).sort((a, b) => a.net - b.net)
  const settleCreditors = settlement.participants.filter((p) => p.net > 0.001).sort((a, b) => b.net - a.net)
  const maxRows = Math.max(settleDebtors.length, settleCreditors.length, 1)
  const svgRowH = 66
  const svgH = Math.max(150, maxRows * svgRowH + 28)
  const debtorY = new Map<string, number>()
  settleDebtors.forEach((d, idx) => {
    const offset = ((maxRows - settleDebtors.length) * svgRowH) / 2
    debtorY.set(d.playerId, 44 + offset + idx * svgRowH)
  })
  const creditorY = new Map<string, number>()
  settleCreditors.forEach((c, idx) => {
    const offset = ((maxRows - settleCreditors.length) * svgRowH) / 2
    creditorY.set(c.playerId, 44 + offset + idx * svgRowH)
  })
  const maxAbsNet = Math.max(1, ...settlement.participants.map((p) => Math.abs(p.net)))

  return (
    <div className="sk-wrap" data-testid="scorekeeper-play">
      {/* Subpage Switcher */}
      <div className="sk-subtabs">
        <button className={subPage === 'table' ? 'on' : ''} onClick={() => setSubPage('table')}>
          🀄 記數枱
        </button>
        <button
          className={subPage === 'settle' ? 'on' : ''}
          onClick={() => setSubPage('settle')}
          data-testid="sk-tab-settle"
        >
          💸 找數結算
        </button>
        <button className={subPage === 'log' ? 'on' : ''} onClick={() => setSubPage('log')}>
          📜 帳目 ({session.logs.length})
        </button>
        <button className={subPage === 'stats' ? 'on' : ''} onClick={() => setSubPage('stats')}>
          📊 數據
        </button>
      </div>

      {/* SUBPAGE 1: LIVE SCORING TABLE */}
      {subPage === 'table' && (
        <div className="sk-card">
          {/* Wind, Dealer & Jackpot Header */}
          <div className="sk-status-banner">
            <div>
              <strong>
                {variantLabel(session.rules.variant)} · {SCORE_WINDS[session.roundWind]}圈 第 {session.handInRound} 局
              </strong>
              <div className="small muted">
                莊家：<strong>{session.players[session.dealerIdx]}</strong>
                {session.dealerStreak > 0 ? `（連莊 ${session.dealerStreak}）` : ''}
                {session.rules.variant === 'paomazai' && ' · 贏家做莊（多響銃家莊）'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {session.jackpot > 0 && (
                <span className="sk-jackpot-pill">🎰 彩池 ${session.jackpot}</span>
              )}
              <button
                type="button"
                className="small sk-faan-ref-btn"
                onClick={() => setShowFaanTable(true)}
                title="查看計番表"
                data-testid="sk-table-faan-btn"
              >
                📖 計番表
              </button>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setSession((prev) =>
                    prev
                      ? {
                          ...prev,
                          dealerIdx: (prev.dealerIdx + 1) % prev.rules.playerCount,
                          dealerStreak: 0,
                        }
                      : prev,
                  )
                }
                title="手動換莊"
              >
                換莊
              </button>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setSession((prev) => (prev ? { ...prev, roundWind: (prev.roundWind + 1) % 4 } : prev))
                }
                title="手動轉風圈"
              >
                轉圈
              </button>
            </div>
          </div>

          {/* Layout Mode Switcher + Seat Swap / Substitute Bar */}
          <div className="sk-mode-toolbar">
            <div className="sk-seg" style={{ flex: '0 0 auto' }}>
              <button
                type="button"
                className={layoutMode === 'grid' ? 'on' : ''}
                onClick={() => setLayoutMode('grid')}
                data-testid="sk-mode-grid"
              >
                ⊞ 4格模式
              </button>
              <button
                type="button"
                className={layoutMode === 'diamond' ? 'on' : ''}
                onClick={() => setLayoutMode('diamond')}
                data-testid="sk-mode-diamond"
              >
                ◇ 菱形牌枱
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="small"
                onClick={() => setSwapModal({ a: 0, b: 1 })}
                data-testid="sk-open-swap"
              >
                🔄 換位
              </button>
              <button
                type="button"
                className="small"
                onClick={() => setSubModal({ seatIdx: 0, newName: '' })}
                data-testid="sk-open-sub"
              >
                👤 替補
              </button>
              <button
                type="button"
                className="small sk-faan-ref-btn"
                onClick={() => setSubPage('settle')}
              >
                💸 找數表
              </button>
            </div>
          </div>

          <p className="muted small" style={{ margin: '6px 0 8px' }}>
            👆 <strong>邊個食糊／自摸，直接撳佢個位即可入數！</strong>
            {(session.retiredPlayers?.length ?? 0) > 0 && (
              <span>（已有 {session.retiredPlayers?.length} 位已離場舊手，結算時會自動計埋）</span>
            )}
          </p>

          {/* MODE 1: Classic 4-Grid Cards vs MODE 2: Diamond East/South/West/North Table */}
          {layoutMode === 'grid' ? (
            <div className={session.rules.playerCount === 3 ? 'sk-players-grid cols-3' : 'sk-players-grid cols-2'}>
              {stats.map((p) => renderPlayerCard(p))}
            </div>
          ) : session.rules.playerCount === 4 ? (
            <div className="sk-diamond-table" data-testid="sk-diamond-table">
              {/* Top: 西(2), Left: 北(3), Center: Info, Right: 南(1), Bottom: 東(0) */}
              {stats[2] && renderPlayerCard(stats[2], 'pos-top')}
              {stats[3] && renderPlayerCard(stats[3], 'pos-left')}
              <div className="sk-diamond-center">
                <div className="sk-diamond-wind">{SCORE_WINDS[session.roundWind]}圈</div>
                <div className="small muted">第 {session.handInRound} 局</div>
                <div className="sk-diamond-dealer">莊：{session.players[session.dealerIdx]}</div>
                {session.jackpot > 0 && <div className="sk-diamond-jp">🎰 ${session.jackpot}</div>}
              </div>
              {stats[1] && renderPlayerCard(stats[1], 'pos-right')}
              {stats[0] && renderPlayerCard(stats[0], 'pos-bot')}
            </div>
          ) : session.rules.playerCount === 3 ? (
            <div className="sk-diamond-3p" data-testid="sk-diamond-table">
              {stats[2] && renderPlayerCard(stats[2], 'pos-tl')}
              {stats[1] && renderPlayerCard(stats[1], 'pos-tr')}
              <div className="sk-diamond-center pos-mid">
                <div className="sk-diamond-wind">{SCORE_WINDS[session.roundWind]}圈 第{session.handInRound}局</div>
                <div className="sk-diamond-dealer">莊：{session.players[session.dealerIdx]}</div>
              </div>
              {stats[0] && renderPlayerCard(stats[0], 'pos-bot')}
            </div>
          ) : (
            <div className="sk-diamond-2p" data-testid="sk-diamond-table">
              {stats[1] && renderPlayerCard(stats[1])}
              <div className="sk-diamond-center">
                <div className="sk-diamond-wind">{SCORE_WINDS[session.roundWind]}圈 第{session.handInRound}局</div>
                <div className="sk-diamond-dealer">莊：{session.players[session.dealerIdx]}</div>
              </div>
              {stats[0] && renderPlayerCard(stats[0])}
            </div>
          )}

          {/* Quick Table Actions */}
          <div className="sk-quick-actions">
            <button
              type="button"
              onClick={() => openWinForPlayer(0, 'multi_ron')}
            >
              ⚡ 一炮多響
            </button>
            <button
              type="button"
              onClick={() => setFalseWinModal({ offenderIdx: 0 })}
            >
              💥 炸糊
            </button>
            <button type="button" onClick={() => setSession((prev) => (prev ? applyDraw(prev) : prev))}>
              🌊 流局
            </button>
            {session.rules.variant === 'paomazai' && (
              <button
                type="button"
                onClick={() => setKongModal({ kind: 'open', winnerIdx: 0, fromIdx: 1 })}
              >
                🀄 即時槓錢
              </button>
            )}
          </div>

          <div className="sk-footer-actions">
            <button
              type="button"
              disabled={session.logs.length === 0}
              onClick={() => setSession((prev) => (prev ? undoLastEntry(prev) : prev))}
            >
              ↩️ 撤銷上一手
            </button>
            <button
              type="button"
              onClick={() => {
                setRules(session.rules)
                setStep('rules')
              }}
            >
              ⚙️ 新一場／改規則
            </button>
          </div>
        </div>
      )}

      {/* SUBPAGE 2: VISUAL SETTLEMENT / PAYOUT DIAGRAM */}
      {subPage === 'settle' && (
        <div className="sk-card" data-testid="scorekeeper-settle">
          <div className="sk-status-banner">
            <div>
              <strong>💸 即時找數結算圖表</strong>
              <div className="small muted">自動計算最少轉帳次數（已包所有現任及已離場替補玩家）</div>
            </div>
            <button type="button" className="primary small" onClick={copySettlementText}>
              {copyToast ? '✅ 已複製！' : '📋 複製找數表'}
            </button>
          </div>

          {settlement.jackpotRemaining > 0 && (
            <div className="sk-preview-box" style={{ marginTop: 10 }}>
              🎰 提示：枱面仲有 <strong>${settlement.jackpotRemaining}</strong> 未派嘅流局彩池（記得均分返或打埋下一局）。
            </div>
          )}

          {/* 1. SVG Transfer Flow Diagram */}
          <div className="sk-settle-section">
            <h3 style={{ margin: '10px 0 6px', fontSize: 15 }}>🔀 找數路徑圖（邊個俾幾多錢邊個）</h3>
            {settlement.transfers.length === 0 ? (
              <div className="sk-preview-box" style={{ textAlign: 'center', padding: 18 }}>
                🎉 大家暫時打和（$0），無需任何人轉帳！
              </div>
            ) : (
              <>
                <div className="sk-svg-wrap">
                  <svg
                    viewBox={`0 0 640 ${svgH}`}
                    className="sk-settle-svg"
                    role="img"
                    aria-label="麻雀找數轉帳圖表"
                  >
                    <defs>
                      <marker id="sk-arrow" markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto">
                        <polygon points="0 0, 10 4, 0 8" fill="#f59e0b" />
                      </marker>
                    </defs>
                    {/* Header labels */}
                    <text x="95" y="16" textAnchor="middle" fill="#ef4444" fontSize="13" fontWeight="800">
                      輸家（俾錢）
                    </text>
                    <text x="545" y="16" textAnchor="middle" fill="#10b981" fontSize="13" fontWeight="800">
                      贏家（收錢）
                    </text>

                    {/* Curved Transfer Arrows */}
                    {settlement.transfers.map((t, idx) => {
                      const y1 = debtorY.get(t.fromId) ?? 60
                      const y2 = creditorY.get(t.toId) ?? 60
                      const midX = 320
                      const midY = (y1 + y2) / 2 + (idx % 2 === 0 ? -10 : 10)
                      const dPath = `M 188 ${y1} C 260 ${y1}, 380 ${y2}, 448 ${y2}`
                      return (
                        <g key={`${t.fromId}-${t.toId}-${idx}`}>
                          <path
                            d={dPath}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="3"
                            strokeOpacity="0.88"
                            markerEnd="url(#sk-arrow)"
                          />
                          <rect
                            x={midX - 42}
                            y={midY - 13}
                            width="84"
                            height="26"
                            rx="13"
                            fill="#1e293b"
                            stroke="#facc15"
                            strokeWidth="1.5"
                          />
                          <text
                            x={midX}
                            y={midY + 4}
                            textAnchor="middle"
                            fill="#fde047"
                            fontSize="13"
                            fontWeight="900"
                          >
                            ${t.amount}
                          </text>
                        </g>
                      )
                    })}

                    {/* Left Column: Debtors */}
                    {settleDebtors.map((d) => {
                      const y = debtorY.get(d.playerId) ?? 60
                      return (
                        <g key={d.playerId}>
                          <rect
                            x="10"
                            y={y - 24}
                            width="174"
                            height="48"
                            rx="10"
                            fill="rgba(239, 68, 68, 0.14)"
                            stroke="#ef4444"
                            strokeWidth="1.5"
                          />
                          <text x="97" y={y - 4} textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="800">
                            {d.name}
                            {d.isRetired ? ' (離場)' : ''}
                          </text>
                          <text x="97" y={y + 15} textAnchor="middle" fill="#ef4444" fontSize="13" fontWeight="900">
                            {fmtMoney(d.net)}
                          </text>
                        </g>
                      )
                    })}

                    {/* Right Column: Creditors */}
                    {settleCreditors.map((c) => {
                      const y = creditorY.get(c.playerId) ?? 60
                      return (
                        <g key={c.playerId}>
                          <rect
                            x="456"
                            y={y - 24}
                            width="174"
                            height="48"
                            rx="10"
                            fill="rgba(16, 185, 129, 0.14)"
                            stroke="#10b981"
                            strokeWidth="1.5"
                          />
                          <text x="543" y={y - 4} textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="800">
                            {c.name}
                            {c.isRetired ? ' (離場)' : ''}
                          </text>
                          <text x="543" y={y + 15} textAnchor="middle" fill="#10b981" fontSize="13" fontWeight="900">
                            {fmtMoney(c.net)}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                </div>

                {/* Explicit Step-by-Step Transfer Cards */}
                <div className="sk-transfer-list">
                  {settlement.transfers.map((t, idx) => (
                    <div key={idx} className="sk-transfer-row">
                      <span className="sk-tr-from">
                        {t.fromName}
                        {t.fromRetired && <em className="small muted"> (離場)</em>}
                      </span>
                      <span className="sk-tr-arrow">── 俾 <strong>${t.amount}</strong> ──▶</span>
                      <span className="sk-tr-to">
                        {t.toName}
                        {t.toRetired && <em className="small muted"> (離場)</em>}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* 2. Net P/L Visual Bar Chart */}
          <div className="sk-settle-section" style={{ marginTop: 14 }}>
            <h3 style={{ margin: '6px 0 8px', fontSize: 15 }}>📊 全場盈虧對比圖</h3>
            <div className="sk-bar-chart">
              {rankedStats.map((p) => {
                const pct = Math.max(4, Math.round((Math.abs(p.net) / maxAbsNet) * 100))
                return (
                  <div key={p.playerId} className="sk-bar-row">
                    <div className="sk-bar-label">
                      <strong>{p.name}</strong>
                      {p.isRetired && <span className="small muted"> (已離場)</span>}
                    </div>
                    <div className="sk-bar-track">
                      <div
                        className={`sk-bar-fill ${p.net > 0 ? 'up' : p.net < 0 ? 'down' : 'flat'}`}
                        style={{ width: p.net === 0 ? '4%' : `${pct}%` }}
                      />
                    </div>
                    <div className={`sk-bar-val ${p.net > 0 ? 'up' : p.net < 0 ? 'down' : 'muted'}`}>
                      {fmtMoney(p.net)}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUBPAGE 3: LOGS */}
      {subPage === 'log' && (
        <div className="sk-card" data-testid="scorekeeper-log">
          <div className="sk-status-banner">
            <strong>📜 帳目紀錄（共 {session.logs.length} 手）</strong>
            <button
              type="button"
              disabled={session.logs.length === 0}
              onClick={() => setSession((prev) => (prev ? undoLastEntry(prev) : prev))}
            >
              ↩️ 撤銷最新一手
            </button>
          </div>
          {session.logs.length === 0 ? (
            <p className="muted" style={{ textAlign: 'center', padding: 24 }}>
              暫時未有記數紀錄，返「記數枱」撳玩家名即刻入數！
            </p>
          ) : (
            <div className="sk-log-list">
              {session.logs.map((log, idx) => (
                <div key={log.id} className="sk-log-item">
                  <div className="sk-log-head">
                    <span className="sk-log-round">
                      #{session.logs.length - idx} · {SCORE_WINDS[log.roundWind]}圈第{log.handInRound}局
                    </span>
                    <span className="muted small">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="sk-log-summary">{log.summary}</div>
                  <div className="sk-log-deltas">
                    {log.deltas.map((d, pIdx) => (
                      <span key={pIdx} className={d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}>
                        {log.seatPlayerNames?.[pIdx] ?? session.players[pIdx]} {fmtMoney(d)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBPAGE 4: DETAILED STATS */}
      {subPage === 'stats' && (
        <div className="sk-card" data-testid="scorekeeper-stats">
          <div className="sk-status-banner">
            <strong>📊 詳細數據統計</strong>
            <span className="small muted">共 {session.logs.length} 筆紀錄</span>
          </div>
          <div className="sk-stats-list">
            {rankedStats.map((p, rank) => (
              <div key={p.playerId} className={`sk-stat-card ${rank === 0 && p.net > 0 ? 'leader' : ''}`}>
                <div className="sk-stat-head">
                  <strong>
                    {rank === 0 && p.net > 0 ? '👑 ' : `#${rank + 1} `}
                    {p.name}
                    {p.isRetired ? '（已離場）' : `（${SCORE_WINDS[p.idx]}）`}
                  </strong>
                  <strong className={p.net > 0 ? 'up' : p.net < 0 ? 'down' : ''}>{fmtMoney(p.net)}</strong>
                </div>
                <div className="sk-stat-pills">
                  <span>食糊：<strong>{p.wins}</strong> 次</span>
                  <span>自摸：<strong>{p.selfDraws}</strong> 次</span>
                  <span>出銃：<strong>{p.dealIns}</strong> 次</span>
                  <span>🐴 獎馬：<strong>{p.horsesHit}</strong> 隻</span>
                  <span>包自摸：<strong>{p.baoCount}</strong> 次</span>
                  <span>炸糊：<strong>{p.falseWins}</strong> 次</span>
                  {session.rules.variant === 'paomazai' && <span>槓牌：<strong>{p.kongs}</strong> 次</span>}
                  {session.rules.variant !== 'paomazai' && <span>最高：<strong>{p.maxFaan}{u}</strong></span>}
                  <span>最高單手：<strong>+${p.maxSingleWin}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SWAP SEATS MODAL */}
      {swapModal && (
        <div className="backdrop" onClick={() => setSwapModal(null)}>
          <div className="settings-modal" role="dialog" aria-label="換位" onClick={(e) => e.stopPropagation()}>
            <button className="close" onClick={() => setSwapModal(null)}>
              ✕
            </button>
            <h2>🔄 執位／互換座位</h2>
            <p className="muted small" style={{ marginTop: 0 }}>
              揀兩位玩家互換東南西北位，各自原本嘅盈虧銀碼同統計數據會完整保留！
            </p>
            <div className="sk-grid-2" style={{ marginBottom: 12 }}>
              <label>
                座位 A
                <select
                  value={swapModal.a}
                  onChange={(e) => setSwapModal({ ...swapModal, a: Number(e.target.value) })}
                >
                  {session.players.map((nm, idx) => (
                    <option key={idx} value={idx}>
                      {SCORE_WINDS[idx]}位：{nm}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                座位 B
                <select
                  value={swapModal.b}
                  onChange={(e) => setSwapModal({ ...swapModal, b: Number(e.target.value) })}
                >
                  {session.players.map((nm, idx) => (
                    <option key={idx} value={idx}>
                      {SCORE_WINDS[idx]}位：{nm}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="buttons">
              <button onClick={() => setSwapModal(null)}>取消</button>
              <button
                className="primary"
                disabled={swapModal.a === swapModal.b}
                onClick={() => {
                  setSession((prev) => (prev ? swapSeats(prev, swapModal.a, swapModal.b) : prev))
                  setSwapModal(null)
                }}
                data-testid="sk-confirm-swap"
              >
                ✅ 確認換位
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBSTITUTE PLAYER MODAL */}
      {subModal && (
        <div className="backdrop" onClick={() => setSubModal(null)}>
          <div className="settings-modal" role="dialog" aria-label="替補玩家" onClick={(e) => e.stopPropagation()}>
            <button className="close" onClick={() => setSubModal(null)}>
              ✕
            </button>
            <h2>👤 即時替補（換人頂上）</h2>
            <p className="muted small" style={{ marginTop: 0 }}>
              原本玩家嘅現有盈虧會自動保存落「💸 找數結算」表（標註已離場），新替補玩家會由 <strong>$0</strong> 重新開始！
            </p>
            <div className="sk-modal-field">
              <label>
                邊個位要換人？
                <select
                  value={subModal.seatIdx}
                  onChange={(e) => setSubModal({ ...subModal, seatIdx: Number(e.target.value) })}
                >
                  {stats.map((p) => (
                    <option key={p.idx} value={p.idx}>
                      {SCORE_WINDS[p.idx]}位：{p.name}（現時 {fmtMoney(p.net)}）
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="sk-modal-field">
              <label>
                新替補玩家名稱
                <input
                  type="text"
                  maxLength={14}
                  placeholder="輸入新玩家個名"
                  value={subModal.newName}
                  onChange={(e) => setSubModal({ ...subModal, newName: e.target.value })}
                  data-testid="sk-sub-name-input"
                />
              </label>
            </div>
            <div className="buttons">
              <button onClick={() => setSubModal(null)}>取消</button>
              <button
                className="primary"
                disabled={!subModal.newName.trim()}
                onClick={() => {
                  setSession((prev) => (prev ? substitutePlayer(prev, subModal.seatIdx, subModal.newName) : prev))
                  setSubModal(null)
                }}
                data-testid="sk-confirm-sub"
              >
                ✅ 確認替補（$0 開始）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WIN / SELF-DRAW / MULTI-RON MODAL */}
      {winModal && (
        <div className="backdrop" onClick={() => setWinModal(null)}>
          <div className="settings-modal" role="dialog" aria-label="入數記帳" onClick={(e) => e.stopPropagation()}>
            <button className="close" onClick={() => setWinModal(null)}>
              ✕
            </button>
            <div className="sk-card-head" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>🀄 記錄食糊</h2>
              <button
                type="button"
                className="small sk-faan-ref-btn"
                onClick={() => setShowFaanTable(true)}
                data-testid="sk-modal-faan-btn"
              >
                📖 計番表
              </button>
            </div>
            <div className="sk-seg" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={winModal.mode === 'ron' ? 'on' : ''}
                onClick={() => setWinModal({ ...winModal, mode: 'ron' })}
              >
                食出銃
              </button>
              <button
                type="button"
                className={winModal.mode === 'self_draw' ? 'on' : ''}
                onClick={() => setWinModal({ ...winModal, mode: 'self_draw' })}
              >
                自摸
              </button>
              <button
                type="button"
                className={winModal.mode === 'multi_ron' ? 'on' : ''}
                onClick={() => setWinModal({ ...winModal, mode: 'multi_ron' })}
              >
                一炮多響
              </button>
            </div>

            {winModal.mode !== 'multi_ron' && (
              <div className="sk-modal-field">
                <strong>食糊玩家：{session.players[winModal.primaryWinner]}</strong>
              </div>
            )}

            {/* Loser selector for Ron / Multi-Ron */}
            {(winModal.mode === 'ron' || winModal.mode === 'multi_ron') && (
              <div className="sk-modal-field">
                <label>
                  邊個出銃？
                  <select
                    value={winModal.loserIdx}
                    onChange={(e) => setWinModal({ ...winModal, loserIdx: Number(e.target.value) })}
                  >
                    {session.players.map((nm, idx) =>
                      winModal.mode === 'ron' && idx === winModal.primaryWinner ? null : (
                        <option key={idx} value={idx}>
                          {nm}（{SCORE_WINDS[idx]}）
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
            )}

            {/* Multi-Ron checkboxes + per-winner quick-tap faan buttons */}
            {winModal.mode === 'multi_ron' && (
              <div className="sk-modal-field">
                <div className="small muted" style={{ marginBottom: 6 }}>
                  勾選同時食糊玩家（可揀 2–3 人），直接撳{u}數掣即可：
                </div>
                {session.players.map((nm, idx) => {
                  if (idx === winModal.loserIdx) return null
                  const checked = winModal.multiWinners.includes(idx)
                  const curFaan = winModal.faanByWinner[idx] ?? session.rules.minFaan
                  return (
                    <div key={idx} className="sk-multi-row">
                      <div className="sk-multi-top">
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...winModal.multiWinners, idx]
                                : winModal.multiWinners.filter((x) => x !== idx)
                              setWinModal({ ...winModal, multiWinners: next })
                            }}
                          />{' '}
                          <strong>{nm}</strong>
                        </label>
                        {checked && session.rules.variant !== 'paomazai' && (
                          <span className="small" style={{ fontWeight: 800 }}>
                            已選：{curFaan}
                            {u}
                          </span>
                        )}
                      </div>
                      {checked && session.rules.variant !== 'paomazai' && (
                        <div className="sk-quick-faan">
                          {quickFaanOptions(session.rules).map((f) => (
                            <button
                              key={f}
                              type="button"
                              className={curFaan === f ? 'on' : ''}
                              onClick={() =>
                                setWinModal({
                                  ...winModal,
                                  faanByWinner: { ...winModal.faanByWinner, [idx]: f },
                                })
                              }
                            >
                              {f}
                              {u}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Faan / Tai quick-tap button grid up to 13 faan (no free-text required!) */}
            {winModal.mode !== 'multi_ron' && session.rules.variant !== 'paomazai' && (
              <div className="sk-modal-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>
                    幾多{u}？（直接撳掣揀，已選{' '}
                    <strong>
                      {winModal.faanByWinner[winModal.primaryWinner] ?? session.rules.minFaan}
                      {u}
                    </strong>
                    ）
                  </span>
                </div>
                <div className="sk-quick-faan" data-testid="sk-quick-faan-grid">
                  {quickFaanOptions(session.rules).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={winModal.faanByWinner[winModal.primaryWinner] === f ? 'on' : ''}
                      onClick={() =>
                        setWinModal({
                          ...winModal,
                          faanByWinner: { ...winModal.faanByWinner, [winModal.primaryWinner]: f },
                        })
                      }
                      data-testid={`sk-faan-btn-${f}`}
                    >
                      {f}
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Paomazai Rob Kong toggle */}
            {winModal.mode === 'ron' && session.rules.variant === 'paomazai' && (
              <label className="sk-check" style={{ marginBottom: 10 }}>
                <input
                  type="checkbox"
                  checked={winModal.robbedKong}
                  onChange={(e) => setWinModal({ ...winModal, robbedKong: e.target.checked })}
                />
                <span>⚔️ 搶槓食糊（包收 ${session.rules.pmzRobKong}）</span>
              </label>
            )}

            {/* Self-draw: Bao (包自摸) & Horses (獎馬) */}
            {winModal.mode === 'self_draw' && (
              <>
                <div className="sk-modal-field">
                  <label>
                    包自摸（如有人包牌請揀，否則保持「正常各家俾」）：
                    <select
                      value={winModal.baoIdx === null ? '' : String(winModal.baoIdx)}
                      onChange={(e) =>
                        setWinModal({ ...winModal, baoIdx: e.target.value === '' ? null : Number(e.target.value) })
                      }
                    >
                      <option value="">正常（其餘各家平分俾）</option>
                      {session.players.map((nm, idx) =>
                        idx === winModal.primaryWinner ? null : (
                          <option key={idx} value={idx}>
                            {nm} 包自摸（一人全包）
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <div className="sk-modal-field">
                  <label>
                    🐴 摸中獎馬隻數（每中 1 隻每家 +${session.rules.pmzHorsePerPayer}）：
                    <div className="sk-quick-faan">
                      {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                        <button
                          key={h}
                          type="button"
                          className={winModal.horsesHit === h ? 'on' : ''}
                          onClick={() => setWinModal({ ...winModal, horsesHit: h })}
                        >
                          {h} 隻
                        </button>
                      ))}
                    </div>
                  </label>
                </div>
              </>
            )}

            {/* Live amount preview */}
            {winModal.mode !== 'multi_ron' && (
              <div className="sk-preview-box">
                {(() => {
                  const f = winModal.faanByWinner[winModal.primaryWinner] ?? session.rules.minFaan
                  const isD = winModal.primaryWinner === session.dealerIdx || winModal.loserIdx === session.dealerIdx
                  const { discardTotal, selfDrawPerPayer } = calcWinAmounts(session.rules, f, isD, session.dealerStreak)
                  const others = session.rules.playerCount - 1
                  if (winModal.mode === 'self_draw') {
                    const per = selfDrawPerPayer + winModal.horsesHit * session.rules.pmzHorsePerPayer
                    return `預計收錢：+$${per * others + session.jackpot}（每家 $${per}${session.jackpot > 0 ? ` ＋ 彩池 $${session.jackpot}` : ''}）`
                  }
                  const amt = session.rules.variant === 'paomazai' && winModal.robbedKong ? session.rules.pmzRobKong : discardTotal
                  return `預計收錢：+$${amt + session.jackpot}${session.jackpot > 0 ? `（含彩池 $${session.jackpot}）` : ''}`
                })()}
              </div>
            )}

            <div className="buttons" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
              <button onClick={() => setWinModal(null)}>取消</button>
              <button className="primary" onClick={submitWin} data-testid="sk-confirm-win">
                確認入數
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FALSE WIN (炸糊) MODAL */}
      {falseWinModal && (() => {
        const capPenalty = calcCapFalseWinPenalty(session.rules)
        const others = session.rules.playerCount - 1
        return (
          <div className="backdrop" onClick={() => setFalseWinModal(null)}>
            <div className="settings-modal" role="dialog" aria-label="記錄炸糊" onClick={(e) => e.stopPropagation()}>
              <button className="close" onClick={() => setFalseWinModal(null)}>
                ✕
              </button>
              <h2>💥 記錄炸糊</h2>
              <div className="sk-modal-field">
                <label>
                  邊個炸糊？
                  <select
                    value={falseWinModal.offenderIdx}
                    onChange={(e) => setFalseWinModal({ offenderIdx: Number(e.target.value) })}
                  >
                    {session.players.map((nm, idx) => (
                      <option key={idx} value={idx}>
                        {nm}（{SCORE_WINDS[idx]}）
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="sk-preview-box" style={{ marginBottom: 12 }}>
                封頂自動賠其餘 {others} 家：每家 +${capPenalty}（{session.players[falseWinModal.offenderIdx]} 共 -${capPenalty * others}）
              </div>
              <div className="buttons" style={{ justifyContent: 'flex-end' }}>
                <button onClick={() => setFalseWinModal(null)}>取消</button>
                <button
                  className="primary"
                  onClick={() => {
                    setSession((prev) => (prev ? applyFalseWin(prev, falseWinModal.offenderIdx, capPenalty) : prev))
                    setFalseWinModal(null)
                  }}
                >
                  確認炸糊賠錢
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* PAOMAZAI INSTANT KONG CASH MODAL */}
      {kongModal && (
        <div className="backdrop" onClick={() => setKongModal(null)}>
          <div className="settings-modal" role="dialog" aria-label="記錄槓錢" onClick={(e) => e.stopPropagation()}>
            <button className="close" onClick={() => setKongModal(null)}>
              ✕
            </button>
            <h2>⚡ 跑馬仔即時槓錢</h2>
            <div className="sk-seg" style={{ marginBottom: 12 }}>
              <button type="button" className={kongModal.kind === 'open' ? 'on' : ''} onClick={() => setKongModal({ ...kongModal, kind: 'open' })}>
                明槓包 (${session.rules.pmzKongOpen})
              </button>
              <button type="button" className={kongModal.kind === 'added' ? 'on' : ''} onClick={() => setKongModal({ ...kongModal, kind: 'added' })}>
                加槓各家 (${session.rules.pmzKongAdded})
              </button>
              <button type="button" className={kongModal.kind === 'concealed' ? 'on' : ''} onClick={() => setKongModal({ ...kongModal, kind: 'concealed' })}>
                暗槓各家 (${session.rules.pmzKongConcealed})
              </button>
            </div>
            <div className="sk-modal-field">
              <label>
                邊個開槓？
                <select
                  value={kongModal.winnerIdx}
                  onChange={(e) => setKongModal({ ...kongModal, winnerIdx: Number(e.target.value) })}
                >
                  {session.players.map((nm, idx) => (
                    <option key={idx} value={idx}>
                      {nm}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {kongModal.kind === 'open' && (
              <div className="sk-modal-field">
                <label>
                  邊個打出俾佢槓？
                  <select
                    value={kongModal.fromIdx}
                    onChange={(e) => setKongModal({ ...kongModal, fromIdx: Number(e.target.value) })}
                  >
                    {session.players.map((nm, idx) =>
                      idx === kongModal.winnerIdx ? null : (
                        <option key={idx} value={idx}>
                          {nm}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
            )}
            <div className="buttons" style={{ justifyContent: 'flex-end' }}>
              <button onClick={() => setKongModal(null)}>取消</button>
              <button
                className="primary"
                onClick={() => {
                  setSession((prev) =>
                    prev
                      ? applyKongCash(
                          prev,
                          kongModal.kind,
                          kongModal.winnerIdx,
                          kongModal.kind === 'open' ? kongModal.fromIdx : null,
                        )
                      : prev,
                  )
                  setKongModal(null)
                }}
              >
                確認槓錢
              </button>
            </div>
          </div>
        </div>
      )}

      {showFaanTable && (
        <FaanTableModal initialVariant={session.rules.variant} onClose={() => setShowFaanTable(false)} />
      )}
    </div>
  )
}
