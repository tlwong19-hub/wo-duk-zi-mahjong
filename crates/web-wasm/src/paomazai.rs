//! Master Solver & Monte Carlo Engine for Paomazai (跑馬仔／碰槓牌):
//! - 13-tile hand (14 to win = 4 melds + 1 pair), 0-faan minimum, NO chows, NO flowers.
//! - Authentic HK $20/$40 stakes:
//!   - 出銃: -$40 (disabled when `self_draw_only == true`)
//!   - 自摸: $40 * (1 + horse_hits) from each of 3 opponents = $120 * (1 + horse_hits)
//!   - 明槓: discarder immediately pays $60 (`-$60` package penalty!)
//!   - 加槓: each opponent pays $20 (+$60), unless robbed (`搶槓`), where kong-maker pays -$120!
//!   - 暗槓: each opponent pays $40 (+$120), settled even on exhaustive draw!
//! - Combines Common-Random-Numbers (CRN) PIMC rollouts (`mahjong_search::sample_world`) with
//!   speed-optimal pair-pung weighting (3x opponent pung acceleration), Kong-feed risk (`放明槓`),
//!   Rob-Kong risk (`被搶槓`), and exact seat-specific Prize Horse (`買馬`) EV.

use mahjong_analysis::shanten;
use mahjong_games::Game;
use mahjong_hk::{Action, Event, MeldKind, State};
use mahjong_search::{sample_world, Danger};
use mahjong_tiles::{Tile, TileCounts};
use rand::SeedableRng;
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};
use web_time::Instant;

use crate::{action_chinese, tile_chinese};

/// Compute the "keep value" of a tile `t` in `hand` (before removing `t`).
/// LOWER keep value means "discard this tile FIRST".
fn tile_keep_value(hand: &TileCounts, unseen: &TileCounts, t: Tile) -> i32 {
    let idx = t.index() as usize;
    let copies_in_hand = hand[t];
    let left = unseen[t] as i32;

    if copies_in_hand >= 3 {
        return 220;
    }
    if copies_in_hand == 2 {
        return if left >= 1 { 120 + left * 20 } else { 85 };
    }

    if idx >= 27 {
        if left == 0 {
            return 0; // completely dead lone honour
        }
        if left <= 2 {
            return left * 2; // already seen on table -> safe & useless, cut first
        }
        return 12; // fresh lone honour (3 unseen copies: useless for chows & risks feeding pung/kong)
    }

    let suit_base = (idx / 9) * 9;
    let rank = idx % 9;
    let mut score = match rank {
        0 | 8 => 30,
        1 | 7 => 50,
        _ => 70,
    };
    score += left * 2;

    if rank >= 1 && hand.0[suit_base + rank - 1] > 0 {
        score += 38;
    }
    if rank <= 7 && hand.0[suit_base + rank + 1] > 0 {
        score += 38;
    }
    if rank >= 2 && hand.0[suit_base + rank - 2] > 0 {
        score += 18;
    }
    if rank <= 6 && hand.0[suit_base + rank + 2] > 0 {
        score += 18;
    }
    score
}

pub struct PaomazaiRow {
    pub tile: Tile,
    pub shanten: i8,
    pub ukeire: u32,
    pub weighted_ukeire: u32,
    pub keep_value: i32,
    pub useful: Vec<(Tile, u32)>,
}

/// Rank every distinct discard in `hand` under Paomazai speed-optimal math.
pub fn rank_discards(hand: &TileCounts, melds: usize, unseen: &TileCounts) -> Vec<PaomazaiRow> {
    let mut rows = Vec::new();
    for t in Tile::all_kinds().filter(|&x| hand[x] > 0) {
        let mut after = *hand;
        after.remove(t);
        let sh = shanten(&after, melds);
        let mut ukeire = 0u32;
        let mut weighted = 0u32;
        let mut useful = Vec::new();

        for x in Tile::all_kinds() {
            let left = unseen[x] as u32;
            if left == 0 {
                continue;
            }
            let mut c = after;
            c.add(x);
            if shanten(&c, melds) < sh {
                ukeire += left;
                let mult = if sh > 0 && after[x] == 2 { 3 } else { 1 };
                weighted += left * mult;
                useful.push((x, left));
            }
        }

        let keep_value = tile_keep_value(hand, unseen, t);
        rows.push(PaomazaiRow {
            tile: t,
            shanten: sh,
            ukeire,
            weighted_ukeire: weighted,
            keep_value,
            useful,
        });
    }

    rows.sort_by(|a, b| {
        a.shanten
            .cmp(&b.shanten)
            .then(b.weighted_ukeire.cmp(&a.weighted_ukeire))
            .then(b.ukeire.cmp(&a.ukeire))
            .then(a.keep_value.cmp(&b.keep_value))
            .then(a.tile.index().cmp(&b.tile.index()))
    });
    rows
}

