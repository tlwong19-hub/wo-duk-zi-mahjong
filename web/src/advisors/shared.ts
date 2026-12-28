import type { DiscardRow, GameVariant, GameView, Hints, LiveAnalysis, MoveStats, Target } from '../api'
import { planName, tileName, WINDS } from '../tiles'

export interface CoachBreakdown {
  /** Crisp 1-line actionable mantra for the table highlight banner ("點解打呢隻"). */
  headline: string
  /** Structured coaching pillars shown in StudyPanel / Quiz / LiveCalculator. */
  efficiency: string
  route: string
  defense: string
  comparison?: string
  /** High-priority tactical warnings (e.g., 振聽 / 無役 / 包十二張 / 放明槓包賠 / 破門清一摸三). */
  warnings: string[]
}

export interface StrategyRecommendation {
  bestMove: MoveStats
  rankedMoves: MoveStats[]
  tag: string
  reason: string
  scoreMap: Record<number, number>
  coach: CoachBreakdown
}

export interface LiveCoachAdvice {
  tag: string
  headline: string
  efficiency: string
  route: string
  comparison?: string
  warnings: string[]
}

export interface AdvisorContext {
  hints: Hints
  view: GameView
  moves: MoveStats[]
  topEvMove: MoveStats
  scaleFactor: number
  wallRemaining: number
  shanten: number
  faanShanten: number
  dangerTiles: number[]
  threats: number[]
  maxThreat: number
  topThreatSeat: number | null
  discardByTile: Map<number, DiscardRow>
}

export function buildAdvisorContext(hints: Hints, view: GameView): AdvisorContext | null {
  const moves = hints.solver?.moves
  if (!moves || moves.length === 0) return null

  const evSorted = [...moves].sort((a, b) => b.mean - a.mean)
  const topEvMove = evSorted[0]
  const lowestEvMove = evSorted[evSorted.length - 1]
  const evSpread = Math.max(
    4,
    Math.abs(topEvMove.mean - lowestEvMove.mean),
    Math.abs(topEvMove.mean) * 0.25,
  )
  const scaleFactor = Math.max(1, Math.min(350, evSpread / 6))

  const threats = hints.danger?.threat ?? []
  let maxThreat = 0
  let topThreatSeat: number | null = null
  for (let i = 0; i < threats.length; i++) {
    if (i !== view.observation.seat && (threats[i] ?? 0) > maxThreat) {
      maxThreat = threats[i] ?? 0
      topThreatSeat = i
    }
  }

  return {
    hints,
    view,
    moves,
    topEvMove,
    scaleFactor,
    wallRemaining: view.observation.wall_remaining,
    shanten: hints.progress?.shanten ?? 3,
    faanShanten: hints.progress?.faan_shanten ?? hints.progress?.shanten ?? 3,
    dangerTiles: hints.danger?.tiles ?? [],
    threats,
    maxThreat,
    topThreatSeat,
    discardByTile: new Map((hints.discards ?? []).map((d) => [d.tile, d])),
  }
}

/** Sort moves by adjusted `scoreMap` while never letting a strictly dominated move outrank `topEvMove`. */
export function finalizeMoveRanking(
  moves: MoveStats[],
  topEvMove: MoveStats,
  scoreMap: Record<number, number>,
): MoveStats[] {
  const isStrictlyDominatedByTop = (m: MoveStats) =>
    m.action !== topEvMove.action &&
    m.mean < topEvMove.mean &&
    m.win_rate <= topEvMove.win_rate &&
    m.deal_in_rate >= topEvMove.deal_in_rate

  return [...moves].sort((a, b) => {
    const aDom = isStrictlyDominatedByTop(a)
    const bDom = isStrictlyDominatedByTop(b)
    if (aDom !== bDom) return aDom ? 1 : -1
    const diff = (scoreMap[b.action] ?? b.mean) - (scoreMap[a.action] ?? a.mean)
    if (Math.abs(diff) > 1e-6) return diff
    return b.mean - a.mean
  })
}

