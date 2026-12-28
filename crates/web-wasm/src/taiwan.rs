//! 16-tile Taiwan Mahjong (台灣麻雀 16張: 5 melds + 1 pair = 17 tiles to win)
//! engine, shanten calculator, Tai scorer, bots, and live-table solver.

use mahjong_tiles::{Tile, TileCounts};
use rand::seq::SliceRandom;
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};
use web_time::Instant;

use crate::{action_chinese, tile_chinese, RulesDto};

/// 5-meld + 1-pair frontier: `[pair 0..1][melds 0..5] -> max partials (0..5) or -1`.
#[derive(Clone, Copy)]
struct Frontier5([[i8; 6]; 2]);

impl Frontier5 {
    const EMPTY: Frontier5 = Frontier5([[-1; 6]; 2]);
    const ZERO: Frontier5 = Frontier5([[0, -1, -1, -1, -1, -1], [-1; 6]]);

    fn insert(&mut self, m: u8, t: u8, p: u8) {
        let cell = &mut self.0[p as usize][m.min(5) as usize];
        *cell = (*cell).max(t.min(5) as i8);
    }

    fn combine(&self, other: &Frontier5) -> Frontier5 {
        let mut out = Frontier5::EMPTY;
        for p1 in 0..2 {
            for m1 in 0..6 {
                let t1 = self.0[p1][m1];
                if t1 < 0 {
                    continue;
                }
                for p2 in 0..(2 - p1) {
                    for m2 in 0..(6 - m1) {
                        let t2 = other.0[p2][m2];
                        if t2 >= 0 {
                            out.insert((m1 + m2) as u8, (t1 + t2) as u8, (p1 + p2) as u8);
                        }
                    }
                }
            }
        }
        out
    }
}

fn search_group5(
    c: &mut [u8; 9],
    len: usize,
    mut i: usize,
    m: u8,
    t: u8,
    p: u8,
    chows: bool,
    out: &mut Frontier5,
) {
    while i < len && c[i] == 0 {
        i += 1;
    }
    if i == len {
        out.insert(m, t, p);
        return;
    }
    if c[i] >= 3 && m < 5 {
        c[i] -= 3;
        search_group5(c, len, i, m + 1, t, p, chows, out);
        c[i] += 3;
    }
    if chows && i + 2 < len && c[i + 1] > 0 && c[i + 2] > 0 && m < 5 {
        c[i] -= 1;
        c[i + 1] -= 1;
        c[i + 2] -= 1;
        search_group5(c, len, i, m + 1, t, p, chows, out);
        c[i] += 1;
        c[i + 1] += 1;
        c[i + 2] += 1;
    }
    if c[i] >= 2 {
        c[i] -= 2;
        if p == 0 {
            search_group5(c, len, i, m, t, 1, chows, out);
        }
        if t < 5 {
            search_group5(c, len, i, m, t + 1, p, chows, out);
        }
        c[i] += 2;
    }
    if chows && t < 5 {
        if i + 1 < len && c[i + 1] > 0 {
            c[i] -= 1;
            c[i + 1] -= 1;
            search_group5(c, len, i, m, t + 1, p, chows, out);
            c[i] += 1;
            c[i + 1] += 1;
        }
        if i + 2 < len && c[i + 2] > 0 {
            c[i] -= 1;
            c[i + 2] -= 1;
            search_group5(c, len, i, m, t + 1, p, chows, out);
            c[i] += 1;
            c[i + 2] += 1;
        }
    }
    let save = c[i];
    c[i] = 0;
    search_group5(c, len, i + 1, m, t, p, chows, out);
    c[i] = save;
}

fn group_frontier5(counts: &[u8], honours: bool) -> Frontier5 {
    if counts.iter().all(|&x| x == 0) {
        return Frontier5::ZERO;
    }
    let mut c = [0u8; 9];
    c[..counts.len()].copy_from_slice(counts);
    let mut out = Frontier5::EMPTY;
    search_group5(&mut c, counts.len(), 0, 0, 0, 0, !honours, &mut out);
    out
}

/// Exact shanten for 16-tile Taiwan Mahjong (5 melds + 1 pair = 17 tiles).
/// `-1` = complete win, `0` = ready (聽牌), `1..` = N向聽.
pub fn shanten_5(counts: &TileCounts, open_melds: usize) -> i8 {
    let mut f = Frontier5::ZERO;
    for suit in 0..3 {
        let slice = &counts.0[suit * 9..suit * 9 + 9];
        f = f.combine(&group_frontier5(slice, false));
    }
    f = f.combine(&group_frontier5(&counts.0[27..34], true));

    let need = 5i8 - (open_melds.min(5) as i8);
    let mut best = 2 * need;
    for p in 0..2 {
        for m in 0..=need.max(0) as usize {
            let t = f.0[p][m];
            if t < 0 {
                continue;
            }
            let capped_t = t.min(need - m as i8);
            let s = 2 * need - 2 * (m as i8) - capped_t - (p as i8);
            if s < best {
                best = s;
            }
        }
    }
    best
}

#[derive(Clone, Debug)]
pub struct TwMeld {
    pub kind: &'static str, // "chow" | "pung" | "kong"
    pub tile: u8,
    pub tiles: Vec<u8>,
    pub concealed: bool,
    pub from: Option<usize>,
}

impl TwMeld {
    fn to_json(&self) -> Value {
        json!({
            "kind": self.kind,
            "tile": self.tile,
            "tiles": self.tiles,
            "concealed": self.concealed,
            "from": self.from,
        })
    }
}

#[derive(Clone, Debug)]
struct TwClaim {
    tile: u8,
    from: usize,
    pending: Vec<usize>,
    choices: Vec<(usize, u16)>,
}

#[derive(Clone, Debug)]
pub struct TwScore {
    pub tai: u8,
    pub patterns: Vec<(u8, u8)>, // reuse pattern number codes for UI display
}

/// Score a complete 17-tile Taiwan Mahjong hand.
fn score_taiwan(
    hand: &TileCounts,
    melds: &[TwMeld],
    bonus_count: usize,
    seat: usize,
    prevailing_wind: usize,
    self_drawn: bool,
) -> TwScore {
    let mut pats: Vec<(u8, u8)> = Vec::new();
    let mut tai: u8 = 0;

    let open_count = melds.iter().filter(|m| !m.concealed).count();
    let concealed_all = open_count == 0;

    if concealed_all && self_drawn {
        // 門清一摸三 (+3台)
        pats.push((2, 3));
        tai = tai.saturating_add(3);
    } else {
        if concealed_all {
            pats.push((4, 1)); // 門清 +1
            tai = tai.saturating_add(1);
        }
        if self_drawn {
            pats.push((2, 1)); // 自摸 +1
            tai = tai.saturating_add(1);
        }
    }
    if seat == 0 {
        // 莊家 +1台
        pats.push((7, 1));
        tai = tai.saturating_add(1);
    }

    // Collect all tiles (concealed + melds) to check flushes & dragons/winds
    let mut all = *hand;
    for m in melds {
        for &t in &m.tiles {
            if t < 34 {
                all.add(Tile::from_index(t));
            }
        }
    }

    let mut suits_present = 0u8;
    let mut has_honours = false;
    for s in 0..3 {
        if (0..9).any(|k| all.0[s * 9 + k] > 0) {
            suits_present += 1;
        }
    }
    if (27..34).any(|k| all.0[k] > 0) {
        has_honours = true;
    }

    if suits_present == 1 && !has_honours {
        pats.push((17, 8)); // 清一色 +8台
        tai = tai.saturating_add(8);
    } else if suits_present == 1 && has_honours {
        pats.push((16, 4)); // 混一色 +4台
        tai = tai.saturating_add(4);
    }

    // Check dragons (Wh=31, G=32, R=33) and winds
    let has_triplet_of = |t: usize| -> bool {
        hand.0[t] >= 3
            || melds
                .iter()
                .any(|m| (m.kind == "pung" || m.kind == "kong") && m.tile as usize == t)
    };
    let dragon_triplets = [31, 32, 33].iter().filter(|&&t| has_triplet_of(t)).count();
    let dragon_pairs = [31, 32, 33]
        .iter()
        .filter(|&&t| !has_triplet_of(t) && hand.0[t] >= 2)
        .count();
    if dragon_triplets == 3 {
        pats.push((32, 8)); // 大三元 +8台
        tai = tai.saturating_add(8);
    } else if dragon_triplets == 2 && dragon_pairs >= 1 {
        pats.push((22, 4)); // 小三元 +4台
        tai = tai.saturating_add(4);
    } else if dragon_triplets > 0 {
        pats.push((9, dragon_triplets as u8)); // 三元牌 +1/刻
        tai = tai.saturating_add(dragon_triplets as u8);
    }

    if has_triplet_of(27 + prevailing_wind) {
        pats.push((7, 1)); // 圈風 +1
        tai = tai.saturating_add(1);
    }
    if has_triplet_of(27 + seat) {
        pats.push((8, 1)); // 門風 +1
        tai = tai.saturating_add(1);
    }

    // All pungs check (碰碰胡 +4台)
    let all_melds_pung = melds.iter().all(|m| m.kind == "pung" || m.kind == "kong");
    if all_melds_pung {
        let mut pair_cnt = 0;
        let mut ok_pung = true;
        for t in 0..34 {
            match hand.0[t] {
                0 | 3 => {}
                2 => pair_cnt += 1,
                _ => ok_pung = false,
            }
        }
        if ok_pung && pair_cnt == 1 {
            pats.push((15, 4)); // 碰碰胡 +4台
            tai = tai.saturating_add(4);
        }
    }

    if bonus_count > 0 {
        pats.push((11, bonus_count as u8)); // 花牌 +1/隻
        tai = tai.saturating_add(bonus_count as u8);
    }
    if tai == 0 {
        pats.push((13, 0)); // 底台（雞胡）
    }

    TwScore {
        tai,
        patterns: pats,
    }
}

