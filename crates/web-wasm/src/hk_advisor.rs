//! Dedicated Hong Kong 13-Tile Mahjong (`hk`) Master Solver & Coaching Diagnostics.
//!
//! Combines:
//! 1. High-sample PIMC search (`mahjong_search::pimc`) within the caller's time budget.
//! 2. Dual-track Faan route evaluation (fastest `min_faan` route vs high-payout HalfFlush /
//!    FullFlush / AllPungs / Limit hands).
//! 3. Twelve-Tile Liability (`twelve_tile_liability` 包十二張) feed-risk modeling when any
//!    opponent has 2+ (especially 3) exposed melds.
//! 4. Call discipline (`claim` phase): detects calls that destroy `ConcealedHand` (門前清) or
//!    `AllChows` (平糊) and strand the player in an un-winnable `< min_faan` Chicken Hand (雞糊死胡同).
//! 5. Tile-safety classification (現物 Genbutsu, 筋牌 Suji, 壁牌 Kabe, 熟張/生張番子) for coaching.

use mahjong_analysis::{discards, faan_shanten, shanten, HandView, SuitPlan};
use mahjong_hk::{score_win, Meld, MeldKind, RuleSet, Score, State, WinContext};
use mahjong_search::{pimc, solo as solo_sim, Danger, PimcConfig, SeatView};
use mahjong_tiles::{Tile, TileCounts};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;

use crate::{action_chinese, idx, target_json, tile_chinese};

/// Estimate per-tile Twelve-Tile Liability (`包十二張`) risk `[0.0..1.0]` and identify high-alert seats.
pub fn estimate_liability_risk(st: &State, viewer: usize) -> ([f64; 34], Vec<Value>) {
    let mut risk = [0.0_f64; 34];
    let mut alerts = Vec::new();
    if !st.rules().twelve_tile_liability {
        return (risk, alerts);
    }

    for opp in 0..4 {
        if opp == viewer {
            continue;
        }
        let melds = st.melds(opp);
        let open_melds: Vec<&Meld> = melds.iter().filter(|m| !m.concealed).collect();
        let m_count = open_melds.len();
        if m_count < 2 {
            continue;
        }

        let mut suit_counts = [0usize; 3];
        let mut dragon_melds = 0usize;
        let mut wind_melds = 0usize;
        let mut honour_melds = 0usize;
        for m in &open_melds {
            let ti = m.tile.index() as usize;
            if ti < 27 {
                suit_counts[ti / 9] += 1;
            } else {
                honour_melds += 1;
                if ti >= 31 {
                    dragon_melds += 1;
                } else {
                    wind_melds += 1;
                }
            }
        }

        // 3 exposed melds = immediate 12-tile liability danger on feeding the 4th meld!
        let base_mult = if m_count >= 3 { 1.0 } else { 0.35 };

        // Case A: Big Dragons (大三元) — 2 exposed dragon melds -> remaining dragon is extreme liability!
        if dragon_melds >= 2 {
            for d in 31..34usize {
                let already_melded = open_melds.iter().any(|m| m.tile.index() as usize == d);
                if !already_melded {
                    risk[d] = risk[d].max(0.95);
                    alerts.push(json!({
                        "seat": opp,
                        "pattern": "大三元包牌警戒",
                        "melds": m_count,
                        "danger_suit": "dragons",
                    }));
                }
            }
        }

        // Case B: Big Winds (大四喜) — 3 exposed wind melds -> remaining wind is extreme liability!
        if wind_melds >= 3 {
            for w in 27..31usize {
                let already_melded = open_melds.iter().any(|m| m.tile.index() as usize == w);
                if !already_melded {
                    risk[w] = risk[w].max(0.98);
                    alerts.push(json!({
                        "seat": opp,
                        "pattern": "大四喜包牌警戒",
                        "melds": m_count,
                        "danger_suit": "winds",
                    }));
                }
            }
        }

        // Case C: Full Flush / Half Flush / All Honours (清一色 / 混一色 / 字一色) with 3+ melds
        for s in 0..3 {
            if suit_counts[s] + honour_melds == m_count && suit_counts[s] >= 2 {
                let suit_name = ["萬子", "筒子", "索子"][s];
                for rank in 0..9 {
                    let ti = s * 9 + rank;
                    risk[ti] = risk[ti].max(0.75 * base_mult);
                }
                if honour_melds > 0 {
                    for h in 27..34 {
                        risk[h] = risk[h].max(0.65 * base_mult);
                    }
                }
                if m_count >= 3 {
                    alerts.push(json!({
                        "seat": opp,
                        "pattern": if honour_melds == 0 {
                            format!("三副露{suit_name}清一色包十二張警戒")
                        } else {
                            format!("三副露{suit_name}混一色包牌警戒")
                        },
                        "melds": m_count,
                        "danger_suit": (["m", "p", "s"][s]),
                    }));
                }
            }
        }

        if honour_melds == m_count && honour_melds >= 2 {
            for h in 27..34 {
                risk[h] = risk[h].max(0.85 * base_mult);
            }
            if m_count >= 3 {
                alerts.push(json!({
                    "seat": opp,
                    "pattern": "三副露字一色包十二張警戒",
                    "melds": m_count,
                    "danger_suit": "honours",
                }));
            }
        }
    }

    (risk, alerts)
}

