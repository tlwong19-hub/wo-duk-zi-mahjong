//! Dedicated Japanese Riichi Mahjong (日本立直麻雀) Master Solver, Yaku/Dora Engine,
//! Furiten (振聽) Detector, and Betaori (現物・筋牌・壁牌) Defense Reader.
//!
//! Built on top of the 136-tile state (`mahjong_hk::State` with `flowers=false, min_faan=1, faan_cap=13`),
//! replacing raw HK PIMC with authentic Riichi Monte Carlo evaluation:
//! - Nonlinear Riichi point table (1000 -> 2000 -> 3900 -> 7700 -> 滿貫 8000 -> 跳滿 12000 ->
//!   倍滿 16000 -> 三倍滿 24000 -> 役滿 32000, Dealer 1.5x & Tsumo dealer/child split).
//! - Authentic Tanyao (斷么九), Menzen/Riichi, Yakuhai (役牌), Pinfu (平和), Toitoi, Flush, and Dora!
//! - Furiten (振聽) detection: blocks Ron wins when any winning wait is in the player's own river.
//! - Open-call Yaku discipline (防止副露後無役): penalizes breaking Menzen without confirmed open Yaku.
//! - Japanese defense classification: 現物 (Genbutsu), 筋牌 (Suji), 壁牌 (No-Chance / One-Chance Kabe), 字牌生熟.

use mahjong_analysis::{discards, faan_shanten, shanten, HandView};
use mahjong_games::Game;
use mahjong_hk::{score_win, Action, Meld, MeldKind, RuleSet, Score, State, WinContext};
use mahjong_search::{sample_world, Danger, SeatView};
use mahjong_tiles::{Tile, TileCounts};
use rand::SeedableRng;
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};
use std::collections::HashMap;
use web_time::Instant;

use crate::{action_chinese, idx, target_json, tile_chinese};

/// Map HK/common pattern number to Japanese Riichi Yaku name & authentic Han value.
pub fn riichi_yaku_info(pattern_num: u8, concealed: bool, orig_faan: u8) -> (&'static str, u8) {
    match pattern_num {
        1 => ("門前清自摸和", 1),
        2 => ("立直／門清", 1),
        6 => ("海底撈月／河底撈魚", 1),
        7 => ("嶺上開花", 1),
        8 => ("雙槓嶺上", 2),
        9 => ("搶槓", 1),
        10 => ("役牌（三元牌）", orig_faan),
        11 => ("役牌（自風）", 1),
        12 => ("役牌（場風）", 1),
        14 => ("平和（Pinfu）", 1),
        15 => ("對對和", 2),
        16 => ("混一色", if concealed { 3 } else { 2 }),
        17 => ("清一色", if concealed { 6 } else { 5 }),
        18 => ("混老頭", 2),
        19 => ("小三元", 2),
        20 => ("大三元（役滿）", 13),
        21 => ("小四喜（役滿）", 13),
        22 => ("大四喜（雙倍役滿）", 13),
        23 => ("字一色（役滿）", 13),
        24 => ("清老頭（役滿）", 13),
        25 => ("四暗刻（役滿）", 13),
        26 => ("九蓮寶燈（役滿）", 13),
        27 => ("四槓子（役滿）", 13),
        28 => ("國士無雙（役滿）", 13),
        29 => ("天和（役滿）", 13),
        30 => ("地和（役滿）", 13),
        33 => ("人和（役滿）", 13),
        _ => ("立直役", orig_faan.max(1)),
    }
}

/// Check if a hand is Tanyao (斷么九: all tiles are 2..8 suited tiles).
pub fn is_tanyao(hand: &TileCounts, melds: &[Meld]) -> bool {
    let is_simple = |t: Tile| {
        let i = t.index() as usize;
        i < 27 && (i % 9) >= 1 && (i % 9) <= 7
    };
    for t in Tile::all_kinds() {
        if hand[t] > 0 && !is_simple(t) {
            return false;
        }
    }
    for m in melds {
        for t in m.tiles() {
            if !is_simple(t) {
                return false;
            }
        }
    }
    true
}

/// Convert Han (1..13) to authentic Japanese Riichi Mahjong points (non-dealer base; dealer = 1.5x).
pub fn riichi_points(han: u8, is_dealer: bool) -> i32 {
    let base = match han {
        0 => 0,
        1 => 1000,
        2 => 2000,
        3 => 3900,
        4 => 7700,
        5 => 8000,        // 滿貫
        6 | 7 => 12000,   // 跳滿
        8..=10 => 16000,  // 倍滿
        11 | 12 => 24000, // 三倍滿
        _ => 32000,       // 役滿
    };
    if is_dealer {
        ((base * 3) / 2 / 100) * 100
    } else {
        base
    }
}

pub fn riichi_rank_label(han: u8) -> &'static str {
    match han {
        5 => "滿貫",
        6 | 7 => "跳滿",
        8..=10 => "倍滿",
        11 | 12 => "三倍滿",
        13..=u8::MAX => "役滿",
        _ => "",
    }
}

/// Compute Dora tile from the hand seed (deterministic per deal).
pub fn dora_tile_for_seed(seed: u64) -> Tile {
    Tile::from_index((seed % 34) as u8)
}

/// Check whether `tile` is a Yakuhai (役牌: 三元牌 白/發/中, seat wind, or prevailing wind).
pub fn is_yakuhai_tile(t: Tile, seat: usize, prevailing_wind: usize) -> bool {
    let ti = t.index() as usize;
    ti >= 31 || ti == 27 + (seat % 4) || ti == 27 + (prevailing_wind % 4)
}

/// Build bitmask (`u64` over `0..34`) of all tiles discarded by `seat` in `st`.
fn own_river_mask(st: &State, seat: usize) -> u64 {
    let mut mask = 0u64;
    for e in st.river_entries() {
        if e.seat == seat {
            let ti = e.tile.index() as u64;
            if ti < 34 {
                mask |= 1u64 << ti;
            }
        }
    }
    mask
}