/// Standard HK Paomazai horse tiles per seat (10 tile kinds each = 40/136 ≈ 29.4% base):
/// - Seat 0 (東): 1, 5, 9 of all suits + 東 (27)
/// - Seat 1 (南): 2, 6 of all suits + 南 (28), 白 (31), 發 (32), 中 (33)
/// - Seat 2 (西): 3, 7 of all suits + 西 (29), 白 (31), 發 (32), 中 (33)
/// - Seat 3 (北): 4, 8 of all suits + 北 (30), 白 (31), 發 (32), 中 (33)
pub fn is_horse_hit(seat: usize, tile: Tile) -> bool {
    let idx = tile.index() as usize;
    let s = seat % 4;
    if idx < 27 {
        let rank = idx % 9;
        match s {
            0 => rank == 0 || rank == 4 || rank == 8,
            1 => rank == 1 || rank == 5,
            2 => rank == 2 || rank == 6,
            _ => rank == 3 || rank == 7,
        }
    } else {
        match s {
            0 => idx == 27,
            1 => idx == 28 || (31..=33).contains(&idx),
            2 => idx == 29 || (31..=33).contains(&idx),
            _ => idx == 30 || (31..=33).contains(&idx),
        }
    }
}

pub fn horse_count_for(horse_mode: &str, kongs: usize) -> usize {
    match horse_mode {
        "none" => 0,
        "fixed_2" => 2,
        "fixed_4" => 4,
        _ => 1 + kongs,
    }
}

/// Exact conditional probability that a random remaining unseen tile hits `seat`'s horse.
pub fn horse_hit_prob(seat: usize, unseen: &TileCounts) -> f64 {
    let mut total = 0u32;
    let mut hits = 0u32;
    for t in Tile::all_kinds() {
        let left = unseen[t] as u32;
        total += left;
        if is_horse_hit(seat, t) {
            hits += left;
        }
    }
    if total == 0 {
        return 0.0;
    }
    (hits as f64) / (total as f64)
}

pub fn horse_summary_json(
    seat: usize,
    kongs: usize,
    horse_mode: &str,
    unseen: &TileCounts,
) -> Value {
    let count = horse_count_for(horse_mode, kongs);
    let hit_prob = horse_hit_prob(seat, unseen);
    let expected_hits = (count as f64) * hit_prob;
    let expected_self_draw = 120.0 * (1.0 + expected_hits);
    let horse_bonus_ev = 120.0 * expected_hits;
    json!({
        "mode": horse_mode,
        "seat": seat,
        "count": count,
        "hit_prob": hit_prob,
        "expected_hits": expected_hits,
        "expected_self_draw": expected_self_draw,
        "horse_bonus_ev": horse_bonus_ev,
    })
}

/// Ultra-fast Paomazai rollout policy for Monte Carlo playouts & bot turns.
fn fast_rollout_action(st: &State, seat: usize, horse_mode: &str) -> Action {
    let legal = st.legal_actions_vec();
    if legal.len() == 1 {
        return legal[0];
    }
    if legal.contains(&Action::SelfDrawnWin) {
        return Action::SelfDrawnWin;
    }
    if legal.contains(&Action::Win) {
        return Action::Win;
    }

    let hand = st.hand(seat);
    let melds = st.melds(seat).len();

    if st.phase_name() == "claim" {
        if let Some((ct, _)) = st.claim_tile() {
            if legal.contains(&Action::ClaimKong) {
                let mut c = *hand;
                for _ in 0..3 {
                    c.remove(ct);
                }
                if shanten(&c, melds + 1) <= shanten(hand, melds) {
                    return Action::ClaimKong;
                }
            }
            if legal.contains(&Action::Pung) {
                let cur_sh = shanten(hand, melds);
                let mut c = *hand;
                c.remove(ct);
                c.remove(ct);
                if shanten(&c, melds + 1) < cur_sh {
                    return Action::Pung;
                }
            }
        }
        return Action::Pass;
    }

    // Turn phase: check ConcealedKong / AddedKong first
    let unseen = st.unseen(seat);
    let cur_sh_14 = shanten(hand, melds);
    for &a in &legal {
        match a {
            Action::ConcealedKong(t) => {
                let mut c = *hand;
                for _ in 0..4 {
                    c.remove(t);
                }
                if shanten(&c, melds + 1) <= cur_sh_14 + 1 {
                    return a;
                }
            }
            Action::AddedKong(t) => {
                // Avoid AddedKong late in the wall if self_draw_only is false and tile is raw middle
                let ti = t.index() as usize;
                let risky_rob = !st.rules().self_draw_only
                    && st.wall_remaining() <= 24
                    && ti < 27
                    && (ti % 9) >= 2
                    && (ti % 9) <= 6;
                if !risky_rob {
                    let mut c = *hand;
                    c.remove(t);
                    if shanten(&c, melds) <= cur_sh_14 + 1 || horse_mode == "per_kong" {
                        return a;
                    }
                }
            }
            _ => {}
        }
    }

    // Ultra-fast O(14) discard selection for inner rollout playouts (no nested 34-tile ukeire loop!)
    let self_draw_only = st.rules().self_draw_only;
    let late_defend = !self_draw_only && st.wall_remaining() <= 18 && cur_sh_14 >= 2;
    let mut best_tile: Option<Tile> = None;
    let mut best_key = (i8::MAX, i32::MAX);

    for t in Tile::all_kinds().filter(|&x| hand[x] > 0) {
        let mut after = *hand;
        after.remove(t);
        let sh = shanten(&after, melds);
        let mut kv = tile_keep_value(hand, &unseen, t);
        if late_defend {
            kv -= (4 - unseen[t] as i32) * 55;
        }
        let key = (sh, kv);
        if best_tile.is_none() || key < best_key {
            best_key = key;
            best_tile = Some(t);
        }
    }

    best_tile
        .map(Action::Discard)
        .filter(|a| legal.contains(a))
        .unwrap_or(legal[0])
}

