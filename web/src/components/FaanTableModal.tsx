import { useState } from 'react'
import type { ScoreVariant } from '../scorekeeper'

interface Props {
  initialVariant: ScoreVariant
  onClose: () => void
}

interface FaanGroup {
  badge: string
  items: { name: string; desc: string }[]
}

const HK_GROUPS: FaanGroup[] = [
  {
    badge: '1 番',
    items: [
      { name: '自摸', desc: '自己摸到糊牌（三家一齊俾）' },
      { name: '門前清', desc: '全副牌無上、無碰、無明槓（暗槓計門清）' },
      { name: '平糊', desc: '全部四組順子（上牌），無刻子、無字牌' },
      { name: '無花 / 正花', desc: '一隻花都無（1番）；或摸到自己門風對應花（東1南2西3北4，每隻1番）' },
      { name: '三元牌（中／發／白）', desc: '每碰出或暗刻一組中／發／白各計 1 番' },
      { name: '圈風 / 門風', desc: '碰出或暗刻該圈風或自己門風各計 1 番（雙番東計 2 番）' },
      { name: '搶槓 / 槓上開花 / 海底撈月', desc: '搶人加槓、補槓牌自摸、或摸最後一隻牌食糊各計 1 番' },
    ],
  },
  {
    badge: '2–3 番',
    items: [
      { name: '一台花（春夏秋冬 / 梅蘭菊竹）', desc: '儲齊四隻同組花牌，計 2 番' },
      { name: '混一色（3 番）', desc: '全副牌只得一門花色（萬／筒／索）＋ 番子（風／三元）' },
      { name: '對對糊（3 番）', desc: '四組全部係刻子／槓子 ＋ 一對眼（無順子）' },
      { name: '花糊（3 番）', desc: '摸齊 7 隻花即可宣告食花糊（8 隻花即大花糊 8 番）' },
    ],
  },
  {
    badge: '4–7 番',
    items: [
      { name: '混么九（4 番）', desc: '全副牌只由 1、9 數字牌同番子組成（必連對對糊）' },
      { name: '小三元（5 番）', desc: '中發白兩組刻子 ＋ 一對眼（唔另計三元牌）' },
      { name: '小四喜（6 番）', desc: '東南西北三組刻子 ＋ 一對眼' },
      { name: '清一色（7 番）', desc: '全副牌只得單一花色（全萬／全筒／全索），無番子' },
    ],
  },
  {
    badge: '8–13 番（爆棚／例牌）',
    items: [
      { name: '大三元（8 番）', desc: '中、發、白三組全部刻子／槓子' },
      { name: '坎坎糊（8 番）', desc: '門清自摸對對糊（四暗刻）' },
      { name: '字一色（10 番）', desc: '全副牌全部係番子（東南西北中發白）' },
      { name: '清么九（10 番）', desc: '全副牌全部係 1、9 刻子同眼（無番子）' },
      { name: '九蓮寶燈（10 番）', desc: '門清清一色 1112345678999 見任何同門牌即糊' },
      { name: '十三么（13 番）', desc: '1/9萬、1/9筒、1/9索、東南西北中發白各一隻＋其中一隻做眼' },
      { name: '大四喜（13 番）', desc: '東、南、西、北四組全部刻子／槓子' },
      { name: '十八羅漢（13 番）', desc: '開齊四個槓（18 張牌）＋ 一對眼' },
      { name: '天糊／地糊（13 番）', desc: '莊家起手即糊（天糊）／閒家首巡自摸或食莊家第一隻（地糊）' },
    ],
  },
]

