//! WebAssembly engine matching `web/src/api.ts` for offline APK/browser execution.

use mahjong_analysis::{discards, faan_shanten, shanten, HandView, Structure, SuitPlan, Target};
use mahjong_games::{Game, Policy};
use mahjong_hk::{
    score_win, Action, Event, HandResult, Meld, MeldKind, Pattern, RuleSet, Score, State,
    WinContext,
};
use mahjong_search::{pimc, solo as solo_sim, Agent, Danger, PimcConfig, SeatView};
use mahjong_tiles::{Tile, TileCounts};
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;

mod paomazai;
mod riichi;
mod taiwan;
mod two_player;

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

const NUMERALS: [char; 9] = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SUITS: [char; 3] = ['萬', '筒', '索'];
const HONOURS: [&str; 7] = ["東", "南", "西", "北", "白", "發", "中"];
const BONUS: [&str; 8] = ["梅", "蘭", "菊", "竹", "春", "夏", "秋", "冬"];

pub(crate) fn tile_chinese(t: usize) -> String {
    if t < 27 {
        format!("{}{}", NUMERALS[t % 9], SUITS[t / 9])
    } else if t < 34 {
        HONOURS[t - 27].to_string()
    } else if t < 42 {
        BONUS[t - 34].to_string()
    } else {
        format!("?{t}")
    }
}

pub(crate) fn action_chinese(code: u16) -> String {
    let c = code as usize;
    if c < 34 {
        format!("打 {}", tile_chinese(c))
    } else if c == 34 {
        "自摸".to_string()
    } else if c < 69 {
        format!("暗槓 {}", tile_chinese(c - 35))
    } else if c < 103 {
        format!("加槓 {}", tile_chinese(c - 69))
    } else if c >= 107 {
        let low = c - 107;
        let suit = SUITS[low / 9];
        format!(
            "上 {}{}{}{}",
            NUMERALS[low % 9],
            NUMERALS[(low + 1) % 9],
            NUMERALS[(low + 2) % 9],
            suit
        )
    } else {
        match c {
            103 => "過",
            104 => "食糊",
            105 => "碰",
            106 => "槓",
            _ => "?",
        }
        .to_string()
    }
}