#[derive(Clone)]
pub struct TaiwanState {
    pub rules: RulesDto,
    pub wall: Vec<u8>,
    pub hands: [TileCounts; 4],
    pub melds: [Vec<TwMeld>; 4],
    pub bonus: [Vec<u8>; 4],
    pub river: Vec<(usize, u8, bool)>,
    pub current: Option<usize>,
    pub phase: &'static str, // "turn" | "claim" | "over"
    pub last_drawn: Option<u8>,
    pub turn: usize,
    pub claim: Option<TwClaim>,
    pub events: Vec<Value>,
    pub result: Option<Value>,
}

impl TaiwanState {
    pub fn new_deal(rules: RulesDto, rng: &mut ChaCha8Rng) -> Self {
        let mut wall: Vec<u8> = Vec::with_capacity(144);
        for t in 0..34u8 {
            for _ in 0..4 {
                wall.push(t);
            }
        }
        if rules.flowers {
            for f in 34..42u8 {
                wall.push(f);
            }
        }
        wall.shuffle(rng);

        let mut st = TaiwanState {
            rules,
            wall,
            hands: [TileCounts::new(); 4],
            melds: [Vec::new(), Vec::new(), Vec::new(), Vec::new()],
            bonus: [Vec::new(), Vec::new(), Vec::new(), Vec::new()],
            river: Vec::new(),
            current: Some(0),
            phase: "turn",
            last_drawn: None,
            turn: 0,
            claim: None,
            events: Vec::new(),
            result: None,
        };

        // Deal 16 tiles to each seat, plus 1 extra (17th) to dealer East (0).
        for p in 0..4 {
            for _ in 0..16 {
                st.draw_initial(p);
            }
        }
        let drawn = st.draw_for_turn(0, false);
        st.last_drawn = drawn;
        st
    }

    fn pop_front(&mut self) -> Option<u8> {
        if self.wall.len() <= 16 {
            return None; // 鐵八墩 (16-tile dead wall)
        }
        Some(self.wall.remove(0))
    }

    fn pop_back(&mut self) -> Option<u8> {
        if self.wall.len() <= 16 {
            return None;
        }
        self.wall.pop()
    }

    fn draw_initial(&mut self, seat: usize) {
        while let Some(t) = self.pop_front() {
            if t >= 34 {
                self.bonus[seat].push(t);
                self.events
                    .push(json!({ "type": "bonus", "seat": seat, "tile": t }));
            } else {
                self.hands[seat].add(Tile::from_index(t));
                break;
            }
        }
    }

    fn draw_for_turn(&mut self, seat: usize, replacement: bool) -> Option<u8> {
        let mut repl = replacement;
        loop {
            let next = if repl {
                self.pop_back()
            } else {
                self.pop_front()
            };
            let Some(t) = next else {
                self.finish_draw();
                return None;
            };
            if t >= 34 {
                self.bonus[seat].push(t);
                self.events
                    .push(json!({ "type": "bonus", "seat": seat, "tile": t }));
                repl = true;
                continue;
            }
            self.hands[seat].add(Tile::from_index(t));
            self.events
                .push(json!({ "type": "draw", "seat": seat, "replacement": repl }));
            return Some(t);
        }
    }

    fn finish_draw(&mut self) {
        self.phase = "over";
        self.current = None;
        self.claim = None;
        self.events.push(json!({ "type": "exhaustive_draw" }));
        self.result = Some(json!({
            "wins": [],
            "deltas": [0, 0, 0, 0],
        }));
    }

    fn finish_win(&mut self, winner: usize, self_drawn: bool, from: Option<usize>, win_tile: u8) {
        let sc = score_taiwan(
            &self.hands[winner],
            &self.melds[winner],
            self.bonus[winner].len(),
            winner,
            self.rules.prevailing_wind,
            self_drawn,
        );
        // Base 3 + tai points per payer
        let pts = (3 + sc.tai as i32) * 2;
        let mut deltas = [0i32; 4];
        let mut paid_by = [0i32; 4];
        if self_drawn {
            for p in 0..4 {
                if p != winner {
                    deltas[p] -= pts;
                    deltas[winner] += pts;
                    paid_by[p] = pts;
                }
            }
        } else if let Some(f) = from {
            deltas[f] -= pts;
            deltas[winner] += pts;
            paid_by[f] = pts;
        }
        self.phase = "over";
        self.current = None;
        self.claim = None;
        self.events.push(json!({ "type": "win", "seat": winner }));
        self.result = Some(json!({
            "wins": [{
                "seat": winner,
                "score": {
                    "faan": sc.tai,
                    "total": pts,
                    "qualifying": sc.tai,
                    "limit": false,
                    "patterns": sc.patterns,
                },
                "self_drawn": self_drawn,
                "from": from,
                "win_tile": win_tile,
                "paid_by": paid_by,
                "liable": Value::Null,
                "robbed": false,
            }],
            "deltas": deltas,
        }));
    }

    pub fn is_terminal(&self) -> bool {
        self.phase == "over"
    }

    pub fn wall_remaining(&self) -> usize {
        self.wall.len().saturating_sub(16)
    }

    pub fn unseen(&self, seat: usize) -> TileCounts {
        let mut seen = self.hands[seat];
        for p in 0..4 {
            for m in &self.melds[p] {
                for &t in &m.tiles {
                    if t < 34 {
                        seen.add(Tile::from_index(t));
                    }
                }
            }
        }
        for &(_, t, claimed) in &self.river {
            if !claimed && t < 34 {
                seen.add(Tile::from_index(t));
            }
        }
        let mut u = TileCounts::new();
        for t in 0..34u8 {
            let left = 4u8.saturating_sub(seen.0[t as usize]);
            for _ in 0..left {
                u.add(Tile::from_index(t));
            }
        }
        u
    }