const TAIWAN_GROUPS: FaanGroup[] = [
  {
    badge: '莊家與基本 1 台',
    items: [
      { name: '莊家（1 台）', desc: '做莊食糊或俾人食糊都加 1 台' },
      { name: '連莊拉莊（2n+1 台）', desc: '連 1 拉 1 共 3 台、連 2 拉 2 共 5 台（計數機已自動計算）' },
      { name: '門清（1 台）／自摸（1 台）', desc: '無上無碰無明槓 1 台；自摸 1 台' },
      { name: '獨聽（邊張／中洞／單吊）', desc: '只叫單一隻牌食糊，計 1 台' },
      { name: '三元牌 / 圈風 / 門風', desc: '每組中發白或圈風／門風刻子各計 1 台' },
      { name: '正花（1 台）', desc: '對應自己座位嘅花牌，每隻 1 台' },
      { name: '不求人（1 台）', desc: '門清＋自摸額外加 1 台（合稱「門清一摸三」＝共 3 台）' },
      { name: '搶槓 / 槓上開花 / 海底撈月', desc: '各計 1 台' },
    ],
  },
  {
    badge: '2 台',
    items: [
      { name: '平胡（2 台）', desc: '全順子、無字、無花、非單吊／邊張／中洞、非自摸' },
      { name: '全求人（2 台）', desc: '五搭全部落地（上／碰／明槓），單吊食人出銃' },
      { name: '花槓（2 台）', desc: '儲齊春夏秋冬 或 梅蘭菊竹四隻花' },
      { name: '三暗刻（2 台）', desc: '手牌內有三組暗刻或暗槓' },
    ],
  },
  {
    badge: '4–5 台',
    items: [
      { name: '碰碰胡（4 台）', desc: '五組全部刻子／槓子 ＋ 一對眼' },
      { name: '混一色（4 台）', desc: '單一花色 ＋ 番子' },
      { name: '小三元（4 台）', desc: '中發白兩組刻子 ＋ 一對眼' },
      { name: '四暗刻（5 台）', desc: '手牌內有四組暗刻或暗槓' },
    ],
  },
  {
    badge: '8–16 台（大牌）',
    items: [
      { name: '清一色（8 台）', desc: '全副 17 張同一門花色，無番子' },
      { name: '大三元（8 台）', desc: '中發白三組全刻子' },
      { name: '小四喜（8 台）', desc: '東南西北三組刻子 ＋ 一對眼' },
      { name: '五暗刻（8 台）', desc: '五組全部係暗刻／暗槓' },
      { name: '字一色（8 台）', desc: '全副全部係番子' },
      { name: '大四喜（16 台）', desc: '東南西北四組全刻子' },
      { name: '天胡 / 地胡（16 台）', desc: '莊家起手即胡 / 閒家第一張自摸即胡' },
      { name: '八仙過海（8 台）', desc: '摸齊全部 8 隻花直接食糊' },
    ],
  },
]

const PAOMAZAI_GROUPS: FaanGroup[] = [
  {
    badge: '基本銀碼（預設二十蚊四十蚊）',
    items: [
      { name: '0 番即食・唔俾上・無花', desc: '任何 4 搭 1 眼即可食糊，只可碰／槓，不可上牌' },
      { name: '食出銃（$40）', desc: '放銃者單獨賠 $40（如開「只限自摸」模式則不可食出銃）' },
      { name: '自摸（每家 $40，共 $120）', desc: '其餘三家各賠 $40，兼即時翻獎馬！' },
      { name: '搶槓（包 $120）', desc: '加槓俾人搶槓，開槓者包賠三家共 $120' },
    ],
  },
  {
    badge: '即時槓錢（流局照計）',
    items: [
      { name: '明槓（包 $60）', desc: '誰打出俾你明槓，該家即賠 $60' },
      { name: '加槓（每家 $20，共 $60）', desc: '碰完再自摸加槓，三家各即賠 $20（被搶槓則無效）' },
      { name: '暗槓（每家 $40，共 $120）', desc: '手執四隻暗槓，三家各即賠 $40' },
    ],
  },
  {
    badge: '🐴 自摸買馬（獎馬對照）',
    items: [
      { name: '每中 1 隻馬 ＝ 每家加賠 1 份', desc: '例：中 2 隻馬即每家俾 $40 × (1+2) = $120，共收 $360！' },
      { name: '東位中馬牌', desc: '1、5、9（萬筒索）＋ 東' },
      { name: '南位中馬牌', desc: '2、6（萬筒索）＋ 南、白、發、中' },
      { name: '西位中馬牌', desc: '3、7（萬筒索）＋ 西、白、發、中' },
      { name: '北位中馬牌', desc: '4、8（萬筒索）＋ 北、白、發、中' },
    ],
  },
]