/// Classify each of the 34 tiles by table visibility & safety heuristics (現物 / 筋牌 / 壁牌 / 生熟番子).
pub fn classify_table_safety(st: &State, viewer: usize) -> Vec<&'static str> {
    let entries = st.river_entries();
    let unseen = st.unseen(viewer);
    let mut opp_discarded = [[false; 34]; 4];
    let mut total_river = [0u8; 34];
    for e in &entries {
        let ti = e.tile.index() as usize;
        if ti < 34 {
            opp_discarded[e.seat][ti] = true;
            total_river[ti] = total_river[ti].saturating_add(1);
        }
    }

    // Find most threatening opponent (most open melds, or dealer/late river)
    let mut top_opp = (viewer + 1) % 4;
    let mut top_score = 0usize;
    for p in 0..4 {
        if p == viewer {
            continue;
        }
        let sc = st.melds(p).len() * 4 + entries.iter().filter(|e| e.seat == p).count() / 4;
        if sc > top_score {
            top_score = sc;
            top_opp = p;
        }
    }

    let mut tags = Vec::with_capacity(34);
    for ti in 0..34usize {
        let t = Tile::from_index(ti as u8);
        let left = unseen[t];
        if opp_discarded[top_opp][ti] && total_river[ti] >= 2 {
            tags.push("genbutsu"); // 現物熟張
        } else if ti >= 27 {
            if left == 0 || total_river[ti] >= 2 {
                tags.push("dead_honour"); // 熟張安全字牌
            } else if total_river[ti] == 0 && left >= 3 {
                tags.push("live_honour"); // 生張字牌
            } else {
                tags.push("seen_honour"); // 一枚見字牌
            }
        } else {
            let suit_base = (ti / 9) * 9;
            let rank = ti % 9;
            // Check Suji against top threatening opponent
            let suji_safe = match rank {
                0 => opp_discarded[top_opp][suit_base + 3],
                1 => opp_discarded[top_opp][suit_base + 4],
                2 => opp_discarded[top_opp][suit_base + 5],
                3 => opp_discarded[top_opp][suit_base] && opp_discarded[top_opp][suit_base + 6],
                4 => opp_discarded[top_opp][suit_base + 1] && opp_discarded[top_opp][suit_base + 7],
                5 => opp_discarded[top_opp][suit_base + 2] && opp_discarded[top_opp][suit_base + 8],
                6 => opp_discarded[top_opp][suit_base + 3],
                7 => opp_discarded[top_opp][suit_base + 4],
                _ => opp_discarded[top_opp][suit_base + 5],
            };
            // Check Kabe (wall block: adjacent inner tile has 0 unseen copies)
            let kabe_safe = (rank <= 2
                && unseen[Tile::from_index((suit_base + rank + 1) as u8)] == 0)
                || (rank >= 6 && unseen[Tile::from_index((suit_base + rank - 1) as u8)] == 0);
            if opp_discarded[top_opp][ti] {
                tags.push("genbutsu");
            } else if kabe_safe {
                tags.push("kabe");
            } else if suji_safe {
                tags.push("suji");
            } else if rank >= 2 && rank <= 6 {
                tags.push("raw_middle");
            } else {
                tags.push("terminal_edge");
            }
        }
    }
    tags
}

