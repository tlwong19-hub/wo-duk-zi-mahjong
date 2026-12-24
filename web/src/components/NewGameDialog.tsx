import { useState } from 'react'
import type { GameVariant, Meta, Rules } from '../api'
import { DEFAULT_RULES } from '../api'
import type { SeriesMode, UiPrefs } from '../prefs'
import { SERIES_OPTIONS, TABLE_THEMES, loadGamePrefs, saveGamePrefs } from '../prefs'
import { WINDS } from '../tiles'

interface Props {
  meta: Meta
  onStart: (level: string, seat: number | null, rules: Rules, series: SeriesMode) => void
  onCancel?: () => void
  /** Starts the next of the owner's 400 benchmark hands (fixed wall, seat and bots). */
  onBenchmark: () => void
  benchmarkLabel: string
  benchmarkDone: boolean
  uiPrefs: UiPrefs
  onUpdateUiPrefs: (patch: Partial<UiPrefs>) => void
}

const VARIANTS: { id: GameVariant; label: string; about: string }[] = [
  { id: 'hk', label: '香港麻雀（13張）', about: '3番起糊，可上碰槓' },
  { id: 'paomazai', label: '跑馬仔（碰槓牌）', about: '13張唔俾上，0番即食，無花' },
  { id: 'taiwan', label: '台灣麻雀（16張）', about: '5搭1眼17張糊，0台起糊' },
]

/** Opponents, seat, series length and every rule variant (cached in localStorage). */
export function NewGameDialog({ meta, onStart, onCancel, onBenchmark, benchmarkLabel, benchmarkDone, uiPrefs, onUpdateUiPrefs }: Props) {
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
        {Object.entries(meta.levels).map(([k, l]) => (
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
        {WINDS.map((w, i) => (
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
              預設五蚊十蚊：{rules.self_draw_only ? '只限自摸（唔食出銃／唔搶槓）' : '出銃 $10'}・自摸每家 $10・明槓包 $15・加槓每家 $5・暗槓每家 $10（無花唔俾上）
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
            <label>
              <input type="checkbox" checked={rules.flowers} onChange={(e) => set('flowers', e.target.checked)} /> 有花
            </label>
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
            {rules.variant !== 'taiwan' && (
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
            <label>
              一炮多響
              <select value={rules.multiple_winners} onChange={(e) => set('multiple_winners', e.target.value)}>
                <option value="all">全部食糊</option>
                <option value="head_bump">截糊</option>
              </select>
            </label>
            {rules.variant !== 'taiwan' && (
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
      <fieldset>
        <legend>AI 建議與牌枱外觀</legend>
        <label>
          <input
            type="checkbox"
            checked={uiPrefs.disableAllAdvice}
            onChange={(e) => onUpdateUiPrefs({ disableAllAdvice: e.target.checked })}
          />{' '}
          關閉所有 AI 建議（純實戰模式，不顯示提示、高亮及分析表）
        </label>
        <label style={{ opacity: uiPrefs.disableAllAdvice ? 0.55 : 1 }}>
          <input
            type="checkbox"
            checked={uiPrefs.disableAllAdvice || uiPrefs.disableHighlight}
            disabled={uiPrefs.disableAllAdvice}
            onChange={(e) => onUpdateUiPrefs({ disableHighlight: e.target.checked })}
          />{' '}
          只關閉手牌「建議」高亮與上方推薦橫幅（保留分析表）
        </label>
        <label style={{ opacity: uiPrefs.disableAllAdvice ? 0.55 : 1 }}>
          <input
            type="checkbox"
            checked={!uiPrefs.disableAllAdvice && uiPrefs.showStudyPanel}
            disabled={uiPrefs.disableAllAdvice}
            onChange={(e) => onUpdateUiPrefs({ showStudyPanel: e.target.checked })}
          />{' '}
          顯示詳細 AI 分析表（預設隱藏，專注打牌）
        </label>
        <label>
          <input
            type="checkbox"
            checked={uiPrefs.disableWaits}
            onChange={(e) => onUpdateUiPrefs({ disableWaits: e.target.checked })}
          />{' '}
          關閉叫糊（聽牌）與剩餘張數提示
        </label>
        <label style={{ marginTop: 6 }}>
          🎨 牌枱與麻雀主題
          <select
            value={uiPrefs.tableTheme}
            onChange={(e) => onUpdateUiPrefs({ tableTheme: e.target.value as UiPrefs['tableTheme'] })}
          >
            {TABLE_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} — {t.desc}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="buttons">
        <button className="primary" onClick={handleStart}>
          開始
        </button>
        {onCancel && <button onClick={onCancel}>取消</button>}
        <button
          data-testid="benchmark-start"
          onClick={onBenchmark}
          disabled={benchmarkDone}
          title="固定牌牆、座位同對手；冇提示"
        >
          {benchmarkLabel}
        </button>
      </div>
    </div>
  )
}