/** Relative seat Cantonese title: 下家 / 對家 / 上家. */
export function seatRelationLabel(targetSeat: number | null, mySeat: number, twoPlayer = false): string {
  if (targetSeat === null || targetSeat === mySeat) return '對手'
  if (twoPlayer) return `對手（${WINDS[targetSeat] ?? '南'}家）`
  const rel = (targetSeat - mySeat + 4) % 4
  if (rel === 1) return `下家（${WINDS[targetSeat]}）`
  if (rel === 2) return `對家（${WINDS[targetSeat]}）`
  if (rel === 3) return `上家（${WINDS[targetSeat]}）`
  return `${WINDS[targetSeat]}家`
}

/** Analyze local shape role of `tile` inside `hand` (before removing `tile`). */
export function describeTileShapeInHand(
  hand: number[],
  tile: number,
  seatWind = 0,
  prevailingWind = 0,
): string {
  if (tile < 0 || tile >= 34) return '特殊動作'
  const counts = new Array<number>(34).fill(0)
  for (const t of hand) {
    if (t >= 0 && t < 34) counts[t]++
  }
  const c = counts[tile]
  if (tile >= 27) {
    const isValuable =
      tile >= 31 || tile === 27 + (seatWind % 4) || tile === 27 + (prevailingWind % 4)
    if (c >= 3) return isValuable ? `役牌暗刻（${tileName(tile)}）` : `番子暗刻（${tileName(tile)}）`
    if (c === 2) return isValuable ? `役牌對子（${tileName(tile)}）` : `客風對子（${tileName(tile)}）`
    return isValuable ? `孤張役牌（${tileName(tile)}）` : `孤張客風（${tileName(tile)}）`
  }

  const sb = Math.floor(tile / 9) * 9
  const r = tile % 9
  const hasL1 = r >= 1 && counts[sb + r - 1] > 0
  const hasR1 = r <= 7 && counts[sb + r + 1] > 0
  const hasL2 = r >= 2 && counts[sb + r - 2] > 0
  const hasR2 = r <= 6 && counts[sb + r + 2] > 0

  if (c >= 3) return `暗刻／複合刻（${tileName(tile)}）`
  if (c === 2) {
    if (hasL1 || hasR1) return `對子連搭複合形（${tileName(tile)}）`
    return `對子（${tileName(tile)}）`
  }
  if (hasL1 && hasR1) return `順子／多面複合張（${tileName(tile)}）`
  if (hasL1 || hasR1) {
    if ((r === 0 && hasR1) || (r === 1 && counts[sb] > 0 && !hasR1) || (r === 8 && hasL1) || (r === 7 && counts[sb + 8] > 0 && !hasL1)) {
      return `邊張愚形（${tileName(tile)}）`
    }
    return `兩面連張（${tileName(tile)}）`
  }
  if (hasL2 || hasR2) return `嵌張搭子（${tileName(tile)}）`
  if (r === 0 || r === 8) return `孤張么九（${tileName(tile)}）`
  if (r === 1 || r === 7) return `孤張二八牌（${tileName(tile)}）`
  return `孤張中張（${tileName(tile)}）`
}

/** Translate safety tag from Rust WASM `coach_meta` into natural Cantonese mahjong terminology. */
export function describeSafetyTag(tag: string | undefined, tile: number): string {
  if (tile < 0 || tile >= 34) return ''
  switch (tag) {
    case 'genbutsu':
      return `${tileName(tile)}屬對手現物（0% 即時銃率）`
    case 'no_chance':
    case 'kabe':
      return `${tileName(tile)}有四枚壁牌封死順子（No-Chance 安全張）`
    case 'double_suji':
      return `${tileName(tile)}屬兩筋安全牌（避開兩面聽牌）`
    case 'suji':
      return `${tileName(tile)}屬筋牌（較低兩面放銃風險）`
    case 'one_chance':
      return `${tileName(tile)}屬 One-Chance 薄壁牌`
    case 'safe_jihai':
    case 'dead_honour':
      return `${tileName(tile)}為枱面已見兩隻以上嘅熟張安全番子`
    case 'seen_jihai':
    case 'seen_honour':
      return `${tileName(tile)}為一枚見半熟番子`
    case 'live_yakuhai':
    case 'live_honour':
      return `${tileName(tile)}為生張番子（小心對手對碰／役牌雙碰）`
    case 'dora_danger':
      return `${tileName(tile)}為寶牌（Dora）高銃價危險牌`
    case 'musuji_middle':
    case 'raw_middle':
      return `${tileName(tile)}為無筋生張中張（易中兩面搭）`
    case 'terminal_edge':
    case 'musuji_edge':
      return `${tileName(tile)}為邊端數牌（銃率低於無筋中張）`
    default:
      return `${tileName(tile)}`
  }
}

