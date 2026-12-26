import { useState } from 'react'
import type { GameVariant, Meta, Rules } from '../api'
import { DEFAULT_RULES } from '../api'
import type { SeriesMode, UiPrefs } from '../prefs'
import { SERIES_OPTIONS, loadGamePrefs, saveGamePrefs } from '../prefs'
import { WINDS } from '../tiles'

interface Props {
  meta: Meta
  onStart: (level: string, seat: number | null, rules: Rules, series: SeriesMode) => void
  onCancel?: () => void
  /** Starts the next of the owner's 400 benchmark hands (fixed wall, seat and bots). */
  onBenchmark: () => void
  benchmarkLabel: string
  benchmarkDone: boolean
  uiPrefs?: UiPrefs
  onUpdateUiPrefs?: (patch: Partial<UiPrefs>) => void
  onOpenFaanTable?: (variant: GameVariant) => void
}

const VARIANTS: { id: GameVariant; label: string; about: string }[] = [
  { id: 'hk', label: '香港麻雀（13張）', about: '3番起糊，可上碰槓' },
  { id: 'paomazai', label: '跑馬仔（碰槓牌）', about: '13張唔俾上，0番即食，無花' },
  { id: 'taiwan', label: '台灣麻雀（16張）', about: '5搭1眼17張糊，0台起糊' },
  { id: 'two_player', label: '二人麻雀（1v1 單挑）', about: '萬子＋番子共64張，極速大牌對決' },
  { id: 'riichi', label: '日本麻雀（立直麻雀）', about: '13張無花，1飜起糊，滿貫至役滿計點' },
]