/// Evaluate exact terminal Paomazai outcome for `seat`: `(net_dollars, won, dealt_in_or_robbed)`.
fn terminal_paomazai_outcome(st: &State, seat: usize, horse_mode: &str) -> (f64, bool, bool) {
    let kong_deltas = kong_cash_deltas(st);
    let mut deltas = kong_deltas;
    let mut won = false;
    let mut dealt_in = false;

    if let Some(r) = st.result() {
        for w in &r.wins {
            if w.seat == seat {
                won = true;
            }
            if !w.self_drawn && w.from == Some(seat) {
                dealt_in = true;
            }
            if w.self_drawn {
                let winner_kongs = st
                    .melds(w.seat)
                    .iter()
                    .filter(|m| m.kind == MeldKind::Kong)
                    .count();
                let k = horse_count_for(horse_mode, winner_kongs);
                let wall = st.wall();
                let mut hits = 0i32;
                for i in 0..k {
                    if let Some(&t) = wall.get(i) {
                        if is_horse_hit(w.seat, t) {
                            hits += 1;
                        }
                    } else {
                        hits += 1;
                    }
                }
                let per_payer = 40 * (1 + hits);
                for p in 0..4 {
                    if p != w.seat {
                        deltas[p] -= per_payer;
                        deltas[w.seat] += per_payer;
                    }
                }
            } else if w.robbed {
                if let Some(f) = w.from {
                    deltas[f] -= 120;
                    deltas[w.seat] += 120;
                }
            } else if let Some(f) = w.from {
                deltas[f] -= 40;
                deltas[w.seat] += 40;
            }
        }
    }

    (deltas[seat] as f64, won, dealt_in)
}

/// Estimate per-tile 明槓 feed probability (`放明槓包賠 $60`) from unseen counts & opponent activity.
pub fn estimate_kong_feed_risk(st: &State, seat: usize) -> [f64; 34] {
    let unseen = st.unseen(seat);
    let entries = st.river_entries();
    let mut river_seen = [0u8; 34];
    let mut opp_discarded = [[false; 34]; 4];
    for e in entries {
        let ti = e.tile.index() as usize;
        if ti < 34 {
            river_seen[ti] = river_seen[ti].saturating_add(1);
            opp_discarded[e.seat][ti] = true;
        }
    }

    let total_unseen = (unseen.total() as f64).max(1.0);
    let mut risk = [0.0_f64; 34];
    for ti in 0..34usize {
        let t = Tile::from_index(ti as u8);
        // An opponent can ONLY ClaimKong (`明槓`) if all 3 remaining copies are unseen!
        if unseen[t] < 3 || river_seen[ti] > 0 {
            risk[ti] = 0.0;
            continue;
        }
        // Combinatorial probability that one of the 3 opponents holds all 3 copies of `t`
        let mut p_sum = 0.0;
        for opp in 0..4 {
            if opp == seat || opp_discarded[opp][ti] {
                continue;
            }
            let c = st.concealed_count(opp) as f64;
            if c >= 3.0 && total_unseen >= 3.0 {
                let p_trip = (c * (c - 1.0) * (c - 2.0))
                    / (total_unseen * (total_unseen - 1.0) * (total_unseen - 2.0));
                // Honours & terminals are kept as triplets much more often than random in Paomazai
                let keep_bias = if ti >= 27 {
                    2.6
                } else if (ti % 9) == 0 || (ti % 9) == 8 {
                    1.8
                } else {
                    1.35
                };
                p_sum += p_trip * keep_bias;
            }
        }
        risk[ti] = p_sum.clamp(0.0, 0.35);
    }
    risk
}