/** Build a clear runner-up comparison sentence ("點解首選好過次選"). */
export function compareBestWithRunnerUp(
  best: MoveStats,
  runnerUp: MoveStats | undefined,
  discardByTile: Map<number, DiscardRow>,
  unitLabel = '分',
  useFaanUkeire = false,
): string | undefined {
  if (!runnerUp) return undefined
  const parts: string[] = []
  const bestRow = best.action < 34 ? discardByTile.get(best.action) : undefined
  const altRow = runnerUp.action < 34 ? discardByTile.get(runnerUp.action) : undefined

  if (bestRow && altRow) {
    const shA = useFaanUkeire ? bestRow.faan_shanten : bestRow.shanten
    const shB = useFaanUkeire ? altRow.faan_shanten : altRow.shanten
    const ukA = useFaanUkeire && bestRow.faan_ukeire > 0 ? bestRow.faan_ukeire : bestRow.ukeire
    const ukB = useFaanUkeire && altRow.faan_ukeire > 0 ? altRow.faan_ukeire : altRow.ukeire
    if (shA < shB) {
      parts.push(`快 ${shB - shA} 步向聽`)
    } else if (ukA > ukB) {
      parts.push(`多 ${ukA - ukB} 隻有效進張（${ukA} vs ${ukB} 隻）`)
    }
  }

  const evDiff = best.mean - runnerUp.mean
  const winDiff = Math.round((best.win_rate - runnerUp.win_rate) * 100)
  const dealDiff = Math.round((runnerUp.deal_in_rate - best.deal_in_rate) * 100)

  if (dealDiff >= 4) parts.push(`出銃率低 ${dealDiff}%`)
  if (winDiff >= 3) parts.push(`勝率高 ${winDiff}%`)
  if (evDiff >= 0.6) {
    const fmt = unitLabel === '蚊' ? `$${evDiff.toFixed(1)}` : `${evDiff.toFixed(1)} ${unitLabel}`
    parts.push(`期望高 ${fmt}`)
  }

  if (parts.length === 0) {
    return `對比次選「${runnerUp.label}」：牌形延展性與攻守平衡更優`
  }
  return `勝過次選「${runnerUp.label}」：${parts.join('、')}`
}

export function formatTargetRoute(target: Target | null, variant: GameVariant, minFaan = 3): string {
  if (!target) {
    if (variant === 'paomazai') return '0 番碰槓極速搶糊（對子優先碰出）'
    if (variant === 'taiwan') return '五搭一眼最快聽牌路線'
    if (variant === 'riichi') return '門前清立直／斷么九牌效路線'
    return minFaan > 0 ? `湊夠 ${minFaan} 番基本牌型` : '最快平糊叫糊路線'
  }
  const name = planName(target)
  const unit = variant === 'taiwan' ? '台' : variant === 'riichi' ? '飜' : '番'
  return `${name}（預計保底 ${target.faan} ${unit}${target.limit ? '・爆棚級' : ''}）`
}

/**
 * Coach-grade Cantonese critique comparing the player's actual move (`chosenAction`)
 * against the advisor's top recommendation (`rec`), used in Quiz mode & Solo Crucial Turn review.
 */