/// Check if a 13-tile ready hand (`counts` + `melds`) is in Furiten (`振聽`) given `river_mask`:
/// In Riichi Mahjong, if ANY tile that completes a winning shape (even 0-yaku shape!) is in the
/// player's own river, Ron is completely forbidden on ALL waits!
pub fn check_furiten(counts: &TileCounts, melds_len: usize, river_mask: u64) -> (bool, Vec<u32>) {
    if counts.total() as usize + 3 * melds_len != 13 {
        return (false, Vec::new());
    }
    if shanten(counts, melds_len) != 0 {
        return (false, Vec::new());
    }
    let mut waits = Vec::new();
    let mut furiten = false;
    for t in Tile::all_kinds() {
        if counts[t] >= 4 {
            continue;
        }
        let mut c2 = *counts;
        c2.add(t);
        if shanten(&c2, melds_len) == -1 {
            let ti = t.index() as u32;
            waits.push(ti);
            if (river_mask & (1u64 << ti)) != 0 {
                furiten = true;
            }
        }
    }
    (furiten, waits)
}

/// Estimate whether an open hand (`concealed == false`) has a plausible Riichi Yaku route:
/// Tanyao (斷么九), Yakuhai (役牌刻/對), Honitsu/Chinitsu (混一色/清一色), or Toitoi (對對和).
fn open_hand_yaku_potential(
    hand: &TileCounts,
    melds: &[Meld],
    seat: usize,
    prevailing_wind: usize,
) -> (bool, &'static str) {
    // 1. Confirmed Yakuhai meld or pair in hand
    for m in melds {
        if matches!(m.kind, MeldKind::Pung | MeldKind::Kong)
            && is_yakuhai_tile(m.tile, seat, prevailing_wind)
        {
            return (true, "役牌確定");
        }
    }
    for hi in 27..34u8 {
        let t = Tile::from_index(hi);
        if hand[t] >= 2 && is_yakuhai_tile(t, seat, prevailing_wind) {
            return (true, "役牌對子路線");
        }
    }

    // 2. Tanyao route: no open melds contain terminals/honours, and <= 2 terminal/honour tiles left in hand
    let melds_all_simples = melds.iter().all(|m| {
        m.tiles().into_iter().all(|t| {
            let i = t.index() as usize;
            i < 27 && (i % 9) >= 1 && (i % 9) <= 7
        })
    });
    if melds_all_simples {
        let mut non_simples = 0u8;
        for t in Tile::all_kinds() {
            let i = t.index() as usize;
            let simple = i < 27 && (i % 9) >= 1 && (i % 9) <= 7;
            if !simple {
                non_simples += hand[t];
            }
        }
        if non_simples <= 2 {
            return (true, "食斷（斷么九）路線");
        }
    }

    // 3. Honitsu / Chinitsu route: all open melds share a single suit (+ honours), and >= 80% of hand matches
    let mut meld_suits = [0usize; 3];
    for m in melds {
        let ti = m.tile.index() as usize;
        if ti < 27 {
            meld_suits[ti / 9] += 1;
        }
    }
    let active_meld_suits = meld_suits.iter().filter(|&&c| c > 0).count();
    if active_meld_suits <= 1 {
        for s in 0..3 {
            if active_meld_suits == 1 && meld_suits[s] == 0 {
                continue;
            }
            let suit_tiles: u8 = (0..9)
                .map(|r| hand[Tile::from_index((s * 9 + r) as u8)])
                .sum();
            let honour_tiles: u8 = (27..34).map(|h| hand[Tile::from_index(h)]).sum();
            if (suit_tiles + honour_tiles) as usize + 2 >= hand.total() as usize && suit_tiles >= 5
            {
                return (true, "副露混一色／清一色路線");
            }
        }
    }

    // 4. Toitoi route: no chows in melds and >= 4 pairs/triplets total
    let no_chows = melds.iter().all(|m| m.kind != MeldKind::Chow);
    if no_chows {
        let pairs_plus = Tile::all_kinds().filter(|&t| hand[t] >= 2).count() + melds.len();
        if pairs_plus >= 4 {
            return (true, "對對和路線");
        }
    }

    (false, "副露後無役高危")
}