/// Master Paomazai Hints Engine: runs CRN Monte Carlo playouts (`sample_world`) within `budget_ms`
/// with exact Kong cash (`-$60` 明槓 / `-$120` 搶槓 / `+$120` 暗槓), Prize Horses, and `self_draw_only` mode.
pub fn evaluate_paomazai_hints(
    st: &State,
    seat: usize,
    horse_mode: &str,
    budget_ms: u32,
    seed: u64,
) -> Value {
    let start = Instant::now();
    let legal = st.legal_actions_vec();
    let hand = st.hand(seat);
    let melds = st.melds(seat).len();
    let my_kongs = st
        .melds(seat)
        .iter()
        .filter(|m| m.kind == MeldKind::Kong)
        .count();
    let unseen = st.unseen(seat);
    let self_draw_only = st.rules().self_draw_only;
    let cur_sh = shanten(hand, melds);

    let d = Danger::estimate(st, seat);
    let kong_feed_risk = estimate_kong_feed_risk(st, seat);
    let danger_tiles: Vec<f64> = Tile::all_kinds()
        .map(|t| {
            let ti = t.index() as usize;
            let ron_danger = if self_draw_only { 0.0 } else { d.tile(t) };
            // Even in self_draw_only, feeding 明槓 costs -$60 (more than a $40 Ron!), so include Kong-feed risk!
            (ron_danger + kong_feed_risk[ti] * 1.25).min(0.99)
        })
        .collect();
    let danger_threat: Vec<f64> = (0..4)
        .map(|p| {
            if p == seat {
                0.0
            } else if self_draw_only {
                // Threat in self_draw_only reflects opponent self-draw race speed (open melds)
                ((st.melds(p).len() as f64) * 0.22).min(0.88)
            } else {
                d.threat(p)
            }
        })
        .collect();

    let rows = if st.phase_name() == "turn" {
        rank_discards(hand, melds, &unseen)
    } else {
        Vec::new()
    };

    // Build candidate action shortlist
    let mut candidates: Vec<Action> = Vec::new();
    if legal.contains(&Action::SelfDrawnWin) {
        candidates.push(Action::SelfDrawnWin);
    } else if legal.contains(&Action::Win) {
        candidates.push(Action::Win);
    } else if st.phase_name() == "turn" {
        for &a in &legal {
            if matches!(a, Action::ConcealedKong(_) | Action::AddedKong(_)) {
                candidates.push(a);
            }
        }
        for r in rows.iter().take(6) {
            let act = Action::Discard(r.tile);
            if legal.contains(&act) && !candidates.contains(&act) {
                candidates.push(act);
            }
        }
        if candidates.is_empty() && !legal.is_empty() {
            candidates.push(legal[0]);
        }
    } else {
        candidates.extend_from_slice(&legal);
    }

    let pre_kong_delta = kong_cash_deltas(st)[seat] as f64;
    let max_samples: usize = if candidates.len() <= 1 { 1 } else { 240 };
    let time_limit_ms = (budget_ms.max(80) as f64) * 0.82;
    let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x504D_5A31);

    let k_len = candidates.len();
    let mut sum = vec![0.0_f64; k_len];
    let mut sum_sq = vec![0.0_f64; k_len];
    let mut diff_sum = vec![0.0_f64; k_len];
    let mut diff_sq = vec![0.0_f64; k_len];
    let mut wins = vec![0usize; k_len];
    let mut deal_ins = vec![0usize; k_len];
    let mut kong_feeds = vec![0usize; k_len];
    let mut samples_done = 0usize;

    if k_len == 1 {
        let code = candidates[0].code();
        let p_horse = horse_hit_prob(seat, &unseen);
        let k_horses = horse_count_for(horse_mode, my_kongs);
        let val = if candidates[0] == Action::SelfDrawnWin {
            120.0 * (1.0 + (k_horses as f64) * p_horse)
        } else if candidates[0] == Action::Win {
            40.0
        } else {
            0.0
        };
        sum[0] = val;
        wins[0] = usize::from(matches!(candidates[0], Action::SelfDrawnWin | Action::Win));
        samples_done = 1;
        let _ = code;
    } else {
        for s_idx in 0..max_samples {
            if s_idx >= 8
                && (s_idx % 4 == 0)
                && start.elapsed().as_secs_f64() * 1000.0 >= time_limit_ms
            {
                break;
            }
            let world = sample_world(st, seat, &mut rng);
            let mut trial_vals = vec![0.0_f64; k_len];

            for (ci, &cand) in candidates.iter().enumerate() {
                let mut sim = world.clone();
                let pre_events_len = sim.events().len();
                sim.apply(cand);

                // Check if our immediate discard was ClaimKong'd (`放明槓 -$60`) or AddedKong was robbed (`被搶槓 -$120`)
                let mut immediate_kong_fed = false;
                if matches!(cand, Action::Discard(_)) && sim.current_player() != Some(seat) {
                    // Let any immediate claim resolve one step inside the rollout loop
                }

                let mut guard = 0usize;
                while !sim.is_terminal() && guard < 220 {
                    let p = sim.current_player().unwrap();
                    let a = fast_rollout_action(&sim, p, horse_mode);
                    sim.apply(a);
                    guard += 1;
                }

                for ev in sim.events().iter().skip(pre_events_len).take(4) {
                    if let Event::Claim { from, meld, .. } = *ev {
                        if from as usize == seat && meld.kind == MeldKind::Kong {
                            immediate_kong_fed = true;
                        }
                    }
                }

                let (final_delta, won, dealt) = terminal_paomazai_outcome(&sim, seat, horse_mode);
                // Measure incremental dollar EV from this decision onward
                let net_ev = final_delta - pre_kong_delta;
                trial_vals[ci] = net_ev;
                sum[ci] += net_ev;
                sum_sq[ci] += net_ev * net_ev;
                if won {
                    wins[ci] += 1;
                }
                if dealt {
                    deal_ins[ci] += 1;
                }
                if immediate_kong_fed {
                    kong_feeds[ci] += 1;
                }
            }

            let base_val = trial_vals[0];
            for ci in 0..k_len {
                let d_val = trial_vals[ci] - base_val;
                diff_sum[ci] += d_val;
                diff_sq[ci] += d_val * d_val;
            }
            samples_done += 1;
        }
    }

    let n_f = (samples_done.max(1)) as f64;
    // Tie-breaker bonus from exact Paomazai weighted ukeire so close MC estimates respect pure speed math
    let row_map: std::collections::HashMap<u8, &PaomazaiRow> =
        rows.iter().map(|r| (r.tile.index(), r)).collect();

    let mut moves: Vec<Value> = candidates
        .iter()
        .enumerate()
        .map(|(ci, &cand)| {
            let code = cand.code();
            let raw_mean = sum[ci] / n_f;
            let shape_nudge = if let Action::Discard(t) = cand {
                if let Some(r) = row_map.get(&t.index()) {
                    (r.weighted_ukeire as f64) * 0.04
                        - (r.shanten as f64) * 0.5
                        - (r.keep_value as f64) * 0.005
                } else {
                    0.0
                }
            } else {
                0.0
            };
            let mean = raw_mean + shape_nudge;
            let var = if samples_done > 1 {
                ((sum_sq[ci] / n_f) - raw_mean * raw_mean).max(0.0)
            } else {
                0.0
            };
            let ci95 = if samples_done > 1 {
                1.96 * (var / n_f).sqrt()
            } else {
                0.0
            };
            let d_mean = diff_sum[ci] / n_f;
            let d_var = if samples_done > 1 {
                ((diff_sq[ci] / n_f) - d_mean * d_mean).max(0.0)
            } else {
                0.0
            };
            let diff_se = if samples_done > 1 {
                (d_var / n_f).sqrt()
            } else {
                0.0
            };
            let wr = (wins[ci] as f64) / n_f;
            // Include immediate Kong-feed (-$60) weighted into deal-in hazard when self_draw_only is on
            let dr = if self_draw_only {
                ((kong_feeds[ci] as f64) / n_f).clamp(0.0, 1.0)
            } else {
                (((deal_ins[ci] + kong_feeds[ci]) as f64) / n_f).clamp(0.0, 1.0)
            };
            let draw_r = (1.0 - wr - dr).max(0.0);
            json!({
                "action": code,
                "text": cand.to_string(),
                "label": action_chinese(code),
                "n": samples_done,
                "mean": (mean * 10.0).round() / 10.0,
                "ci95": (ci95 * 10.0).round() / 10.0,
                "win_rate": wr,
                "deal_in_rate": dr,
                "draw_rate": draw_r,
                "diff": d_mean,
                "diff_se": diff_se,
                "kong_feed_rate": (kong_feeds[ci] as f64) / n_f,
                "recommended": false,
            })
        })
        .collect();

    moves.sort_by(|a, b| {
        b["mean"]
            .as_f64()
            .unwrap_or(0.0)
            .partial_cmp(&a["mean"].as_f64().unwrap_or(0.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    if let Some(first) = moves.first_mut().and_then(|v| v.as_object_mut()) {
        first.insert("recommended".to_string(), json!(true));
    }

    let discards_json: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "tile": r.tile.index() as u32,
                "shanten": r.shanten,
                "ukeire": r.ukeire,
                "faan_shanten": r.shanten,
                "faan_ukeire": r.weighted_ukeire,
                "target": Value::Null,
                "solo": Value::Null,
            })
        })
        .collect();

    let pair_count = Tile::all_kinds().filter(|&t| hand[t] >= 2).count();
    let horse_summary = horse_summary_json(seat, my_kongs, horse_mode, &unseen);
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;

    let mut out = json!({
        "solver": {
            "seat": seat,
            "samples": samples_done,
            "elapsed_ms": elapsed_ms,
            "moves": moves,
        },
        "danger": {
            "tiles": danger_tiles,
            "threat": danger_threat,
        },
        "progress": {
            "shanten": cur_sh,
            "faan_shanten": cur_sh,
            "target": Value::Null,
        },
        "coach_meta": {
            "variant": "paomazai",
            "self_draw_only": self_draw_only,
            "horse_mode": horse_mode,
            "horse_summary": horse_summary,
            "kong_feed_risk": kong_feed_risk.to_vec(),
            "pair_count": pair_count,
            "my_kongs": my_kongs,
        },
    });
    if st.phase_name() == "turn" {
        out.as_object_mut()
            .unwrap()
            .insert("discards".to_string(), json!(discards_json));
    }
    out
}