export function diagnoseChosenMoveMistake(
  chosenAction: number,
  chosenLabel: string,
  chosenStats: MoveStats | null,
  rec: StrategyRecommendation,
  hints: Hints,
  view: GameView,
): string {
  const best = rec.bestMove
  if (chosenAction === best.action) {
    return `完全正確！${rec.coach.headline}`
  }

  const variant = view.rules.variant ?? 'hk'
  const meta = hints.coach_meta
  const discardMap = new Map((hints.discards ?? []).map((d) => [d.tile, d]))
  const bestRow = best.action < 34 ? discardMap.get(best.action) : undefined
  const chosenRow = chosenAction < 34 ? discardMap.get(chosenAction) : undefined
  const reasons: string[] = []

  // 1. Check special Mode-Specific tactical blunders first!
  if (variant === 'riichi') {
    if (meta?.furiten_discards?.includes(chosenAction)) {
      reasons.push('打呢隻會令手牌陷入「振聽（Furiten）」，完全無法食人出銃')
    }
    if (meta?.yaku_warning?.yaku_less_risk && (chosenAction === 105 || chosenAction >= 107) && best.action === 103) {
      reasons.push('盲目副露破咗門前清，陷入日麻「無役不能和牌」死胡同（寶牌唔算役）')
    }
    if (meta?.dora_tile === chosenAction && best.action !== chosenAction && (hints.progress?.shanten ?? 3) <= 2) {
      reasons.push(`過早切走寶牌（${meta.dora_label ?? ''}），白白損失打點兼送大牌俾對手`)
    }
  }

  if (variant === 'hk') {
    const liab = chosenAction < 34 ? (meta?.liability_risk?.[chosenAction] ?? 0) : 0
    if (liab >= 0.7 && (best.action >= 34 || (meta?.liability_risk?.[best.action] ?? 0) < 0.4)) {
      reasons.push('無視對手三副露「包十二張」警戒打出危險花色，隨時包賠全枱')
    }
    if (meta?.call_diagnosis?.chicken_trap && (chosenAction === 105 || chosenAction >= 107) && best.action === 103) {
      reasons.push('貪快上／碰破壞門前清或平糊路線，變成「唔夠番雞糊死牌」')
    }
  }

  if (variant === 'paomazai') {
    const kongFeed = chosenAction < 34 ? (meta?.kong_feed_risk?.[chosenAction] ?? 0) : 0
    if (kongFeed >= 0.12 && (best.action >= 34 || (meta?.kong_feed_risk?.[best.action] ?? 0) < 0.04)) {
      reasons.push('切出全生張易放對手「明槓」即刻包賠 $60')
    }
    if (chosenAction === 103 && (best.action === 105 || best.action === 106)) {
      reasons.push('跑馬仔唔俾上牌，有對子進張應該果斷碰／槓搶聽收錢，錯過提速良機')
    }
  }

  if (variant === 'taiwan') {
    if (meta?.menzen_call_warning?.breaks_menzen_tsumo && (chosenAction === 105 || chosenAction >= 107) && best.action === 103) {
      reasons.push('過早吃碰副露破咗台麻「門清一摸三」（少賺 3 台）兼削弱防守手牌')
    }
  }

  // 2. Check Shanten / Faan-Shanten / Ukeire regression
  if (bestRow && chosenRow) {
    const useFaan = (variant === 'hk' || variant === 'two_player') && view.rules.min_faan >= 3
    if (useFaan && chosenRow.faan_shanten > bestRow.faan_shanten) {
      reasons.push(`番數向聽倒退（${bestRow.faan_shanten} → ${chosenRow.faan_shanten} 向聽），拖慢湊夠 ${view.rules.min_faan} 番進度`)
    } else if (chosenRow.shanten > bestRow.shanten) {
      reasons.push(`拆錯有效搭子導致向聽退步（${bestRow.shanten} → ${chosenRow.shanten} 向聽）`)
    } else {
      const ukBest = useFaan && bestRow.faan_ukeire > 0 ? bestRow.faan_ukeire : bestRow.ukeire
      const ukChosen = useFaan && chosenRow.faan_ukeire > 0 ? chosenRow.faan_ukeire : chosenRow.ukeire
      if (ukBest - ukChosen >= 3) {
        reasons.push(`牌效進張少咗 ${ukBest - ukChosen} 隻（${ukChosen} vs ${ukBest} 隻）`)
      }
    }
  }

  // 3. Check Deal-in danger blunder
  if (chosenStats) {
    const dealDiff = Math.round((chosenStats.deal_in_rate - best.deal_in_rate) * 100)
    if (dealDiff >= 6) {
      const tag = chosenAction < 34 ? meta?.safety_tags?.[chosenAction] ?? meta?.defense_tags?.[chosenAction] : undefined
      const dangerDesc = tag ? `（${describeSafetyTag(tag, chosenAction)}）` : ''
      reasons.push(`防守失誤：出銃風險高咗 ${dealDiff}%${dangerDesc}`)
    }
  }

  if (reasons.length === 0) {
    const shapeChosen =
      chosenAction < 34
        ? describeTileShapeInHand(view.observation.hand, chosenAction, view.observation.seat, view.rules.prevailing_wind)
        : chosenLabel
    reasons.push(`「${shapeChosen}」保留價值較高，改選「${best.label}」攻守期望值更佳`)
  }

  return `教練點評（${rec.tag}）：你選「${chosenLabel}」— ${reasons.join('；')}。建議改選「${best.label}」（${rec.coach.headline}）。`
}

