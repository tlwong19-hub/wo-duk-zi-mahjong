//! Speed-optimal solver for Paomazai (跑馬仔／碰槓牌):
//! - 13-tile hand (14 to win = 4 melds + 1 pair), 0-faan minimum, NO chows, NO flowers.
//! - Key mathematical insight: because chows are forbidden while pungs can be claimed from
//!   all 3 opponents, completing a pair -> pung happens ~3x faster than self-drawing a chow.
//! - Discard ranking:
//!   1. Minimize shanten (steps to tenpai/win).
//!   2. Maximize Paomazai weighted effective tiles:
//!      - At shanten == 0 (tenpai): every winning tile can be won by ron from all 3 opponents
//!        or self-draw, so maximize raw unseen winning copies.
//!      - At shanten > 0: unseen tiles that complete a pair -> pung (count == 2 in hand)
//!        get 3x weight; other shanten-reducing draws get 1x weight.
//!   3. Tie-breaker / floating-tile keep-value (so we ALWAYS cut dead lone honours before
//!      fresh lone honours before lone terminals before middle suited tiles!):
//!      Lower keep-value = discard FIRST:
//!      - Dead lone honour (already discarded on table, unseen <= 2): 0
//!      - Fresh lone honour (unseen == 3): 10
//!      - Lone terminal (1/9): 30 + unseen * 2
//!      - Lone 2/8: 50 + unseen * 2
//!      - Lone middle (3..7): 70 + unseen * 2
//!      - Connected suited tile (neighbor +/-1 or +/-2 present): +35 / +18
//!      - Live pair (2 copies in hand, unseen >= 1): +90 + unseen * 15

use mahjong_analysis::shanten;
use mahjong_games::Game;
use mahjong_hk::{Action, State};
use mahjong_tiles::{Tile, TileCounts};
use serde_json::{json, Value};

use crate::{action_chinese, tile_chinese};