fn level_spec(level: &str) -> Result<&'static str, String> {
    match level {
        "easy" => Ok("efficiency"),
        "medium" => Ok("defensive"),
        "hard" => Ok("pimc:samples=96,candidates=4,ms=500"),
        _ => Err(format!("unknown level: {level}")),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct RulesDto {
    #[serde(default = "default_variant")]
    pub variant: String,
    #[serde(default = "default_true")]
    pub flowers: bool,
    #[serde(default = "default_min_faan")]
    pub min_faan: u8,
    #[serde(default = "default_faan_cap")]
    pub faan_cap: u8,
    #[serde(default = "default_payout")]
    pub payout: String,
    #[serde(default = "default_multiple_winners")]
    pub multiple_winners: String,
    #[serde(default = "default_true")]
    pub twelve_tile_liability: bool,
    #[serde(default)]
    pub prevailing_wind: usize,
    #[serde(default = "default_true")]
    pub allow_chow: bool,
    /// Paomazai horse mode: "none", "per_kong" (1 base + 1 per kong), "fixed_2", "fixed_4".
    #[serde(default = "default_horse_mode")]
    pub horse_mode: String,
    /// Paomazai self-draw-only mode (只限自摸, no winning on discards).
    #[serde(default)]
    pub self_draw_only: bool,
}

fn default_variant() -> String {
    "hk".to_string()
}
fn default_horse_mode() -> String {
    "per_kong".to_string()
}
fn default_true() -> bool {
    true
}
fn default_min_faan() -> u8 {
    3
}
fn default_faan_cap() -> u8 {
    10
}
fn default_payout() -> String {
    "half_spicy".to_string()
}
fn default_multiple_winners() -> String {
    "all".to_string()
}

impl Default for RulesDto {
    fn default() -> Self {
        Self {
            variant: "hk".to_string(),
            flowers: true,
            min_faan: 3,
            faan_cap: 10,
            payout: "half_spicy".to_string(),
            multiple_winners: "all".to_string(),
            twelve_tile_liability: true,
            prevailing_wind: 0,
            allow_chow: true,
            horse_mode: "per_kong".to_string(),
            self_draw_only: false,
        }
    }
}

impl RulesDto {
    fn to_ruleset(&self) -> Result<RuleSet, String> {
        let mut r = RuleSet::default();
        r.flowers = self.flowers;
        r.min_faan = self.min_faan;
        r.faan_cap = self.faan_cap;
        r.payout = self.payout.parse().map_err(|e| format!("{e}"))?;
        r.multiple_winners = self.multiple_winners.parse().map_err(|e| format!("{e}"))?;
        r.twelve_tile_liability = self.twelve_tile_liability;
        r.allow_chow = self.allow_chow && self.variant != "paomazai";
        r.self_draw_only = self.self_draw_only && self.variant == "paomazai";
        if self.variant == "paomazai" {
            r.allow_chow = false;
            r.flowers = false;
            r.min_faan = 0;
            r.twelve_tile_liability = false;
        } else if self.variant == "riichi" {
            r.allow_chow = true;
            r.flowers = false;
            r.min_faan = self.min_faan.max(1);
            r.faan_cap = 13;
            r.twelve_tile_liability = false;
        }
        if self.prevailing_wind > 3 {
            return Err("prevailing_wind must be 0-3".to_string());
        }
        r.prevailing_wind = self.prevailing_wind;
        if r.faan_cap > 13 || r.min_faan > r.faan_cap {
            return Err("need min_faan <= faan_cap <= 13".to_string());
        }
        Ok(r)
    }
}

#[derive(Deserialize)]
struct NewGameReq {
    #[serde(default = "default_level")]
    level: String,
    #[serde(default)]
    seat: Option<usize>,
    #[serde(default)]
    seed: Option<u64>,
    #[serde(default)]
    rules: RulesDto,
}

fn default_level() -> String {
    "hard".to_string()
}

#[derive(Clone)]
enum GameState {
    Hk(State),
    Taiwan(taiwan::TaiwanState),
    TwoPlayer(two_player::TwoPlayerState),
}

struct Decision {
    state: GameState,
    action: u16,
}

struct Session {
    id: String,
    seed: u64,
    level: String,
    bot_spec: String,
    human: usize,
    rules: RulesDto,
    state: GameState,
    rng: ChaCha8Rng,
    actions: Vec<(usize, u16)>,
    decisions: Vec<Decision>,
    review_cache: Option<Value>,
}

fn idx(t: Tile) -> u32 {
    t.index() as u32
}

fn bonus_tiles(mask: u8) -> Vec<u32> {
    (0..8)
        .filter(|i| mask & (1 << i) != 0)
        .map(|i| 34 + i)
        .collect()
}

fn meld_json(m: &Meld) -> Value {
    let kind = match m.kind {
        MeldKind::Chow => "chow",
        MeldKind::Pung => "pung",
        MeldKind::Kong => "kong",
    };
    json!({
        "kind": kind,
        "tile": idx(m.tile),
        "tiles": m.tiles().into_iter().map(idx).collect::<Vec<_>>(),
        "concealed": m.concealed,
        "from": m.claimed_from,
    })
}

fn score_json(s: &Score) -> Value {
    let patterns: Vec<(u8, u8)> = s.patterns.iter().map(|&(p, f)| (p.number(), f)).collect();
    json!({
        "faan": s.faan,
        "total": s.total,
        "qualifying": s.qualifying,
        "limit": s.limit,
        "patterns": patterns,
    })
}

fn result_json(r: &HandResult) -> Value {
    let wins: Vec<Value> = r
        .wins
        .iter()
        .map(|w| {
            json!({
                "seat": w.seat,
                "score": score_json(&w.score),
                "self_drawn": w.self_drawn,
                "from": w.from,
                "win_tile": w.win_tile.map(idx),
                "paid_by": w.paid_by.to_vec(),
                "liable": w.liable,
                "robbed": w.robbed,
            })
        })
        .collect();
    json!({
        "wins": wins,
        "deltas": r.deltas.to_vec(),
    })
}

fn event_json(e: &Event) -> Value {
    match *e {
        Event::Draw { seat, replacement } => json!({
            "type": "draw",
            "seat": seat,
            "replacement": replacement,
        }),
        Event::Bonus { seat, tile } => json!({
            "type": "bonus",
            "seat": seat,
            "tile": idx(tile),
        }),
        Event::Discard {
            seat,
            tile,
            from_hand,
        } => json!({
            "type": "discard",
            "seat": seat,
            "tile": idx(tile),
            "from_hand": from_hand,
        }),
        Event::Claim { seat, from, meld } => json!({
            "type": "claim",
            "seat": seat,
            "from": from,
            "meld": meld_json(&meld),
        }),
        Event::ConcealedKong { seat, tile } => json!({
            "type": "concealed_kong",
            "seat": seat,
            "tile": idx(tile),
        }),
        Event::AddedKong { seat, tile } => json!({
            "type": "added_kong",
            "seat": seat,
            "tile": idx(tile),
        }),
        Event::Win { seat } => json!({
            "type": "win",
            "seat": seat,
        }),
        Event::ExhaustiveDraw => json!({
            "type": "exhaustive_draw",
        }),
    }
}

fn observation_json(s: &State, seat: usize) -> Value {
    let hand: Vec<u32> = s.hand(seat).tiles().into_iter().map(idx).collect();
    let drawn = if s.current_player() == Some(seat) {
        s.last_drawn().map(idx)
    } else {
        None
    };
    let melds: Vec<Vec<Value>> = (0..4)
        .map(|p| s.melds(p).iter().map(meld_json).collect())
        .collect();
    let bonus: Vec<Vec<u32>> = (0..4).map(|p| bonus_tiles(s.bonus(p))).collect();
    let concealed_counts: Vec<usize> = (0..4).map(|p| s.concealed_count(p)).collect();
    let entries = s.river_entries();
    let river: Vec<(usize, u32, bool)> = entries
        .iter()
        .map(|r| (r.seat, idx(r.tile), r.claimed))
        .collect();
    let claim = s.claim_tile().map(|(t, from)| (idx(t), from));
    let liable: Vec<Option<usize>> = (0..4).map(|p| s.liable_for(p)).collect();
    let legal: Vec<u16> = if s.current_player() == Some(seat) {
        s.legal_actions_vec()
            .into_iter()
            .map(Action::code)
            .collect()
    } else {
        Vec::new()
    };
    let unseen = s.unseen(seat).0.to_vec();

    json!({
        "seat": seat,
        "phase": s.phase_name(),
        "current_player": s.current_player(),
        "turn": s.turn(),
        "wall_remaining": s.wall_remaining(),
        "hand": hand,
        "last_drawn": drawn,
        "melds": melds,
        "bonus": bonus,
        "concealed_counts": concealed_counts,
        "river": river,
        "claim": claim,
        "liable": liable,
        "legal": legal,
        "unseen": unseen,
    })
}

fn target_json(t: &Target) -> Value {
    let plan = match t.plan {
        SuitPlan::Mixed => "mixed".to_string(),
        SuitPlan::HalfFlush(s) => format!("half_flush_{}", s.to_char()),
        SuitPlan::FullFlush(s) => format!("full_flush_{}", s.to_char()),
        SuitPlan::Honours => "honours".to_string(),
        SuitPlan::Orphans => "orphans".to_string(),
    };
    let structure = match t.structure {
        Structure::Any => "any",
        Structure::AllPungs => "all_pungs",
        Structure::AllChows => "all_chows",
    };
    let pungs: Vec<u32> = t.pungs.iter().map(|x| idx(*x)).collect();
    json!({
        "plan": plan,
        "structure": structure,
        "pungs": pungs,
        "faan": t.faan,
        "limit": t.limit,
    })
}

fn hk_waits_for_counts(
    counts: &TileCounts,
    melds: &[Meld],
    seat: usize,
    bonus: u8,
    rules: &RuleSet,
    unseen: &TileCounts,
) -> Vec<Value> {
    if counts.total() as usize + 3 * melds.len() != 13 {
        return Vec::new();
    }
    if !melds.is_empty() && shanten(counts, melds.len()) != 0 {
        return Vec::new();
    }
    let mut out = Vec::new();
    for t in Tile::all_kinds() {
        if counts[t] >= 4 {
            continue;
        }
        let mut c2 = *counts;
        c2.add(t);
        let ctx_claim = WinContext {
            seat,
            win_tile: Some(t),
            self_drawn: false,
            bonus,
            ..WinContext::default()
        };
        let ctx_self = WinContext {
            seat,
            win_tile: Some(t),
            self_drawn: true,
            bonus,
            ..WinContext::default()
        };
        let sc_claim = score_win(&c2, melds, &ctx_claim, rules);
        let sc_self = score_win(&c2, melds, &ctx_self, rules);
        let can_claim =
            !rules.self_draw_only && sc_claim.as_ref().is_some_and(|s| s.meets_minimum(rules));
        let can_self = sc_self.as_ref().is_some_and(|s| s.meets_minimum(rules));
        if can_claim || can_self {
            let left = unseen[t] as u32;
            let faan = if can_claim {
                sc_claim.as_ref().map(|s| s.faan).unwrap_or(0)
            } else {
                sc_self.as_ref().map(|s| s.faan).unwrap_or(0)
            };
            out.push(json!({
                "tile": idx(t),
                "label": tile_chinese(t.index() as usize),
                "left": left,
                "faan": faan,
                "self_only": !can_claim,
            }));
        }
    }
    out
}

fn hk_waits_json(st: &State, seat: usize, rules: &RuleSet) -> (Value, Value) {
    if st.is_terminal() {
        return (json!([]), json!({}));
    }
    let unseen = st.unseen(seat);
    let hand = st.hand(seat);
    let melds = st.melds(seat);
    let bonus = st.bonus(seat);
    let total = hand.total() as usize + 3 * melds.len();
    if total == 13 {
        let waits = hk_waits_for_counts(hand, melds, seat, bonus, rules, &unseen);
        (json!(waits), json!({}))
    } else if total == 14 {
        let mut map = serde_json::Map::new();
        for d in Tile::all_kinds() {
            if hand[d] == 0 {
                continue;
            }
            let mut after = *hand;
            after.remove(d);
            let w = hk_waits_for_counts(&after, melds, seat, bonus, rules, &unseen);
            if !w.is_empty() {
                map.insert(idx(d).to_string(), json!(w));
            }
        }
        (json!([]), Value::Object(map))
    } else {
        (json!([]), json!({}))
    }
}

fn view_json(s: &Session) -> Value {
    match &s.state {
        GameState::Hk(st) => {
            let obs = observation_json(st, s.human);
            let flower = st.phase_name() == "flower";
            let legal_codes: Vec<u16> = if st.current_player() == Some(s.human) {
                st.legal_actions_vec()
                    .into_iter()
                    .map(Action::code)
                    .collect()
            } else {
                Vec::new()
            };
            let legal: Vec<Value> = legal_codes
                .into_iter()
                .map(|a| {
                    let label = if flower {
                        match a {
                            34 => "食花糊".to_string(),
                            103 => "補花".to_string(),
                            _ => action_chinese(a),
                        }
                    } else {
                        action_chinese(a)
                    };
                    json!({ "action": a, "label": label })
                })
                .collect();

            let events_all = st.events();
            let start = events_all.len().saturating_sub(12);
            let events: Vec<Value> = events_all[start..].iter().map(event_json).collect();

            let result = st.result();
            let bot_to_act = !st.is_terminal() && st.current_player() != Some(s.human);
            let is_paomazai = s.rules.variant == "paomazai";
            let is_riichi = s.rules.variant == "riichi";
            let result_val = if result.is_some() {
                if is_paomazai {
                    paomazai::paomazai_result_json(st, &s.rules.horse_mode)
                } else if is_riichi {
                    riichi::riichi_result_json(st, s.seed)
                } else {
                    result.map(result_json).unwrap_or(Value::Null)
                }
            } else {
                Value::Null
            };
            let kong_deltas = if is_paomazai {
                json!(paomazai::kong_cash_deltas(st))
            } else {
                Value::Null
            };
            let horse_ev = if is_paomazai {
                let my_kongs = st
                    .melds(s.human)
                    .iter()
                    .filter(|m| m.kind == MeldKind::Kong)
                    .count();
                paomazai::horse_summary_json(s.human, my_kongs, &s.rules.horse_mode, &st.unseen(s.human))
            } else {
                Value::Null
            };
            let ruleset = s.rules.to_ruleset().unwrap_or_default();
            let (waits, discard_waits) = hk_waits_json(st, s.human, &ruleset);

            let mut out = json!({
                "id": s.id,
                "seed": s.seed,
                "level": s.level,
                "human": s.human,
                "tag": Value::Null,
                "opponents": s.bot_spec,
                "benchmark_index": Value::Null,
                "rules": s.rules,
                "observation": obs,
                "legal": legal,
                "bot_to_act": bot_to_act,
                "events": events,
                "result": result_val,
                "kong_deltas": kong_deltas,
                "horse_ev": horse_ev,
                "waits": waits,
                "discard_waits": discard_waits,
            });

            if result.is_some() {
                let hands: Vec<Vec<u32>> = (0..4)
                    .map(|p| st.hand(p).tiles().into_iter().map(idx).collect())
                    .collect();
                out.as_object_mut()
                    .unwrap()
                    .insert("hands".to_string(), json!(hands));
            }
            out
        }
        GameState::Taiwan(tw) => {
            let obs = tw.observation_json(s.human);
            let legal_codes: Vec<u16> = if tw.current == Some(s.human) {
                tw.legal_actions()
            } else {
                Vec::new()
            };
            let legal: Vec<Value> = legal_codes
                .into_iter()
                .map(|a| json!({ "action": a, "label": action_chinese(a) }))
                .collect();
            let start = tw.events.len().saturating_sub(12);
            let events: Vec<Value> = tw.events[start..].to_vec();
            let bot_to_act = !tw.is_terminal() && tw.current != Some(s.human);
            let (waits, discard_waits) = tw.waits_json(s.human);
            let mut out = json!({
                "id": s.id,
                "seed": s.seed,
                "level": s.level,
                "human": s.human,
                "tag": Value::Null,
                "opponents": s.bot_spec,
                "benchmark_index": Value::Null,
                "rules": s.rules,
                "observation": obs,
                "legal": legal,
                "bot_to_act": bot_to_act,
                "events": events,
                "result": tw.result.clone().unwrap_or(Value::Null),
                "waits": waits,
                "discard_waits": discard_waits,
            });
            if tw.result.is_some() {
                let hands: Vec<Vec<u32>> = (0..4)
                    .map(|p| tw.hands[p].tiles().into_iter().map(idx).collect())
                    .collect();
                out.as_object_mut()
                    .unwrap()
                    .insert("hands".to_string(), json!(hands));
            }
            out
        }
        GameState::TwoPlayer(tp) => {
            let viewer = s.human.min(1);
            let obs = tp.observation_json(viewer);
            let legal_codes: Vec<u16> = if tp.current == Some(viewer) {
                tp.legal_actions()
            } else {
                Vec::new()
            };
            let legal: Vec<Value> = legal_codes
                .into_iter()
                .map(|a| json!({ "action": a, "label": action_chinese(a) }))
                .collect();
            let start = tp.events.len().saturating_sub(12);
            let events: Vec<Value> = tp.events[start..].to_vec();
            let bot_to_act = !tp.is_terminal() && tp.current != Some(viewer);
            let (waits, discard_waits) = tp.waits_json(viewer);
            let mut out = json!({
                "id": s.id,
                "seed": s.seed,
                "level": s.level,
                "human": viewer,
                "tag": Value::Null,
                "opponents": s.bot_spec,
                "benchmark_index": Value::Null,
                "rules": s.rules,
                "observation": obs,
                "legal": legal,
                "bot_to_act": bot_to_act,
                "events": events,
                "result": tp.result_json(),
                "waits": waits,
                "discard_waits": discard_waits,
            });
            if tp.result.is_some() {
                let hands: Vec<Vec<u32>> = (0..4)
                    .map(|p| {
                        if p < 2 {
                            tp.hands[p].tiles().into_iter().map(idx).collect()
                        } else {
                            Vec::new()
                        }
                    })
                    .collect();
                out.as_object_mut()
                    .unwrap()
                    .insert("hands".to_string(), json!(hands));
            }
            out
        }
    }
}

fn view_json_for_seat(s: &Session, seat: usize) -> Value {
    let mut temp_human = s.human;
    let _ = temp_human;
    match &s.state {
        GameState::Hk(st) => {
            let obs = observation_json(st, seat);
            let flower = st.phase_name() == "flower";
            let legal_codes: Vec<u16> = if st.current_player() == Some(seat) {
                st.legal_actions_vec().into_iter().map(Action::code).collect()
            } else {
                Vec::new()
            };
            let legal: Vec<Value> = legal_codes
                .into_iter()
                .map(|a| {
                    let label = if flower {
                        match a {
                            34 => "食花糊".to_string(),
                            103 => "補花".to_string(),
                            _ => action_chinese(a),
                        }
                    } else {
                        action_chinese(a)
                    };
                    json!({ "action": a, "label": label })
                })
                .collect();
            let events_all = st.events();
            let start = events_all.len().saturating_sub(12);
            let events: Vec<Value> = events_all[start..].iter().map(event_json).collect();
            let is_paomazai = s.rules.variant == "paomazai";
            let is_riichi = s.rules.variant == "riichi";
            let result_val = if st.result().is_some() {
                if is_paomazai {
                    paomazai::paomazai_result_json(st, &s.rules.horse_mode)
                } else if is_riichi {
                    riichi::riichi_result_json(st, s.seed)
                } else {
                    st.result().map(result_json).unwrap_or(Value::Null)
                }
            } else {
                Value::Null
            };
            let (waits, discard_waits) = hk_waits_json(st, seat, st.rules());
            let mut out = json!({
                "id": s.id,
                "seed": s.seed,
                "level": s.level,
                "human": seat,
                "tag": Value::Null,
                "opponents": s.bot_spec,
                "benchmark_index": Value::Null,
                "rules": s.rules,
                "observation": obs,
                "legal": legal,
                "bot_to_act": !st.is_terminal() && st.current_player() != Some(seat),
                "events": events,
                "result": result_val,
                "waits": waits,
                "discard_waits": discard_waits,
            });
            if is_paomazai {
                let kd = paomazai::kong_cash_deltas(st);
                out.as_object_mut().unwrap().insert("kong_deltas".to_string(), json!(kd));
                let my_kongs = st.melds(seat).iter().filter(|m| m.kind == MeldKind::Kong).count();
                let hev = paomazai::horse_summary_json(seat, my_kongs, &s.rules.horse_mode, &st.unseen(seat));
                out.as_object_mut().unwrap().insert("horse_ev".to_string(), hev);
            }
            if st.result().is_some() {
                let hands: Vec<Vec<u32>> = (0..4)
                    .map(|p| st.hand(p).tiles().into_iter().map(idx).collect())
                    .collect();
                out.as_object_mut().unwrap().insert("hands".to_string(), json!(hands));
            }
            out
        }
        GameState::Taiwan(tw) => {
            let obs = tw.observation_json(seat);
            let legal_codes: Vec<u16> = if tw.current == Some(seat) { tw.legal_actions() } else { Vec::new() };
            let legal: Vec<Value> = legal_codes.into_iter().map(|a| json!({ "action": a, "label": action_chinese(a) })).collect();
            let start = tw.events.len().saturating_sub(12);
            let events: Vec<Value> = tw.events[start..].to_vec();
            let (waits, discard_waits) = tw.waits_json(seat);
            let mut out = json!({
                "id": s.id, "seed": s.seed, "level": s.level, "human": seat,
                "tag": Value::Null, "opponents": s.bot_spec, "benchmark_index": Value::Null,
                "rules": s.rules, "observation": obs, "legal": legal,
                "bot_to_act": !tw.is_terminal() && tw.current != Some(seat),
                "events": events, "result": tw.result.clone().unwrap_or(Value::Null),
                "waits": waits, "discard_waits": discard_waits,
            });
            if tw.result.is_some() {
                let hands: Vec<Vec<u32>> = (0..4).map(|p| tw.hands[p].tiles().into_iter().map(idx).collect()).collect();
                out.as_object_mut().unwrap().insert("hands".to_string(), json!(hands));
            }
            out
        }
        GameState::TwoPlayer(tp) => {
            let viewer = seat.min(1);
            let obs = tp.observation_json(viewer);
            let legal_codes: Vec<u16> = if tp.current == Some(viewer) { tp.legal_actions() } else { Vec::new() };
            let legal: Vec<Value> = legal_codes.into_iter().map(|a| json!({ "action": a, "label": action_chinese(a) })).collect();
            let start = tp.events.len().saturating_sub(12);
            let events: Vec<Value> = tp.events[start..].to_vec();
            let (waits, discard_waits) = tp.waits_json(viewer);
            let mut out = json!({
                "id": s.id, "seed": s.seed, "level": s.level, "human": viewer,
                "tag": Value::Null, "opponents": s.bot_spec, "benchmark_index": Value::Null,
                "rules": s.rules, "observation": obs, "legal": legal,
                "bot_to_act": !tp.is_terminal() && tp.current != Some(viewer),
                "events": events, "result": tp.result_json(),
                "waits": waits, "discard_waits": discard_waits,
            });
            if tp.result.is_some() {
                let hands: Vec<Vec<u32>> = (0..4)
                    .map(|p| if p < 2 { tp.hands[p].tiles().into_iter().map(idx).collect() } else { Vec::new() })
                    .collect();
                out.as_object_mut().unwrap().insert("hands".to_string(), json!(hands));
            }
            out
        }
    }
}

pub struct CoreEngine {
    sessions: HashMap<String, Session>,
    next_id: u64,
}

impl Default for CoreEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl CoreEngine {
    pub fn new() -> Self {
        Self {
            sessions: HashMap::new(),
            next_id: 1,
        }
    }

    pub fn meta(&self) -> Value {
        let mut patterns = serde_json::Map::new();
        for p in Pattern::ALL {
            patterns.insert(p.number().to_string(), json!(p.chinese()));
        }
        let tiles: Vec<String> = (0..42).map(tile_chinese).collect();
        json!({
            "levels": {
                "easy": { "label": "初級", "spec": "efficiency", "about": "只求快糊，不計番數" },
                "medium": { "label": "中級", "spec": "defensive", "about": "計番數，識防守" },
                "hard": { "label": "高級", "spec": "pimc:samples=96,candidates=4,ms=500", "about": "蒙地卡羅搜尋" },
            },
            "patterns": patterns,
            "tiles": tiles,
        })
    }

    pub fn new_game(&mut self, req_json: &str) -> Result<Value, String> {
        let req: NewGameReq =
            serde_json::from_str(req_json).map_err(|e| format!("invalid request: {e}"))?;
        let bot_spec = level_spec(&req.level)?.to_string();
        let seed = req.seed.unwrap_or(self.next_id.wrapping_mul(0x9E37_79B9_7F4A_7C15));
        let mut deal_rng = ChaCha8Rng::seed_from_u64(seed);
        let mut rules_dto = req.rules;
        let is_two_player = rules_dto.variant == "two_player";
        let human = match req.seat {
            Some(s) if s < (if is_two_player { 2 } else { 4 }) => s,
            Some(s) if is_two_player && s < 4 => s % 2,
            Some(_) => return Err("seat must be 0..3".to_string()),
            None => deal_rng.gen_range(0..(if is_two_player { 2 } else { 4 })),
        };

        let state = if rules_dto.variant == "taiwan" {
            GameState::Taiwan(taiwan::TaiwanState::new_deal(rules_dto.clone(), &mut deal_rng))
        } else if is_two_player {
            rules_dto.flowers = false;
            rules_dto.twelve_tile_liability = false;
            GameState::TwoPlayer(two_player::TwoPlayerState::new_deal(&rules_dto, &mut deal_rng))
        } else {
            if rules_dto.variant == "paomazai" {
                rules_dto.allow_chow = false;
                rules_dto.flowers = false;
                rules_dto.min_faan = 0;
                rules_dto.twelve_tile_liability = false;
            }
            let ruleset = rules_dto.to_ruleset()?;
            GameState::Hk(State::new_deal(ruleset, &mut deal_rng))
        };

        let id = format!("g{}", self.next_id);
        self.next_id += 1;

        let session = Session {
            id: id.clone(),
            seed,
            level: req.level,
            bot_spec,
            human,
            rules: rules_dto,
            state,
            rng: ChaCha8Rng::seed_from_u64(seed ^ 0x5EED),
            actions: Vec::new(),
            decisions: Vec::new(),
            review_cache: None,
        };
        let out = view_json(&session);
        // Keep memory bounded on mobile.
        if self.sessions.len() >= 8 {
            self.sessions.clear();
        }
        self.sessions.insert(id, session);
        Ok(out)
    }

    pub fn view_for_seat(&self, id: &str, seat: usize) -> Result<Value, String> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| "no such game".to_string())?;
        Ok(view_json_for_seat(s, seat))
    }

    pub fn act_as_seat(&mut self, id: &str, seat: usize, action: u16) -> Result<Value, String> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| "no such game".to_string())?;
        let before = s.state.clone();
        match &mut s.state {
            GameState::Hk(st) => {
                if st.current_player() != Some(seat) {
                    return Err("not your turn".to_string());
                }
                let a = Action::from_code(action)
                    .ok_or_else(|| format!("invalid action code {action}"))?;
                if !st.legal_actions_vec().contains(&a) {
                    return Err(format!("illegal action: {a}"));
                }
                st.apply(a);
            }
            GameState::Taiwan(tw) => {
                if tw.current != Some(seat) {
                    return Err("not your turn".to_string());
                }
                tw.apply(action)?;
            }
            GameState::TwoPlayer(tp) => {
                if tp.current != Some(seat) {
                    return Err("not your turn".to_string());
                }
                tp.apply(action)?;
            }
        }
        if seat == s.human {
            s.decisions.push(Decision {
                state: before,
                action,
            });
        }
        s.actions.push((seat, action));
        s.review_cache = None;
        Ok(view_json_for_seat(s, seat))
    }

    pub fn act(&mut self, id: &str, action: u16) -> Result<Value, String> {
        let seat = self
            .sessions
            .get(id)
            .ok_or_else(|| "no such game".to_string())?
            .human;
        self.act_as_seat(id, seat, action)
    }

    pub fn step(&mut self, id: &str) -> Result<Value, String> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| "no such game".to_string())?;
        match &mut s.state {
            GameState::Hk(st) => {
                let p = st
                    .current_player()
                    .ok_or_else(|| "hand is over".to_string())?;
                if p == s.human {
                    return Err("no bot to move".to_string());
                }
                let a = if s.rules.variant == "paomazai" {
                    let (best, _, _) = paomazai::evaluate_state(st, p, &s.rules.horse_mode);
                    best
                } else {
                    let agent = Agent::parse(&s.bot_spec)?;
                    let legal = st.legal_actions_vec();
                    agent.choose(st, &legal, &mut s.rng)
                };
                st.apply(a);
                s.actions.push((p, a.code()));
            }
            GameState::Taiwan(tw) => {
                let p = tw.current.ok_or_else(|| "hand is over".to_string())?;
                if p == s.human {
                    return Err("no bot to move".to_string());
                }
                let code = tw.choose_bot_action(&s.level, &mut s.rng);
                tw.apply(code)?;
                s.actions.push((p, code));
            }
            GameState::TwoPlayer(tp) => {
                let p = tp.current.ok_or_else(|| "hand is over".to_string())?;
                if p == s.human.min(1) {
                    return Err("no bot to move".to_string());
                }
                let code = tp.choose_bot_action();
                tp.apply(code)?;
                s.actions.push((p, code));
            }
        }
        Ok(view_json(s))
    }

    /// Step ONE bot move regardless of `s.human` (used by LAN Host when an AI fills an empty seat).
    pub fn step_any_bot(&mut self, id: &str) -> Result<Value, String> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| "no such game".to_string())?;
        match &mut s.state {
            GameState::Hk(st) => {
                let p = st.current_player().ok_or_else(|| "hand is over".to_string())?;
                let a = if s.rules.variant == "paomazai" {
                    let (best, _, _) = paomazai::evaluate_state(st, p, &s.rules.horse_mode);
                    best
                } else {
                    let agent = Agent::parse(&s.bot_spec)?;
                    let legal = st.legal_actions_vec();
                    agent.choose(st, &legal, &mut s.rng)
                };
                st.apply(a);
                s.actions.push((p, a.code()));
            }
            GameState::Taiwan(tw) => {
                let p = tw.current.ok_or_else(|| "hand is over".to_string())?;
                let code = tw.choose_bot_action(&s.level, &mut s.rng);
                tw.apply(code)?;
                s.actions.push((p, code));
            }
            GameState::TwoPlayer(tp) => {
                let p = tp.current.ok_or_else(|| "hand is over".to_string())?;
                let code = tp.choose_bot_action();
                tp.apply(code)?;
                s.actions.push((p, code));
            }
        }
        Ok(view_json(s))
    }

    pub fn hints(&self, id: &str, ms: u32) -> Result<Value, String> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| "no such game".to_string())?;
        match &s.state {
            GameState::Hk(st) => {
                if st.current_player() != Some(s.human) {
                    return Err("not your decision".to_string());
                }
                if s.rules.variant == "paomazai" {
                    let (_, moves, discards_json) =
                        paomazai::evaluate_state(st, s.human, &s.rules.horse_mode);
                    let d = Danger::estimate(st, s.human);
                    let danger_tiles: Vec<f64> = Tile::all_kinds().map(|t| d.tile(t)).collect();
                    let danger_threat: Vec<f64> = (0..4)
                        .map(|p| if p == s.human { 0.0 } else { d.threat(p) })
                        .collect();
                    let cur_sh = shanten(st.hand(s.human), st.melds(s.human).len());
                    let mut out = json!({
                        "solver": {
                            "seat": s.human,
                            "samples": 1,
                            "elapsed_ms": 1.0,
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
                    });
                    if st.phase_name() == "turn" {
                        out.as_object_mut()
                            .unwrap()
                            .insert("discards".to_string(), json!(discards_json));
                    }
                    return Ok(out);
                }
                let seed = s.actions.len() as u64;
                let config = PimcConfig {
                    samples: 600,
                    candidates: 6,
                    time_limit: Some(Duration::from_millis(ms as u64)),
                    seed,
                    ..PimcConfig::default()
                };
                let a = pimc(st, &config);
                let choice = a.choose(PimcConfig::default().z).code();

                let mut moves: Vec<Value> = a
                    .moves
                    .iter()
                    .map(|m| {
                        let code = m.action.code();
                        json!({
                            "action": code,
                            "text": m.action.to_string(),
                            "label": action_chinese(code),
                            "n": m.n,
                            "mean": m.mean,
                            "ci95": m.ci95,
                            "win_rate": m.win_rate,
                            "deal_in_rate": m.deal_in_rate,
                            "draw_rate": m.draw_rate,
                            "diff": m.diff,
                            "diff_se": m.diff_se,
                            "recommended": code == choice,
                        })
                    })
                    .collect();
                moves.sort_by_key(|m| !m["recommended"].as_bool().unwrap_or(false));

                let seat_view = SeatView::of(st, s.human);
                let fs = faan_shanten(&seat_view.hand_view(), &seat_view.rules);

                // In 3-faan HK Mahjong, when the hand's best plan is 混一色 (HalfFlush) and the player
                // still holds tiles from off-suits (2+ suits), prefer clearing off-suit tiles before
                // discarding honours (within PIMC sampling noise) — matches authentic HK 3-faan play!
                if s.rules.variant == "hk"
                    && st.rules().min_faan >= 3
                    && st.phase_name() == "turn"
                {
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
                            let top_is_honour = top_act >= 27 && top_act < 34;
                            if top_is_honour {
                                // Look for the strongest off-suit discard within PIMC noise (2.5 pts)
                                if let Some((best_off_idx, _)) = moves
                                    .iter()
                                    .enumerate()
                                    .filter(|(_, m)| {
                                        let act = m["action"].as_u64().unwrap_or(999) as u8;
                                        act < 27
                                            && (act / 9) != main_suit_idx
                                            && m["mean"].as_f64().unwrap_or(-999.0) >= best_mean - 2.5
                                    })
                                    .max_by(|(_, a), (_, b)| {
                                        a["mean"]
                                            .as_f64()
                                            .unwrap_or(-999.0)
                                            .partial_cmp(&b["mean"].as_f64().unwrap_or(-999.0))
                                            .unwrap_or(std::cmp::Ordering::Equal)
                                    })
                                {
                                    for m in &mut moves {
                                        if let Some(obj) = m.as_object_mut() {
                                            obj.insert("recommended".to_string(), json!(false));
                                        }
                                    }
                                    if let Some(obj) = moves[best_off_idx].as_object_mut() {
                                        obj.insert("recommended".to_string(), json!(true));
                                    }
                                    let chosen = moves.remove(best_off_idx);
                                    moves.insert(0, chosen);
                                }
                            }
                        }
                    }
                }

                let d = Danger::estimate(st, s.human);
                let danger_tiles: Vec<f64> = Tile::all_kinds().map(|t| d.tile(t)).collect();
                let danger_threat: Vec<f64> = (0..4)
                    .map(|p| if p == s.human { 0.0 } else { d.threat(p) })
                    .collect();

                let progress = json!({
                    "shanten": shanten(&seat_view.concealed, seat_view.melds.len()),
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
                });

                if st.phase_name() == "turn" {
                    let draws = st.wall_remaining() / 4;
                    let offense: HashMap<u32, Value> = solo_sim(&seat_view, draws, 120, seed)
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
                    let rows: Vec<Value> = discards(&seat_view.hand_view(), &seat_view.rules)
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
                Ok(out)
            }
            GameState::Taiwan(tw) => {
                if tw.current != Some(s.human) {
                    return Err("not your decision".to_string());
                }
                let (_, moves, discards_json) = tw.evaluate_moves(s.human);
                let cur_sh = taiwan::shanten_5(&tw.hands[s.human], tw.melds[s.human].len());
                let mut out = json!({
                    "solver": {
                        "seat": s.human,
                        "samples": 1,
                        "elapsed_ms": 2.0,
                        "moves": moves,
                    },
                    "danger": {
                        "tiles": vec![0.05; 34],
                        "threat": vec![0.0; 4],
                    },
                    "progress": {
                        "shanten": cur_sh,
                        "faan_shanten": cur_sh,
                        "target": Value::Null,
                    },
                });
                if tw.phase == "turn" {
                    out.as_object_mut()
                        .unwrap()
                        .insert("discards".to_string(), json!(discards_json));
                }
                Ok(out)
            }
            GameState::TwoPlayer(tp) => {
                let viewer = s.human.min(1);
                if tp.current != Some(viewer) {
                    return Err("not your decision".to_string());
                }
                Ok(tp.hints_json(viewer))
            }
        }
    }

    pub fn review(&mut self, id: &str) -> Result<Value, String> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| "no such game".to_string())?;
        let is_over = match &s.state {
            GameState::Hk(st) => st.is_terminal(),
            GameState::Taiwan(tw) => tw.is_terminal(),
            GameState::TwoPlayer(tp) => tp.is_terminal(),
        };
        if !is_over {
            return Err("the hand is not over".to_string());
        }
        if let Some(cached) = &s.review_cache {
            return Ok(cached.clone());
        }
        let mut items = Vec::new();
        for (i, d) in s.decisions.iter().enumerate() {
            match &d.state {
                GameState::Hk(st) => {
                    let legal = st.legal_actions_vec();
                    if legal.len() < 2 {
                        continue;
                    }
                    let config = PimcConfig {
                        samples: 200,
                        candidates: 8,
                        time_limit: Some(Duration::from_millis(500)),
                        seed: i as u64,
                        ..PimcConfig::default()
                    };
                    let a = pimc(st, &config);
                    let choice = a.choose(PimcConfig::default().z).code();

                    let mut best_json = Value::Null;
                    let mut best_diff = 0.0_f64;
                    let mut chosen_json = Value::Null;
                    let mut chosen_diff = None;

                    for m in &a.moves {
                        let code = m.action.code();
                        let mv = json!({
                            "action": code,
                            "text": m.action.to_string(),
                            "label": action_chinese(code),
                            "n": m.n,
                            "mean": m.mean,
                            "ci95": m.ci95,
                            "win_rate": m.win_rate,
                            "deal_in_rate": m.deal_in_rate,
                            "draw_rate": m.draw_rate,
                            "diff": m.diff,
                            "diff_se": m.diff_se,
                            "recommended": code == choice,
                        });
                        if code == choice {
                            best_json = mv.clone();
                            best_diff = m.diff;
                        }
                        if code == d.action {
                            chosen_json = mv;
                            chosen_diff = Some(m.diff);
                        }
                    }
                    let loss = chosen_diff.map(|cd| best_diff - cd);
                    items.push(json!({
                        "index": i,
                        "phase": st.phase_name(),
                        "observation": observation_json(st, s.human),
                        "chosen": d.action,
                        "chosen_label": action_chinese(d.action),
                        "best": best_json,
                        "chosen_stats": chosen_json,
                        "loss": loss,
                    }));
                }
                GameState::Taiwan(tw) => {
                    let legal = tw.legal_actions();
                    if legal.len() < 2 {
                        continue;
                    }
                    let (_, moves, _) = tw.evaluate_moves(s.human);
                    let best_json = moves.first().cloned().unwrap_or(Value::Null);
                    let chosen_json = moves
                        .iter()
                        .find(|m| m["action"].as_u64() == Some(d.action as u64))
                        .cloned()
                        .unwrap_or(Value::Null);
                    items.push(json!({
                        "index": i,
                        "phase": tw.phase,
                        "observation": tw.observation_json(s.human),
                        "chosen": d.action,
                        "chosen_label": action_chinese(d.action),
                        "best": best_json,
                        "chosen_stats": chosen_json,
                        "loss": Value::Null,
                    }));
                }
                GameState::TwoPlayer(tp) => {
                    let legal = tp.legal_actions();
                    if legal.len() < 2 {
                        continue;
                    }
                    let viewer = s.human.min(1);
                    let h = tp.hints_json(viewer);
                    let moves = h["solver"]["moves"].as_array().cloned().unwrap_or_default();
                    let best_json = moves.first().cloned().unwrap_or(Value::Null);
                    let chosen_json = moves
                        .iter()
                        .find(|m| m["action"].as_u64() == Some(d.action as u64))
                        .cloned()
                        .unwrap_or(Value::Null);
                    items.push(json!({
                        "index": i,
                        "phase": tp.phase,
                        "observation": tp.observation_json(viewer),
                        "chosen": d.action,
                        "chosen_label": action_chinese(d.action),
                        "best": best_json,
                        "chosen_stats": chosen_json,
                        "loss": Value::Null,
                    }));
                }
            }
        }
        let out = json!({ "decisions": items });
        s.review_cache = Some(out.clone());
        Ok(out)
    }

    /// Stateless real-table analyzer supporting `hk`, `paomazai` (碰槓牌), and `taiwan` (16張).
    pub fn analyze_live(&self, req_json: &str) -> Result<Value, String> {
        #[derive(Deserialize)]
        struct LiveReq {
            #[serde(default = "default_variant")]
            variant: String,
            hand: Vec<u32>,
            #[serde(default)]
            seen: Vec<u32>,
            #[serde(default = "default_min_faan")]
            min_faan: u8,
            #[serde(default)]
            seat_wind: usize,
            #[serde(default)]
            prevailing_wind: usize,
            #[serde(default)]
            flowers: u8,
            #[serde(default = "default_horse_mode")]
            horse_mode: String,
        }

        let req: LiveReq =
            serde_json::from_str(req_json).map_err(|e| format!("無效請求: {e}"))?;
        if req.variant == "taiwan" {
            return taiwan::analyze_live_taiwan(
                &req.hand,
                &req.seen,
                req.seat_wind.min(3),
                req.prevailing_wind.min(3),
                req.flowers as usize,
            );
        }
        if req.variant == "paomazai" {
            return paomazai::analyze_live_paomazai(&req.hand, &req.seen, req.seat_wind, &req.horse_mode);
        }
        let n = req.hand.len();
        let is_discard_turn = matches!(n, 5 | 8 | 11 | 14);
        let is_wait_check = matches!(n, 4 | 7 | 10 | 13);
        if !is_discard_turn && !is_wait_check {
            return Err(format!(
                "手牌張數需要係 14/11/8/5 隻（出牌計算）或 13/10/7/4 隻（睇叫糊），目前有 {n} 隻"
            ));
        }

        let mut hand_counts = TileCounts::new();
        for &t in &req.hand {
            if t >= 34 {
                return Err(format!("手牌唔可以包含花牌或無效牌 ({t})"));
            }
            hand_counts.add(Tile::from_index(t as u8));
        }

        let mut taken = hand_counts;
        for &t in &req.seen {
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

        let mut rules = RuleSet::default();
        rules.min_faan = if req.variant == "paomazai" {
            0
        } else {
            req.min_faan.min(10)
        };
        rules.allow_chow = req.variant != "paomazai";
        rules.prevailing_wind = req.prevailing_wind.min(3);

        let seat = req.seat_wind.min(3);
        // Represent flower count as lowest `flowers` bits in the 8-bit bonus mask.
        let bonus_mask: u8 = if req.flowers >= 8 {
            0xFF
        } else {
            (1u8 << req.flowers).wrapping_sub(1)
        };
        let melds_count = if is_discard_turn {
            (13 - (n - 1)) / 3
        } else {
            (13 - n) / 3
        };
        // Synthesize dummy neutral melds when concealed hand has < 13 tiles so shanten/faan_shanten
        // knows the right meld count.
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

        // If the user selected a complete winning hand (e.g. 14 tiles forming 4 melds + 1 pair, or 十三么),
        // score it immediately and return the full Faan breakdown for both Self-Draw & Discard Win!
        if is_discard_turn {
            let win_tile = req.hand.last().map(|&x| Tile::from_index(x as u8));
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
                let is_riichi = req.variant == "riichi";
                return Ok(json!({
                    "mode": "win",
                    "shanten": -1,
                    "faan_shanten": -1,
                    "target": Value::Null,
                    "seen_count": req.seen.len(),
                    "best": Value::Null,
                    "discards": [],
                    "win": {
                        "unit": if is_riichi { "飜" } else { "番" },
                        "min_faan": rules.min_faan,
                        "self_drawn": if is_riichi {
                            riichi::format_riichi_live_win(&hand_counts, &dummy_melds, &s_self, &rules)
                        } else {
                            fmt_score(&s_self)
                        },
                        "discard_win": if is_riichi {
                            riichi::format_riichi_live_win(&hand_counts, &dummy_melds, &s_claim, &rules)
                        } else {
                            fmt_score(&s_claim)
                        },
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
                "seen_count": req.seen.len(),
                "best": Value::Null,
                "discards": [],
            }));
        }

        // Discard turn (5/8/11/14 tiles): compute faan-aware discard table + exact useful tiles.
        let mut rows = discards(&hv, &rules);
        rows.sort_by_key(|r| {
            (
                r.faan_shanten,
                std::cmp::Reverse(r.faan_ukeire),
                r.shanten,
                std::cmp::Reverse(r.ukeire),
                r.tile.index(),
            )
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
            discard_items.push(json!({
                "tile": r.tile.index() as u32,
                "label": tile_chinese(r.tile.index() as usize),
                "shanten": r.shanten,
                "ukeire": r.ukeire,
                "faan_shanten": r.faan_shanten,
                "faan_ukeire": r.faan_ukeire,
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
            "seen_count": req.seen.len(),
            "best": best,
            "discards": discard_items,
        }))
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
pub struct WebEngine {
    inner: CoreEngine,
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
impl WebEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WebEngine {
        WebEngine {
            inner: CoreEngine::new(),
        }
    }

    pub fn meta(&self) -> String {
        self.inner.meta().to_string()
    }

    pub fn new_game(&mut self, req_json: &str) -> Result<String, JsValue> {
        self.inner
            .new_game(req_json)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn act(&mut self, id: &str, action: u16) -> Result<String, JsValue> {
        self.inner
            .act(id, action)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn step(&mut self, id: &str) -> Result<String, JsValue> {
        self.inner
            .step(id)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn hints(&self, id: &str, ms: u32) -> Result<String, JsValue> {
        self.inner
            .hints(id, ms)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn review(&mut self, id: &str) -> Result<String, JsValue> {
        self.inner
            .review(id)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn analyze_live(&self, req_json: &str) -> Result<String, JsValue> {
        self.inner
            .analyze_live(req_json)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn view_for_seat(&self, id: &str, seat: usize) -> Result<String, JsValue> {
        self.inner
            .view_for_seat(id, seat)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn act_as_seat(&mut self, id: &str, seat: usize, action: u16) -> Result<String, JsValue> {
        self.inner
            .act_as_seat(id, seat, action)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn step_any_bot(&mut self, id: &str) -> Result<String, JsValue> {
        self.inner
            .step_any_bot(id)
            .map(|v| v.to_string())
            .map_err(|e| JsValue::from_str(&e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_smoke_flow() {
        let mut engine = CoreEngine::new();
        let meta = engine.meta();
        assert_eq!(meta["tiles"].as_array().unwrap().len(), 42);

        let view = engine
            .new_game(r#"{"level":"medium","seat":0,"seed":42}"#)
            .unwrap();
        let id = view["id"].as_str().unwrap().to_string();

        // Step bots if needed until human's turn
        let mut cur = view;
        while cur["bot_to_act"].as_bool().unwrap() {
            cur = engine.step(&id).unwrap();
        }
        assert!(!cur["result"].is_object());
        let hints = engine.hints(&id, 200).unwrap();
        assert!(!hints["solver"]["moves"].as_array().unwrap().is_empty());
    }

    #[test]
    fn live_analyzer_respects_table_discards() {
        let engine = CoreEngine::new();
        // 1m 2m 3m, 4m 5m 6m, 7m 8m 9m, 2p 3p, 5p 5p, E(27) -> best discard is E(27)
        let res = engine
            .analyze_live(r#"{"hand":[0,1,2,3,4,5,6,7,8,10,11,13,13,27],"seen":[9,9,9,9],"min_faan":0}"#)
            .unwrap();
        assert_eq!(res["mode"], "discard");
        assert_eq!(res["best"]["tile"], 27);
        // 1p(9) has 4 copies seen on table, so only 4p(12) remains in useful (4 copies)
        assert_eq!(res["best"]["ukeire"], 4);
    }

    #[test]
    fn paomazai_never_offers_chow() {
        let mut engine = CoreEngine::new();
        let view = engine
            .new_game(r#"{"level":"medium","seat":0,"seed":7,"rules":{"variant":"paomazai"}}"#)
            .unwrap();
        let id = view["id"].as_str().unwrap().to_string();
        assert_eq!(view["rules"]["allow_chow"], false);
        assert_eq!(view["rules"]["min_faan"], 0);
        // Play 40 steps and verify no chow action (>= 107) ever appears
        let mut cur = view;
        for _ in 0..40 {
            if cur["result"].is_object() {
                break;
            }
            if cur["bot_to_act"].as_bool().unwrap() {
                cur = engine.step(&id).unwrap();
            } else {
                let legal = cur["legal"].as_array().unwrap();
                for l in legal {
                    let code = l["action"].as_u64().unwrap();
                    assert!(code < 107, "Paomazai must not allow chow action {code}");
                }
                let a = legal[0]["action"].as_u64().unwrap() as u16;
                cur = engine.act(&id, a).unwrap();
            }
        }
    }

    #[test]
    fn taiwan_16_tile_game_and_live_analyzer() {
        let mut engine = CoreEngine::new();
        let view = engine
            .new_game(r#"{"level":"medium","seat":0,"seed":11,"rules":{"variant":"taiwan","flowers":true,"min_faan":0}}"#)
            .unwrap();
        let id = view["id"].as_str().unwrap().to_string();
        // Dealer (seat 0) starts with 17 tiles!
        assert_eq!(view["observation"]["hand"].as_array().unwrap().len(), 17);
        let hints = engine.hints(&id, 100).unwrap();
        assert!(!hints["solver"]["moves"].as_array().unwrap().is_empty());

        // Live analyzer with 17 tiles (5 melds + 1 pair - 1 stray East):
        // 123m 456m 789m 123p 45p 77s + E(27) -> discard E(27), ready waiting on 3p/6p!
        let live = engine
            .analyze_live(r#"{"variant":"taiwan","hand":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,24,24,27],"seen":[]}"#)
            .unwrap();
        assert_eq!(live["mode"], "discard");
        assert_eq!(live["best"]["tile"], 27);
        assert_eq!(live["best"]["shanten"], 0);
    }

    #[test]
    fn paomazai_cuts_dead_honour_first() {
        let engine = CoreEngine::new();
        // Hand (14): 234m, 567p, 34s, 66s, 1s(18), E(27, seen twice on table), S(28, fresh), 8m(7)
        // Best discard MUST be E(27) (dead lone honour already discarded by opponents),
        // followed by S(28) (fresh lone honour), BEFORE 1s(18) or 8m(7)!
        let res = engine
            .analyze_live(r#"{"variant":"paomazai","hand":[1,2,3,13,14,15,20,21,23,23,18,27,28,7],"seen":[27,27]}"#)
            .unwrap();
        assert_eq!(res["mode"], "discard");
        assert_eq!(res["best"]["tile"], 27, "Should discard dead lone East (27) first: {res}");
        let discards = res["discards"].as_array().unwrap();
        assert_eq!(discards[1]["tile"], 28, "Second choice should be fresh lone South (28)");
    }

    #[test]
    fn hk_waits_detect_flush_and_thirteen_orphans() {
        let mut rules = RuleSet::default();
        rules.min_faan = 3;
        let mut unseen = TileCounts::default();
        for t in Tile::all_kinds() {
            for _ in 0..2 {
                unseen.add(t);
            }
        }
        // Thirteen orphans 13-way wait: 1m(0),9m(8),1p(9),9p(17),1s(18),9s(26),E(27)..R(33)
        let mut orphans = TileCounts::default();
        for idx in [0u8, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33] {
            orphans.add(Tile::from_index(idx));
        }
        let w = hk_waits_for_counts(&orphans, &[], 0, 0, &rules, &unseen);
        assert_eq!(w.len(), 13, "13-way Thirteen Orphans should list all 13 waits");
        assert_eq!(w[0]["left"], 2);
        assert_eq!(w[0]["self_only"], false);
    }

    #[test]
    fn two_player_mahjong_full_hand() {
        let mut engine = CoreEngine::new();
        let view = engine
            .new_game(r#"{"level":"medium","seat":0,"seed":99,"rules":{"variant":"two_player","min_faan":0}}"#)
            .unwrap();
        let id = view["id"].as_str().unwrap().to_string();
        assert_eq!(view["observation"]["hand"].as_array().unwrap().len(), 14);
        assert_eq!(view["observation"]["wall_remaining"], 37); // 64 - 14 - 13 = 37
        // Verify multi-seat view hides seat 0's hand from seat 1
        let v1 = engine.view_for_seat(&id, 1).unwrap();
        assert_eq!(v1["human"], 1);
        assert_eq!(v1["observation"]["hand"].as_array().unwrap().len(), 13);
        let mut cur = view;
        for _ in 0..120 {
            if cur["result"].is_object() {
                break;
            }
            if cur["bot_to_act"].as_bool().unwrap() {
                cur = engine.step(&id).unwrap();
            } else {
                let legal = cur["legal"].as_array().unwrap();
                let a = legal[0]["action"].as_u64().unwrap() as u16;
                cur = engine.act(&id, a).unwrap();
            }
        }
        assert!(cur["result"].is_object(), "2-player hand should finish cleanly");
    }

    #[test]
    fn live_analyzer_scores_winning_hand_with_faan_breakdown() {
        let engine = CoreEngine::new();
        // Pure flush (清一色 7番) + All chows (平糊 1番) + Concealed (門清 1番) + Self-draw (自摸 1番):
        // 123m 456m 789m 234m 55m
        let res = engine
            .analyze_live(r#"{"variant":"hk","hand":[0,1,2,3,4,5,6,7,8,1,2,3,4,4],"seen":[],"min_faan":3,"flowers":0}"#)
            .unwrap();
        assert_eq!(res["mode"], "win");
        let self_win = &res["win"]["self_drawn"];
        assert!(self_win["faan"].as_u64().unwrap() >= 9, "Expected >= 9 faan for concealed pure flush: {res}");
        let pats = self_win["patterns"].as_array().unwrap();
        assert!(
            pats.iter().any(|p| p["name"] == "清一色" && p["faan"] == 7),
            "Expected 清一色 7番 in breakdown: {pats:?}"
        );
    }
}