/** Generate per-mode Cantonese coach breakdown for stateless `LiveAnalysis` (LiveCalculator & Online Post-Hand). */
export function buildLiveCoachAdvice(
  variant: GameVariant,
  hand: number[],
  seen: number[],
  analysis: LiveAnalysis,
  minFaan = 3,
  seatWind = 0,
  prevailingWind = 0,
): LiveCoachAdvice | null {
  if (analysis.mode !== 'discard' || !analysis.best) return null
  const best = analysis.best
  const runnerUp = analysis.discards[1]
  const shape = describeTileShapeInHand(hand, best.tile, seatWind, prevailingWind)
  const warnings: string[] = []

  const seenSet = new Set(seen)
  const seenCopies = seen.filter((x) => x === best.tile).length
  const safetyNote =
    seenCopies >= 2
      ? `${best.label}枱面已見 ${seenCopies} 隻屬熟張安全牌`
      : seenCopies === 1
        ? `${best.label}枱面已見 1 隻`
        : `${best.label}屬生張，留意對手副露動向`

  const useFaan = (variant === 'hk' || variant === 'two_player') && minFaan >= 3
  const effUkeire =
    variant === 'paomazai'
      ? `${best.ukeire} 隻真進張（碰牌加權 ${best.faan_ukeire}）`
      : useFaan && best.faan_ukeire > 0
        ? `${best.faan_ukeire} 隻夠番有效張（基本進張 ${best.ukeire} 隻）`
        : `${best.ukeire} 隻有效進張`

  let tag = '🎯 牌效最優'
  let headline = `先切${shape}，保留最大進張（${effUkeire}）`
  let route = formatTargetRoute(best.target ?? analysis.target, variant, minFaan)

  if (variant === 'hk') {
    tag = best.faan_shanten === 0 ? '⚡ 夠番叫糊' : minFaan >= 3 ? '🇭🇰 湊番牌效兼顧' : '🎯 極速叫糊'
    if (best.target?.plan.startsWith('half_flush') && best.tile < 27) {
      headline = `先清雜色${shape}，集中做${planName(best.target)}並留番子搭`
    } else if (best.shanten === 0 && best.faan_shanten === 0) {
      headline = `打 ${best.label} 即刻夠 ${minFaan} 番叫糊（聽 ${best.useful.reduce((s, u) => s + u.left, 0)} 隻）！`
    } else if (best.shanten < best.faan_shanten && minFaan >= 3) {
      warnings.push(`基本牌形雖快（${best.shanten} 向聽），但離夠 ${minFaan} 番仲差 ${best.faan_shanten} 步，切忌亂上亂碰變雞糊`)
    }
  } else if (variant === 'paomazai') {
    const pairs = new Set(hand.filter((t, i) => hand.indexOf(t) !== i)).size
    tag = best.shanten === 0 ? '🐴 即刻叫糊' : pairs >= 2 ? '💥 留對等碰搶聽' : '🐴 切孤張提速'
    headline =
      best.tile >= 27
        ? `跑馬仔唔俾上牌，優先切走無用${shape}（${safetyNote}）`
        : `切${shape}保留對子與好形連張（手握 ${pairs} 對碰材・${effUkeire}）`
    if (analysis.horse && analysis.horse.count > 0) {
      route = `跑馬仔碰槓速攻 · 🐴 ${analysis.horse.count}馬（中馬率 ${Math.round(analysis.horse.hit_prob * 100)}%，自摸期望 $${analysis.horse.expected_self_draw.toFixed(0)}）`
    }
    if (seenCopies === 0 && best.tile >= 27) {
      warnings.push(`${best.label}枱面未見過（生張），尾巡打出要提防放對手明槓包賠`)
    }
  } else if (variant === 'taiwan') {
    tag = best.shanten === 0 ? '🏮 16張聽牌' : '🏮 五搭複合牌效'
    headline =
      best.shanten === 0
        ? `打 ${best.label} 完成五搭一眼聽牌（剩餘 ${best.useful.reduce((s, u) => s + u.left, 0)} 隻可胡）`
        : `拆走低效${shape}，保留 16 張多面複合搭爭取「門清一摸三」`
    if (seatWind === 0) {
      route += ' · 莊家保連莊優先'
    }
  } else if (variant === 'two_player') {
    tag = best.faan_shanten === 0 ? '⚔️ 單挑聽牌' : '⚔️ 64張大番推進'
    headline = `單挑局切${shape}，鎖定${route}（${effUkeire}）`
    if (seenCopies === 0 && best.tile >= 31) {
      warnings.push(`${best.label}為生張三元牌，二人麻雀極易撞對手大三元／字一色，留意對手河牌`)
    }
  } else if (variant === 'riichi') {
    tag = best.shanten === 0 ? '🇯🇵 立直聽牌' : '🇯🇵 門清役種牌效'
    const allSimplesAfter = hand
      .filter((_, idx) => idx !== hand.indexOf(best.tile))
      .every((t) => t < 27 && t % 9 >= 1 && t % 9 <= 7)
    headline = allSimplesAfter
      ? `切走么九字牌${shape}，確定「斷么九」役種兼擴闊兩面進張`
      : `切${shape}推進門前清立直／平和好形（${effUkeire}）`
    if (best.shanten === 0 && best.useful.some((u) => seenSet.has(u.tile))) {
      warnings.push('留意：部分叫糊牌已喺枱面出現，若果係你自己打過會構成「振聽（只能自摸）」')
    }
  }

  let comparison: string | undefined
  if (runnerUp) {
    const shDiff = (useFaan ? runnerUp.faan_shanten - best.faan_shanten : runnerUp.shanten - best.shanten)
    const ukA = useFaan && best.faan_ukeire > 0 ? best.faan_ukeire : best.ukeire
    const ukB = useFaan && runnerUp.faan_ukeire > 0 ? runnerUp.faan_ukeire : runnerUp.ukeire
    if (shDiff > 0) {
      comparison = `勝過次選「打 ${runnerUp.label}」：快 ${shDiff} 步向聽`
    } else if (ukA > ukB) {
      comparison = `勝過次選「打 ${runnerUp.label}」：多 ${ukA - ukB} 隻有效進張（${ukA} vs ${ukB} 隻）`
    } else {
      comparison = `勝過次選「打 ${runnerUp.label}」：${safetyNote}，牌形延展性更佳`
    }
  }

  return {
    tag,
    headline,
    efficiency: `${best.shanten === 0 ? '已聽牌' : `${best.shanten} 向聽`}${useFaan ? `（番數 ${best.faan_shanten} 向聽）` : ''} · ${effUkeire} · ${safetyNote}`,
    route,
    comparison,
    warnings,
  }
}