/// Fast synchronous bot evaluator for Paomazai bot turns (`step` / `step_any_bot`).
pub fn evaluate_state(
    st: &State,
    seat: usize,
    horse_mode: &str,
) -> (Action, Vec<Value>, Vec<Value>) {
    let best = fast_rollout_action(st, seat, horse_mode);
    let hand = st.hand(seat);
    let melds = st.melds(seat).len();
    let unseen = st.unseen(seat);
    let rows = rank_discards(hand, melds, &unseen);
    let moves = vec![make_move(best.code(), 20.0, 0.35, 0.08, true)];
    let discards_json: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "tile": r.tile.index() as u32,
                "shanten": r.shanten,
                "ukeire": r.ukeire,
                "faan_shanten": r.shanten,
                "faan_ukeire": r.weighted_ukeire,
                "target": Value::Null,
                "solo": Value::Null,
            })
        })
        .collect();
    (best, moves, discards_json)
}

/// Compute instant Kong cash deltas in HK $20/$40 Paomazai from game events:
/// - 明槓 (Claim Kong): discarder pays $60 to claimer
/// - 加槓 (Added Kong, unless robbed): each of 3 opponents pays $20 ($60 total)
/// - 暗槓 (Concealed Kong): each of 3 opponents pays $40 ($120 total)
pub fn kong_cash_deltas(st: &State) -> [i32; 4] {
    let mut deltas = [0i32; 4];
    let events = st.events();
    let robbed_win = st
        .result()
        .map(|r| r.wins.iter().any(|w| w.robbed))
        .unwrap_or(false);
    let last_added_idx = if robbed_win {
        events
            .iter()
            .rposition(|e| matches!(e, Event::AddedKong { .. }))
    } else {
        None
    };

    for (idx, ev) in events.iter().enumerate() {
        match *ev {
            Event::Claim { seat, from, meld } if meld.kind == MeldKind::Kong => {
                let s = seat as usize;
                let f = from as usize;
                deltas[s] += 60;
                deltas[f] -= 60;
            }
            Event::ConcealedKong { seat, .. } => {
                let s = seat as usize;
                for p in 0..4usize {
                    if p == s {
                        deltas[p] += 120;
                    } else {
                        deltas[p] -= 40;
                    }
                }
            }
            Event::AddedKong { seat, .. } => {
                if last_added_idx == Some(idx) {
                    continue;
                }
                let s = seat as usize;
                for p in 0..4usize {
                    if p == s {
                        deltas[p] += 60;
                    } else {
                        deltas[p] -= 20;
                    }
                }
            }
            _ => {}
        }
    }
    deltas
}