/// Compute the "keep value" of a tile `t` in `hand` (before removing `t`).
/// LOWER keep value means "discard this tile FIRST".
fn tile_keep_value(hand: &TileCounts, unseen: &TileCounts, t: Tile) -> i32 {
    let idx = t.index() as usize;
    let copies_in_hand = hand[t];
    let left = unseen[t] as i32; // unseen copies outside our hand and table discards

    // Pair or triplet in hand: very valuable in Paomazai because any opponent can feed a pung!
    if copies_in_hand >= 3 {
        return 220;
    }
    if copies_in_hand == 2 {
        // Live pair (left >= 1 means it can still be punged from 3 opponents!)
        return if left >= 1 { 120 + left * 20 } else { 85 };
    }

    // Lone tile (copies_in_hand == 1)
    if idx >= 27 {
        // Lone honour: cannot form chows.
        // If someone already discarded >= 1 copy on the table (left <= 2), discard FIRST!
        if left == 0 {
            return 0; // completely dead lone honour
        }
        if left <= 2 {
            return left * 2; // 2..4: already seen on table -> discard right away
        }
        return 12; // fresh lone honour (3 unseen copies) -> still discard before suited tiles
    }

    // Lone suited tile (0..26)
    let suit_base = (idx / 9) * 9;
    let rank = idx % 9; // 0..8
    let mut score = match rank {
        0 | 8 => 30, // 1 or 9
        1 | 7 => 50, // 2 or 8
        _ => 70,     // 3..7 middle tiles (best self-draw chow connectivity)
    };
    score += left * 2;

    // Connectivity to neighboring tiles in the same suit (protects 23, 34, 35, 3456 shapes)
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
                // At shanten == 0 (tenpai), every wait wins on ron from all 3 opponents equally.
                // At shanten > 0, completing a pair -> pung (after[x] == 2) can be claimed from
                // all 3 opponents (~3x faster than self-drawing a chow).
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
        let rank = idx % 9; // 0..8 representing 1..9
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
        _ => 1 + kongs, // "per_kong": 1 base horse on self-draw + 1 per kong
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

pub fn horse_summary_json(seat: usize, kongs: usize, horse_mode: &str, unseen: &TileCounts) -> Value {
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

/// Evaluate all legal actions for a Paomazai practice game state (instant speed-optimal + Horse EV).
pub fn evaluate_state(st: &State, seat: usize, horse_mode: &str) -> (Action, Vec<Value>, Vec<Value>) {
    use mahjong_hk::MeldKind;
    let legal = st.legal_actions_vec();
    let hand = st.hand(seat);
    let melds = st.melds(seat).len();
    let my_kongs = st.melds(seat).iter().filter(|m| m.kind == MeldKind::Kong).count();
    let unseen = st.unseen(seat);

    let p_horse = horse_hit_prob(seat, &unseen);
    let k_horses = horse_count_for(horse_mode, my_kongs);
    let exp_self_draw = 120.0 * (1.0 + (k_horses as f64) * p_horse);
    let extra_kong_horse_ev = if horse_mode == "per_kong" {
        120.0 * p_horse * 0.25
    } else {
        0.0
    };

    // Always take an immediate win!
    if legal.contains(&Action::SelfDrawnWin) {
        let code = Action::SelfDrawnWin.code();
        return (Action::SelfDrawnWin, vec![make_move(code, exp_self_draw, 1.0, 0.0, true)], Vec::new());
    }
    if legal.contains(&Action::Win) {
        let code = Action::Win.code();
        return (Action::Win, vec![make_move(code, 40.0, 1.0, 0.0, true)], Vec::new());
    }

    if st.phase_name() == "claim" {
        let cur_sh = shanten(hand, melds);
        let claim_tile = st.claim_tile().map(|(t, _)| t);
        let mut scored: Vec<(Action, f64)> = Vec::new();
        for &a in &legal {
            match a {
                Action::Pass => scored.push((a, 0.0)),
                Action::ClaimKong => {
                    if let Some(ct) = claim_tile {
                        let mut c = *hand;
                        for _ in 0..3 {
                            c.remove(ct);
                        }
                        let new_sh = shanten(&c, melds + 1);
                        // 明槓 pays instant $60 + free draw + extra horse EV in per_kong mode!
                        let ev = if new_sh <= cur_sh { 60.0 + extra_kong_horse_ev } else { -8.0 };
                        scored.push((a, ev));
                    } else {
                        scored.push((a, 60.0 + extra_kong_horse_ev));
                    }
                }
                Action::Pung => {
                    if let Some(ct) = claim_tile {
                        let mut c = *hand;
                        for _ in 0..2 {
                            c.remove(ct);
                        }
                        let new_sh = shanten(&c, melds + 1);
                        let ev = if new_sh < cur_sh { 24.0 } else { -10.0 };
                        scored.push((a, ev));
                    } else {
                        scored.push((a, -4.0));
                    }
                }
                _ => scored.push((a, -12.0)),
            }
        }
        scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        let best = scored.first().map(|x| x.0).unwrap_or(Action::Pass);
        let moves = scored
            .into_iter()
            .map(|(a, ev)| {
                make_move(
                    a.code(),
                    ev,
                    (0.28 + ev * 0.004).clamp(0.05, 0.90),
                    0.12,
                    a == best,
                )
            })
            .collect();
        return (best, moves, Vec::new());
    }

    // Turn phase: check ConcealedKong ($120 + horse EV!) and AddedKong ($60 + horse EV!) first!
    let rows = rank_discards(hand, melds, &unseen);
    let best_discard_sh = rows.first().map(|r| r.shanten).unwrap_or(8);

    let mut kong_candidates: Vec<(Action, f64)> = Vec::new();
    for &a in &legal {
        match a {
            Action::ConcealedKong(t) => {
                let mut c = *hand;
                for _ in 0..4 {
                    c.remove(t);
                }
                let new_sh = shanten(&c, melds + 1);
                if new_sh <= best_discard_sh || best_discard_sh > 0 {
                    kong_candidates.push((a, 120.0 + extra_kong_horse_ev));
                }
            }
            Action::AddedKong(t) => {
                let mut c = *hand;
                c.remove(t);
                let new_sh = shanten(&c, melds);
                if new_sh <= best_discard_sh {
                    kong_candidates.push((a, 60.0 + extra_kong_horse_ev));
                }
            }
            _ => {}
        }
    }
    kong_candidates.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let best_action = if let Some(&(ka, _)) = kong_candidates.first() {
        ka
    } else {
        rows.first()
            .map(|r| Action::Discard(r.tile))
            .filter(|a| legal.contains(a))
            .unwrap_or(legal[0])
    };

    let river = st.river_entries();
    let mut moves: Vec<Value> = Vec::new();
    for &(ka, ev) in &kong_candidates {
        moves.push(make_move(ka.code(), ev, 0.45, 0.05, ka == best_action));
    }
    // Average win payout in $ (100% self-draw if self_draw_only, else 40% self-draw + 60% ron at $40)
    let self_draw_only = st.rules().self_draw_only;
    let avg_win_dollars = if self_draw_only {
        exp_self_draw
    } else {
        0.40 * exp_self_draw + 0.60 * 40.0
    };
    for r in rows.iter().take(6) {
        let code = Action::Discard(r.tile).code();
        let river_seen = river.iter().filter(|e| e.tile == r.tile).count() as f64;
        let win_rate = ((4.0 - r.shanten as f64) * 0.11 + (r.weighted_ukeire as f64) * 0.004).clamp(0.05, 0.78);
        let deal_in = if self_draw_only {
            0.0
        } else {
            (0.14 - river_seen * 0.03).clamp(0.03, 0.20)
        };
        // True dollar EV including prize horses (minus opponent self-draw / deal-in loss)
        let ev_dollars = win_rate * avg_win_dollars
            - deal_in * 40.0
            - (1.0 - win_rate - deal_in).max(0.0) * (0.25 * (exp_self_draw / 3.0));
        moves.push(make_move(code, ev_dollars, win_rate, deal_in, code == best_action.code()));
    }
    moves.truncate(6);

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

    (best_action, moves, discards_json)
}

/// Compute instant Kong cash deltas in HK $5/$10 Paomazai from game events:
/// - 明槓 (Claim Kong): discarder pays $15 to claimer
/// - 加槓 (Added Kong, unless robbed): each of 3 opponents pays $5 ($15 total)
/// - 暗槓 (Concealed Kong): each of 3 opponents pays $10 ($30 total)
pub fn kong_cash_deltas(st: &State) -> [i32; 4] {
    use mahjong_hk::{Event, MeldKind};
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

/// Build the HK $20/$40 Paomazai HandResult JSON (win + Prize Horses + instant kong cash):
/// - 出銃 (Discard win): discarder pays $40
/// - 自摸 (Self-drawn win): each of 3 opponents pays $40 * (1 + horse_hits)
/// - 搶槓 (Robbed kong): kong maker pays $120 (no horses)
/// - Plus kong_cash_deltas ($60 明槓 / $60 加槓 / $120 暗槓), settled even on draw!
pub fn paomazai_result_json(st: &State, horse_mode: &str) -> Value {
    use mahjong_hk::MeldKind;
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
                        // Missing wall tile counts as an automatic hit per HK Paomazai rule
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

/// Live calculator analysis for Paomazai (13-tile no-chow speed race + exact Horse EV).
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
    for &t in seen {
        if t < 34 {
            taken.add(Tile::from_index(t as u8));
        }
    }
    for t in Tile::all_kinds() {
        if taken[t] > 4 {
            return Err(format!("{} 總數超過 4 隻（手牌加枱面已出）", tile_chinese(t.index() as usize)));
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
    let exp_self_draw = horse_info["expected_self_draw"].as_f64().unwrap_or(30.0);
    let avg_win_dollars = 0.40 * exp_self_draw + 0.60 * 10.0;

    if is_discard_turn && cur_sh == -1 {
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
                    "faan": 30,
                    "total": 30,
                    "qualifying": 30,
                    "limit": false,
                    "meets_min": true,
                    "patterns": [
                        { "name": "跑馬仔自摸（每家 $10 × 3，未計獎馬）", "faan": 30 }
                    ]
                },
                "discard_win": {
                    "faan": 10,
                    "total": 10,
                    "qualifying": 10,
                    "limit": false,
                    "meets_min": true,
                    "patterns": [
                        { "name": "跑馬仔食出銃（0 番即食）", "faan": 10 }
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
            let win_rate = ((4.0 - r.shanten as f64) * 0.11 + (r.weighted_ukeire as f64) * 0.004).clamp(0.05, 0.78);
            let ev_dollars = win_rate * avg_win_dollars - (1.0 - win_rate) * 0.25 * (exp_self_draw / 3.0);
            json!({
                "tile": r.tile.index() as u32,
                "label": tile_chinese(r.tile.index() as usize),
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
    use rand::SeedableRng;
    use rand_chacha::ChaCha8Rng;

    #[test]
    fn self_draw_only_blocks_discard_win_actions() {
        let mut rules = RuleSet::default();
        rules.flowers = false;
        rules.min_faan = 0;
        rules.allow_chow = false;
        rules.self_draw_only = true;
        let mut rng = ChaCha8Rng::seed_from_u64(42);
        // Simulate 15 full games and verify Action::Win (discard/rob win) is NEVER offered or won.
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
}