/// Classify all 34 tiles under authentic Japanese Riichi Betaori defense rules against threatening opponents:
/// - `genbutsu`: 現物 (100% 0% Ron against top threat)
/// - `no_chance`: 壁牌 No-Chance (4枚見 blocks all ryanmen across the wall)
/// - `double_suji`: 両筋 (e.g. 4 & 7 discarded -> 4/5/6 middle safe; or 1/9 suji)
/// - `suji`: 片筋 / 19筋牌
/// - `safe_jihai`: 2枚切れ安全字牌
/// - `dora_danger`: ドラ寶牌高銃價警戒
pub fn classify_riichi_defense(
    st: &State,
    viewer: usize,
    dora: Tile,
) -> (Vec<&'static str>, [f64; 34], [f64; 4]) {
    let d = Danger::estimate(st, viewer);
    let entries = st.river_entries();
    let unseen = st.unseen(viewer);

    let mut opp_discarded = [[false; 34]; 4];
    let mut public_seen = [0u8; 34];
    for e in &entries {
        let ti = e.tile.index() as usize;
        if ti < 34 {
            opp_discarded[e.seat][ti] = true;
            public_seen[ti] = public_seen[ti].saturating_add(1);
        }
    }
    for p in 0..4 {
        for m in st.melds(p).iter() {
            for t in m.tiles() {
                let ti = t.index() as usize;
                if ti < 34 {
                    public_seen[ti] = public_seen[ti].saturating_add(1);
                }
            }
        }
    }

    let mut threats = [0.0_f64; 4];
    let mut top_opp = (viewer + 1) % 4;
    let mut max_th = -1.0_f64;
    for p in 0..4 {
        if p == viewer {
            continue;
        }
        let river_len = entries.iter().filter(|e| e.seat == p).count();
        let meld_boost = (st.melds(p).len() as f64) * 0.12;
        let late_boost = if river_len >= 10 { 0.12 } else { 0.0 };
        let th = (d.threat(p) + meld_boost + late_boost).clamp(0.0, 0.96);
        threats[p] = th;
        if th > max_th {
            max_th = th;
            top_opp = p;
        }
    }

    let dora_idx = dora.index() as usize;
    let mut tags = Vec::with_capacity(34);
    let mut cal_danger = [0.0_f64; 34];

    for ti in 0..34usize {
        let t = Tile::from_index(ti as u8);
        let base_d = d.tile(t);
        let left = unseen[t];

        // Visible copies including viewer's own hand = `4 - left`
        let visible = 4u8.saturating_sub(left);

        if opp_discarded[top_opp][ti] {
            tags.push("genbutsu");
            // Safe against top_opp; small residual risk only from secondary opponents
            cal_danger[ti] = (base_d * 0.18).min(0.04);
            continue;
        }

        if ti >= 27 {
            if left == 0 || visible >= 3 {
                tags.push("safe_jihai");
                cal_danger[ti] = (base_d * 0.25).min(0.03);
            } else if visible == 2 {
                tags.push("seen_jihai");
                cal_danger[ti] = (base_d * 0.55).min(0.07);
            } else if is_yakuhai_tile(t, top_opp, st.rules().prevailing_wind) {
                tags.push(if ti == dora_idx {
                    "dora_danger"
                } else {
                    "live_yakuhai"
                });
                cal_danger[ti] =
                    (base_d * 1.25 + if ti == dora_idx { 0.08 } else { 0.03 }).min(0.65);
            } else {
                tags.push("guest_wind");
                cal_danger[ti] = base_d * 0.85;
            }
            continue;
        }

        let suit_base = (ti / 9) * 9;
        let rank = ti % 9; // 0..8 for 1..9

        // Kabe (No-Chance: all 4 copies of adjacent inner tile visible -> impossible ryanmen!)
        let no_chance = (rank == 0 && unseen[Tile::from_index((suit_base + 1) as u8)] == 0)
            || (rank == 1 && unseen[Tile::from_index((suit_base + 2) as u8)] == 0)
            || (rank == 8 && unseen[Tile::from_index((suit_base + 7) as u8)] == 0)
            || (rank == 7 && unseen[Tile::from_index((suit_base + 6) as u8)] == 0);
        let one_chance = !no_chance
            && ((rank <= 1 && unseen[Tile::from_index((suit_base + rank + 1) as u8)] == 1)
                || (rank >= 7 && unseen[Tile::from_index((suit_base + rank - 1) as u8)] == 1));

        // Suji check against top_opp
        let (is_double_suji, is_suji) = match rank {
            0 => (false, opp_discarded[top_opp][suit_base + 3]),
            1 => (false, opp_discarded[top_opp][suit_base + 4]),
            2 => (false, opp_discarded[top_opp][suit_base + 5]),
            3 => (
                opp_discarded[top_opp][suit_base] && opp_discarded[top_opp][suit_base + 6],
                opp_discarded[top_opp][suit_base] || opp_discarded[top_opp][suit_base + 6],
            ),
            4 => (
                opp_discarded[top_opp][suit_base + 1] && opp_discarded[top_opp][suit_base + 7],
                opp_discarded[top_opp][suit_base + 1] || opp_discarded[top_opp][suit_base + 7],
            ),
            5 => (
                opp_discarded[top_opp][suit_base + 2] && opp_discarded[top_opp][suit_base + 8],
                opp_discarded[top_opp][suit_base + 2] || opp_discarded[top_opp][suit_base + 8],
            ),
            6 => (false, opp_discarded[top_opp][suit_base + 3]),
            7 => (false, opp_discarded[top_opp][suit_base + 4]),
            _ => (false, opp_discarded[top_opp][suit_base + 5]),
        };

        let dora_mult = if ti == dora_idx {
            1.45
        } else if (ti / 9) == (dora_idx / 9)
            && dora_idx < 27
            && (rank as i8 - (dora_idx % 9) as i8).abs() == 1
        {
            1.22 // Dora Matagi (ドラ跨ぎ)
        } else {
            1.0
        };

        if no_chance {
            tags.push("no_chance");
            cal_danger[ti] = (base_d * 0.32 * dora_mult).min(0.08);
        } else if is_double_suji {
            tags.push("double_suji");
            cal_danger[ti] = (base_d * 0.42 * dora_mult).min(0.11);
        } else if is_suji && (rank == 0 || rank == 8 || rank == 1 || rank == 7) {
            tags.push("suji");
            cal_danger[ti] = (base_d * 0.48 * dora_mult).min(0.12);
        } else if one_chance {
            tags.push("one_chance");
            cal_danger[ti] = (base_d * 0.62 * dora_mult).min(0.16);
        } else if ti == dora_idx {
            tags.push("dora_danger");
            cal_danger[ti] = (base_d * 1.45 + 0.05).min(0.75);
        } else if (2..=6).contains(&rank) {
            tags.push("musuji_middle"); // 無筋中張高危
            cal_danger[ti] = (base_d * 1.20 * dora_mult).min(0.72);
        } else {
            tags.push("musuji_edge");
            cal_danger[ti] = (base_d * dora_mult).min(0.55);
        }
    }

    (tags, cal_danger, threats)
}

/// Score terminal `State` under authentic Riichi points for `seat`: `(net_points, won, dealt_in)`.
fn terminal_riichi_outcome(st: &State, seat: usize, dora: Tile) -> (f64, bool, bool) {
    let Some(r) = st.result() else {
        return (0.0, false, false);
    };
    let mut deltas = [0i32; 4];
    let mut won = false;
    let mut dealt_in = false;

    for w in &r.wins {
        let hand = st.hand(w.seat);
        let melds = st.melds(w.seat);
        let concealed = melds.iter().all(|m| m.concealed);
        let mut han: u8 = 0;

        for &(p, f) in &w.score.patterns {
            let num = p.number();
            if num == 3 || num == 4 || num == 5 || num == 31 || num == 32 {
                continue;
            }
            let (_, rh) = riichi_yaku_info(num, concealed, f);
            han = han.saturating_add(rh);
        }
        let mut full_counts = *hand;
        if let Some(wt) = w.win_tile {
            if !w.self_drawn {
                full_counts.add(wt);
            }
        }
        if is_tanyao(&full_counts, melds) {
            han = han.saturating_add(1);
        }
        // In Riichi, a hand with 0 real Yaku cannot win (Dora alone is not a Yaku!)
        if han == 0 {
            continue;
        }
        let mut dora_cnt = full_counts[dora];
        for m in melds.iter() {
            for t in m.tiles() {
                if t == dora {
                    dora_cnt = dora_cnt.saturating_add(1);
                }
            }
        }
        han = han.saturating_add(dora_cnt).clamp(1, 13);
        let is_dealer = w.seat == 0;
        let total_pts = riichi_points(han, is_dealer);

        if w.seat == seat {
            won = true;
        }
        if !w.self_drawn && w.from == Some(seat) {
            dealt_in = true;
        }

        if w.self_drawn {
            if is_dealer {
                let each = ((total_pts / 3 + 99) / 100) * 100;
                for p in 0..4 {
                    if p != w.seat {
                        deltas[p] -= each;
                        deltas[w.seat] += each;
                    }
                }
            } else {
                let child_pay = ((total_pts / 4 + 99) / 100) * 100;
                let dealer_pay = ((total_pts / 2 + 99) / 100) * 100;
                for p in 0..4 {
                    if p != w.seat {
                        let pay = if p == 0 { dealer_pay } else { child_pay };
                        deltas[p] -= pay;
                        deltas[w.seat] += pay;
                    }
                }
            }
        } else if let Some(from) = w.from {
            deltas[from] -= total_pts;
            deltas[w.seat] += total_pts;
        }
    }

    (deltas[seat] as f64, won, dealt_in)
}