/// Evaluate Hong Kong 13-Tile hints with PIMC, Dual-Track Faan analysis, 12-tile liability guard,
/// and Call Discipline (雞糊死胡同 / 破門清平糊 warning).
pub fn evaluate_hk_hints(st: &State, human: usize, ms: u32, seed: u64) -> Value {
    let budget = ms.max(120);
    let config = PimcConfig {
        samples: 650,
        candidates: 7,
        time_limit: Some(Duration::from_millis(budget as u64)),
        seed,
        ..PimcConfig::default()
    };
    let a = pimc(st, &config);
    let default_choice = a.choose(PimcConfig::default().z).code();

    let seat_view = SeatView::of(st, human);
    let hv = seat_view.hand_view();
    let fs = faan_shanten(&hv, &seat_view.rules);
    let raw_sh = shanten(&seat_view.concealed, seat_view.melds.len());
    let d = Danger::estimate(st, human);
    let (liability_risk, liability_alerts) = estimate_liability_risk(st, human);
    let safety_tags = classify_table_safety(st, human);

    let danger_tiles: Vec<f64> = Tile::all_kinds()
        .map(|t| {
            let ti = t.index() as usize;
            // Blend deal-in danger with 12-tile liability catastrophe risk
            (d.tile(t) + liability_risk[ti] * 0.22).min(0.99)
        })
        .collect();
    let danger_threat: Vec<f64> = (0..4)
        .map(|p| {
            if p == human {
                0.0
            } else {
                let open_m = st.melds(p).iter().filter(|m| !m.concealed).count();
                let liab_boost = if st.rules().twelve_tile_liability && open_m >= 3 {
                    0.25
                } else {
                    0.0
                };
                (d.threat(p) + liab_boost).min(0.99)
            }
        })
        .collect();

    // Inspect Call Discipline in `claim` phase: detect if calling Chow/Pung breaks Menzen or strands `< min_faan`
    let is_menzen_now = seat_view.melds.iter().all(|m| m.concealed);
    let mut call_diagnosis = Value::Null;
    let mut call_penalties: HashMap<u16, f64> = HashMap::new();

    if st.phase_name() == "claim" && st.rules().min_faan >= 3 {
        if let Some((claim_tile, from_seat)) = st.claim_tile() {
            for m in &a.moves {
                let code = m.action.code();
                if code == 105 || code >= 107 {
                    // Simulate concealed hand + new open meld to check resulting faan_shanten!
                    let mut next_hand = seat_view.concealed;
                    let mut next_melds = seat_view.melds.clone();
                    let valid = if code == 105 {
                        if next_hand[claim_tile] >= 2 {
                            next_hand.remove(claim_tile);
                            next_hand.remove(claim_tile);
                            next_melds.push(Meld {
                                kind: MeldKind::Pung,
                                tile: claim_tile,
                                concealed: false,
                                claimed_from: Some(from_seat as u8),
                            });
                            true
                        } else {
                            false
                        }
                    } else {
                        let low = (code - 107) as u8;
                        let mut ok = true;
                        for off in 0..3u8 {
                            let xt = Tile::from_index(low + off);
                            if xt != claim_tile {
                                if next_hand[xt] > 0 {
                                    next_hand.remove(xt);
                                } else {
                                    ok = false;
                                }
                            }
                        }
                        if ok {
                            next_melds.push(Meld {
                                kind: MeldKind::Chow,
                                tile: Tile::from_index(low),
                                concealed: false,
                                claimed_from: Some(from_seat as u8),
                            });
                        }
                        ok
                    };

                    if valid {
                        let next_hv = HandView {
                            concealed: &next_hand,
                            melds: &next_melds,
                            seat: human,
                            bonus: seat_view.bonus,
                            unseen: &seat_view.unseen,
                        };
                        let next_fs = faan_shanten(&next_hv, &seat_view.rules);
                        // Note: after claiming we still discard 1 tile, so shanten drops by 1 or stays;
                        // if faan_shanten worsens sharply or >= 5 while raw shanten was close, it's a Chicken Hand trap!
                        if next_fs.shanten > fs.shanten + 1 || next_fs.shanten >= 5 {
                            call_penalties.insert(code, -6.5);
                            call_diagnosis = json!({
                                "chicken_trap": true,
                                "breaks_menzen": is_menzen_now,
                                "before_faan_shanten": fs.shanten,
                                "after_faan_shanten": next_fs.shanten,
                                "warning": "盲目上／碰會破壞門前清或平糊番數，令番數向聽倒退變「唔夠番死牌」",
                            });
                        }
                    }
                }
            }
        }
    }

    let mut moves: Vec<Value> = a
        .moves
        .iter()
        .map(|m| {
            let code = m.action.code();
            let mut adj_mean = m.mean + call_penalties.get(&code).copied().unwrap_or(0.0);
            // Penalize discarding directly into a 3-meld opponent's 12-tile liability suit!
            if (code as usize) < 34 {
                let liab = liability_risk[code as usize];
                if liab >= 0.7 {
                    adj_mean -= liab * 14.0;
                }
            }
            json!({
                "action": code,
                "text": m.action.to_string(),
                "label": action_chinese(code),
                "n": m.n,
                "mean": adj_mean,
                "ci95": m.ci95,
                "win_rate": m.win_rate,
                "deal_in_rate": m.deal_in_rate,
                "draw_rate": m.draw_rate,
                "diff": m.diff,
                "diff_se": m.diff_se,
                "recommended": code == default_choice,
            })
        })
        .collect();

    // Sort by adjusted mean while respecting clear statistical superiority
    moves.sort_by(|x, y| {
        let ym = y["mean"].as_f64().unwrap_or(0.0);
        let xm = x["mean"].as_f64().unwrap_or(0.0);
        ym.partial_cmp(&xm).unwrap_or(std::cmp::Ordering::Equal)
    });

    // Authentic HK 3-faan+ HalfFlush (混一色) off-suit clearing refinement within PIMC noise
    if st.rules().min_faan >= 3 && st.phase_name() == "turn" {
        if let Some(target) = fs.target.as_ref() {
            if let SuitPlan::HalfFlush(main_suit) = target.plan {
                let main_suit_idx: u8 = match main_suit.to_char() {
                    'm' => 0,
                    'p' => 1,
                    _ => 2,
                };
                let best_mean = moves
                    .first()
                    .and_then(|m| m["mean"].as_f64())
                    .unwrap_or(0.0);
                let top_act = moves
                    .first()
                    .and_then(|m| m["action"].as_u64())
                    .unwrap_or(999) as u8;
                let top_is_honour = (27..34).contains(&top_act);
                if top_is_honour {
                    if let Some((best_off_idx, _)) = moves
                        .iter()
                        .enumerate()
                        .filter(|(_, m)| {
                            let act = m["action"].as_u64().unwrap_or(999) as u8;
                            act < 27
                                && (act / 9) != main_suit_idx
                                && liability_risk[act as usize] < 0.7
                                && m["mean"].as_f64().unwrap_or(-999.0) >= best_mean - 2.5
                        })
                        .max_by(|(_, ma), (_, mb)| {
                            ma["mean"]
                                .as_f64()
                                .unwrap_or(-999.0)
                                .partial_cmp(&mb["mean"].as_f64().unwrap_or(-999.0))
                                .unwrap_or(std::cmp::Ordering::Equal)
                        })
                    {
                        let chosen = moves.remove(best_off_idx);
                        moves.insert(0, chosen);
                    }
                }
            }
        }
    }

    // Mark top move after HK adjustments as recommended
    let top_code = moves
        .first()
        .and_then(|m| m["action"].as_u64())
        .unwrap_or(default_choice as u64);
    for m in &mut moves {
        let is_rec = m["action"].as_u64() == Some(top_code);
        if let Some(obj) = m.as_object_mut() {
            obj.insert("recommended".to_string(), json!(is_rec));
        }
    }

    let progress = json!({
        "shanten": raw_sh,
        "faan_shanten": fs.shanten,
        "target": fs.target.as_ref().map(target_json),
    });

    let mut out = json!({
        "solver": {
            "seat": a.seat,
            "samples": a.samples,
            "elapsed_ms": a.elapsed.as_secs_f64() * 1000.0,
            "moves": moves,
        },
        "danger": {
            "tiles": danger_tiles,
            "threat": danger_threat,
        },
        "progress": progress,
        "coach_meta": {
            "variant": "hk",
            "menzen": is_menzen_now,
            "min_faan": st.rules().min_faan,
            "twelve_tile_liability": st.rules().twelve_tile_liability,
            "liability_risk": liability_risk.to_vec(),
            "liability_alerts": liability_alerts,
            "safety_tags": safety_tags,
            "call_diagnosis": call_diagnosis,
        },
    });

    if st.phase_name() == "turn" {
        let draws = st.wall_remaining() / 4;
        let offense: HashMap<u32, Value> = solo_sim(&seat_view, draws, 140, seed)
            .into_iter()
            .map(|r| {
                (
                    idx(r.tile),
                    json!({
                        "win_rate": r.win_rate,
                        "mean_faan": r.mean_faan,
                        "mean_draws": r.mean_draws,
                    }),
                )
            })
            .collect();
        let rows: Vec<Value> = discards(&hv, &seat_view.rules)
            .into_iter()
            .map(|r| {
                let t = idx(r.tile);
                json!({
                    "tile": t,
                    "shanten": r.shanten,
                    "ukeire": r.ukeire,
                    "faan_shanten": r.faan_shanten,
                    "faan_ukeire": r.faan_ukeire,
                    "target": r.target.as_ref().map(target_json),
                    "solo": offense.get(&t).cloned().unwrap_or(Value::Null),
                })
            })
            .collect();
        out.as_object_mut()
            .unwrap()
            .insert("discards".to_string(), json!(rows));
    }

    out
}

