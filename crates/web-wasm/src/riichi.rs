//! Japanese Riichi Mahjong (日本立直麻雀) Yaku & Point conversion layer on top of the
//! 136-tile engine (`mahjong_hk::State` with flowers=false, min_faan=1, faan_cap=13).

use mahjong_hk::{Meld, RuleSet, Score, State};
use mahjong_tiles::{Tile, TileCounts};
use serde_json::{json, Value};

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
fn is_tanyao(hand: &TileCounts, melds: &[Meld]) -> bool {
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
        5 => 8000,       // 滿貫
        6 | 7 => 12000,  // 跳滿
        8..=10 => 16000, // 倍滿
        11 | 12 => 24000,// 三倍滿
        _ => 32000,      // 役滿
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
                continue; // No flowers in Riichi
            }
            let (_, rh) = riichi_yaku_info(num, concealed, f);
            patterns.push((num, rh));
            han = han.saturating_add(rh);
        }
        // Add Tanyao (+1 Han) if applicable
        let mut full_counts = *hand;
        if let Some(wt) = w.win_tile {
            if !w.self_drawn {
                full_counts.add(wt);
            }
        }
        if is_tanyao(&full_counts, melds) {
            han = han.saturating_add(1);
        }
        // Add Dora (+1 Han per copy)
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
            // Self-draw: split across 3 opponents (dealer pays double if non-dealer wins)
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