    pub fn legal_actions(&self) -> Vec<u16> {
        let Some(seat) = self.current else {
            return Vec::new();
        };
        let mut out = Vec::new();
        if self.phase == "turn" {
            // Self-drawn win?
            if shanten_5(&self.hands[seat], self.melds[seat].len()) == -1 {
                let sc = score_taiwan(
                    &self.hands[seat],
                    &self.melds[seat],
                    self.bonus[seat].len(),
                    seat,
                    self.rules.prevailing_wind,
                    true,
                );
                if sc.tai >= self.rules.min_faan {
                    out.push(34); // 自摸
                }
            }
            // Concealed kong (35 + tile)
            if self.wall_remaining() > 0 {
                for t in 0..34u8 {
                    if self.hands[seat].0[t as usize] == 4 {
                        out.push(35 + t as u16);
                    }
                }
                // Added kong (69 + tile)
                for m in &self.melds[seat] {
                    if m.kind == "pung" && self.hands[seat].0[m.tile as usize] > 0 {
                        out.push(69 + m.tile as u16);
                    }
                }
            }
            // Discards (0..33)
            for t in 0..34u8 {
                if self.hands[seat].0[t as usize] > 0 {
                    out.push(t as u16);
                }
            }
        } else if self.phase == "claim" {
            let Some(cl) = &self.claim else {
                return out;
            };
            let t = cl.tile;
            let mut test = self.hands[seat];
            test.add(Tile::from_index(t));
            if shanten_5(&test, self.melds[seat].len()) == -1 {
                let sc = score_taiwan(
                    &test,
                    &self.melds[seat],
                    self.bonus[seat].len(),
                    seat,
                    self.rules.prevailing_wind,
                    false,
                );
                if sc.tai >= self.rules.min_faan {
                    out.push(104); // 食糊
                }
            }
            let have = self.hands[seat].0[t as usize];
            if have >= 2 {
                out.push(105); // 碰
            }
            if have >= 3 && self.wall_remaining() > 0 {
                out.push(106); // 槓
            }
            // Chow only for next seat (from + 1) % 4 on suited tiles
            if seat == (cl.from + 1) % 4 && t < 27 {
                let suit = t / 9;
                let rank = t % 9;
                for offset in 0..=2u8 {
                    if rank < offset {
                        continue;
                    }
                    let low_r = rank - offset;
                    if low_r + 2 > 8 {
                        continue;
                    }
                    let low = suit * 9 + low_r;
                    let ok = (0..3).all(|k| {
                        let x = low + k;
                        x == t || self.hands[seat].0[x as usize] > 0
                    });
                    if ok {
                        out.push(107 + low as u16);
                    }
                }
            }
            out.push(103); // 過
        }
        out
    }

    fn seat_has_claim_options(&self, seat: usize, tile: u8, from: usize) -> bool {
        let mut test = self.hands[seat];
        test.add(Tile::from_index(tile));
        if shanten_5(&test, self.melds[seat].len()) == -1 {
            return true;
        }
        let have = self.hands[seat].0[tile as usize];
        if have >= 2 {
            return true;
        }
        if seat == (from + 1) % 4 && tile < 27 {
            let suit = tile / 9;
            let rank = tile % 9;
            for offset in 0..=2u8 {
                if rank < offset {
                    continue;
                }
                let low_r = rank - offset;
                if low_r + 2 > 8 {
                    continue;
                }
                let low = suit * 9 + low_r;
                if (0..3).all(|k| {
                    let x = low + k;
                    x == tile || self.hands[seat].0[x as usize] > 0
                }) {
                    return true;
                }
            }
        }
        false
    }

    pub fn apply(&mut self, code: u16) -> Result<(), String> {
        let legal = self.legal_actions();
        if !legal.contains(&code) {
            return Err(format!("illegal action {code}"));
        }
        let seat = self.current.ok_or_else(|| "hand is over".to_string())?;

        if self.phase == "turn" {
            if code == 34 {
                let wt = self.last_drawn.unwrap_or(0);
                self.finish_win(seat, true, None, wt);
                return Ok(());
            }
            if (35..69).contains(&code) {
                let t = (code - 35) as u8;
                for _ in 0..4 {
                    self.hands[seat].remove(Tile::from_index(t));
                }
                self.melds[seat].push(TwMeld {
                    kind: "kong",
                    tile: t,
                    tiles: vec![t, t, t, t],
                    concealed: true,
                    from: None,
                });
                self.events
                    .push(json!({ "type": "concealed_kong", "seat": seat, "tile": t }));
                self.last_drawn = self.draw_for_turn(seat, true);
                return Ok(());
            }
            if (69..103).contains(&code) {
                let t = (code - 69) as u8;
                self.hands[seat].remove(Tile::from_index(t));
                if let Some(m) = self.melds[seat]
                    .iter_mut()
                    .find(|m| m.kind == "pung" && m.tile == t)
                {
                    m.kind = "kong";
                    m.tiles.push(t);
                }
                self.events
                    .push(json!({ "type": "added_kong", "seat": seat, "tile": t }));
                self.last_drawn = self.draw_for_turn(seat, true);
                return Ok(());
            }
            // Discard
            let t = code as u8;
            let from_hand = self.last_drawn != Some(t);
            self.hands[seat].remove(Tile::from_index(t));
            self.last_drawn = None;
            self.river.push((seat, t, false));
            self.turn += 1;
            self.events.push(json!({
                "type": "discard",
                "seat": seat,
                "tile": t,
                "from_hand": from_hand,
            }));

            let mut pending = Vec::new();
            for step in 1..=3 {
                let s = (seat + step) % 4;
                if self.seat_has_claim_options(s, t, seat) {
                    pending.push(s);
                }
            }
            if pending.is_empty() {
                let next = (seat + 1) % 4;
                self.current = Some(next);
                self.phase = "turn";
                self.last_drawn = self.draw_for_turn(next, false);
            } else {
                let first = pending[0];
                self.claim = Some(TwClaim {
                    tile: t,
                    from: seat,
                    pending,
                    choices: Vec::new(),
                });
                self.phase = "claim";
                self.current = Some(first);
            }
            return Ok(());
        }

        // Claim phase
        let mut cl = self.claim.take().ok_or_else(|| "no claim".to_string())?;
        cl.choices.push((seat, code));
        cl.pending.retain(|&s| s != seat);

        // If someone declared Win (104), resolve immediately (截糊 in turn order)
        if code == 104 {
            let t = cl.tile;
            let from = cl.from;
            self.hands[seat].add(Tile::from_index(t));
            if let Some(last) = self.river.last_mut() {
                last.2 = true;
            }
            self.finish_win(seat, false, Some(from), t);
            return Ok(());
        }

        if let Some(&next_seat) = cl.pending.first() {
            self.claim = Some(cl);
            self.current = Some(next_seat);
            return Ok(());
        }

        // All claimers responded: priority Kong/Pung > Chow > Pass
        let winner_claim = cl
            .choices
            .iter()
            .find(|&&(_, a)| a == 106 || a == 105)
            .or_else(|| cl.choices.iter().find(|&&(_, a)| a >= 107))
            .copied();

        if let Some((claimer, act)) = winner_claim {
            let t = cl.tile;
            let from = cl.from;
            if let Some(last) = self.river.last_mut() {
                last.2 = true;
            }
            if act == 105 {
                for _ in 0..2 {
                    self.hands[claimer].remove(Tile::from_index(t));
                }
                let meld = TwMeld {
                    kind: "pung",
                    tile: t,
                    tiles: vec![t, t, t],
                    concealed: false,
                    from: Some(from),
                };
                self.events.push(json!({ "type": "claim", "seat": claimer, "from": from, "meld": meld.to_json() }));
                self.melds[claimer].push(meld);
                self.current = Some(claimer);
                self.phase = "turn";
                self.last_drawn = None;
            } else if act == 106 {
                for _ in 0..3 {
                    self.hands[claimer].remove(Tile::from_index(t));
                }
                let meld = TwMeld {
                    kind: "kong",
                    tile: t,
                    tiles: vec![t, t, t, t],
                    concealed: false,
                    from: Some(from),
                };
                self.events.push(json!({ "type": "claim", "seat": claimer, "from": from, "meld": meld.to_json() }));
                self.melds[claimer].push(meld);
                self.current = Some(claimer);
                self.phase = "turn";
                self.last_drawn = self.draw_for_turn(claimer, true);
            } else if act >= 107 {
                let low = (act - 107) as u8;
                for k in 0..3u8 {
                    let x = low + k;
                    if x != t {
                        self.hands[claimer].remove(Tile::from_index(x));
                    }
                }
                let meld = TwMeld {
                    kind: "chow",
                    tile: low,
                    tiles: vec![low, low + 1, low + 2],
                    concealed: false,
                    from: Some(from),
                };
                self.events.push(json!({ "type": "claim", "seat": claimer, "from": from, "meld": meld.to_json() }));
                self.melds[claimer].push(meld);
                self.current = Some(claimer);
                self.phase = "turn";
                self.last_drawn = None;
            }
        } else {
            let next = (cl.from + 1) % 4;
            self.current = Some(next);
            self.phase = "turn";
            self.last_drawn = self.draw_for_turn(next, false);
        }
        Ok(())
    }

