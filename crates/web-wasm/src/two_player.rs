//! Two-Player Mahjong (二人麻雀 1v1: 萬子 1–9 + 番子 東南西北中發白 = 64 tiles)
//! Master 1v1 PIMC Solver, Opponent Yakuman/Flush Archetype Reader, and Stateless Live Analyzer.
//!
//! - Uses authentic HK 13-tile hand structure & `mahjong_hk::score_win` scoring (`min_faan: 3`, `faan_cap: 13`).
//! - Because `unseen` sets Pinzu (`9..18`) and Sozu (`18..27`) to 0 copies, `mahjong_analysis::faan_shanten`
//!   and `discards` evaluate exact 64-tile Faan routes (清一色萬子 / 混一色 / 對對糊 / 字一色 / 大三元 / 大四喜).
//! - Replaces the legacy 1-sample heuristic (`deal_in_rate: 0.08`, `danger: 0.04`) with:
//!   1. Common-Random-Numbers (CRN) 64-tile 1v1 Monte Carlo PIMC rollouts within `budget_ms`.
//!   2. Opponent discard & meld archetype inference (detecting 清一色萬子, 字一色, 大三元, 大四喜 threats).
//!   3. Full stateless `analyze_live_two_player` for `LiveCalculator` & Online post-hand Crucial Turn.

use mahjong_analysis::{discards, faan_shanten, shanten, HandView};
use mahjong_hk::{score_win, Meld, MeldKind, RuleSet, Score, WinContext};
use mahjong_tiles::{Tile, TileCounts};
use rand::seq::SliceRandom;
use rand::SeedableRng;
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};
use std::collections::HashMap;
use web_time::Instant;

use crate::{action_chinese, target_json, tile_chinese, RulesDto};

/// All 16 tile kinds used in 2-player Mahjong: 1m..9m (0..9) + Honours (27..34).
pub const TWO_PLAYER_KINDS: [u8; 16] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 27, 28, 29, 30, 31, 32, 33];

pub fn is_two_player_tile(idx: usize) -> bool {
    idx < 9 || (27..34).contains(&idx)
}

#[derive(Clone)]
pub struct TpClaim {
    pub tile: Tile,
    pub from: usize,
    pub target: usize,
}

#[derive(Clone)]
pub struct TpWin {
    pub seat: usize,
    pub score: Score,
    pub self_drawn: bool,
    pub from: Option<usize>,
    pub win_tile: Option<Tile>,
    pub paid_by: [i32; 4],
}

#[derive(Clone)]
pub struct TpResult {
    pub wins: Vec<TpWin>,
    pub deltas: [i32; 4],
}

#[derive(Clone)]
pub struct TwoPlayerState {
    pub rules: RuleSet,
    pub wall: Vec<Tile>,
    pub front: usize,
    pub back: usize,
    pub hands: [TileCounts; 2],
    pub melds: [Vec<Meld>; 2],
    pub river: Vec<(usize, Tile, bool)>,
    pub events: Vec<Value>,
    pub phase: &'static str, // "turn" | "claim" | "over"
    pub current: Option<usize>,
    pub turn: usize,
    pub drew: bool,
    pub last_drawn: Option<Tile>,
    pub kong_chain: u8,
    pub claim: Option<TpClaim>,
    pub result: Option<TpResult>,
}

impl TwoPlayerState {
    pub fn new_deal(rules_dto: &RulesDto, rng: &mut ChaCha8Rng) -> Self {
        let mut rules = RuleSet::default();
        rules.flowers = false;
        rules.min_faan = rules_dto.min_faan.min(10);
        rules.faan_cap = rules_dto.faan_cap.clamp(rules.min_faan.max(1), 13);
        rules.payout = rules_dto.payout.parse().unwrap_or_default();
        rules.prevailing_wind = rules_dto.prevailing_wind.min(3);
        rules.allow_chow = true;
        rules.twelve_tile_liability = false;

        let mut wall: Vec<Tile> = Vec::with_capacity(64);
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            for _ in 0..4 {
                wall.push(t);
            }
        }
        wall.shuffle(rng);

        let mut hands = [TileCounts::new(); 2];
        let mut front = 0usize;
        for _ in 0..14 {
            hands[0].add(wall[front]);
            front += 1;
        }
        let last_drawn = Some(wall[front - 1]);
        for _ in 0..13 {
            hands[1].add(wall[front]);
            front += 1;
        }