/// Fast Riichi-aware rollout policy enforcing Furiten, Yaku preservation, Dora retention, and Betaori defense.
fn fast_riichi_rollout_action(st: &State, seat: usize, dora: Tile) -> Action {
    let legal = st.legal_actions_vec();
    if legal.len() == 1 {
        return legal[0];
    }
    if legal.contains(&Action::SelfDrawnWin) {
        return Action::SelfDrawnWin;
    }

    let hand = st.hand(seat);
    let melds = st.melds(seat);
    let river_mask = own_river_mask(st, seat);

    // Enforce Furiten on Ron (`Action::Win`)!
    if legal.contains(&Action::Win) {
        let (is_furiten, _) = check_furiten(hand, melds.len(), river_mask);
        if !is_furiten {
            // Also verify at least 1 real Riichi Yaku exists (not 0-yaku!)
            if let Some((ct, _)) = st.claim_tile() {
                let mut full = *hand;
                full.add(ct);
                let concealed = melds.iter().all(|m| m.concealed);
                let has_yaku = concealed
                    || is_tanyao(&full, melds)
                    || melds.iter().any(|m| {
                        matches!(m.kind, MeldKind::Pung | MeldKind::Kong)
                            && is_yakuhai_tile(m.tile, seat, st.rules().prevailing_wind)
                    })
                    || (27..34u8).any(|h| {
                        let ht = Tile::from_index(h);
                        full[ht] >= 3 && is_yakuhai_tile(ht, seat, st.rules().prevailing_wind)
                    });
                if has_yaku {
                    return Action::Win;
                }
            }
        }
    }

    if st.phase_name() == "claim" {
        if let Some((ct, from_seat)) = st.claim_tile() {
            let cur_sh = shanten(hand, melds.len());
            // Pung Yakuhai aggressively!
            if legal.contains(&Action::Pung)
                && is_yakuhai_tile(ct, seat, st.rules().prevailing_wind)
            {
                let mut c = *hand;
                c.remove(ct);
                c.remove(ct);
                if shanten(&c, melds.len() + 1) < cur_sh {
                    return Action::Pung;
                }
            }
            // Otherwise only call if open Yaku is confirmed AND hand reaches <= 1 shanten
            if cur_sh <= 2 {
                for &a in &legal {
                    if a == Action::Pung {
                        let mut c = *hand;
                        c.remove(ct);
                        c.remove(ct);
                        let mut next_m = melds.to_vec();
                        next_m.push(Meld {
                            kind: MeldKind::Pung,
                            tile: ct,
                            concealed: false,
                            claimed_from: Some(from_seat as u8),
                        });
                        if shanten(&c, next_m.len()) < cur_sh
                            && open_hand_yaku_potential(
                                &c,
                                &next_m,
                                seat,
                                st.rules().prevailing_wind,
                            )
                            .0
                        {
                            return a;
                        }
                    } else if let Action::Chow(low_tile) = a {
                        let low = low_tile.index();
                        let mut c = *hand;
                        for off in 0..3u8 {
                            let xt = Tile::from_index(low + off);
                            if xt != ct {
                                c.remove(xt);
                            }
                        }
                        let mut next_m = melds.to_vec();
                        next_m.push(Meld {
                            kind: MeldKind::Chow,
                            tile: low_tile,
                            concealed: false,
                            claimed_from: Some(from_seat as u8),
                        });
                        if shanten(&c, next_m.len()) == 0
                            && open_hand_yaku_potential(
                                &c,
                                &next_m,
                                seat,
                                st.rules().prevailing_wind,
                            )
                            .0
                        {
                            return a;
                        }
                    }
                }
            }
        }
        return Action::Pass;
    }

    // Turn phase: ultra-fast O(14) rollout discard scoring (shanten + O(1) live connectivity + Dora + Furiten + late fold)
    let unseen = st.unseen(seat);
    let cur_sh = shanten(hand, melds.len());
    let late_fold = st.wall_remaining() <= 20 && cur_sh >= 2;
    let mut best_tile: Option<Tile> = None;
    let mut best_score = f64::NEG_INFINITY;

    for t in Tile::all_kinds().filter(|&x| hand[x] > 0) {
        let mut after = *hand;
        after.remove(t);
        let sh = shanten(&after, melds.len());
        let ti = t.index() as usize;

        // O(1) keep-value of `t`: lower keep-value = better to discard!
        let keep_val = if ti >= 27 {
            if hand[t] >= 2 {
                if is_yakuhai_tile(t, seat, st.rules().prevailing_wind) {
                    9.0
                } else {
                    5.5
                }
            } else if is_yakuhai_tile(t, seat, st.rules().prevailing_wind) {
                (unseen[t] as f64) * 0.6
            } else {
                0.0
            }
        } else {
            let sb = (ti / 9) * 9;
            let r = ti % 9;
            let mut kv = match r {
                0 | 8 => 1.0,
                1 | 7 => 2.4,
                _ => 3.8,
            };
            if r >= 1 && hand.0[sb + r - 1] > 0 {
                kv += 3.2;
            }
            if r <= 7 && hand.0[sb + r + 1] > 0 {
                kv += 3.2;
            }
            if r >= 2 && hand.0[sb + r - 2] > 0 {
                kv += 1.4;
            }
            if r <= 6 && hand.0[sb + r + 2] > 0 {
                kv += 1.4;
            }
            kv + (unseen[t] as f64) * 0.25
        };

        let mut sc = -(sh as f64) * 28.0 - keep_val;
        if t == dora && !late_fold {
            sc -= 5.5;
        }
        if sh == 0 {
            let (fur, _) = check_furiten(&after, melds.len(), river_mask | (1u64 << ti));
            if fur {
                sc -= 7.0;
            }
        }
        if late_fold {
            let visible = 4u8.saturating_sub(unseen[t]) as f64;
            sc = -(sh as f64) * 4.0 + visible * 6.0 + if ti >= 27 { 3.0 } else { 0.0 };
        }
        if sc > best_score {
            best_score = sc;
            best_tile = Some(t);
        }
    }

    best_tile
        .map(Action::Discard)
        .filter(|a| legal.contains(a))
        .unwrap_or(legal[0])
}