    pub fn observation_json(&self, seat: usize) -> Value {
        let hand: Vec<u32> = self.hands[seat]
            .tiles()
            .into_iter()
            .map(|t| t.index() as u32)
            .collect();
        let drawn = if self.current == Some(seat) {
            self.last_drawn.map(|x| x as u32)
        } else {
            None
        };
        let melds: Vec<Vec<Value>> = (0..4)
            .map(|p| self.melds[p].iter().map(TwMeld::to_json).collect())
            .collect();
        let bonus: Vec<Vec<u32>> = (0..4)
            .map(|p| self.bonus[p].iter().map(|&x| x as u32).collect())
            .collect();
        let concealed_counts: Vec<usize> = (0..4).map(|p| self.hands[p].total() as usize).collect();
        let river: Vec<(usize, u32, bool)> = self
            .river
            .iter()
            .map(|&(s, t, c)| (s, t as u32, c))
            .collect();
        let claim = self.claim.as_ref().map(|c| (c.tile as u32, c.from));
        let legal: Vec<u16> = if self.current == Some(seat) {
            self.legal_actions()
        } else {
            Vec::new()
        };
        let unseen = self.unseen(seat).0.to_vec();

        json!({
            "seat": seat,
            "phase": self.phase,
            "current_player": self.current,
            "turn": self.turn,
            "wall_remaining": self.wall_remaining(),
            "hand": hand,
            "last_drawn": drawn,
            "melds": melds,
            "bonus": bonus,
            "concealed_counts": concealed_counts,
            "river": river,
            "claim": claim,
            "liable": [Value::Null, Value::Null, Value::Null, Value::Null],
            "legal": legal,
            "unseen": unseen,
        })
    }

    fn waits_for_counts(
        &self,
        counts: &TileCounts,
        seat: usize,
        unseen: &TileCounts,
    ) -> Vec<Value> {
        let open = self.melds[seat].len();
        if counts.total() as usize + 3 * open != 16 {
            return Vec::new();
        }
        if shanten_5(counts, open) != 0 {
            return Vec::new();
        }
        let min_tai = self.rules.min_faan;
        let bonus_len = self.bonus[seat].len();
        let pwind = self.rules.prevailing_wind;
        let mut out = Vec::new();
        for t in Tile::all_kinds() {
            if counts[t] >= 4 {
                continue;
            }
            let mut c2 = *counts;
            c2.add(t);
            if shanten_5(&c2, open) == -1 {
                let s_disc = score_taiwan(&c2, &self.melds[seat], bonus_len, seat, pwind, false);
                let s_self = score_taiwan(&c2, &self.melds[seat], bonus_len, seat, pwind, true);
                let can_claim = s_disc.tai >= min_tai;
                let can_self = s_self.tai >= min_tai;
                if can_claim || can_self {
                    let left = unseen[t] as u32;
                    let faan = if can_claim { s_disc.tai } else { s_self.tai };
                    out.push(json!({
                        "tile": t.index() as u32,
                        "label": tile_chinese(t.index() as usize),
                        "left": left,
                        "faan": faan,
                        "self_only": !can_claim,
                    }));
                }
            }
        }
        out
    }

    /// Returns `(waits, discard_waits)` for Tenpai display on `seat`.
    pub fn waits_json(&self, seat: usize) -> (Value, Value) {
        if self.is_terminal() {
            return (json!([]), json!({}));
        }
        let unseen = self.unseen(seat);
        let hand = &self.hands[seat];
        let open = self.melds[seat].len();
        let total = hand.total() as usize + 3 * open;
        if total == 16 {
            let waits = self.waits_for_counts(hand, seat, &unseen);
            (json!(waits), json!({}))
        } else if total == 17 {
            let mut map = serde_json::Map::new();
            for d in Tile::all_kinds() {
                if hand[d] == 0 {
                    continue;
                }
                let mut after = *hand;
                after.remove(d);
                let w = self.waits_for_counts(&after, seat, &unseen);
                if !w.is_empty() {
                    map.insert((d.index() as u32).to_string(), json!(w));
                }
            }
            (json!([]), Value::Object(map))
        } else {
            (json!([]), json!({}))
        }
    }

    /// Evaluate all legal actions for the current player; returns `(best_action, moves_json, discards_json)`.
    pub fn evaluate_moves(&self, seat: usize) -> (u16, Vec<Value>, Vec<Value>) {
        let legal = self.legal_actions();
        let unseen = self.unseen(seat);
        let open = self.melds[seat].len();

        // Immediate win
        if legal.contains(&34) {
            return (34, vec![make_move(34, 24.0, 1.0, 0.0, true)], Vec::new());
        }
        if legal.contains(&104) {
            return (104, vec![make_move(104, 18.0, 1.0, 0.0, true)], Vec::new());
        }

        if self.phase == "claim" {
            let cur_sh = shanten_5(&self.hands[seat], open);
            let mut scored: Vec<(u16, f64)> = Vec::new();
            let cl_tile = self.claim.as_ref().map(|c| c.tile).unwrap_or(0);
            for &a in &legal {
                if a == 103 {
                    scored.push((a, 0.0));
                } else if a == 105 || a == 106 {
                    let mut c = self.hands[seat];
                    let take = if a == 106 { 3 } else { 2 };
                    for _ in 0..take {
                        c.remove(Tile::from_index(cl_tile));
                    }
                    let new_sh = shanten_5(&c, open + 1);
                    let bonus = if new_sh < cur_sh { 5.5 } else { -2.0 };
                    scored.push((a, bonus));
                } else if a >= 107 {
                    let low = (a - 107) as u8;
                    let mut c = self.hands[seat];
                    for k in 0..3u8 {
                        let x = low + k;
                        if x != cl_tile {
                            c.remove(Tile::from_index(x));
                        }
                    }
                    let new_sh = shanten_5(&c, open + 1);
                    let bonus = if new_sh < cur_sh { 3.5 } else { -2.5 };
                    scored.push((a, bonus));
                }
            }
            scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
            let best = scored.first().map(|x| x.0).unwrap_or(103);
            let moves = scored
                .into_iter()
                .map(|(a, ev)| {
                    make_move(a, ev, (0.25 + ev * 0.02).clamp(0.05, 0.9), 0.12, a == best)
                })
                .collect();
            return (best, moves, Vec::new());
        }

        // Turn phase: evaluate every discard by (shanten_5, -ukeire, safety)
        let mut rows: Vec<(u8, i8, u32, f64)> = Vec::new();
        for &a in &legal {
            if a >= 34 {
                continue;
            }
            let t = a as u8;
            let mut c = self.hands[seat];
            c.remove(Tile::from_index(t));
            let sh = shanten_5(&c, open);
            let mut uk = 0u32;
            for x in 0..34u8 {
                let left = unseen.0[x as usize] as u32;
                if left == 0 {
                    continue;
                }
                c.add(Tile::from_index(x));
                if shanten_5(&c, open) < sh {
                    uk += left;
                }
                c.remove(Tile::from_index(x));
            }
            // Prefer discarding tiles already visible in river (safer)
            let river_copies = self.river.iter().filter(|r| r.1 == t).count() as f64;
            let score = -(sh as f64) * 10.0 + (uk as f64) * 0.35 + river_copies * 0.4;
            rows.push((t, sh, uk, score));
        }
        rows.sort_by(|a, b| {
            a.1.cmp(&b.1)
                .then(b.2.cmp(&a.2))
                .then(b.3.partial_cmp(&a.3).unwrap_or(std::cmp::Ordering::Equal))
        });

        let best = rows.first().map(|r| r.0 as u16).unwrap_or_else(|| legal[0]);
        let moves: Vec<Value> = rows
            .iter()
            .take(6)
            .map(|&(t, sh, uk, sc)| {
                let win_rate = ((5.0 - sh as f64) * 0.08 + (uk as f64) * 0.004).clamp(0.04, 0.72);
                let deal_in = (0.14
                    - (self.river.iter().filter(|r| r.1 == t).count() as f64) * 0.03)
                    .clamp(0.03, 0.22);
                make_move(t as u16, sc, win_rate, deal_in, t as u16 == best)
            })
            .collect();
        let discards_json: Vec<Value> = rows
            .iter()
            .map(|&(t, sh, uk, _)| {
                json!({
                    "tile": t,
                    "shanten": sh,
                    "ukeire": uk,
                    "faan_shanten": sh,
                    "faan_ukeire": uk,
                    "target": Value::Null,
                    "solo": Value::Null,
                })
            })
            .collect();
        (best, moves, discards_json)
    }

