//! Two-Player Mahjong (二人麻雀 1v1: 萬子 1–9 + 番子 東南西北中發白 = 64 tiles).
//! Uses authentic HK 13-tile hand structure & `mahjong_hk::score_win` scoring.

use mahjong_analysis::shanten;
use mahjong_hk::{score_win, Meld, MeldKind, RuleSet, Score, WinContext};
use mahjong_tiles::{Tile, TileCounts};
use rand::seq::SliceRandom;
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};

use crate::{action_chinese, tile_chinese, RulesDto};

/// All 16 tile kinds used in 2-player Mahjong: 1m..9m (0..9) + Honours (27..34).
pub const TWO_PLAYER_KINDS: [u8; 16] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 27, 28, 29, 30, 31, 32, 33];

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
        // Seat 0 (dealer) gets 14 tiles, Seat 1 gets 13 tiles.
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
        // Subtract own concealed hand
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            for _ in 0..self.hands[seat][t] {
                u.remove(t);
            }
        }
        // Subtract all exposed melds
        for p in 0..2 {
            for m in &self.melds[p] {
                for t in m.tiles() {
                    if u[t] > 0 {
                        u.remove(t);
                    }
                }
            }
        }
        // Subtract unclaimed river tiles
        for &(_, t, claimed) in &self.river {
            if !claimed && u[t] > 0 {
                u.remove(t);
            }
        }
        u
    }

    fn score_hand(&self, seat: usize, counts: &TileCounts, win_tile: Option<Tile>, self_drawn: bool) -> Option<Score> {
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
                if self.score_hand(p, &self.hands[p], self.last_drawn, true).is_some() {
                    out.push(34); // 自摸
                }
                if self.wall_remaining() > 0 {
                    // Concealed kong (35 + idx)
                    for &k in &TWO_PLAYER_KINDS {
                        let t = Tile::from_index(k);
                        if self.hands[p][t] == 4 {
                            out.push(35 + k as u16);
                        }
                    }
                    // Added kong (69 + idx)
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
            out.push(103); // 過
            let mut test = self.hands[p];
            test.add(c.tile);
            if self.score_hand(p, &test, Some(c.tile), false).is_some() {
                out.push(104); // 食糊
            }
            if self.wall_remaining() > 0 {
                let have = self.hands[p][c.tile];
                if have >= 2 {
                    out.push(105); // 碰
                }
                if have >= 3 {
                    out.push(106); // 槓
                }
                // Chow (only for 1m..9m, indices 0..9)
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

    fn finish_win(&mut self, winner: usize, score: Score, self_drawn: bool, from: Option<usize>, win_tile: Option<Tile>) {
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
                // Self-drawn win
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
                self.events.push(json!({ "type": "concealed_kong", "seat": p, "tile": t.index() }));
                self.kong_chain += 1;
                self.draw_tile(p, true);
                return Ok(());
            }
            if (69..103).contains(&code) {
                let t = Tile::from_index((code - 69) as u8);
                self.hands[p].remove(t);
                if let Some(m) = self.melds[p].iter_mut().find(|m| m.kind == MeldKind::Pung && m.tile == t) {
                    m.kind = MeldKind::Kong;
                }
                self.events.push(json!({ "type": "added_kong", "seat": p, "tile": t.index() }));
                self.kong_chain += 1;
                self.draw_tile(p, true);
                return Ok(());
            }
            if code < 34 {
                let t = Tile::from_index(code as u8);
                self.hands[p].remove(t);
                self.river.push((p, t, false));
                self.events.push(json!({ "type": "discard", "seat": p, "tile": t.index() }));
                self.drew = false;
                self.last_drawn = None;
                self.kong_chain = 0;

                // Check if opponent has any claim options
                let opp = 1 - p;
                self.phase = "claim";
                self.current = Some(opp);
                self.claim = Some(TpClaim { tile: t, from: p, target: opp });
                if self.legal_actions().len() <= 1 {
                    // Only Pass -> skip claim window immediately and draw for opp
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
                // Pass -> draw for this seat
                self.claim = None;
                self.draw_tile(p, false);
                return Ok(());
            }
            if code == 104 {
                // Discard win
                let mut test = self.hands[p];
                test.add(c.tile);
                let sc = self
                    .score_hand(p, &test, Some(c.tile), false)
                    .ok_or_else(|| "not a valid claim win".to_string())?;
                self.finish_win(p, sc, false, Some(c.from), Some(c.tile));
                return Ok(());
            }
            // Mark river tile as claimed
            if let Some(last) = self.river.last_mut() {
                last.2 = true;
            }
            self.claim = None;
            if code == 105 {
                // Pung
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
                // Claim Kong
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

    pub fn waits_for_counts(&self, counts: &TileCounts, seat: usize, unseen: &TileCounts) -> Vec<Value> {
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

    fn rank_discards(&self, seat: usize) -> Vec<(Tile, i8, u32)> {
        let hand = &self.hands[seat];
        let melds = self.melds[seat].len();
        let unseen = self.unseen(seat);
        let mut rows = Vec::new();
        for &k in &TWO_PLAYER_KINDS {
            let t = Tile::from_index(k);
            if hand[t] == 0 {
                continue;
            }
            let mut after = *hand;
            after.remove(t);
            let sh = shanten(&after, melds);
            let mut ukeire = 0u32;
            for &xk in &TWO_PLAYER_KINDS {
                let x = Tile::from_index(xk);
                let left = unseen[x] as u32;
                if left == 0 {
                    continue;
                }
                let mut c = after;
                c.add(x);
                if shanten(&c, melds) < sh {
                    ukeire += left;
                }
            }
            rows.push((t, sh, ukeire));
        }
        rows.sort_by(|a, b| a.1.cmp(&b.1).then(b.2.cmp(&a.2)).then(a.0.index().cmp(&b.0.index())));
        rows
    }

    pub fn choose_bot_action(&self) -> u16 {
        let legal = self.legal_actions();
        if legal.is_empty() {
            return 103;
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
        if self.phase == "claim" {
            let cur_sh = shanten(&self.hands[p], self.melds[p].len());
            if let Some(c) = &self.claim {
                if legal.contains(&106) {
                    return 106; // Take kong
                }
                if legal.contains(&105) {
                    let mut after = self.hands[p];
                    after.remove(c.tile);
                    after.remove(c.tile);
                    if shanten(&after, self.melds[p].len() + 1) < cur_sh {
                        return 105;
                    }
                }
                for &code in &legal {
                    if code >= 107 {
                        let low = (code - 107) as u8;
                        let mut after = self.hands[p];
                        for o in 0..3u8 {
                            let x = Tile::from_index(low + o);
                            if x != c.tile {
                                after.remove(x);
                            }
                        }
                        if shanten(&after, self.melds[p].len() + 1) < cur_sh {
                            return code;
                        }
                    }
                }
            }
            return 103;
        }
        // Turn: concealed/added kong if it doesn't hurt shanten
        let rows = self.rank_discards(p);
        let best_sh = rows.first().map(|r| r.1).unwrap_or(8);
        for &code in &legal {
            if (35..69).contains(&code) && best_sh > 0 {
                return code;
            }
            if (69..103).contains(&code) && best_sh > 0 {
                return code;
            }
        }
        rows.first()
            .map(|r| r.0.index() as u16)
            .filter(|c| legal.contains(c))
            .unwrap_or(legal[0])
    }

    pub fn hints_json(&self, seat: usize) -> Value {
        let legal = self.legal_actions();
        let best = self.choose_bot_action();
        let cur_sh = shanten(&self.hands[seat], self.melds[seat].len());
        let mut moves = Vec::new();
        let mut discards_json = Vec::new();
        if self.phase == "turn" {
            let rows = self.rank_discards(seat);
            for (t, sh, uk) in rows.iter().take(6) {
                let code = t.index() as u16;
                let wr = ((4.0 - *sh as f64) * 0.14 + (*uk as f64) * 0.008).clamp(0.05, 0.85);
                let mean = wr * 24.0 - (1.0 - wr) * 10.0;
                moves.push(json!({
                    "action": code,
                    "label": action_chinese(code),
                    "mean": (mean * 10.0).round() / 10.0,
                    "se": 0.0,
                    "win_rate": wr,
                    "deal_in_rate": 0.08,
                    "best": code == best,
                }));
            }
            for (t, sh, uk) in &rows {
                discards_json.push(json!({
                    "tile": t.index() as u32,
                    "shanten": sh,
                    "ukeire": uk,
                    "faan_shanten": sh,
                    "faan_ukeire": uk,
                    "target": Value::Null,
                    "solo": Value::Null,
                }));
            }
        } else {
            for &code in &legal {
                let is_best = code == best;
                moves.push(json!({
                    "action": code,
                    "label": action_chinese(code),
                    "mean": if is_best { 16.0 } else { 0.0 },
                    "se": 0.0,
                    "win_rate": if is_best { 0.55 } else { 0.30 },
                    "deal_in_rate": 0.08,
                    "best": is_best,
                }));
            }
        }
        let mut out = json!({
            "solver": {
                "seat": seat,
                "samples": 1,
                "elapsed_ms": 1.0,
                "moves": moves,
            },
            "danger": {
                "tiles": vec![0.04; 34],
                "threat": [0.0, 0.0, 0.0, 0.0],
            },
            "progress": {
                "shanten": cur_sh,
                "faan_shanten": cur_sh,
                "target": Value::Null,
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
        let claim = self.claim.as_ref().map(|c| json!([c.tile.index() as u32, c.from]));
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
                let patterns: Vec<(u8, u8)> = w.score.patterns.iter().map(|&(p, f)| (p.number(), f)).collect();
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