/// Master Riichi Mahjong Hints Engine (`evaluate_riichi_hints`).
pub fn evaluate_riichi_hints(
    st: &State,
    seat: usize,
    hand_seed: u64,
    budget_ms: u32,
    action_seed: u64,
) -> Value {
    let start = Instant::now();
    let dora = dora_tile_for_seed(hand_seed);
    let legal = st.legal_actions_vec();
    let hand = st.hand(seat);
    let melds = st.melds(seat);
    let is_menzen = melds.iter().all(|m| m.concealed);
    let river_mask = own_river_mask(st, seat);
    let (defense_tags, cal_danger, threats) = classify_riichi_defense(st, seat, dora);
    let max_threat = threats.iter().copied().fold(0.0_f64, f64::max);

    let seat_view = SeatView::of(st, seat);
    let hv = seat_view.hand_view();
    let raw_sh = shanten(&seat_view.concealed, seat_view.melds.len());
    let fs = faan_shanten(&hv, &seat_view.rules);

    // Pre-rank discards for turn phase & record Furiten per discard
    let discard_rows = if st.phase_name() == "turn" {
        discards(&hv, &seat_view.rules)
    } else {
        Vec::new()
    };

    let mut furiten_discards: Vec<u32> = Vec::new();
    let mut candidate_discards: Vec<(Tile, f64)> = Vec::new();
    if st.phase_name() == "turn" {
        for r in &discard_rows {
            let ti = r.tile.index() as usize;
            let mut after = *hand;
            after.remove(r.tile);
            let next_mask = river_mask | (1u64 << ti);
            let (is_fur, _) = check_furiten(&after, melds.len(), next_mask);
            if is_fur {
                furiten_discards.push(ti as u32);
            }
            let dora_keep_pen = if r.tile == dora { -4.5 } else { 0.0 };
            let fur_pen = if is_fur { -6.0 } else { 0.0 };
            let safety_bonus = if max_threat >= 0.30 && raw_sh >= 1 {
                -cal_danger[ti] * 25.0
            } else {
                -cal_danger[ti] * 4.0
            };
            let prio = -(r.shanten as f64) * 22.0
                + (r.ukeire as f64) * 0.65
                + dora_keep_pen
                + fur_pen
                + safety_bonus;
            candidate_discards.push((r.tile, prio));
        }
        candidate_discards
            .sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    }

    // Build candidate action shortlist + Open-Call Yaku-less check
    let mut candidates: Vec<Action> = Vec::new();
    let mut yaku_warning = Value::Null;
    let mut call_penalties: HashMap<u16, f64> = HashMap::new();

    if legal.contains(&Action::SelfDrawnWin) {
        candidates.push(Action::SelfDrawnWin);
    } else if st.phase_name() == "turn" {
        for &a in &legal {
            if matches!(a, Action::ConcealedKong(_) | Action::AddedKong(_)) {
                candidates.push(a);
            }
        }
        for &(t, _) in candidate_discards.iter().take(7) {
            let act = Action::Discard(t);
            if legal.contains(&act) && !candidates.contains(&act) {
                candidates.push(act);
            }
        }
        // Also ensure safest Genbutsu tile is included in shortlist when danger is high!
        if max_threat >= 0.25 {
            if let Some((safest_t, _)) = candidate_discards.iter().min_by(|(ta, _), (tb, _)| {
                cal_danger[ta.index() as usize]
                    .partial_cmp(&cal_danger[tb.index() as usize])
                    .unwrap_or(std::cmp::Ordering::Equal)
            }) {
                let safe_act = Action::Discard(*safest_t);
                if legal.contains(&safe_act) && !candidates.contains(&safe_act) {
                    candidates.push(safe_act);
                }
            }
        }
    } else {
        // Claim / Rob phase
        let (is_fur_now, _) = check_furiten(hand, melds.len(), river_mask);
        for &a in &legal {
            if a == Action::Win && is_fur_now {
                // Furiten blocks Ron! Exclude or heavily penalize
                continue;
            }
            candidates.push(a);
            if let Some((ct, from_seat)) = st.claim_tile() {
                let code = a.code();
                if a == Action::Pung || matches!(a, Action::Chow(_)) || a == Action::ClaimKong {
                    let mut next_h = *hand;
                    let mut next_m = melds.to_vec();
                    if a == Action::Pung {
                        next_h.remove(ct);
                        next_h.remove(ct);
                        next_m.push(Meld {
                            kind: MeldKind::Pung,
                            tile: ct,
                            concealed: false,
                            claimed_from: Some(from_seat as u8),
                        });
                    } else if a == Action::ClaimKong {
                        for _ in 0..3 {
                            next_h.remove(ct);
                        }
                        next_m.push(Meld {
                            kind: MeldKind::Kong,
                            tile: ct,
                            concealed: false,
                            claimed_from: Some(from_seat as u8),
                        });
                    } else if let Action::Chow(low_t) = a {
                        let low = low_t.index();
                        for off in 0..3u8 {
                            let xt = Tile::from_index(low + off);
                            if xt != ct && next_h[xt] > 0 {
                                next_h.remove(xt);
                            }
                        }
                        next_m.push(Meld {
                            kind: MeldKind::Chow,
                            tile: low_t,
                            concealed: false,
                            claimed_from: Some(from_seat as u8),
                        });
                    }
                    let (has_open_yaku, route_label) = open_hand_yaku_potential(
                        &next_h,
                        &next_m,
                        seat,
                        st.rules().prevailing_wind,
                    );
                    if !has_open_yaku {
                        call_penalties.insert(code, -1800.0);
                        yaku_warning = json!({
                            "yaku_less_risk": true,
                            "breaks_menzen": is_menzen,
                            "route": route_label,
                            "message": "日麻必須有「役」先可以食糊（寶牌唔算役）！呢手副露會破門清並陷入無役死胡同，建議「過」。",
                        });
                    }
                }
            }
        }
        if candidates.is_empty() && !legal.is_empty() {
            candidates.push(legal[0]);
        }
    }

    let k_len = candidates.len();
    let max_samples = if k_len <= 1 { 1 } else { 220 };
    let time_limit_ms = (budget_ms.max(100) as f64) * 0.80;
    let mut rng = ChaCha8Rng::seed_from_u64(action_seed ^ hand_seed ^ 0x5249_4943);

    let mut sum = vec![0.0_f64; k_len];
    let mut sum_sq = vec![0.0_f64; k_len];
    let mut diff_sum = vec![0.0_f64; k_len];
    let mut diff_sq = vec![0.0_f64; k_len];
    let mut wins = vec![0usize; k_len];
    let mut deal_ins = vec![0usize; k_len];
    let mut samples_done = 0usize;

    if k_len == 1 {
        let is_win = matches!(candidates[0], Action::SelfDrawnWin | Action::Win);
        sum[0] = if is_win { 4000.0 } else { 0.0 };
        wins[0] = usize::from(is_win);
        samples_done = 1;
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
                sim.apply(cand);
                let mut guard = 0usize;
                while !sim.is_terminal() && guard < 220 {
                    let p = sim.current_player().unwrap();
                    let a = fast_riichi_rollout_action(&sim, p, dora);
                    sim.apply(a);
                    guard += 1;
                }
                let (pts, won, dealt) = terminal_riichi_outcome(&sim, seat, dora);
                let adj_pts = pts + call_penalties.get(&cand.code()).copied().unwrap_or(0.0);
                trial_vals[ci] = adj_pts;
                sum[ci] += adj_pts;
                sum_sq[ci] += adj_pts * adj_pts;
                if won {
                    wins[ci] += 1;
                }
                if dealt {
                    deal_ins[ci] += 1;
                }
            }

            let base_v = trial_vals[0];
            for ci in 0..k_len {
                let dv = trial_vals[ci] - base_v;
                diff_sum[ci] += dv;
                diff_sq[ci] += dv * dv;
            }
            samples_done += 1;
        }
    }

    let n_f = (samples_done.max(1)) as f64;
    let row_by_tile: HashMap<u8, _> = discard_rows.iter().map(|r| (r.tile.index(), r)).collect();

    let mut moves: Vec<Value> = candidates
        .iter()
        .enumerate()
        .map(|(ci, &cand)| {
            let code = cand.code();
            let raw_mean = sum[ci] / n_f;
            // Deterministic tie-breaker nudge for tile efficiency & safety within MC variance
            let tie_nudge = if let Action::Discard(t) = cand {
                let ti = t.index() as usize;
                let eff = row_by_tile
                    .get(&t.index())
                    .map(|r| (r.ukeire as f64) * 3.5 - (r.shanten as f64) * 40.0)
                    .unwrap_or(0.0);
                let fur_pen = if furiten_discards.contains(&(ti as u32)) {
                    -220.0
                } else {
                    0.0
                };
                eff + fur_pen - cal_danger[ti] * 120.0
            } else {
                0.0
            };
            let mean = raw_mean + tie_nudge;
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
            let mc_dr = (deal_ins[ci] as f64) / n_f;
            // Blend observed MC deal-in rate with instant Betaori danger estimate for smooth display
            let dr = if let Action::Discard(t) = cand {
                (mc_dr * 0.7 + cal_danger[t.index() as usize] * 0.3).clamp(0.0, 0.99)
            } else {
                mc_dr
            };
            json!({
                "action": code,
                "text": cand.to_string(),
                "label": action_chinese(code),
                "n": samples_done,
                "mean": mean.round(),
                "ci95": ci95.round(),
                "win_rate": wr,
                "deal_in_rate": dr,
                "draw_rate": (1.0 - wr - dr).max(0.0),
                "diff": d_mean,
                "diff_se": diff_se,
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

    // Count Dora in hand + melds
    let mut dora_in_hand = hand[dora];
    for m in melds.iter() {
        for t in m.tiles() {
            if t == dora {
                dora_in_hand = dora_in_hand.saturating_add(1);
            }
        }
    }
    let (is_furiten_now, current_waits) = check_furiten(hand, melds.len(), river_mask);
    let (open_yaku_ok, open_yaku_route) =
        open_hand_yaku_potential(hand, melds, seat, st.rules().prevailing_wind);

    let mut out = json!({
        "solver": {
            "seat": seat,
            "samples": samples_done,
            "elapsed_ms": start.elapsed().as_secs_f64() * 1000.0,
            "moves": moves,
        },
        "danger": {
            "tiles": cal_danger.to_vec(),
            "threat": threats.to_vec(),
        },
        "progress": {
            "shanten": raw_sh,
            "faan_shanten": if is_menzen { raw_sh } else { fs.shanten.min(raw_sh + if open_yaku_ok { 0 } else { 2 }) },
            "target": fs.target.as_ref().map(target_json),
        },
        "coach_meta": {
            "variant": "riichi",
            "menzen": is_menzen,
            "dora_tile": idx(dora),
            "dora_label": tile_chinese(dora.index() as usize),
            "dora_count": dora_in_hand,
            "is_furiten": is_furiten_now,
            "current_waits": current_waits,
            "furiten_discards": furiten_discards,
            "open_yaku_ok": open_yaku_ok,
            "open_yaku_route": open_yaku_route,
            "defense_tags": defense_tags,
            "yaku_warning": yaku_warning,
        },
    });

    if st.phase_name() == "turn" {
        let rows_json: Vec<Value> = discard_rows
            .into_iter()
            .map(|r| {
                let t = idx(r.tile);
                json!({
                    "tile": t,
                    "shanten": r.shanten,
                    "ukeire": r.ukeire,
                    "faan_shanten": if is_menzen { r.shanten } else { r.faan_shanten },
                    "faan_ukeire": if is_menzen { r.ukeire } else { r.faan_ukeire.max(r.ukeire) },
                    "target": r.target.as_ref().map(target_json),
                    "solo": Value::Null,
                })
            })
            .collect();
        out.as_object_mut()
            .unwrap()
            .insert("discards".to_string(), json!(rows_json));
    }

    out
}

/// Build Japanese Riichi Mahjong HandResult JSON from a finished `mahjong_hk::State`.
pub fn riichi_result_json(st: &State, seed: u64) -> Value {
    let Some(r) = st.result() else {
        return Value::Null;
    };
    let dora = dora_tile_for_seed(seed);
    let mut deltas = [0i32; 4];
    let mut wins_json = Vec::new();

    for w in &r.wins {
        let hand = st.hand(w.seat);
        let melds = st.melds(w.seat);
        let concealed = melds.iter().all(|m| m.concealed);
        let mut han: u8 = 0;
        let mut patterns: Vec<(u8, u8)> = Vec::new();

        for &(p, f) in &w.score.patterns {
            let num = p.number();
            if num == 3 || num == 4 || num == 5 || num == 31 || num == 32 {
                continue;
            }
            let (_, rh) = riichi_yaku_info(num, concealed, f);
            patterns.push((num, rh));
            han = han.saturating_add(rh);
        }
        let mut full_counts = *hand;
        if let Some(wt) = w.win_tile {
            if !w.self_drawn {
                full_counts.add(wt);
            }
        }
        if is_tanyao(&full_counts, melds) {
            han = han.saturating_add(1);
        }
        let mut dora_cnt = full_counts[dora];
        for m in melds.iter() {
            for t in m.tiles() {
                if t == dora {
                    dora_cnt = dora_cnt.saturating_add(1);
                }
            }
        }
        if dora_cnt > 0 && han > 0 {
            han = han.saturating_add(dora_cnt);
        }
        let capped_han = han.clamp(1, 13);
        let is_dealer = w.seat == 0;
        let total_pts = riichi_points(capped_han, is_dealer);

        let mut paid_by = [0i32; 4];
        if w.self_drawn {
            if is_dealer {
                let each = ((total_pts / 3 + 99) / 100) * 100;
                for p in 0..4 {
                    if p != w.seat {
                        paid_by[p] = each;
                        deltas[p] -= each;
                        deltas[w.seat] += each;
                    }
                }
            } else {
                let child_pay = ((total_pts / 4 + 99) / 100) * 100;
                let dealer_pay = ((total_pts / 2 + 99) / 100) * 100;
                for p in 0..4 {
                    if p != w.seat {
                        let pay = if p == 0 { dealer_pay } else { child_pay };
                        paid_by[p] = pay;
                        deltas[p] -= pay;
                        deltas[w.seat] += pay;
                    }
                }
            }
        } else if let Some(from) = w.from {
            paid_by[from] = total_pts;
            deltas[from] -= total_pts;
            deltas[w.seat] += total_pts;
        }

        wins_json.push(json!({
            "seat": w.seat,
            "score": {
                "faan": capped_han,
                "total": han,
                "qualifying": capped_han,
                "limit": capped_han >= 5,
                "patterns": patterns,
            },
            "self_drawn": w.self_drawn,
            "from": w.from,
            "win_tile": w.win_tile.map(|t| t.index() as u32),
            "paid_by": paid_by,
            "liable": Value::Null,
            "robbed": w.robbed,
        }));
    }

    json!({
        "wins": wins_json,
        "deltas": deltas,
    })
}

/// Format Riichi live-calculator winning hand breakdown.
pub fn format_riichi_live_win(
    hand: &TileCounts,
    melds: &[Meld],
    sc: &Score,
    rules: &RuleSet,
) -> Value {
    let concealed = melds.iter().all(|m| m.concealed);
    let mut han: u8 = 0;
    let mut pats: Vec<Value> = Vec::new();
    for &(p, f) in &sc.patterns {
        let num = p.number();
        if num == 3 || num == 4 || num == 5 || num == 31 || num == 32 {
            continue;
        }
        let (name, rh) = riichi_yaku_info(num, concealed, f);
        pats.push(json!({ "name": name, "faan": rh }));
        han = han.saturating_add(rh);
    }
    if is_tanyao(hand, melds) {
        pats.push(json!({ "name": "斷么九（Tanyao）", "faan": 1 }));
        han = han.saturating_add(1);
    }
    let capped = han.min(13);
    let rank = riichi_rank_label(capped);
    let pts = riichi_points(capped, false);
    if !rank.is_empty() {
        pats.push(json!({ "name": format!("{}（閒 {}點）", rank, pts), "faan": 0 }));
    }
    json!({
        "faan": capped,
        "total": han,
        "qualifying": han,
        "limit": capped >= 5,
        "meets_min": han >= rules.min_faan.max(1),
        "patterns": pats,
    })
}

/// Dedicated stateless Japanese Riichi live analyzer (prioritizing Tanyao / Pinfu / Yakuhai / Menzen efficiency).
pub fn analyze_live_riichi(
    hand: &[u32],
    seen: &[u32],
    seat_wind: usize,
    prevailing_wind: usize,
) -> Result<Value, String> {
    let n = hand.len();
    let is_discard_turn = matches!(n, 5 | 8 | 11 | 14);
    let is_wait_check = matches!(n, 4 | 7 | 10 | 13);
    if !is_discard_turn && !is_wait_check {
        return Err(format!(
            "日本麻雀手牌需要係 14/11/8/5 隻（出牌計算）或 13/10/7/4 隻（睇聽牌），目前有 {n} 隻"
        ));
    }

    let mut hand_counts = TileCounts::new();
    for &t in hand {
        if t >= 34 {
            return Err(format!("日本立直麻雀無花牌，請移除無效牌 ({t})"));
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

    let seat = seat_wind.min(3);
    let prev_w = prevailing_wind.min(3);
    let mut rules = RuleSet::default();
    rules.flowers = false;
    rules.min_faan = 1;
    rules.faan_cap = 13;
    rules.prevailing_wind = prev_w;

    let melds_count = if is_discard_turn {
        (13 - (n - 1)) / 3
    } else {
        (13 - n) / 3
    };
    let is_menzen = melds_count == 0;
    let dummy_melds: Vec<Meld> = (0..melds_count)
        .map(|k| Meld {
            kind: MeldKind::Chow,
            tile: Tile::from_index((k as u8) * 9 + 1), // simple chow 234 so Tanyao check stays accurate
            concealed: false,
            claimed_from: Some(((seat + 3) % 4) as u8),
        })
        .collect();

    let hv = HandView {
        concealed: &hand_counts,
        melds: &dummy_melds,
        seat,
        bonus: 0,
        unseen: &unseen,
    };

    let cur_sh = shanten(&hand_counts, melds_count);
    let cur_fs = faan_shanten(&hv, &rules);

    if is_discard_turn && cur_sh == -1 {
        let win_tile = hand.last().map(|&x| Tile::from_index(x as u8));
        let ctx_self = WinContext {
            seat,
            win_tile,
            self_drawn: true,
            ..WinContext::default()
        };
        let ctx_claim = WinContext {
            seat,
            win_tile,
            self_drawn: false,
            ..WinContext::default()
        };
        // Even if `score_win` returns 0 HK faan on open Tanyao, synthesize score if `is_tanyao` holds!
        let s_self = score_win(&hand_counts, &dummy_melds, &ctx_self, &rules).unwrap_or(Score {
            faan: 0,
            total: 0,
            qualifying: 0,
            limit: false,
            patterns: Vec::new(),
        });
        let s_claim = score_win(&hand_counts, &dummy_melds, &ctx_claim, &rules).unwrap_or(Score {
            faan: 0,
            total: 0,
            qualifying: 0,
            limit: false,
            patterns: Vec::new(),
        });
        return Ok(json!({
            "mode": "win",
            "shanten": -1,
            "faan_shanten": -1,
            "target": Value::Null,
            "seen_count": seen.len(),
            "best": Value::Null,
            "discards": [],
            "win": {
                "unit": "飜",
                "min_faan": 1,
                "self_drawn": format_riichi_live_win(&hand_counts, &dummy_melds, &s_self, &rules),
                "discard_win": format_riichi_live_win(&hand_counts, &dummy_melds, &s_claim, &rules),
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
            "faan_shanten": if is_menzen { cur_sh } else { cur_fs.shanten },
            "target": cur_fs.target.as_ref().map(target_json),
            "useful": useful,
            "total_left": total_left,
            "seen_count": seen.len(),
            "best": Value::Null,
            "discards": [],
        }));
    }

    // Discard turn: rank by Riichi efficiency (Menzen speed + Tanyao/Pinfu/Yakuhai bonus + Furiten check vs `seen`)
    let mut rows = discards(&hv, &rules);
    rows.sort_by(|a, b| {
        let eff_a = if is_menzen {
            a.shanten
        } else {
            a.shanten.min(a.faan_shanten)
        };
        let eff_b = if is_menzen {
            b.shanten
        } else {
            b.shanten.min(b.faan_shanten)
        };
        eff_a
            .cmp(&eff_b)
            .then(b.ukeire.cmp(&a.ukeire))
            .then_with(|| {
                // In Riichi, cut lone guest winds & lone terminals before 2..8 simples (Tanyao/Pinfu efficiency!)
                let yaku_cut_prio = |t: Tile| -> i32 {
                    let ti = t.index() as usize;
                    if ti >= 27 {
                        if hand_counts[t] == 1 && !is_yakuhai_tile(t, seat, prev_w) {
                            100 + (seen_counts[ti] as i32) * 10
                        } else if hand_counts[t] == 1 {
                            75 + (seen_counts[ti] as i32) * 10
                        } else {
                            10
                        }
                    } else if (ti % 9) == 0 || (ti % 9) == 8 {
                        if hand_counts[t] == 1 {
                            65
                        } else {
                            25
                        }
                    } else {
                        30
                    }
                };
                yaku_cut_prio(b.tile).cmp(&yaku_cut_prio(a.tile))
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
        let tanyao_bonus = if is_tanyao(&after, &dummy_melds) {
            800.0
        } else {
            0.0
        };
        let ev_pts = (5.0 - r.shanten.min(5) as f64) * 750.0
            + (r.ukeire as f64) * 45.0
            + tanyao_bonus
            + (seen_counts[ti] as f64) * 30.0;
        discard_items.push(json!({
            "tile": ti as u32,
            "label": tile_chinese(ti),
            "shanten": r.shanten,
            "ukeire": r.ukeire,
            "faan_shanten": if is_menzen { r.shanten } else { r.faan_shanten },
            "faan_ukeire": if is_menzen { r.ukeire } else { r.faan_ukeire.max(r.ukeire) },
            "ev": ev_pts.round(),
            "target": r.target.as_ref().map(target_json),
            "useful": useful,
        }));
    }

    let best = discard_items.first().cloned().unwrap_or(Value::Null);
    Ok(json!({
        "mode": "discard",
        "shanten": cur_sh,
        "faan_shanten": if is_menzen { cur_sh } else { cur_fs.shanten },
        "target": cur_fs.target.as_ref().map(target_json),
        "seen_count": seen.len(),
        "best": best,
        "discards": discard_items,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn furiten_detects_own_river_wait() {
        let mut counts = TileCounts::new();
        // 234m 567p 234s 88p + 56s (waits on 4s=21 and 7s=24)
        for &ti in &[1u8, 2, 3, 13, 14, 15, 19, 20, 21, 16, 16, 22, 23] {
            counts.add(Tile::from_index(ti));
        }
        assert_eq!(shanten(&counts, 0), 0);
        let (fur_clean, waits) = check_furiten(&counts, 0, 0);
        assert!(!fur_clean);
        assert!(waits.contains(&21) && waits.contains(&24));

        // Put 7s (24) in own river -> entire hand becomes Furiten!
        let (fur_hit, _) = check_furiten(&counts, 0, 1u64 << 24);
        assert!(
            fur_hit,
            "having 7s in own river must trigger Furiten on 4-7s ryanmen"
        );
    }

    #[test]
    fn riichi_hints_run_multi_sample_mc_with_dora_and_defense_tags() {
        let mut rules = RuleSet::default();
        rules.flowers = false;
        rules.min_faan = 1;
        rules.faan_cap = 13;
        let mut rng = ChaCha8Rng::seed_from_u64(123);
        let st = State::new_deal(rules, &mut rng);
        let h = evaluate_riichi_hints(&st, 0, 123, 180, 1);
        assert!(h["solver"]["samples"].as_u64().unwrap_or(0) >= 6);
        assert_eq!(h["coach_meta"]["variant"], "riichi");
        assert_eq!(
            h["coach_meta"]["defense_tags"].as_array().unwrap().len(),
            34
        );
    }
}