/// Stateless Hong Kong 13-Tile live analyzer (for LiveCalculator & Online post-hand Crucial Turn).
pub fn analyze_live_hk(
    hand: &[u32],
    seen: &[u32],
    min_faan: u8,
    seat_wind: usize,
    prevailing_wind: usize,
    flowers: u8,
) -> Result<Value, String> {
    let n = hand.len();
    let is_discard_turn = matches!(n, 5 | 8 | 11 | 14);
    let is_wait_check = matches!(n, 4 | 7 | 10 | 13);
    if !is_discard_turn && !is_wait_check {
        return Err(format!(
            "香港13張手牌張數需要係 14/11/8/5 隻（出牌計算）或 13/10/7/4 隻（睇叫糊），目前有 {n} 隻"
        ));
    }

    let mut hand_counts = TileCounts::new();
    for &t in hand {
        if t >= 34 {
            return Err(format!("手牌唔可以包含花牌或無效牌 ({t})"));
        }
        hand_counts.add(Tile::from_index(t as u8));
    }

    let mut taken = hand_counts;
    let mut seen_counts = [0u8; 34];
    for &t in seen {
        if t < 34 {
            taken.add(Tile::from_index(t as u8));
            seen_counts[t as usize] = seen_counts[t as usize].saturating_add(1);
        }
    }
    for t in Tile::all_kinds() {
        if taken[t] > 4 {
            return Err(format!(
                "{} 總數超過 4 隻（手牌加枱面已出）",
                tile_chinese(t.index() as usize)
            ));
        }
    }

    let mut unseen = TileCounts::new();
    for t in Tile::all_kinds() {
        let left = 4u8.saturating_sub(taken[t]);
        for _ in 0..left {
            unseen.add(t);
        }
    }

    let mut rules = RuleSet::default();
    rules.min_faan = min_faan.min(10);
    rules.prevailing_wind = prevailing_wind.min(3);

    let seat = seat_wind.min(3);
    let bonus_mask: u8 = if flowers >= 8 {
        0xFF
    } else {
        (1u8 << flowers).wrapping_sub(1)
    };
    let melds_count = if is_discard_turn {
        (13 - (n - 1)) / 3
    } else {
        (13 - n) / 3
    };
    let dummy_melds: Vec<Meld> = (0..melds_count)
        .map(|k| Meld {
            kind: MeldKind::Chow,
            tile: Tile::from_index((k as u8) * 9),
            concealed: false,
            claimed_from: Some(((seat + 3) % 4) as u8),
        })
        .collect();

    let hv = HandView {
        concealed: &hand_counts,
        melds: &dummy_melds,
        seat,
        bonus: bonus_mask,
        unseen: &unseen,
    };

    let cur_shanten = shanten(&hand_counts, melds_count);
    let cur_fs = faan_shanten(&hv, &rules);

    if is_discard_turn {
        let win_tile = hand.last().map(|&x| Tile::from_index(x as u8));
        let ctx_self = WinContext {
            seat,
            win_tile,
            self_drawn: true,
            bonus: bonus_mask,
            ..WinContext::default()
        };
        let ctx_claim = WinContext {
            seat,
            win_tile,
            self_drawn: false,
            bonus: bonus_mask,
            ..WinContext::default()
        };
        let sc_self = score_win(&hand_counts, &dummy_melds, &ctx_self, &rules);
        let sc_claim = score_win(&hand_counts, &dummy_melds, &ctx_claim, &rules);
        if let (Some(s_self), Some(s_claim)) = (sc_self, sc_claim) {
            let fmt_score = |sc: &Score| {
                let pats: Vec<Value> = sc
                    .patterns
                    .iter()
                    .map(|&(p, f)| json!({ "name": p.chinese(), "faan": f }))
                    .collect();
                json!({
                    "faan": sc.faan,
                    "total": sc.total,
                    "qualifying": sc.qualifying,
                    "limit": sc.limit,
                    "meets_min": sc.meets_minimum(&rules),
                    "patterns": pats,
                })
            };
            return Ok(json!({
                "mode": "win",
                "shanten": -1,
                "faan_shanten": -1,
                "target": Value::Null,
                "seen_count": seen.len(),
                "best": Value::Null,
                "discards": [],
                "win": {
                    "unit": "番",
                    "min_faan": rules.min_faan,
                    "self_drawn": fmt_score(&s_self),
                    "discard_win": fmt_score(&s_claim),
                },
            }));
        }
    }

    if is_wait_check {
        let mut useful = Vec::new();
        let mut total_left = 0u32;
        for t in Tile::all_kinds() {
            let left = unseen[t] as u32;
            if left == 0 {
                continue;
            }
            let mut c = hand_counts;
            c.add(t);
            if shanten(&c, melds_count) < cur_shanten {
                useful.push(json!({
                    "tile": t.index() as u32,
                    "label": tile_chinese(t.index() as usize),
                    "left": left,
                }));
                total_left += left;
            }
        }
        return Ok(json!({
            "mode": "wait",
            "shanten": cur_shanten,
            "faan_shanten": cur_fs.shanten,
            "target": cur_fs.target.as_ref().map(target_json),
            "useful": useful,
            "total_left": total_left,
            "seen_count": seen.len(),
            "best": Value::Null,
            "discards": [],
        }));
    }

    // Discard turn: compute faan-aware ranking + off-suit HalfFlush preference + safety tie-break!
    let mut rows = discards(&hv, &rules);
    let main_half_flush_suit: Option<u8> = cur_fs.target.as_ref().and_then(|t| match t.plan {
        SuitPlan::HalfFlush(s) if rules.min_faan >= 3 => Some(match s.to_char() {
            'm' => 0,
            'p' => 1,
            _ => 2,
        }),
        _ => None,
    });

    rows.sort_by(|a, b| {
        a.faan_shanten
            .cmp(&b.faan_shanten)
            .then_with(|| {
                // When chasing 3-faan HalfFlush, prefer clearing off-suit tiles before honours if faan_ukeire is close
                if let Some(ms) = main_half_flush_suit {
                    let ai = a.tile.index();
                    let bi = b.tile.index();
                    let a_off = ai < 27 && (ai / 9) != ms;
                    let b_off = bi < 27 && (bi / 9) != ms;
                    if a_off != b_off && a.faan_ukeire.abs_diff(b.faan_ukeire) <= 2 {
                        return b_off.cmp(&a_off);
                    }
                }
                b.faan_ukeire.cmp(&a.faan_ukeire)
            })
            .then(a.shanten.cmp(&b.shanten))
            .then(b.ukeire.cmp(&a.ukeire))
            .then_with(|| {
                // Tie-break by table safety (already-seen tiles safer than raw middle tiles)
                seen_counts[b.tile.index() as usize].cmp(&seen_counts[a.tile.index() as usize])
            })
            .then(a.tile.index().cmp(&b.tile.index()))
    });

    let mut discard_items = Vec::new();
    for r in &rows {
        let mut after = hand_counts;
        after.remove(r.tile);
        let mut useful = Vec::new();
        for t in Tile::all_kinds() {
            let left = unseen[t] as u32;
            if left == 0 {
                continue;
            }
            let mut c = after;
            c.add(t);
            if shanten(&c, melds_count) < r.shanten {
                useful.push(json!({
                    "tile": t.index() as u32,
                    "label": tile_chinese(t.index() as usize),
                    "left": left,
                }));
            }
        }
        let ti = r.tile.index() as usize;
        let ev_est = (6.0 - r.faan_shanten.min(6) as f64) * 5.0
            + (r.faan_ukeire as f64) * 0.45
            + (r.ukeire as f64) * 0.12
            + (seen_counts[ti] as f64) * 0.35;
        discard_items.push(json!({
            "tile": r.tile.index() as u32,
            "label": tile_chinese(ti),
            "shanten": r.shanten,
            "ukeire": r.ukeire,
            "faan_shanten": r.faan_shanten,
            "faan_ukeire": r.faan_ukeire,
            "ev": (ev_est * 10.0).round() / 10.0,
            "target": r.target.as_ref().map(target_json),
            "useful": useful,
        }));
    }

    let best = discard_items.first().cloned().unwrap_or(Value::Null);
    Ok(json!({
        "mode": "discard",
        "shanten": cur_shanten,
        "faan_shanten": cur_fs.shanten,
        "target": cur_fs.target.as_ref().map(target_json),
        "seen_count": seen.len(),
        "best": best,
        "discards": discard_items,
    }))
}