const RIICHI_GROUPS: FaanGroup[] = [
  {
    badge: '1 飜',
    items: [
      { name: '立直（Riichi）', desc: '門清聽牌宣告立直（放 1000 點棒）' },
      { name: '斷么九（Tanyao）', desc: '全副只用 2–8 數字牌，無 1、9 同字牌' },
      { name: '門前清自摸和', desc: '門清狀態下自己摸到糊牌' },
      { name: '平和（Pinfu）', desc: '門清、全順子、無役牌眼、兩面聽牌' },
      { name: '役牌（白／發／中／場風／自風）', desc: '每組役牌刻子各 1 飜' },
      { name: '一盃口 / 一發 / 嶺上開花 / 海底', desc: '門清兩組相同順子等各 1 飜' },
    ],
  },
  {
    badge: '2–3 飜',
    items: [
      { name: '七對子（2 飜）', desc: '門清 7 組唔同嘅對子' },
      { name: '對對和 / 三暗刻 / 三色同順', desc: '各計 2 飜（副露三色降為 1 飜）' },
      { name: '混一色（門清 3 飜／副露 2 飜）', desc: '單一花色 ＋ 字牌' },
      { name: '一氣通貫（門清 2 飜／副露 1 飜）', desc: '同門 123＋456＋789' },
      { name: '純全帶么九（門清 3 飜／副露 2 飜）', desc: '每組順子／刻子／眼都含 1 或 9' },
    ],
  },
  {
    badge: '5–13 飜（滿貫至役滿）',
    items: [
      { name: '滿貫（5 飜）', desc: '閒家 8000 / 莊家 12000' },
      { name: '清一色（門清 6 飜／副露 5 飜）', desc: '全副同一門花色' },
      { name: '跳滿（6–7 飜）', desc: '閒家 12000 / 莊家 18000' },
      { name: '倍滿（8–10 飜）', desc: '閒家 16000 / 莊家 24000' },
      { name: '三倍滿（11–12 飜）', desc: '閒家 24000 / 莊家 36000' },
      { name: '役滿（13 飜）', desc: '國士無雙、四暗刻、大三元、字一色、大四喜等（閒 32000 / 莊 48000）' },
    ],
  },
]

const TABS: { id: ScoreVariant; label: string; title: string; groups: FaanGroup[] }[] = [
  { id: 'hk', label: '香港麻雀', title: '🇭🇰 香港麻雀計番表（3 番起糊）', groups: HK_GROUPS },
  { id: 'taiwan', label: '台灣麻雀', title: '🇹🇼 台灣麻雀計台表（16 張）', groups: TAIWAN_GROUPS },
  { id: 'paomazai', label: '跑馬仔', title: '🐎 跑馬仔（碰槓牌）規則與獎馬表', groups: PAOMAZAI_GROUPS },
  { id: 'riichi', label: '日本麻雀', title: '🇯🇵 日本立直麻雀飜數速查表', groups: RIICHI_GROUPS },
]

export function FaanTableModal({ initialVariant, onClose }: Props) {
  const [tab, setTab] = useState<ScoreVariant>(initialVariant)
  const active = TABS.find((t) => t.id === tab) ?? TABS[0]

  return (
    <div className="backdrop" onClick={onClose} data-testid="faan-table-modal">
      <div className="settings-modal faan-modal" role="dialog" aria-label="計番表" onClick={(e) => e.stopPropagation()}>
        <button className="close" aria-label="關閉" onClick={onClose}>
          ✕
        </button>
        <h2>📖 新手計番表</h2>
        <div className="sk-seg faan-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'on' : ''}
              onClick={() => setTab(t.id)}
              data-testid={`faan-tab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="faan-scroll">
          <h3 className="faan-subtitle">{active.title}</h3>
          {active.groups.map((g) => (
            <div key={g.badge} className="faan-group">
              <div className="faan-group-head">{g.badge}</div>
              <div className="faan-rows">
                {g.items.map((it) => (
                  <div key={it.name} className="faan-row">
                    <div className="faan-name">{it.name}</div>
                    <div className="faan-desc muted small">{it.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
