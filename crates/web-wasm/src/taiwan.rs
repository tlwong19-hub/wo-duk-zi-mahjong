//! 16-tile Taiwan Mahjong (台灣麻雀 16張: 5 melds + 1 pair = 17 tiles to win)
//! engine, shanten calculator, Tai scorer, bots, and live-table solver.

use mahjong_tiles::{Tile, TileCounts};
use rand::seq::SliceRandom;
use rand::Rng;
use rand_chacha::ChaCha8Rng;
use serde_json::{json, Value};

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
        hand.0[t] >= 3 || melds.iter().any(|m| (m.kind == "pung" || m.kind == "kong") && m.tile as usize == t)
    };
    let dragon_triplets = [31, 32, 33].iter().filter(|&&t| has_triplet_of(t)).count();
    let dragon_pairs = [31, 32, 33].iter().filter(|&&t| !has_triplet_of(t) && hand.0[t] >= 2).count();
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

    TwScore { tai, patterns: pats }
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
                self.events.push(json!({ "type": "bonus", "seat": seat, "tile": t }));
            } else {
                self.hands[seat].add(Tile::from_index(t));
                break;
            }
        }
    }

    fn draw_for_turn(&mut self, seat: usize, replacement: bool) -> Option<u8> {
        let mut repl = replacement;
        loop {
            let next = if repl { self.pop_back() } else { self.pop_front() };
            let Some(t) = next else {
                self.finish_draw();
                return None;
            };
            if t >= 34 {
                self.bonus[seat].push(t);
                self.events.push(json!({ "type": "bonus", "seat": seat, "tile": t }));
                repl = true;
                continue;
            }
            self.hands[seat].add(Tile::from_index(t));
            self.events.push(json!({ "type": "draw", "seat": seat, "replacement": repl }));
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
                self.events.push(json!({ "type": "concealed_kong", "seat": seat, "tile": t }));
                self.last_drawn = self.draw_for_turn(seat, true);
                return Ok(());
            }
            if (69..103).contains(&code) {
                let t = (code - 69) as u8;
                self.hands[seat].remove(Tile::from_index(t));
                if let Some(m) = self.melds[seat].iter_mut().find(|m| m.kind == "pung" && m.tile == t) {
                    m.kind = "kong";
                    m.tiles.push(t);
                }
                self.events.push(json!({ "type": "added_kong", "seat": seat, "tile": t }));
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
        let hand: Vec<u32> = self.hands[seat].tiles().into_iter().map(|t| t.index() as u32).collect();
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

    fn waits_for_counts(&self, counts: &TileCounts, seat: usize, unseen: &TileCounts) -> Vec<Value> {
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
                .map(|(a, ev)| make_move(a, ev, (0.25 + ev * 0.02).clamp(0.05, 0.9), 0.12, a == best))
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
                let deal_in = (0.14 - (self.river.iter().filter(|r| r.1 == t).count() as f64) * 0.03).clamp(0.03, 0.22);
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
    for &t in seen {
        if t < 34 {
            taken.add(Tile::from_index(t as u8));
        }
    }
    for t in 0..34u8 {
        if taken.0[t as usize] > 4 {
            return Err(format!("{} 總數超過 4 隻（手牌加枱面已出）", tile_chinese(t as usize)));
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
    let cur_sh = shanten_5(&hand_counts, melds_count);

    // If already a complete winning 17-tile (or open-melds) hand, score Tai breakdown immediately!
    if is_discard_turn && cur_sh == -1 {
        let dummy_melds: Vec<TwMeld> = (0..melds_count)
            .map(|k| TwMeld {
                kind: "chow",
                tile: (k as u8) * 9,
                tiles: vec![(k as u8) * 9, (k as u8) * 9 + 1, (k as u8) * 9 + 2],
                concealed: false,
                from: Some((seat + 3) % 4),
            })
            .collect();
        let sc_self = score_taiwan(&hand_counts, &dummy_melds, bonus_count, seat, prevailing_wind, true);
        let sc_claim = score_taiwan(&hand_counts, &dummy_melds, bonus_count, seat, prevailing_wind, false);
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
            "target": Value::Null,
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
        rows.push((sh, uk, t, useful));
    }
    rows.sort_by_key(|(sh, uk, t, _)| (*sh, std::cmp::Reverse(*uk), *t));

    let discard_items: Vec<Value> = rows
        .into_iter()
        .map(|(sh, uk, t, useful)| {
            json!({
                "tile": t,
                "label": tile_chinese(t as usize),
                "shanten": sh,
                "ukeire": uk,
                "faan_shanten": sh,
                "faan_ukeire": uk,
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
        "best": best,
        "discards": discard_items,
    }))
}