/// Build the HK $20/$40 Paomazai HandResult JSON (win + Prize Horses + instant kong cash).
pub fn paomazai_result_json(st: &State, horse_mode: &str) -> Value {
    let kong_deltas = kong_cash_deltas(st);
    let mut deltas = kong_deltas;
    let mut wins_json = Vec::new();
    let mut horse_result = Value::Null;

    if let Some(r) = st.result() {
        for w in &r.wins {
            let mut paid_by = [0i32; 4];
            let total: i32;
            if w.self_drawn {
                let winner_kongs = st
                    .melds(w.seat)
                    .iter()
                    .filter(|m| m.kind == MeldKind::Kong)
                    .count();
                let k = horse_count_for(horse_mode, winner_kongs);
                let wall = st.wall();
                let mut horse_tiles_json = Vec::new();
                let mut hits = 0i32;
                for i in 0..k {
                    if let Some(&t) = wall.get(i) {
                        let hit = is_horse_hit(w.seat, t);
                        if hit {
                            hits += 1;
                        }
                        horse_tiles_json.push(json!({
                            "tile": t.index() as u32,
                            "label": tile_chinese(t.index() as usize),
                            "hit": hit,
                        }));
                    } else {
                        hits += 1;
                        horse_tiles_json.push(json!({
                            "tile": Value::Null,
                            "label": "海底馬",
                            "hit": true,
                        }));
                    }
                }
                let per_payer = 40 * (1 + hits);
                total = per_payer * 3;
                for p in 0..4 {
                    if p != w.seat {
                        paid_by[p] = per_payer;
                        deltas[p] -= per_payer;
                        deltas[w.seat] += per_payer;
                    }
                }
                if k > 0 {
                    horse_result = json!({
                        "seat": w.seat,
                        "count": k,
                        "hits": hits,
                        "bonus_total": hits * 120,
                        "tiles": horse_tiles_json,
                    });
                }
            } else if w.robbed {
                total = 120;
                if let Some(f) = w.from {
                    paid_by[f] = 120;
                    deltas[f] -= 120;
                    deltas[w.seat] += 120;
                }
            } else {
                total = 40;
                if let Some(f) = w.from {
                    paid_by[f] = 40;
                    deltas[f] -= 40;
                    deltas[w.seat] += 40;
                }
            }
            wins_json.push(json!({
                "seat": w.seat,
                "score": {
                    "faan": 0,
                    "total": total,
                    "qualifying": 0,
                    "limit": false,
                    "patterns": [],
                },
                "self_drawn": w.self_drawn,
                "from": w.from,
                "win_tile": w.win_tile.map(|t| t.index() as u32),
                "paid_by": paid_by,
                "liable": Value::Null,
                "robbed": w.robbed,
            }));
        }
    }

    json!({
        "wins": wins_json,
        "deltas": deltas,
        "kong_deltas": kong_deltas,
        "horses": horse_result,
    })
}