    pub fn choose_bot_action(&self, level: &str, rng: &mut ChaCha8Rng) -> u16 {
        let Some(seat) = self.current else {
            return 103;
        };
        let (best, moves, _) = self.evaluate_moves(seat);
        if level == "easy" && moves.len() >= 2 && rng.gen_bool(0.25) {
            return moves[1]["action"].as_u64().unwrap_or(best as u64) as u16;
        }
        best
    }

    /// Infer the best strategic Taiwan 16-tile target route (`progress.target`) & estimated Tai.
    pub fn infer_target(&self, seat: usize) -> (Value, u8, &'static str) {
        infer_taiwan_hand_target(
            &self.hands[seat],
            &self.melds[seat],
            self.bonus[seat].len(),
            seat,
            self.rules.prevailing_wind,
        )
    }

    /// Real 16-tile Taiwan Mahjong opponent threat & tile danger estimator
    /// (replaces hardcoded `vec![0.05; 34]` and `vec![0.0; 4]`).
    pub fn estimate_danger(&self, viewer: usize) -> ([f64; 34], [f64; 4], Vec<&'static str>) {
        let unseen = self.unseen(viewer);
        let mut opp_discarded = [[false; 34]; 4];
        let mut river_counts_by_seat = [0usize; 4];
        let mut total_seen = [0u8; 34];

        for &(s, t, _) in &self.river {
            if (t as usize) < 34 {
                opp_discarded[s][t as usize] = true;
                river_counts_by_seat[s] += 1;
                total_seen[t as usize] = total_seen[t as usize].saturating_add(1);
            }
        }
        for p in 0..4 {
            for m in &self.melds[p] {
                for &mt in &m.tiles {
                    if (mt as usize) < 34 {
                        total_seen[mt as usize] = total_seen[mt as usize].saturating_add(1);
                    }
                }
            }
        }

        let wall_rem = self.wall_remaining();
        let late_factor = if wall_rem <= 20 {
            1.35
        } else if wall_rem <= 36 {
            1.15
        } else {
            0.85
        };

        let mut threats = [0.0_f64; 4];
        let mut opp_suit_focus: [Option<usize>; 4] = [None; 4];
        let mut top_opp = (viewer + 1) % 4;
        let mut top_th = -1.0_f64;

        for p in 0..4 {
            if p == viewer {
                continue;
            }
            let open_cnt = self.melds[p].iter().filter(|m| !m.concealed).count();
            let total_melds = self.melds[p].len();
            let turns = river_counts_by_seat[p];
            // In 16-tile Taiwan Mahjong (5 melds needed), 3+ melds or 10+ discards signals strong tenpai danger
            let meld_threat = match total_melds {
                0 => 0.06,
                1 => 0.14,
                2 => 0.26,
                3 => 0.44,
                4 => 0.68,
                _ => 0.82,
            };
            let turn_threat = (turns as f64) * 0.022;
            let dealer_boost = if p == 0 { 0.06 } else { 0.0 }; // 莊家連莊壓力
            let th = ((meld_threat + turn_threat + dealer_boost) * late_factor).clamp(0.04, 0.92);
            threats[p] = th;
            if th > top_th {
                top_th = th;
                top_opp = p;
            }

            if open_cnt >= 3 {
                let mut sc = [0usize; 3];
                let mut hon = 0usize;
                for m in &self.melds[p] {
                    if (m.tile as usize) < 27 {
                        sc[(m.tile as usize) / 9] += 1;
                    } else {
                        hon += 1;
                    }
                }
                for s in 0..3 {
                    if sc[s] >= 2 && sc[s] + hon == total_melds {
                        opp_suit_focus[p] = Some(s);
                    }
                }
            }
        }

        let mut danger = [0.0_f64; 34];
        let mut safety_tags = Vec::with_capacity(34);

        for ti in 0..34usize {
            let left = unseen.0[ti];
            let visible = 4u8.saturating_sub(left);
            let mut tile_risk = 0.0_f64;

            for p in 0..4 {
                if p == viewer {
                    continue;
                }
                if opp_discarded[p][ti] {
                    // Genbutsu (現物) against seat `p`: near-zero deal-in risk to `p`
                    continue;
                }
                let mut base = threats[p] * 0.22;
                if ti >= 27 {
                    base *= match visible {
                        0 => 1.15, // 生張字牌
                        1 => 0.80,
                        2 => 0.35, // 熟張字牌
                        _ => 0.08,
                    };
                } else {
                    let suit = ti / 9;
                    let rank = ti % 9;
                    let sb = suit * 9;
                    let suji = match rank {
                        0 => opp_discarded[p][sb + 3],
                        1 => opp_discarded[p][sb + 4],
                        2 => opp_discarded[p][sb + 5],
                        3 => opp_discarded[p][sb] && opp_discarded[p][sb + 6],
                        4 => opp_discarded[p][sb + 1] && opp_discarded[p][sb + 7],
                        5 => opp_discarded[p][sb + 2] && opp_discarded[p][sb + 8],
                        6 => opp_discarded[p][sb + 3],
                        7 => opp_discarded[p][sb + 4],
                        _ => opp_discarded[p][sb + 5],
                    };
                    let kabe = (rank <= 2 && unseen.0[sb + rank + 1] == 0)
                        || (rank >= 6 && unseen.0[sb + rank - 1] == 0);
                    if kabe {
                        base *= 0.32;
                    } else if suji {
                        base *= 0.48;
                    } else if (2..=6).contains(&rank) {
                        base *= 1.28; // 無筋中張
                    } else {
                        base *= 0.82;
                    }
                    if opp_suit_focus[p] == Some(suit) {
                        base *= 1.65; // Opponent pursuing Half/Full Flush in this suit!
                    }
                }
                tile_risk = 1.0 - (1.0 - tile_risk) * (1.0 - base.clamp(0.0, 0.55));
            }
            danger[ti] = tile_risk.clamp(0.01, 0.85);

            // Safety classification against primary threat `top_opp`
            if opp_discarded[top_opp][ti] {
                safety_tags.push("genbutsu");
            } else if ti >= 27 {
                if visible >= 2 || left == 0 {
                    safety_tags.push("dead_honour");
                } else {
                    safety_tags.push("live_honour");
                }
            } else {
                let sb = (ti / 9) * 9;
                let rank = ti % 9;
                let kabe = (rank <= 2 && unseen.0[sb + rank + 1] == 0)
                    || (rank >= 6 && unseen.0[sb + rank - 1] == 0);
                let suji = match rank {
                    0 => opp_discarded[top_opp][sb + 3],
                    1 => opp_discarded[top_opp][sb + 4],
                    2 => opp_discarded[top_opp][sb + 5],
                    3 => opp_discarded[top_opp][sb] && opp_discarded[top_opp][sb + 6],
                    4 => opp_discarded[top_opp][sb + 1] && opp_discarded[top_opp][sb + 7],
                    5 => opp_discarded[top_opp][sb + 2] && opp_discarded[top_opp][sb + 8],
                    6 => opp_discarded[top_opp][sb + 3],
                    7 => opp_discarded[top_opp][sb + 4],
                    _ => opp_discarded[top_opp][sb + 5],
                };
                if kabe {
                    safety_tags.push("kabe");
                } else if suji {
                    safety_tags.push("suji");
                } else if (2..=6).contains(&rank) {
                    safety_tags.push("raw_middle");
                } else {
                    safety_tags.push("terminal_edge");
                }
            }
        }

        (danger, threats, safety_tags)
    }