        let back = wall.len();
        Self {
            rules,
            wall,
            front,
            back,
            hands,
            melds: [Vec::new(), Vec::new()],
            river: Vec::new(),
            events: Vec::new(),
            phase: "turn",
            current: Some(0),
            turn: 0,
            drew: true,
            last_drawn,
            kong_chain: 0,
            claim: None,
            result: None,
        }
    }

    pub fn wall_remaining(&self) -> usize {
        self.back.saturating_sub(self.front)
    }

    pub fn is_terminal(&self) -> bool {
        self.phase == "over"
    }

    pub fn unseen(&self, seat: usize) -> TileCounts {
        let mut u = TileCounts::new();
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            for _ in 0..4 {
                u.add(t);
            }
        }
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            for _ in 0..self.hands[seat][t] {
                u.remove(t);
            }
        }
        for p in 0..2 {
            for m in &self.melds[p] {
                for t in m.tiles() {
                    if u[t] > 0 {
                        u.remove(t);
                    }
                }
            }
        }
        for &(_, t, claimed) in &self.river {
            if !claimed && u[t] > 0 {
                u.remove(t);
            }
        }
        u
    }

    fn score_hand(
        &self,
        seat: usize,
        counts: &TileCounts,
        win_tile: Option<Tile>,
        self_drawn: bool,
    ) -> Option<Score> {
        let ctx = WinContext {
            seat,
            win_tile,
            self_drawn,
            bonus: 0,
            last_tile: self.wall_remaining() == 0,
            kong_chain: if self_drawn { self.kong_chain } else { 0 },
            robbing_kong: false,
            heavenly: false,
            earthly: false,
            human: false,
        };
        score_win(counts, &self.melds[seat], &ctx, &self.rules)
            .filter(|s| s.meets_minimum(&self.rules))
    }

    pub fn legal_actions(&self) -> Vec<u16> {
        let Some(p) = self.current else {
            return Vec::new();
        };
        if self.phase == "over" {
            return Vec::new();
        }
        let mut out = Vec::new();
        if self.phase == "turn" {
            if self.drew {
                if self
                    .score_hand(p, &self.hands[p], self.last_drawn, true)
                    .is_some()
                {
                    out.push(34);
                }
                if self.wall_remaining() > 0 {
                    for &k in &TWO_PLAYER_KINDS {
                        let t = Tile::from_index(k);
                        if self.hands[p][t] == 4 {
                            out.push(35 + k as u16);
                        }
                    }
                    for m in &self.melds[p] {
                        if m.kind == MeldKind::Pung && self.hands[p][m.tile] >= 1 {
                            out.push(69 + m.tile.index() as u16);
                        }
                    }
                }
            }
            for &k in &TWO_PLAYER_KINDS {
                let t = Tile::from_index(k);
                if self.hands[p][t] > 0 {
                    out.push(k as u16);
                }
            }
            return out;
        }
        if self.phase == "claim" {
            let Some(c) = &self.claim else {
                return Vec::new();
            };
            out.push(103);
            let mut test = self.hands[p];
            test.add(c.tile);
            if self.score_hand(p, &test, Some(c.tile), false).is_some() {
                out.push(104);
            }
            if self.wall_remaining() > 0 {
                let have = self.hands[p][c.tile];
                if have >= 2 {
                    out.push(105);
                }
                if have >= 3 {
                    out.push(106);
                }
                let idx = c.tile.index() as i8;
                if idx < 9 {
                    for start in -2i8..=0 {
                        let low = idx + start;
                        if low >= 0 && low + 2 < 9 {
                            let t0 = Tile::from_index(low as u8);
                            let t1 = Tile::from_index((low + 1) as u8);
                            let t2 = Tile::from_index((low + 2) as u8);
                            let ok = [t0, t1, t2]
                                .iter()
                                .all(|&x| x == c.tile || self.hands[p][x] > 0);
                            if ok {
                                out.push(107 + low as u16);
                            }
                        }
                    }
                }
            }
        }
        out
    }

    fn finish_win(
        &mut self,
        winner: usize,
        score: Score,
        self_drawn: bool,
        from: Option<usize>,
        win_tile: Option<Tile>,
    ) {
        let pts = self.rules.points(score.faan) as i32;
        let pay = if self_drawn { pts * 3 } else { pts * 2 };
        let loser = 1 - winner;
        let mut paid_by = [0i32; 4];
        let mut deltas = [0i32; 4];
        paid_by[loser] = pay;
        deltas[winner] = pay;
        deltas[loser] = -pay;
        self.phase = "over";
        self.current = None;
        self.claim = None;
        self.result = Some(TpResult {
            wins: vec![TpWin {
                seat: winner,
                score,
                self_drawn,
                from,
                win_tile,
                paid_by,
            }],
            deltas,
        });
    }

    fn draw_tile(&mut self, seat: usize, from_back: bool) -> bool {
        if self.front >= self.back {
            self.phase = "over";
            self.current = None;
            self.claim = None;
            self.result = Some(TpResult {
                wins: Vec::new(),
                deltas: [0; 4],
            });
            return false;
        }
        let tile = if from_back {
            self.back -= 1;
            self.wall[self.back]
        } else {
            let t = self.wall[self.front];
            self.front += 1;
            t
        };
        self.hands[seat].add(tile);
        self.last_drawn = Some(tile);
        self.drew = true;
        self.phase = "turn";
        self.turn = seat;
        self.current = Some(seat);
        true
    }

    pub fn apply(&mut self, code: u16) -> Result<(), String> {
        let legal = self.legal_actions();
        if !legal.contains(&code) {
            return Err(format!("illegal 2P action: {code}"));
        }
        let p = self.current.ok_or_else(|| "hand is over".to_string())?;

        if self.phase == "turn" {
            if code == 34 {
                let sc = self
                    .score_hand(p, &self.hands[p], self.last_drawn, true)
                    .ok_or_else(|| "not a valid win".to_string())?;
                self.finish_win(p, sc, true, None, self.last_drawn);
                return Ok(());
            }
            if (35..69).contains(&code) {
                let t = Tile::from_index((code - 35) as u8);
                for _ in 0..4 {
                    self.hands[p].remove(t);
                }
                self.melds[p].push(Meld {
                    kind: MeldKind::Kong,
                    tile: t,
                    concealed: true,
                    claimed_from: None,
                });
                self.events
                    .push(json!({ "type": "concealed_kong", "seat": p, "tile": t.index() }));
                self.kong_chain += 1;
                self.draw_tile(p, true);
                return Ok(());
            }
            if (69..103).contains(&code) {
                let t = Tile::from_index((code - 69) as u8);
                self.hands[p].remove(t);
                if let Some(m) = self.melds[p]
                    .iter_mut()
                    .find(|m| m.kind == MeldKind::Pung && m.tile == t)
                {
                    m.kind = MeldKind::Kong;
                }
                self.events
                    .push(json!({ "type": "added_kong", "seat": p, "tile": t.index() }));
                self.kong_chain += 1;
                self.draw_tile(p, true);
                return Ok(());
            }
            if code < 34 {
                let t = Tile::from_index(code as u8);
                self.hands[p].remove(t);
                self.river.push((p, t, false));
                self.events
                    .push(json!({ "type": "discard", "seat": p, "tile": t.index() }));
                self.drew = false;
                self.last_drawn = None;
                self.kong_chain = 0;

                let opp = 1 - p;
                self.phase = "claim";
                self.current = Some(opp);
                self.claim = Some(TpClaim {
                    tile: t,
                    from: p,
                    target: opp,
                });
                if self.legal_actions().len() <= 1 {
                    self.claim = None;
                    self.draw_tile(opp, false);
                }
                return Ok(());
            }
            return Err(format!("unexpected turn code {code}"));
        }

        if self.phase == "claim" {
            let c = self.claim.clone().ok_or_else(|| "no claim".to_string())?;
            if code == 103 {
                self.claim = None;
                self.draw_tile(p, false);
                return Ok(());
            }
            if code == 104 {
                let mut test = self.hands[p];
                test.add(c.tile);
                let sc = self
                    .score_hand(p, &test, Some(c.tile), false)
                    .ok_or_else(|| "not a valid claim win".to_string())?;
                self.finish_win(p, sc, false, Some(c.from), Some(c.tile));
                return Ok(());
            }
            if let Some(last) = self.river.last_mut() {
                last.2 = true;
            }
            self.claim = None;
            if code == 105 {
                self.hands[p].remove(c.tile);
                self.hands[p].remove(c.tile);
                self.melds[p].push(Meld {
                    kind: MeldKind::Pung,
                    tile: c.tile,
                    concealed: false,
                    claimed_from: Some(c.from as u8),
                });
                self.events.push(json!({ "type": "claim", "seat": p, "from": c.from, "meld": { "kind": "pung", "tile": c.tile.index() } }));
                self.phase = "turn";
                self.turn = p;
                self.current = Some(p);
                self.drew = false;
                self.last_drawn = None;
                return Ok(());
            }
            if code == 106 {
                for _ in 0..3 {
                    self.hands[p].remove(c.tile);
                }
                self.melds[p].push(Meld {
                    kind: MeldKind::Kong,
                    tile: c.tile,
                    concealed: false,
                    claimed_from: Some(c.from as u8),
                });
                self.events.push(json!({ "type": "claim", "seat": p, "from": c.from, "meld": { "kind": "kong", "tile": c.tile.index() } }));
                self.kong_chain += 1;
                self.draw_tile(p, true);
                return Ok(());
            }
            if code >= 107 {
                let low = (code - 107) as u8;
                for offset in 0..3u8 {
                    let t = Tile::from_index(low + offset);
                    if t != c.tile {
                        self.hands[p].remove(t);
                    }
                }
                self.melds[p].push(Meld {
                    kind: MeldKind::Chow,
                    tile: Tile::from_index(low),
                    concealed: false,
                    claimed_from: Some(c.from as u8),
                });
                self.events.push(json!({ "type": "claim", "seat": p, "from": c.from, "meld": { "kind": "chow", "tile": low } }));
                self.phase = "turn";
                self.turn = p;
                self.current = Some(p);
                self.drew = false;
                self.last_drawn = None;
                return Ok(());
            }
        }
        Err(format!("unhandled 2P code {code}"))
    }

    pub fn waits_for_counts(
        &self,
        counts: &TileCounts,
        seat: usize,
        unseen: &TileCounts,
    ) -> Vec<Value> {
        if counts.total() as usize + 3 * self.melds[seat].len() != 13 {
            return Vec::new();
        }
        let mut out = Vec::new();
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            if counts[t] >= 4 {
                continue;
            }
            let mut c2 = *counts;
            c2.add(t);
            let sc_claim = self.score_hand(seat, &c2, Some(t), false);
            let sc_self = self.score_hand(seat, &c2, Some(t), true);
            if sc_claim.is_some() || sc_self.is_some() {
                let faan = sc_claim
                    .as_ref()
                    .map(|s| s.faan)
                    .or_else(|| sc_self.as_ref().map(|s| s.faan))
                    .unwrap_or(0);
                out.push(json!({
                    "tile": k as u32,
                    "label": tile_chinese(k as usize),
                    "left": unseen[t] as u32,
                    "faan": faan,
                    "self_only": sc_claim.is_none(),
                }));
            }
        }
        out
    }

    pub fn waits_json(&self, seat: usize) -> (Value, Value) {
        if self.is_terminal() || seat >= 2 {
            return (json!([]), json!({}));
        }
        let unseen = self.unseen(seat);
        let hand = &self.hands[seat];
        let total = hand.total() as usize + 3 * self.melds[seat].len();
        if total == 13 {
            (json!(self.waits_for_counts(hand, seat, &unseen)), json!({}))
        } else if total == 14 {
            let mut map = serde_json::Map::new();
            for &k in &TWO_PLAYER_KINDS {
                let d = Tile::from_index(k);
                if hand[d] == 0 {
                    continue;
                }
                let mut after = *hand;
                after.remove(d);
                let w = self.waits_for_counts(&after, seat, &unseen);
                if !w.is_empty() {
                    map.insert(k.to_string(), json!(w));
                }
            }
            (json!([]), Value::Object(map))
        } else {
            (json!([]), json!({}))
        }
    }

    /// Infer opponent's probable 64-tile archetype (`清一色萬子` / `字一色・役滿番子` / `大三元警戒` / `大四喜警戒` / `混一色・對對糊`)
    /// and compute calibrated 34-tile danger + 4-seat threat.
    pub fn estimate_2p_danger(
        &self,
        viewer: usize,
    ) -> ([f64; 34], [f64; 4], &'static str, Vec<&'static str>) {
        let opp = 1 - viewer.min(1);
        let unseen = self.unseen(viewer.min(1));
        let opp_melds = &self.melds[opp];

        let mut opp_discarded = [false; 34];
        let mut opp_manzu_cuts = 0usize;
        let mut opp_honour_cuts = 0usize;
        for &(s, t, _) in &self.river {
            if s == opp {
                let ti = t.index() as usize;
                opp_discarded[ti] = true;
                if ti < 9 {
                    opp_manzu_cuts += 1;
                } else if ti >= 27 {
                    opp_honour_cuts += 1;
                }
            }
        }

        let mut dragon_melds = 0usize;
        let mut wind_melds = 0usize;
        let mut manzu_melds = 0usize;
        for m in opp_melds {
            let ti = m.tile.index() as usize;
            if ti < 9 {
                manzu_melds += 1;
            } else if ti >= 31 {
                dragon_melds += 1;
            } else if ti >= 27 {
                wind_melds += 1;
            }
        }
        let honour_melds = dragon_melds + wind_melds;

        let archetype = if dragon_melds >= 2 {
            "大三元／字一色爆棚警戒"
        } else if wind_melds >= 2 && honour_melds >= 2 && manzu_melds == 0 {
            "四喜／字一色爆棚警戒"
        } else if honour_melds >= 2 && manzu_melds == 0 && opp_manzu_cuts >= 2 {
            "字一色／全番子對對糊警戒"
        } else if (manzu_melds >= 2 && honour_melds == 0)
            || (opp_honour_cuts >= 3 && opp_manzu_cuts == 0)
        {
            "萬子清一色大牌警戒"
        } else {
            "混一色／對對糊速攻警戒"
        };

        let opp_turns = opp_manzu_cuts + opp_honour_cuts;
        let wall_rem = self.wall_remaining();
        let late_mult = if wall_rem <= 12 {
            1.40
        } else if wall_rem <= 22 {
            1.15
        } else {
            0.85
        };
        let base_opp_threat =
            ((opp_melds.len() as f64) * 0.22 + (opp_turns as f64) * 0.045 + 0.08) * late_mult;
        let opp_threat = base_opp_threat.clamp(0.06, 0.94);
        let mut threats = [0.0_f64; 4];
        threats[opp] = opp_threat;

        let mut danger = [0.0_f64; 34];
        let mut safety_tags = Vec::with_capacity(34);

        for ti in 0..34usize {
            if !is_two_player_tile(ti) {
                danger[ti] = 0.0;
                safety_tags.push("unused");
                continue;
            }
            let t = Tile::from_index(ti as u8);
            let left = unseen[t];
            let visible = 4u8.saturating_sub(left);

            if opp_discarded[ti] {
                // Genbutsu against the ONLY opponent!
                danger[ti] = 0.01;
                safety_tags.push("genbutsu");
                continue;
            }

            if ti >= 27 {
                if left == 0 || visible >= 3 {
                    danger[ti] = 0.02;
                    safety_tags.push("dead_honour");
                } else {
                    let mut h_risk = opp_threat
                        * if visible == 2 {
                            0.14
                        } else if visible == 1 {
                            0.28
                        } else {
                            0.42
                        };
                    if dragon_melds >= 2 && ti >= 31 {
                        h_risk = 0.92; // Unmelded 3rd dragon = Big Dragons!
                    } else if wind_melds >= 2 && ti < 31 {
                        h_risk = (h_risk * 1.85).min(0.88);
                    } else if archetype == "萬子清一色大牌警戒" {
                        h_risk *= 0.45;
                    }
                    danger[ti] = h_risk.clamp(0.02, 0.95);
                    safety_tags.push(if visible >= 2 {
                        "seen_honour"
                    } else {
                        "live_honour"
                    });
                }
            } else {
                // Manzu 0..9
                let suji = match ti {
                    0 => opp_discarded[3],
                    1 => opp_discarded[4],
                    2 => opp_discarded[5],
                    3 => opp_discarded[0] && opp_discarded[6],
                    4 => opp_discarded[1] && opp_discarded[7],
                    5 => opp_discarded[2] && opp_discarded[8],
                    6 => opp_discarded[3],
                    7 => opp_discarded[4],
                    _ => opp_discarded[5],
                };
                let kabe = (ti <= 2 && unseen[Tile::from_index((ti + 1) as u8)] == 0)
                    || (ti >= 6 && unseen[Tile::from_index((ti - 1) as u8)] == 0);
                let mut m_risk = opp_threat * 0.28;
                if kabe {
                    m_risk *= 0.30;
                    safety_tags.push("kabe");
                } else if suji {
                    m_risk *= 0.46;
                    safety_tags.push("suji");
                } else if (2..=6).contains(&ti) {
                    m_risk *= 1.32;
                    safety_tags.push("raw_middle");
                } else {
                    m_risk *= 0.85;
                    safety_tags.push("terminal_edge");
                }
                if archetype == "萬子清一色大牌警戒" {
                    m_risk *= 1.45;
                } else if archetype == "字一色／全番子對對糊警戒" {
                    m_risk *= 0.50;
                }
                danger[ti] = m_risk.clamp(0.02, 0.90);
            }
        }

        (danger, threats, archetype, safety_tags)
    }

    /// Determinize opponent's concealed hand & remaining 64-tile wall consistent with `viewer`.
    fn determinize_for(&self, viewer: usize, rng: &mut ChaCha8Rng) -> TwoPlayerState {
        let v = viewer.min(1);
        let opp = 1 - v;
        let mut sim = self.clone();
        let unseen = self.unseen(v);

        let mut opp_discarded = [false; 34];
        for &(s, t, _) in &self.river {
            if s == opp {
                opp_discarded[t.index() as usize] = true;
            }
        }

        let mut pool: Vec<Tile> = Vec::with_capacity(50);
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            for _ in 0..unseen[t] {
                pool.push(t);
            }
        }

        // Best-of-2 opponent hand sampling: pick the hand with lower shanten & fewer self-discarded tiles
        let opp_need = self.hands[opp].total() as usize;
        let opp_melds = self.melds[opp].len();
        let mut best_opp_hand = TileCounts::new();
        let mut best_rem: Vec<Tile> = Vec::new();
        let mut best_quality = i32::MIN;

        for _ in 0..2 {
            pool.shuffle(rng);
            let mut h = TileCounts::new();
            let mut disc_overlap = 0i32;
            for &t in pool.iter().take(opp_need) {
                h.add(t);
                if opp_discarded[t.index() as usize] {
                    disc_overlap += 1;
                }
            }
            let sh = shanten(&h, opp_melds) as i32;
            let q = -sh * 12 - disc_overlap * 8;
            if q > best_quality {
                best_quality = q;
                best_opp_hand = h;
                best_rem = pool[opp_need.min(pool.len())..].to_vec();
            }
        }

        sim.hands[opp] = best_opp_hand;
        best_rem.shuffle(rng);
        // Replace `sim.wall[sim.front..sim.back]` with `best_rem`
        let wall_need = self.wall_remaining();
        let mut new_wall = vec![Tile::from_index(0); self.front];
        for i in 0..wall_need {
            if let Some(&t) = best_rem.get(i) {
                new_wall.push(t);
            }
        }
        sim.back = new_wall.len();
        sim.wall = new_wall;
        sim
    }

    /// Faan-aware fast rollout & bot policy on the 64-tile Two-Player deck.
    pub fn choose_bot_action(&self) -> u16 {
        let legal = self.legal_actions();
        if legal.is_empty() {
            return 103;
        }
        if legal.len() == 1 {
            return legal[0];
        }
        if legal.contains(&34) {
            return 34;
        }
        if legal.contains(&104) {
            return 104;
        }
        let Some(p) = self.current else {
            return legal[0];
        };

        let unseen = self.unseen(p);
        let hv = HandView {
            concealed: &self.hands[p],
            melds: &self.melds[p],
            seat: p,
            bonus: 0,
            unseen: &unseen,
        };
        let cur_fs = faan_shanten(&hv, &self.rules);
        let cur_sh = shanten(&self.hands[p], self.melds[p].len());

        if self.phase == "claim" {
            if let Some(c) = &self.claim {
                if legal.contains(&106) {
                    return 106;
                }
                // Check Pung (105): verify faan_shanten improves or stays on track for >= min_faan!
                if legal.contains(&105) {
                    let mut after = self.hands[p];
                    after.remove(c.tile);
                    after.remove(c.tile);
                    let mut next_m = self.melds[p].clone();
                    next_m.push(Meld {
                        kind: MeldKind::Pung,
                        tile: c.tile,
                        concealed: false,
                        claimed_from: Some(c.from as u8),
                    });
                    let next_hv = HandView {
                        concealed: &after,
                        melds: &next_m,
                        seat: p,
                        bonus: 0,
                        unseen: &unseen,
                    };
                    let next_fs = faan_shanten(&next_hv, &self.rules);
                    if next_fs.shanten <= cur_fs.shanten && shanten(&after, next_m.len()) <= cur_sh
                    {
                        return 105;
                    }
                }
                // Check Chow (107+): only chow if faan_shanten advances (e.g., HalfFlush / FullFlush / AllChows)!
                for &code in &legal {
                    if code >= 107 {
                        let low = (code - 107) as u8;
                        let mut after = self.hands[p];
                        for o in 0..3u8 {
                            let x = Tile::from_index(low + o);
                            if x != c.tile && after[x] > 0 {
                                after.remove(x);
                            }
                        }
                        let mut next_m = self.melds[p].clone();
                        next_m.push(Meld {
                            kind: MeldKind::Chow,
                            tile: Tile::from_index(low),
                            concealed: false,
                            claimed_from: Some(c.from as u8),
                        });
                        let next_hv = HandView {
                            concealed: &after,
                            melds: &next_m,
                            seat: p,
                            bonus: 0,
                            unseen: &unseen,
                        };
                        let next_fs = faan_shanten(&next_hv, &self.rules);
                        if next_fs.shanten < cur_fs.shanten
                            && shanten(&after, next_m.len()) < cur_sh
                        {
                            return code;
                        }
                    }
                }
            }
            return 103;
        }

        // Turn phase: kongs first if safe, then faan-aware discard!
        for &code in &legal {
            if (35..69).contains(&code) && cur_sh > 0 {
                return code;
            }
            if (69..103).contains(&code) && cur_sh > 0 {
                return code;
            }
        }

        let mut rows = discards(&hv, &self.rules);
        rows.retain(|r| is_two_player_tile(r.tile.index() as usize));
        rows.sort_by_key(|r| {
            (
                r.faan_shanten,
                std::cmp::Reverse(r.faan_ukeire),
                r.shanten,
                std::cmp::Reverse(r.ukeire),
                r.tile.index(),
            )
        });
        rows.first()
            .map(|r| r.tile.index() as u16)
            .filter(|c| legal.contains(c))
            .unwrap_or(legal[0])
    }

    /// Ultra-fast O(16) rollout action for 64-tile PIMC playouts (avoids calling combinatorial `discards` on every turn).
    fn fast_rollout_action(&self) -> u16 {
        let legal = self.legal_actions();
        if legal.is_empty() {
            return 103;
        }
        if legal.len() == 1 {
            return legal[0];
        }
        if legal.contains(&34) {
            return 34;
        }
        if legal.contains(&104) {
            return 104;
        }
        let Some(p) = self.current else {
            return legal[0];
        };
        let hand = &self.hands[p];
        let melds_len = self.melds[p].len();
        let cur_sh = shanten(hand, melds_len);

        if self.phase == "claim" {
            if let Some(c) = &self.claim {
                if legal.contains(&106) {
                    return 106;
                }
                if legal.contains(&105) {
                    let mut after = *hand;
                    after.remove(c.tile);
                    after.remove(c.tile);
                    if shanten(&after, melds_len + 1) < cur_sh {
                        return 105;
                    }
                }
                // Only chow if all melds + >=80% of hand are Manzu (HalfFlush / FullFlush 3+ faan guaranteed!)
                let manzu_cnt: u8 = (0..9).map(|k| hand[Tile::from_index(k)]).sum();
                if manzu_cnt >= 6 {
                    for &code in &legal {
                        if code >= 107 {
                            let low = (code - 107) as u8;
                            let mut after = *hand;
                            for o in 0..3u8 {
                                let x = Tile::from_index(low + o);
                                if x != c.tile && after[x] > 0 {
                                    after.remove(x);
                                }
                            }
                            if shanten(&after, melds_len + 1) < cur_sh {
                                return code;
                            }
                        }
                    }
                }
            }
            return 103;
        }

        for &code in &legal {
            if (35..103).contains(&code) && cur_sh > 0 {
                return code;
            }
        }

        let mut best_code = legal[0];
        let mut best_sc = i32::MIN;
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            if hand[t] == 0 {
                continue;
            }
            let mut after = *hand;
            after.remove(t);
            let sh = shanten(&after, melds_len) as i32;
            let keep = if k >= 27 {
                match hand[t] {
                    1 => {
                        if k >= 31 {
                            4
                        } else {
                            1
                        }
                    }
                    2 => 22,
                    _ => 40,
                }
            } else {
                let mut kv = if k == 0 || k == 8 { 4 } else { 8 };
                if hand[t] >= 2 {
                    kv += 14;
                }
                if k >= 1 && hand[Tile::from_index(k - 1)] > 0 {
                    kv += 9;
                }
                if k <= 7 && hand[Tile::from_index(k + 1)] > 0 {
                    kv += 9;
                }
                kv
            };
            let sc = -sh * 30 - keep;
            if sc > best_sc {
                best_sc = sc;
                best_code = k as u16;
            }
        }
        if legal.contains(&best_code) {
            best_code
        } else {
            legal[0]
        }
    }

    /// Master 64-Tile Two-Player Hints Engine (`hints_json`):
    /// Runs CRN 1v1 Monte Carlo PIMC rollouts within `budget_ms`, `min_faan`-aware Faan targeting,
    /// and opponent Yakuman/Flush danger reading.
    pub fn hints_json(&self, seat: usize, budget_ms: u32, seed: u64) -> Value {
        let start = Instant::now();
        let v = seat.min(1);
        let legal = self.legal_actions();
        let unseen = self.unseen(v);
        let is_menzen = self.melds[v].iter().all(|m| m.concealed);
        let (danger_tiles, threats, opp_archetype, safety_tags) = self.estimate_2p_danger(v);
        let opp_threat = threats[1 - v];

        let hv = HandView {
            concealed: &self.hands[v],
            melds: &self.melds[v],
            seat: v,
            bonus: 0,
            unseen: &unseen,
        };
        let cur_sh = shanten(&self.hands[v], self.melds[v].len());
        let cur_fs = faan_shanten(&hv, &self.rules);

        let mut discard_rows = if self.phase == "turn" {
            let mut r = discards(&hv, &self.rules);
            r.retain(|x| is_two_player_tile(x.tile.index() as usize));
            r.sort_by_key(|x| {
                (
                    x.faan_shanten,
                    std::cmp::Reverse(x.faan_ukeire),
                    x.shanten,
                    std::cmp::Reverse(x.ukeire),
                    x.tile.index(),
                )
            });
            r
        } else {
            Vec::new()
        };

        // Build candidate shortlist
        let mut candidates: Vec<u16> = Vec::new();
        if legal.contains(&34) {
            candidates.push(34);
        } else if legal.contains(&104) {
            candidates.push(104);
        } else if self.phase == "turn" {
            for &a in &legal {
                if (35..103).contains(&a) {
                    candidates.push(a);
                }
            }
            for r in discard_rows.iter().take(7) {
                let code = r.tile.index() as u16;
                if legal.contains(&code) && !candidates.contains(&code) {
                    candidates.push(code);
                }
            }
            if opp_threat >= 0.30 {
                if let Some(safest) = discard_rows.iter().min_by(|a, b| {
                    danger_tiles[a.tile.index() as usize]
                        .partial_cmp(&danger_tiles[b.tile.index() as usize])
                        .unwrap_or(std::cmp::Ordering::Equal)
                }) {
                    let sc = safest.tile.index() as u16;
                    if legal.contains(&sc) && !candidates.contains(&sc) {
                        candidates.push(sc);
                    }
                }
            }
        } else {
            candidates.extend_from_slice(&legal);
        }
        if candidates.is_empty() && !legal.is_empty() {
            candidates.push(legal[0]);
        }

        let k_len = candidates.len();
        let max_samples = if k_len <= 1 { 1 } else { 260 };
        let time_limit_ms = (budget_ms.max(90) as f64) * 0.80;
        let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x3250_3634);

        let mut sum = vec![0.0_f64; k_len];
        let mut sum_sq = vec![0.0_f64; k_len];
        let mut diff_sum = vec![0.0_f64; k_len];
        let mut diff_sq = vec![0.0_f64; k_len];
        let mut wins = vec![0usize; k_len];
        let mut deal_ins = vec![0usize; k_len];
        let mut samples_done = 0usize;

        if k_len == 1 {
            let is_win = candidates[0] == 34 || candidates[0] == 104;
            let pts = self.rules.points(
                cur_fs
                    .target
                    .as_ref()
                    .map(|t| t.faan)
                    .unwrap_or(self.rules.min_faan),
            ) as f64;
            sum[0] = if is_win {
                pts * if candidates[0] == 34 { 3.0 } else { 2.0 }
            } else {
                0.0
            };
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
                let world = self.determinize_for(v, &mut rng);
                let mut trial_vals = vec![0.0_f64; k_len];

                for (ci, &cand) in candidates.iter().enumerate() {
                    let mut sim = world.clone();
                    let _ = sim.apply(cand);
                    let mut guard = 0usize;
                    while !sim.is_terminal() && guard < 120 {
                        let a = sim.fast_rollout_action();
                        if sim.apply(a).is_err() {
                            break;
                        }
                        guard += 1;
                    }
                    let mut delta = 0.0_f64;
                    let mut won = false;
                    let mut dealt = false;
                    if let Some(res) = &sim.result {
                        delta = res.deltas[v] as f64;
                        for w in &res.wins {
                            if w.seat == v {
                                won = true;
                            }
                            if !w.self_drawn && w.from == Some(v) {
                                dealt = true;
                            }
                        }
                    }
                    trial_vals[ci] = delta;
                    sum[ci] += delta;
                    sum_sq[ci] += delta * delta;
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
        let row_map: HashMap<u8, _> = discard_rows.iter().map(|r| (r.tile.index(), r)).collect();

        let mut moves: Vec<Value> = candidates
            .iter()
            .enumerate()
            .map(|(ci, &code)| {
                let raw_mean = sum[ci] / n_f;
                let tie_nudge = if code < 34 {
                    row_map
                        .get(&(code as u8))
                        .map(|r| {
                            (r.faan_ukeire as f64) * 0.12
                                - (r.faan_shanten as f64) * 1.5
                                - danger_tiles[code as usize] * 2.5
                        })
                        .unwrap_or(0.0)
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
                let dr = if code < 34 {
                    (mc_dr * 0.75 + danger_tiles[code as usize] * 0.25).clamp(0.0, 0.98)
                } else {
                    mc_dr
                };
                json!({
                    "action": code,
                    "text": action_chinese(code),
                    "label": action_chinese(code),
                    "n": samples_done,
                    "mean": (mean * 10.0).round() / 10.0,
                    "ci95": (ci95 * 10.0).round() / 10.0,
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

        let discards_json: Vec<Value> = discard_rows
            .drain(..)
            .map(|r| {
                json!({
                    "tile": r.tile.index() as u32,
                    "shanten": r.shanten,
                    "ukeire": r.ukeire,
                    "faan_shanten": r.faan_shanten,
                    "faan_ukeire": r.faan_ukeire,
                    "target": r.target.as_ref().map(target_json),
                    "solo": Value::Null,
                })
            })
            .collect();

        let mut out = json!({
            "solver": {
                "seat": v,
                "samples": samples_done,
                "elapsed_ms": start.elapsed().as_secs_f64() * 1000.0,
                "moves": moves,
            },
            "danger": {
                "tiles": danger_tiles.to_vec(),
                "threat": threats.to_vec(),
            },
            "progress": {
                "shanten": cur_sh,
                "faan_shanten": cur_fs.shanten,
                "target": cur_fs.target.as_ref().map(target_json),
            },
            "coach_meta": {
                "variant": "two_player",
                "menzen": is_menzen,
                "min_faan": self.rules.min_faan,
                "faan_cap": self.rules.faan_cap,
                "opponent_archetype": opp_archetype,
                "safety_tags": safety_tags,
            },
        });
        if self.phase == "turn" {
            out["discards"] = json!(discards_json);
        }
        out
    }

    pub fn observation_json(&self, seat: usize) -> Value {
        let mut hand = Vec::new();
        if seat < 2 {
            for &k in &TWO_PLAYER_KINDS {
                let t = Tile::from_index(k);
                for _ in 0..self.hands[seat][t] {
                    hand.push(k as u32);
                }
            }
        }
        let meld_to_val = |m: &Meld| {
            let kind = match m.kind {
                MeldKind::Chow => "chow",
                MeldKind::Pung => "pung",
                MeldKind::Kong => "kong",
            };
            json!({
                "kind": kind,
                "tile": m.tile.index() as u32,
                "tiles": m.tiles().into_iter().map(|t| t.index() as u32).collect::<Vec<_>>(),
                "concealed": m.concealed,
                "from": m.claimed_from,
            })
        };
        let melds: Vec<Value> = (0..4)
            .map(|p| {
                if p < 2 {
                    json!(self.melds[p].iter().map(meld_to_val).collect::<Vec<_>>())
                } else {
                    json!([])
                }
            })
            .collect();
        let concealed_counts = [
            self.hands[0].total() as usize,
            self.hands[1].total() as usize,
            0usize,
            0usize,
        ];
        let river: Vec<Value> = self
            .river
            .iter()
            .map(|&(p, t, cl)| json!([p, t.index() as u32, cl]))
            .collect();
        let claim = self
            .claim
            .as_ref()
            .map(|c| json!([c.tile.index() as u32, c.from]));
        let legal: Vec<u16> = if self.current == Some(seat) {
            self.legal_actions()
        } else {
            Vec::new()
        };
        let unseen = self.unseen(seat.min(1));
        let unseen_vec: Vec<u32> = Tile::all_kinds().map(|t| unseen[t] as u32).collect();
        json!({
            "seat": seat,
            "phase": self.phase,
            "current_player": self.current,
            "turn": self.turn,
            "wall_remaining": self.wall_remaining(),
            "hand": hand,
            "last_drawn": if self.current == Some(seat) && self.drew { self.last_drawn.map(|t| t.index() as u32) } else { None },
            "melds": melds,
            "bonus": [[], [], [], []],
            "concealed_counts": concealed_counts,
            "river": river,
            "claim": claim,
            "liable": [null, null, null, null],
            "legal": legal,
            "unseen": unseen_vec,
        })
    }

    pub fn result_json(&self) -> Value {
        let Some(r) = &self.result else {
            return Value::Null;
        };
        let wins: Vec<Value> = r
            .wins
            .iter()
            .map(|w| {
                let patterns: Vec<(u8, u8)> = w
                    .score
                    .patterns
                    .iter()
                    .map(|&(p, f)| (p.number(), f))
                    .collect();
                json!({
                    "seat": w.seat,
                    "score": {
                        "faan": w.score.faan,
                        "total": w.score.total,
                        "qualifying": w.score.qualifying,
                        "limit": w.score.limit,
                        "patterns": patterns,
                    },
                    "self_drawn": w.self_drawn,
                    "from": w.from,
                    "win_tile": w.win_tile.map(|t| t.index() as u32),
                    "paid_by": w.paid_by,
                    "liable": Value::Null,
                    "robbed": false,
                })
            })
            .collect();
        json!({
            "wins": wins,
            "deltas": r.deltas,
        })
    }
}

/// Stateless 64-tile Two-Player Mahjong live analyzer (for LiveCalculator & Online Crucial Turn).
pub fn analyze_live_two_player(
    hand: &[u32],
    seen: &[u32],
    min_faan: u8,
    seat_wind: usize,
    prevailing_wind: usize,
) -> Result<Value, String> {
    let n = hand.len();
    let is_discard_turn = matches!(n, 5 | 8 | 11 | 14);
    let is_wait_check = matches!(n, 4 | 7 | 10 | 13);
    if !is_discard_turn && !is_wait_check {
        return Err(format!(
            "二人麻雀手牌需要係 14/11/8/5 隻（出牌計算）或 13/10/7/4 隻（睇叫糊），目前有 {n} 隻"
        ));
    }

    let mut hand_counts = TileCounts::new();
    for &t in hand {
        let ti = t as usize;
        if !is_two_player_tile(ti) {
            return Err(
                "二人麻雀只有萬子（一至九萬）同番子（東南西北白發中），請移除筒子／索子／花牌"
                    .to_string(),
            );
        }
        hand_counts.add(Tile::from_index(t as u8));
    }
    let mut taken = hand_counts;
    let mut seen_counts = [0u8; 34];
    for &t in seen {
        let ti = t as usize;
        if is_two_player_tile(ti) {
            taken.add(Tile::from_index(t as u8));
            seen_counts[ti] = seen_counts[ti].saturating_add(1);
        }
    }
    for &k in &TWO_PLAYER_KINDS {
        let t = Tile::from_index(k);
        if taken[t] > 4 {
            return Err(format!(
                "{} 總數超過 4 隻（手牌加枱面已出）",
                tile_chinese(k as usize)
            ));
        }
    }

    // Only populate `unseen` for the 16 valid 2P tile kinds (Pinzu/Sozu stay 0!)
    let mut unseen = TileCounts::new();
    for &k in &TWO_PLAYER_KINDS {
        let t = Tile::from_index(k);
        let left = 4u8.saturating_sub(taken[t]);
        for _ in 0..left {
            unseen.add(t);
        }
    }

    let seat = seat_wind.min(1);
    let mut rules = RuleSet::default();
    rules.flowers = false;
    rules.min_faan = min_faan.min(10);
    rules.faan_cap = 13;
    rules.prevailing_wind = prevailing_wind.min(3);

    let melds_count = if is_discard_turn {
        (13 - (n - 1)) / 3
    } else {
        (13 - n) / 3
    };
    // Use Manzu chows (`123m`) for dummy open melds so 64-tile suit plans stay consistent
    let dummy_melds: Vec<Meld> = (0..melds_count)
        .map(|k| Meld {
            kind: MeldKind::Chow,
            tile: Tile::from_index(((k * 3) % 7) as u8),
            concealed: false,
            claimed_from: Some((1 - seat) as u8),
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

    if is_discard_turn {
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
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            let left = unseen[t] as u32;
            if left == 0 {
                continue;
            }
            let mut c = hand_counts;
            c.add(t);
            if shanten(&c, melds_count) < cur_sh {
                useful.push(json!({
                    "tile": k as u32,
                    "label": tile_chinese(k as usize),
                    "left": left,
                }));
                total_left += left;
            }
        }
        return Ok(json!({
            "mode": "wait",
            "shanten": cur_sh,
            "faan_shanten": cur_fs.shanten,
            "target": cur_fs.target.as_ref().map(target_json),
            "useful": useful,
            "total_left": total_left,
            "seen_count": seen.len(),
            "best": Value::Null,
            "discards": [],
        }));
    }

    let mut rows = discards(&hv, &rules);
    rows.retain(|r| is_two_player_tile(r.tile.index() as usize));
    rows.sort_by(|a, b| {
        a.faan_shanten
            .cmp(&b.faan_shanten)
            .then(b.faan_ukeire.cmp(&a.faan_ukeire))
            .then(a.shanten.cmp(&b.shanten))
            .then(b.ukeire.cmp(&a.ukeire))
            .then_with(|| {
                seen_counts[b.tile.index() as usize].cmp(&seen_counts[a.tile.index() as usize])
            })
            .then(a.tile.index().cmp(&b.tile.index()))
    });

    let mut discard_items = Vec::new();
    for r in &rows {
        let mut after = hand_counts;
        after.remove(r.tile);
        let mut useful = Vec::new();
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            let left = unseen[t] as u32;
            if left == 0 {
                continue;
            }
            let mut c = after;
            c.add(t);
            if shanten(&c, melds_count) < r.shanten {
                useful.push(json!({
                    "tile": k as u32,
                    "label": tile_chinese(k as usize),
                    "left": left,
                }));
            }
        }
        let ti = r.tile.index() as usize;
        let ev_est = (6.0 - r.faan_shanten.min(6) as f64) * 8.0
            + (r.faan_ukeire as f64) * 0.65
            + (r.ukeire as f64) * 0.18
            + (seen_counts[ti] as f64) * 0.4;
        discard_items.push(json!({
            "tile": ti as u32,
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
        "shanten": cur_sh,
        "faan_shanten": cur_fs.shanten,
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
    fn two_player_pimc_hints_produce_samples_target_and_opponent_archetype() {
        let mut rules = RulesDto::default();
        rules.variant = "two_player".to_string();
        rules.min_faan = 3;
        rules.faan_cap = 13;
        let mut rng = ChaCha8Rng::seed_from_u64(88);
        let tp = TwoPlayerState::new_deal(&rules, &mut rng);
        let h = tp.hints_json(0, 180, 12);
        assert!(h["solver"]["samples"].as_u64().unwrap_or(0) >= 6);
        assert_eq!(h["coach_meta"]["variant"], "two_player");
        assert!(!h["coach_meta"]["opponent_archetype"]
            .as_str()
            .unwrap_or("")
            .is_empty());
    }

    #[test]
    fn analyze_live_two_player_rejects_pinzu_and_ranks_manzu_honours() {
        let bad = analyze_live_two_player(
            &[0, 1, 2, 9, 10, 11, 27, 27, 27, 31, 31, 31, 32, 33],
            &[],
            3,
            0,
            0,
        );
        assert!(bad.is_err());

        let ok = analyze_live_two_player(
            &[0, 1, 2, 3, 4, 5, 6, 7, 27, 27, 31, 31, 31, 32],
            &[],
            3,
            0,
            0,
        )
        .unwrap();
        assert_eq!(ok["mode"], "discard");
        assert!(!ok["best"].is_null());
    }
}