fn make_move(action: u16, mean: f64, win_rate: f64, deal_in_rate: f64, recommended: bool) -> Value {
    json!({
        "action": action,
        "text": action_chinese(action),
        "label": action_chinese(action),
        "n": 1,
        "mean": mean,
        "ci95": 0.0,
        "win_rate": win_rate,
        "deal_in_rate": deal_in_rate,
        "draw_rate": (1.0 - win_rate - deal_in_rate).max(0.0),
        "diff": 0.0,
        "diff_se": 0.0,
        "recommended": recommended,
    })
}

/// Live calculator analysis for Paomazai (13-tile no-chow speed race + exact $20/$40 Horse EV + Kong-feed guard).
pub fn analyze_live_paomazai(
    hand: &[u32],
    seen: &[u32],
    seat_wind: usize,
    horse_mode: &str,
) -> Result<Value, String> {
    let n = hand.len();
    let is_discard_turn = matches!(n, 5 | 8 | 11 | 14);
    let is_wait_check = matches!(n, 4 | 7 | 10 | 13);
    if !is_discard_turn && !is_wait_check {
        return Err(format!(
            "跑馬仔手牌需要係 14/11/8/5 隻（出牌計算）或 13/10/7/4 隻（睇叫糊），目前有 {n} 隻"
        ));
    }

    let mut hand_counts = TileCounts::new();
    for &t in hand {
        if t >= 34 {
            return Err(format!("跑馬仔無花牌，請移除無效牌 ({t})"));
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

    let melds_count = if is_discard_turn {
        (13 - (n - 1)) / 3
    } else {
        (13 - n) / 3
    };
    let cur_sh = shanten(&hand_counts, melds_count);
    let horse_info = horse_summary_json(seat_wind, 0, horse_mode, &unseen);
    let exp_self_draw = horse_info["expected_self_draw"].as_f64().unwrap_or(120.0);
    let avg_win_dollars = 0.42 * exp_self_draw + 0.58 * 40.0;

    if is_discard_turn && cur_sh == -1 {
        let exp_sd_round = exp_self_draw.round() as i32;
        return Ok(json!({
            "mode": "win",
            "shanten": -1,
            "faan_shanten": -1,
            "target": Value::Null,
            "seen_count": seen.len(),
            "horse": horse_info,
            "best": Value::Null,
            "discards": [],
            "win": {
                "unit": "蚊",
                "min_faan": 0,
                "self_drawn": {
                    "faan": exp_sd_round,
                    "total": exp_sd_round,
                    "qualifying": exp_sd_round,
                    "limit": false,
                    "meets_min": true,
                    "patterns": [
                        { "name": "跑馬仔自摸（每家 $40 × 3＋期望獎馬）", "faan": exp_sd_round }
                    ]
                },
                "discard_win": {
                    "faan": 40,
                    "total": 40,
                    "qualifying": 40,
                    "limit": false,
                    "meets_min": true,
                    "patterns": [
                        { "name": "跑馬仔食出銃（0 番即食 $40）", "faan": 40 }
                    ]
                }
            },
        }));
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
            if shanten(&c, melds_count) < cur_sh {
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
            "shanten": cur_sh,
            "faan_shanten": cur_sh,
            "target": Value::Null,
            "useful": useful,
            "total_left": total_left,
            "seen_count": seen.len(),
            "horse": horse_info,
            "best": Value::Null,
            "discards": [],
        }));
    }

    let rows = rank_discards(&hand_counts, melds_count, &unseen);
    let discard_items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let ti = r.tile.index() as usize;
            let useful: Vec<Value> = r
                .useful
                .into_iter()
                .map(|(t, left)| {
                    json!({
                        "tile": t.index() as u32,
                        "label": tile_chinese(t.index() as usize),
                        "left": left,
                    })
                })
                .collect();
            let win_rate = ((4.0 - r.shanten as f64) * 0.115 + (r.weighted_ukeire as f64) * 0.0045)
                .clamp(0.05, 0.80);
            let kong_penalty = if unseen[r.tile] == 3 && seen_counts[ti] == 0 {
                2.4
            } else {
                0.0
            };
            let deal_risk = (0.13 - (seen_counts[ti] as f64) * 0.032).clamp(0.02, 0.18);
            let ev_dollars = win_rate * avg_win_dollars
                - deal_risk * 40.0
                - kong_penalty
                - (1.0 - win_rate - deal_risk).max(0.0) * 0.25 * (exp_self_draw / 3.0);
            json!({
                "tile": ti as u32,
                "label": tile_chinese(ti),
                "shanten": r.shanten,
                "ukeire": r.ukeire,
                "faan_shanten": r.shanten,
                "faan_ukeire": r.weighted_ukeire,
                "ev": (ev_dollars * 10.0).round() / 10.0,
                "target": Value::Null,
                "useful": useful,
            })
        })
        .collect();

    let best = discard_items.first().cloned().unwrap_or(Value::Null);
    Ok(json!({
        "mode": "discard",
        "shanten": cur_sh,
        "faan_shanten": cur_sh,
        "target": Value::Null,
        "seen_count": seen.len(),
        "horse": horse_info,
        "best": best,
        "discards": discard_items,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use mahjong_hk::RuleSet;

    #[test]
    fn self_draw_only_blocks_discard_win_actions() {
        let mut rules = RuleSet::default();
        rules.flowers = false;
        rules.min_faan = 0;
        rules.allow_chow = false;
        rules.self_draw_only = true;
        let mut rng = ChaCha8Rng::seed_from_u64(42);
        for _ in 0..15 {
            let mut st = State::new_deal(rules, &mut rng);
            while !st.is_terminal() {
                let legal = st.legal_actions_vec();
                assert!(
                    !legal.contains(&Action::Win),
                    "Action::Win must never be legal when self_draw_only is true"
                );
                let seat = st.current_player().unwrap();
                let (best, _, _) = evaluate_state(&st, seat, "per_kong");
                st.apply(best);
            }
            if let Some(res) = st.result() {
                for w in &res.wins {
                    assert!(
                        w.self_drawn,
                        "Every win in self_draw_only mode must be self_drawn"
                    );
                }
            }
        }
    }

    #[test]
    fn paomazai_pimc_hints_produce_multi_sample_ev_and_danger() {
        let mut rules = RuleSet::default();
        rules.flowers = false;
        rules.min_faan = 0;
        rules.allow_chow = false;
        let mut rng = ChaCha8Rng::seed_from_u64(7);
        let st = State::new_deal(rules, &mut rng);
        let h = evaluate_paomazai_hints(&st, 0, "per_kong", 150, 99);
        let samples = h["solver"]["samples"].as_u64().unwrap_or(0);
        assert!(
            samples >= 6,
            "expected multi-sample MC rollouts, got {samples}"
        );
        let moves = h["solver"]["moves"].as_array().unwrap();
        assert!(!moves.is_empty());
        assert!(moves[0]["recommended"].as_bool().unwrap_or(false));
    }
}