    /// Determinize hidden opponent 16-tile hands & remaining wall consistent with `viewer`'s observation.
    fn determinize_for(&self, viewer: usize, rng: &mut ChaCha8Rng) -> TaiwanState {
        let mut sim = self.clone();
        let unseen = self.unseen(viewer);

        let mut opp_discarded = [[false; 34]; 4];
        for &(s, t, _) in &self.river {
            if (t as usize) < 34 {
                opp_discarded[s][t as usize] = true;
            }
        }

        let mut pool: Vec<u8> = Vec::with_capacity(112);
        for ti in 0..34u8 {
            for _ in 0..unseen.0[ti as usize] {
                pool.push(ti);
            }
        }
        pool.shuffle(rng);

        let mut cursor = 0usize;
        for p in 0..4 {
            if p == viewer {
                continue;
            }
            let need = self.hands[p].total() as usize;
            let mut h = TileCounts::new();
            // Lightweight rejection bias away from tiles seat `p` already discarded
            for _ in 0..need {
                if cursor < pool.len() {
                    if opp_discarded[p][pool[cursor] as usize]
                        && cursor + 1 < pool.len()
                        && rng.gen_bool(0.75)
                    {
                        pool.swap(cursor, cursor + 1);
                    }
                    h.add(Tile::from_index(pool[cursor]));
                    cursor += 1;
                }
            }
            sim.hands[p] = h;
        }

        // Remaining pool + any unseen flower tiles form `sim.wall` (preserving exact `self.wall.len()`)
        let mut new_wall: Vec<u8> = pool[cursor..].to_vec();
        if self.rules.flowers {
            let mut seen_flowers = [false; 8];
            for p in 0..4 {
                for &b in &self.bonus[p] {
                    if (34..42).contains(&b) {
                        seen_flowers[(b - 34) as usize] = true;
                    }
                }
            }
            for fi in 0..8u8 {
                if !seen_flowers[fi as usize] && new_wall.len() < self.wall.len() {
                    new_wall.push(34 + fi);
                }
            }
        }
        // Pad or trim to exact `self.wall.len()` so dead-wall (`鐵八墩` = 16) draw count matches exactly
        while new_wall.len() > self.wall.len() {
            new_wall.pop();
        }
        new_wall.shuffle(rng);
        sim.wall = new_wall;
        sim
    }

    /// Fast rollout policy for 16-tile Taiwan Monte Carlo playouts (respects Menzen-Tsumo & late safety).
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
        let Some(seat) = self.current else {
            return legal[0];
        };
        let open = self.melds[seat].len();
        let is_menzen = self.melds[seat].iter().all(|m| m.concealed);

        if self.phase == "claim" {
            let cur_sh = shanten_5(&self.hands[seat], open);
            let cl_tile = self.claim.as_ref().map(|c| c.tile).unwrap_or(0);
            let mut best_call = 103u16;
            let mut best_gain = 0.0_f64;
            // Calling breaks 門清一摸三 (+3台 on self-draw), so require genuine shanten advance & speed value!
            let menzen_threshold = if is_menzen && cur_sh >= 2 && cl_tile < 27 {
                1.5
            } else {
                0.2
            };
            for &a in &legal {
                if a == 105 || a == 106 {
                    let mut c = self.hands[seat];
                    let take = if a == 106 { 3 } else { 2 };
                    for _ in 0..take {
                        c.remove(Tile::from_index(cl_tile));
                    }
                    let new_sh = shanten_5(&c, open + 1);
                    if new_sh < cur_sh {
                        let gain = if cl_tile >= 27 { 3.2 } else { 2.2 };
                        if gain > menzen_threshold && gain > best_gain {
                            best_gain = gain;
                            best_call = a;
                        }
                    }
                } else if a >= 107 {
                    let low = (a - 107) as u8;
                    let mut c = self.hands[seat];
                    for k in 0..3u8 {
                        let x = low + k;
                        if x != cl_tile {
                            c.remove(Tile::from_index(x));
                        }
                    }
                    let new_sh = shanten_5(&c, open + 1);
                    // Only chow from Menzen if reaching <= 1 shanten (fast ready!) or already open
                    if new_sh < cur_sh && (!is_menzen || new_sh <= 1) {
                        let gain = if new_sh == 0 { 3.0 } else { 1.6 };
                        if gain > menzen_threshold && gain > best_gain {
                            best_gain = gain;
                            best_call = a;
                        }
                    }
                }
            }
            return best_call;
        }

        // Turn phase: ultra-fast O(17) shanten_5 + connectivity + late safety (no nested 34-tile loop!)
        let unseen = self.unseen(seat);
        let hand = &self.hands[seat];
        let cur_sh = shanten_5(hand, open);
        let late_defend = self.wall_remaining() <= 20 && cur_sh >= 2;
        let mut best_act = legal[0];
        let mut best_sc = f64::NEG_INFINITY;