/** Opponents, seat, series length and every rule variant (cached in localStorage). */
export function NewGameDialog({ meta, onStart, onCancel, onOpenFaanTable }: Props) {
  const saved = loadGamePrefs()
  const [level, setLevel] = useState(saved.level)
  const [seat, setSeat] = useState<number | null>(saved.seat)
  const [rules, setRules] = useState<Rules>(saved.rules)
  const [series, setSeries] = useState<SeriesMode>(saved.series)
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules({ ...rules, [k]: v })
  const selectVariant = (v: GameVariant) => {
    if (v === 'paomazai') {
      setRules({
        ...rules,
        variant: 'paomazai',
        allow_chow: false,
        flowers: false,
        min_faan: 0,
        twelve_tile_liability: false,
      })
    } else if (v === 'taiwan') {
      setRules({
        ...rules,
        variant: 'taiwan',
        allow_chow: true,
        flowers: true,
        min_faan: 0,
        twelve_tile_liability: false,
      })
    } else if (v === 'two_player') {
      setSeat((prev) => (prev !== null && prev > 1 ? 0 : prev))
      setRules({
        ...DEFAULT_RULES,
        variant: 'two_player',
        flowers: false,
        min_faan: 3,
        faan_cap: 13,
        twelve_tile_liability: false,
        prevailing_wind: rules.prevailing_wind,
      })
    } else if (v === 'riichi') {
      setRules({
        ...DEFAULT_RULES,
        variant: 'riichi',
        flowers: false,
        min_faan: 1,
        faan_cap: 13,
        twelve_tile_liability: false,
        prevailing_wind: rules.prevailing_wind,
      })
    } else {
      setRules({ ...DEFAULT_RULES, prevailing_wind: rules.prevailing_wind })
    }
  }
  const handleStart = () => {
    saveGamePrefs({ level, seat, rules, series })
    onStart(level, seat, rules, series)
  }
  return (
    <div className="dialog" role="dialog" aria-label="新局">
      <h2>新局</h2>
      <fieldset>
        <legend>玩法</legend>
        {VARIANTS.map((v) => (
          <label key={v.id}>
            <input
              type="radio"
              name="variant"
              checked={(rules.variant ?? 'hk') === v.id}
              onChange={() => selectVariant(v.id)}
            />{' '}
            <strong>{v.label}</strong>
            <span className="muted small"> {v.about}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>連打局數／圈數</legend>
        {SERIES_OPTIONS.map((opt) => (
          <label key={opt.id}>
            <input
              type="radio"
              name="series"
              checked={series === opt.id}
              onChange={() => setSeries(opt.id)}
            />{' '}
            {opt.label}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>對手</legend>
        {Object.entries(meta.levels)
          .sort(([a], [b]) => {
            const order = ['easy', 'medium', 'hard']
            const ia = order.indexOf(a)
            const ib = order.indexOf(b)
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
          })
          .map(([k, l]) => (
            <label key={k}>
              <input type="radio" name="level" checked={level === k} onChange={() => setLevel(k)} /> {l.label}
              <span className="muted small"> {l.about}</span>
            </label>
          ))}
      </fieldset>
      <fieldset>
        <legend>座位</legend>
        <label>
          <input type="radio" name="seat" checked={seat === null} onChange={() => setSeat(null)} /> 隨機
        </label>
        {WINDS.slice(0, rules.variant === 'two_player' ? 2 : 4).map((w, i) => (
          <label key={i}>
            <input type="radio" name="seat" checked={seat === i} onChange={() => setSeat(i)} /> {w}
            {i === 0 ? '（莊）' : ''}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>規則</legend>
        {rules.variant === 'paomazai' ? (
          <>
            <span className="muted small">
              預設二十蚊四十蚊：{rules.self_draw_only ? '只限自摸（唔食出銃／唔搶槓）' : '出銃 $40'}・自摸每家 $40・明槓包 $60・加槓每家 $20・暗槓每家 $40・搶槓包 $120（無花唔俾上）
            </span>
            <label>
              胡牌模式
              <select
                value={rules.self_draw_only ? 'self_draw_only' : 'normal'}
                onChange={(e) => set('self_draw_only', e.target.value === 'self_draw_only')}
                data-testid="pmz-win-mode"
              >
                <option value="normal">正常（可食出銃＋自摸）</option>
                <option value="self_draw_only">只限自摸（淨係可以自摸）</option>
              </select>
            </label>
            <label>
              買馬（獎馬）
              <select
                value={rules.horse_mode ?? 'per_kong'}
                onChange={(e) => set('horse_mode', e.target.value as Rules['horse_mode'])}
              >
                <option value="per_kong">自摸 1 馬（每槓 +1 馬）</option>
                <option value="fixed_2">固定 2 隻馬</option>
                <option value="fixed_4">固定 4 隻馬</option>
                <option value="none">無馬</option>
              </select>
            </label>
            {!rules.self_draw_only && (
              <label>
                一炮多響
                <select value={rules.multiple_winners} onChange={(e) => set('multiple_winners', e.target.value)}>
                  <option value="all">全部食糊</option>
                  <option value="head_bump">截糊</option>
                </select>
              </label>
            )}
          </>
        ) : (
          <>
            {rules.variant === 'two_player' && (
              <span className="muted small">
                二人單挑（64張：萬子 1–9 ＋ 番子東南西北中發白，無花，極易做清一色／混一色／大三元／大四喜）
              </span>
            )}
            {rules.variant === 'riichi' && (
              <span className="muted small">
                日本立直麻雀（136張無花・1飜起糊・支援斷么九／役牌／門清自摸／ドラ寶牌・滿貫8000至役滿32000點，莊家 1.5 倍）
              </span>
            )}
            {rules.variant !== 'two_player' && rules.variant !== 'riichi' && (
              <label>
                <input type="checkbox" checked={rules.flowers} onChange={(e) => set('flowers', e.target.checked)} /> 有花
              </label>
            )}
            {rules.variant !== 'riichi' && (
              <label>
                起糊
                <select value={rules.min_faan} onChange={(e) => set('min_faan', Number(e.target.value))}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {rules.variant === 'taiwan' ? '台' : '番'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {rules.variant !== 'taiwan' && rules.variant !== 'riichi' && (
              <>
                <label>
                  爆棚
                  <select value={rules.faan_cap} onChange={(e) => set('faan_cap', Number(e.target.value))}>
                    {[8, 10, 13].map((n) => (
                      <option key={n} value={n}>
                        {n} 番
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  計分
                  <select value={rules.payout} onChange={(e) => set('payout', e.target.value)}>
                    <option value="half_spicy">半辣上</option>
                    <option value="full_spicy">全辣</option>
                  </select>
                </label>
              </>
            )}
            {rules.variant !== 'two_player' && (
              <label>
                一炮多響
                <select value={rules.multiple_winners} onChange={(e) => set('multiple_winners', e.target.value)}>
                  <option value="all">全部食糊</option>
                  <option value="head_bump">截糊</option>
                </select>
              </label>
            )}
            {rules.variant !== 'taiwan' && rules.variant !== 'two_player' && rules.variant !== 'riichi' && (
              <label>
                <input
                  type="checkbox"
                  checked={rules.twelve_tile_liability}
                  onChange={(e) => set('twelve_tile_liability', e.target.checked)}
                />{' '}
                十二張落地包自摸
              </label>
            )}
            <label>
              圈風
              <select value={rules.prevailing_wind} onChange={(e) => set('prevailing_wind', Number(e.target.value))}>
                {WINDS.map((w, i) => (
                  <option key={i} value={i}>
                    {w}圈
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </fieldset>
      <div className="buttons">
        <button className="primary" onClick={handleStart}>
          開始
        </button>
        {onOpenFaanTable && (
          <button
            type="button"
            onClick={() => onOpenFaanTable((rules.variant ?? 'hk') as GameVariant)}
            data-testid="newgame-faan-table-btn"
          >
            📖 新手計番表
          </button>
        )}
        {onCancel && <button onClick={onCancel}>取消</button>}
      </div>
    </div>
  )
}