        for &a in &legal {
            if (35..69).contains(&a) && cur_sh >= 0 {
                return a; // Concealed kong keeps Menzen!
            }
            if a >= 34 {
                continue;
            }
            let t = a as usize;
            let mut c = *hand;
            c.remove(Tile::from_index(a as u8));
            let sh = shanten_5(&c, open);
            let visible = 4u8.saturating_sub(unseen.0[t]) as f64;
            let conn = tile_shape_keep_bonus(hand, t);
            let sc = if late_defend {
                -(sh as f64) * 6.0 + visible * 3.5 - conn * 0.10
            } else {
                -(sh as f64) * 18.0 + visible * 0.25 - conn * 0.22
            };
            if sc > best_sc {
                best_sc = sc;
                best_act = a;
            }
        }
        best_act
    }

    /// Master 16-Tile Taiwan Mahjong Hints Engine (`hints_json`):
    /// Runs CRN Monte Carlo playouts (`determinize_for`) within `budget_ms`, real danger reading,
    /// Menzen-Tsumo (`門清一摸三`) call evaluation, and compound-shape target diagnostics.
    pub fn hints_json(&self, seat: usize, budget_ms: u32, seed: u64) -> Value {
        let start = Instant::now();
        let legal = self.legal_actions();
        let unseen = self.unseen(seat);
        let open = self.melds[seat].len();
        let is_menzen = self.melds[seat].iter().all(|m| m.concealed);
        let cur_sh = shanten_5(&self.hands[seat], open);
        let (danger_tiles, threats, safety_tags) = self.estimate_danger(seat);
        let max_threat = threats.iter().copied().fold(0.0_f64, f64::max);
        let (target_val, est_tai, route_name) = self.infer_target(seat);

        // Build discard rows & candidate shortlist
        let mut discard_rows: Vec<(u8, i8, u32, f64)> = Vec::new();
        if self.phase == "turn" {
            for &a in &legal {
                if a >= 34 {
                    continue;
                }
                let t = a as u8;
                let mut c = self.hands[seat];
                c.remove(Tile::from_index(t));
                let sh = shanten_5(&c, open);
                let mut uk = 0u32;
                for x in 0..34u8 {
                    let left = unseen.0[x as usize] as u32;
                    if left == 0 {
                        continue;
                    }
                    c.add(Tile::from_index(x));
                    if shanten_5(&c, open) < sh {
                        uk += left;
                    }
                    c.remove(Tile::from_index(x));
                }
                let conn = tile_shape_keep_bonus(&self.hands[seat], t as usize);
                let safety_pen = if max_threat >= 0.35 && cur_sh >= 2 {
                    danger_tiles[t as usize] * 24.0
                } else {
                    danger_tiles[t as usize] * 4.5
                };
                let prio = -(sh as f64) * 18.0 + (uk as f64) * 0.50 - conn * 0.14 - safety_pen;
                discard_rows.push((t, sh, uk, prio));
            }
            discard_rows.sort_by(|a, b| {
                a.1.cmp(&b.1)
                    .then(b.2.cmp(&a.2))
                    .then(b.3.partial_cmp(&a.3).unwrap_or(std::cmp::Ordering::Equal))
            });
        }

        let mut candidates: Vec<u16> = Vec::new();
        let mut menzen_call_warning = Value::Null;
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
            // Sort discard candidates by prio (including safety when defending)
            let mut by_prio = discard_rows.clone();
            by_prio.sort_by(|a, b| b.3.partial_cmp(&a.3).unwrap_or(std::cmp::Ordering::Equal));
            for &(t, _, _, _) in by_prio.iter().take(6) {
                let code = t as u16;
                if legal.contains(&code) && !candidates.contains(&code) {
                    candidates.push(code);
                }
            }
            // Always include safest Genbutsu option when under threat
            if max_threat >= 0.30 {
                if let Some(&(safe_t, _, _, _)) = discard_rows.iter().min_by(|a, b| {
                    danger_tiles[a.0 as usize]
                        .partial_cmp(&danger_tiles[b.0 as usize])
                        .unwrap_or(std::cmp::Ordering::Equal)
                }) {
                    let scode = safe_t as u16;
                    if legal.contains(&scode) && !candidates.contains(&scode) {
                        candidates.push(scode);
                    }
                }
            }
        } else {
            candidates.extend_from_slice(&legal);
            if is_menzen && cur_sh >= 2 && legal.iter().any(|&a| a == 105 || a >= 107) {
                menzen_call_warning = json!({
                    "breaks_menzen_tsumo": true,
                    "message": "台麻「門清一摸三」自摸多計 3 台！目前尚在 2 向聽以上，過早吃碰副露會損失門清台數兼縮短防守手牌。",
                });
            }
        }
        if candidates.is_empty() && !legal.is_empty() {
            candidates.push(legal[0]);
        }

        let k_len = candidates.len();
        let max_samples = if k_len <= 1 { 1 } else { 140 };
        let time_limit_ms = (budget_ms.max(90) as f64) * 0.80;
        let mut rng = ChaCha8Rng::seed_from_u64(seed ^ 0x5457_3136);

        let mut sum = vec![0.0_f64; k_len];
        let mut sum_sq = vec![0.0_f64; k_len];
        let mut diff_sum = vec![0.0_f64; k_len];
        let mut diff_sq = vec![0.0_f64; k_len];
        let mut wins = vec![0usize; k_len];
        let mut deal_ins = vec![0usize; k_len];
        let mut samples_done = 0usize;

        if k_len == 1 {
            let is_win = candidates[0] == 34 || candidates[0] == 104;
            let pts = ((3 + est_tai as i32) * 2 * if candidates[0] == 34 { 3 } else { 1 }) as f64;
            sum[0] = if is_win { pts } else { 0.0 };
            wins[0] = usize::from(is_win);
            samples_done = 1;
        } else {
            for s_idx in 0..max_samples {
                if s_idx >= 6
                    && (s_idx % 3 == 0)
                    && start.elapsed().as_secs_f64() * 1000.0 >= time_limit_ms
                {
                    break;
                }
                let world = self.determinize_for(seat, &mut rng);
                let mut trial_vals = vec![0.0_f64; k_len];

                for (ci, &cand) in candidates.iter().enumerate() {
                    let mut sim = world.clone();
                    let _ = sim.apply(cand);
                    let mut guard = 0usize;
                    while !sim.is_terminal() && guard < 240 {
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
                        delta = res["deltas"]
                            .get(seat)
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0) as f64;
                        if let Some(w_arr) = res["wins"].as_array() {
                            for w in w_arr {
                                if w["seat"].as_u64() == Some(seat as u64) {
                                    won = true;
                                }
                                if !w["self_drawn"].as_bool().unwrap_or(false)
                                    && w["from"].as_u64() == Some(seat as u64)
                                {
                                    dealt = true;
                                }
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
        let row_map: std::collections::HashMap<u8, (i8, u32, f64)> = discard_rows
            .iter()
            .map(|&(t, sh, uk, p)| (t, (sh, uk, p)))
            .collect();

        let mut moves: Vec<Value> = candidates
            .iter()
            .enumerate()
            .map(|(ci, &code)| {
                let raw_mean = sum[ci] / n_f;
                let shape_nudge = if code < 34 {
                    row_map
                        .get(&(code as u8))
                        .map(|&(sh, uk, _)| {
                            (uk as f64) * 0.045
                                - (sh as f64) * 0.65
                                - danger_tiles[code as usize] * 1.4
                        })
                        .unwrap_or(0.0)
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
                let mc_dr = (deal_ins[ci] as f64) / n_f;
                let dr = if code < 34 {
                    (mc_dr * 0.72 + danger_tiles[code as usize] * 0.28).clamp(0.0, 0.98)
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
            .iter()
            .map(|&(t, sh, uk, _)| {
                json!({
                    "tile": t,
                    "shanten": sh,
                    "ukeire": uk,
                    "faan_shanten": sh,
                    "faan_ukeire": uk,
                    "target": target_val.clone(),
                    "solo": Value::Null,
                })
            })
            .collect();

        let mut out = json!({
            "solver": {
                "seat": seat,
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
                "faan_shanten": cur_sh,
                "target": target_val,
            },
            "coach_meta": {
                "variant": "taiwan",
                "menzen": is_menzen,
                "is_dealer": seat == 0,
                "estimated_tai": est_tai,
                "route_name": route_name,
                "safety_tags": safety_tags,
                "menzen_call_warning": menzen_call_warning,
            },
        });
        if self.phase == "turn" {
            out.as_object_mut()
                .unwrap()
                .insert("discards".to_string(), json!(discards_json));
        }
        out
    }
}

/// Shape connectivity keep-bonus for 16-tile compound shapes (protects 2345, 3456, ryanmen, pairs).
fn tile_shape_keep_bonus(hand: &TileCounts, ti: usize) -> f64 {
    let copies = hand.0[ti];
    if ti >= 27 {
        return match copies {
            0 | 1 => 0.0,
            2 => 18.0,
            _ => 32.0,
        };
    }
    let sb = (ti / 9) * 9;
    let rank = ti % 9;
    let mut bonus = match rank {
        0 | 8 => 2.0,
        1 | 7 => 5.0,
        _ => 8.5,
    };
    if copies >= 2 {
        bonus += 12.0;
    }
    if rank >= 1 && hand.0[sb + rank - 1] > 0 {
        bonus += 9.5;
    }
    if rank <= 7 && hand.0[sb + rank + 1] > 0 {
        bonus += 9.5;
    }
    if rank >= 2 && hand.0[sb + rank - 2] > 0 {
        bonus += 4.5;
    }
    if rank <= 6 && hand.0[sb + rank + 2] > 0 {
        bonus += 4.5;
    }
    bonus
}

/// Infer Taiwan 16-tile hand target plan (`Target` JSON + estimated Tai + Cantonese route name).
fn infer_taiwan_hand_target(
    hand: &TileCounts,
    melds: &[TwMeld],
    bonus_count: usize,
    seat: usize,
    prevailing_wind: usize,
) -> (Value, u8, &'static str) {
    let is_menzen = melds.iter().all(|m| m.concealed);
    let mut suit_counts = [0usize; 3];
    let mut honours = 0usize;
    for ti in 0..34usize {
        let c = hand.0[ti] as usize;
        if ti < 27 {
            suit_counts[ti / 9] += c;
        } else {
            honours += c;
        }
    }
    for m in melds {
        let ti = m.tile as usize;
        if ti < 27 {
            suit_counts[ti / 9] += 3;
        } else {
            honours += 3;
        }
    }
    let total_tiles = (suit_counts[0] + suit_counts[1] + suit_counts[2] + honours).max(1);
    let (best_suit, &best_suit_cnt) = suit_counts
        .iter()
        .enumerate()
        .max_by_key(|(_, &c)| c)
        .unwrap_or((0, &0));
    let suit_ch = ['m', 'p', 's'][best_suit];

    let pairs_plus = (0..34).filter(|&i| hand.0[i] >= 2).count()
        + melds.iter().filter(|m| m.kind != "chow").count();
    let no_open_chow = melds.iter().all(|m| m.kind != "chow");

    let mut base_tai = (bonus_count as u8).min(8);
    if seat == 0 {
        base_tai = base_tai.saturating_add(1); // 莊家台
    }
    for hi in 31..34usize {
        if hand.0[hi] >= 3
            || melds
                .iter()
                .any(|m| m.tile as usize == hi && m.kind != "chow")
        {
            base_tai = base_tai.saturating_add(1);
        }
    }
    let seat_w = 27 + (seat % 4);
    let prev_w = 27 + (prevailing_wind % 4);
    if hand.0[seat_w] >= 3
        || melds
            .iter()
            .any(|m| m.tile as usize == seat_w && m.kind != "chow")
    {
        base_tai = base_tai.saturating_add(1);
    }
    if hand.0[prev_w] >= 3
        || melds
            .iter()
            .any(|m| m.tile as usize == prev_w && m.kind != "chow")
    {
        base_tai = base_tai.saturating_add(1);
    }

    if best_suit_cnt + 2 >= total_tiles && honours == 0 {
        let tai = base_tai.saturating_add(8);
        return (
            json!({
                "plan": format!("full_flush_{suit_ch}"),
                "structure": "any",
                "pungs": [],
                "faan": tai,
                "limit": tai >= 16,
            }),
            tai,
            "清一色八台大牌路線",
        );
    }
    if best_suit_cnt + honours + 2 >= total_tiles && best_suit_cnt >= 9 {
        let tai = base_tai.saturating_add(4);
        return (
            json!({
                "plan": format!("half_flush_{suit_ch}"),
                "structure": "any",
                "pungs": [],
                "faan": tai,
                "limit": false,
            }),
            tai,
            "混一色四台路線",
        );
    }
    if no_open_chow && pairs_plus >= 5 {
        let tai = base_tai.saturating_add(4);
        return (
            json!({
                "plan": "mixed",
                "structure": "all_pungs",
                "pungs": [],
                "faan": tai,
                "limit": false,
            }),
            tai,
            "碰碰胡四台路線",
        );
    }
    if is_menzen {
        let tai = base_tai.saturating_add(3); // 門清一摸三
        return (
            json!({
                "plan": "mixed",
                "structure": if honours == 0 { "all_chows" } else { "any" },
                "pungs": [],
                "faan": tai,
                "limit": false,
            }),
            tai,
            if honours == 0 {
                "門清平胡＋一摸三高效率路線"
            } else {
                "門清一摸三（保門清搶五搭一眼）"
            },
        );
    }

    let tai = base_tai.max(1);
    (
        json!({
            "plan": "mixed",
            "structure": "any",
            "pungs": [],
            "faan": tai,
            "limit": false,
        }),
        tai,
        "五搭一眼速攻搶胡路線",
    )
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

/// Stateless 16-tile Taiwan Mahjong live analyzer (hand: 17/14/11/8/5/2 for discard, or 16/13/10/7/4/1 for waits).
pub fn analyze_live_taiwan(
    hand: &[u32],
    seen: &[u32],
    seat: usize,
    prevailing_wind: usize,
    bonus_count: usize,
) -> Result<Value, String> {
    let n = hand.len();
    let is_discard_turn = matches!(n, 2 | 5 | 8 | 11 | 14 | 17);
    let is_wait_check = matches!(n, 1 | 4 | 7 | 10 | 13 | 16);
    if !is_discard_turn && !is_wait_check {
        return Err(format!(
            "台灣16張手牌需要係 17/14/11/8/5/2 隻（出牌計算）或 16/13/10/7/4/1 隻（睇聽牌），目前有 {n} 隻"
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
    for t in 0..34u8 {
        if taken.0[t as usize] > 4 {
            return Err(format!(
                "{} 總數超過 4 隻（手牌加枱面已出）",
                tile_chinese(t as usize)
            ));
        }
    }
    let mut unseen = TileCounts::new();
    for t in 0..34u8 {
        let left = 4u8.saturating_sub(taken.0[t as usize]);
        for _ in 0..left {
            unseen.add(Tile::from_index(t));
        }
    }

    let melds_count = if is_discard_turn {
        (16 - (n - 1)) / 3
    } else {
        (16 - n) / 3
    };
    let dummy_melds: Vec<TwMeld> = (0..melds_count)
        .map(|k| TwMeld {
            kind: "chow",
            tile: (k as u8) * 9,
            tiles: vec![(k as u8) * 9, (k as u8) * 9 + 1, (k as u8) * 9 + 2],
            concealed: false,
            from: Some((seat + 3) % 4),
        })
        .collect();
    let cur_sh = shanten_5(&hand_counts, melds_count);
    let (target_val, est_tai, _) = infer_taiwan_hand_target(
        &hand_counts,
        &dummy_melds,
        bonus_count,
        seat,
        prevailing_wind,
    );

    if is_discard_turn && cur_sh == -1 {
        let sc_self = score_taiwan(
            &hand_counts,
            &dummy_melds,
            bonus_count,
            seat,
            prevailing_wind,
            true,
        );
        let sc_claim = score_taiwan(
            &hand_counts,
            &dummy_melds,
            bonus_count,
            seat,
            prevailing_wind,
            false,
        );
        let tw_pat_name = |code: u8| -> &'static str {
            match code {
                2 => "自摸／門清一摸三",
                4 => "門清",
                7 => "莊家",
                9 => "碰碰胡",
                10 => "三元牌（中／發／白）",
                11 => "門風／圈風",
                16 => "混一色",
                17 => "清一色",
                18 => "大三元",
                19 => "小三元",
                20 => "大四喜",
                21 => "小四喜",
                22 => "字一色",
                23 => "花牌",
                _ => "基本台",
            }
        };
        let fmt_tw = |sc: &TwScore| {
            let pats: Vec<Value> = sc
                .patterns
                .iter()
                .map(|&(code, t)| json!({ "name": tw_pat_name(code), "faan": t }))
                .collect();
            json!({
                "faan": sc.tai,
                "total": sc.tai,
                "qualifying": sc.tai,
                "limit": sc.tai >= 16,
                "meets_min": true,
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
                "unit": "台",
                "min_faan": 0,
                "self_drawn": fmt_tw(&sc_self),
                "discard_win": fmt_tw(&sc_claim),
            },
        }));
    }

    if is_wait_check {
        let mut useful = Vec::new();
        let mut total_left = 0u32;
        for t in 0..34u8 {
            let left = unseen.0[t as usize] as u32;
            if left == 0 {
                continue;
            }
            let mut c = hand_counts;
            c.add(Tile::from_index(t));
            if shanten_5(&c, melds_count) < cur_sh {
                useful.push(json!({
                    "tile": t,
                    "label": tile_chinese(t as usize),
                    "left": left,
                }));
                total_left += left;
            }
        }
        return Ok(json!({
            "mode": "wait",
            "shanten": cur_sh,
            "faan_shanten": cur_sh,
            "target": target_val,
            "useful": useful,
            "total_left": total_left,
            "seen_count": seen.len(),
            "best": Value::Null,
            "discards": [],
        }));
    }

    let mut rows = Vec::new();
    for t in 0..34u8 {
        if hand_counts.0[t as usize] == 0 {
            continue;
        }
        let mut after = hand_counts;
        after.remove(Tile::from_index(t));
        let sh = shanten_5(&after, melds_count);
        let mut useful = Vec::new();
        let mut uk = 0u32;
        for x in 0..34u8 {
            let left = unseen.0[x as usize] as u32;
            if left == 0 {
                continue;
            }
            let mut c = after;
            c.add(Tile::from_index(x));
            if shanten_5(&c, melds_count) < sh {
                useful.push(json!({
                    "tile": x,
                    "label": tile_chinese(x as usize),
                    "left": left,
                }));
                uk += left;
            }
        }
        let keep_conn = tile_shape_keep_bonus(&hand_counts, t as usize);
        let safety_tie = seen_counts[t as usize] as f64;
        let ev_score = (6.0 - sh.min(6) as f64) * ((3.0 + est_tai as f64) * 1.4)
            + (uk as f64) * 0.42
            - keep_conn * 0.08
            + safety_tie * 0.25;
        rows.push((sh, uk, keep_conn, t, ev_score, useful));
    }
    rows.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then(b.1.cmp(&a.1))
            .then(a.2.partial_cmp(&b.2).unwrap_or(std::cmp::Ordering::Equal))
            .then(a.3.cmp(&b.3))
    });

    let discard_items: Vec<Value> = rows
        .into_iter()
        .map(|(sh, uk, _, t, ev_score, useful)| {
            let (d_target, _, _) = infer_taiwan_hand_target(
                &{
                    let mut c = hand_counts;
                    c.remove(Tile::from_index(t));
                    c
                },
                &dummy_melds,
                bonus_count,
                seat,
                prevailing_wind,
            );
            json!({
                "tile": t,
                "label": tile_chinese(t as usize),
                "shanten": sh,
                "ukeire": uk,
                "faan_shanten": sh,
                "faan_ukeire": uk,
                "ev": (ev_score * 10.0).round() / 10.0,
                "target": d_target,
                "useful": useful,
            })
        })
        .collect();

    let best = discard_items.first().cloned().unwrap_or(Value::Null);
    Ok(json!({
        "mode": "discard",
        "shanten": cur_sh,
        "faan_shanten": cur_sh,
        "target": target_val,
        "seen_count": seen.len(),
        "best": best,
        "discards": discard_items,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taiwan_pimc_hints_produce_real_danger_target_and_samples() {
        let mut rules = RulesDto::default();
        rules.variant = "taiwan".to_string();
        rules.min_faan = 0;
        let mut rng = ChaCha8Rng::seed_from_u64(2026);
        let tw = TaiwanState::new_deal(rules, &mut rng);
        let h = tw.hints_json(0, 180, 77);
        assert!(h["solver"]["samples"].as_u64().unwrap_or(0) >= 6);
        assert!(!h["progress"]["target"].is_null());
        assert_eq!(h["coach_meta"]["variant"], "taiwan");
        let danger = h["danger"]["tiles"].as_array().unwrap();
        assert_eq!(danger.len(), 34);
    }
}
