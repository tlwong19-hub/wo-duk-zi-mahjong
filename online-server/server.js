'use strict'

const http = require('http')
const fs = require('fs')
const path = require('path')
const { WebSocketServer } = require('ws')
const admin = require('firebase-admin')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { WebEngine } = require('./wasm/mahjong_web_wasm.js')

const PORT = Number(process.env.PORT || 8080)
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || 'level-runway-s4flp'
const FIRESTORE_DB_ID = process.env.FIRESTORE_DATABASE_ID || 'wo-duk-zi-db'
const PUBLIC_DIR = path.join(__dirname, 'public')
const TURN_TIMEOUT_MS = 15_000
const RECONNECT_GRACE_MS = 180_000
const CHECKIN_COOLDOWN_MS = 24 * 60 * 60 * 1000
const CHECKIN_REWARD = 1000
const PASS_ACTION = 103

// Initialize Firebase Admin (uses Cloud Run ADC automatically — zero secret keys!)
const fbApp = admin.initializeApp({ projectId: PROJECT_ID })
const db = getFirestore(fbApp, FIRESTORE_DB_ID)
const engine = new WebEngine()

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function buildRules(variant) {
  if (variant === 'paomazai') {
    return {
      variant: 'paomazai',
      flowers: false,
      min_faan: 0,
      faan_cap: 10,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: false,
      horse_count: 4,
      self_draw_only: false,
    }
  }
  if (variant === 'two_player') {
    return {
      variant: 'two_player',
      flowers: false,
      min_faan: 1,
      faan_cap: 13,
      payout: 'half_spicy',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  if (variant === 'taiwan') {
    return {
      variant: 'taiwan',
      flowers: true,
      min_faan: 0,
      faan_cap: 16,
      payout: 'taiwan',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  if (variant === 'riichi') {
    return {
      variant: 'riichi',
      flowers: false,
      min_faan: 1,
      faan_cap: 13,
      payout: 'riichi',
      multiple_winners: 'all',
      twelve_tile_liability: false,
      prevailing_wind: 0,
      allow_chow: true,
    }
  }
  return {
    variant: 'hk',
    flowers: true,
    min_faan: 3,
    faan_cap: 13,
    payout: 'half_spicy',
    multiple_winners: 'all',
    twelve_tile_liability: true,
    prevailing_wind: 0,
    allow_chow: true,
  }
}

function defaultStakeLabel(variant) {
  if (variant === 'paomazai') return '20蚊 / 40蚊'
  if (variant === 'taiwan') return '100 / 20'
  if (variant === 'riichi') return '點5 (千點$5)'
  return '13番封頂 (10番128)'
}

async function ensureUserProfile(uid, fallbackName) {
  const ref = db.collection('users').doc(uid)
  const snap = await ref.get()
  if (snap.exists) {
    return snap.data()
  }
  const cleanName = String(fallbackName || '雀神玩家').trim().slice(0, 40) || '雀神玩家'
  const profile = {
    uid,
    displayName: cleanName,
    crystals: 5000,
    wins: 0,
    handsPlayed: 0,
    lastCheckinMs: 0,
    role: 'player',
    ownedCosmetics: [],
    equipped: {
      winFx: 'default',
      slamFx: 'default',
      squeezeFx: 'default',
      tileSkin: 'default',
      tableTheme: 'void',
    },
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }
  await ref.set(profile)
  await db.collection('leaderboard').doc(uid).set({
    uid,
    displayName: cleanName,
    crystals: 5000,
    wins: 0,
    handsPlayed: 0,
    updatedAt: FieldValue.serverTimestamp(),
  })
  return { ...profile, createdAt: Date.now(), updatedAt: Date.now() }
}

async function settleHandInFirestore(room, result) {
  if (!result || room.settledGameIds.has(room.gameId)) return
  room.settledGameIds.add(room.gameId)
  const winnerSeats = new Set((result.wins || []).map((w) => w.seat))

  for (let s = 0; s < room.maxPlayers; s++) {
    const slot = room.seats[s]
    if (!slot || slot.isBot || !slot.uid) continue
    const delta = Math.round(result.deltas[s] || 0)
    const won = winnerSeats.has(s) ? 1 : 0
    try {
      const uRef = db.collection('users').doc(slot.uid)
      const nextCrystals = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        const updatedCrystals = Math.max(0, prevCrystals + delta)
        const updatedWins = (typeof cur?.wins === 'number' ? cur.wins : 0) + won
        const updatedHands = (typeof cur?.handsPlayed === 'number' ? cur.handsPlayed : 0) + 1
        tx.set(
          uRef,
          {
            crystals: updatedCrystals,
            wins: updatedWins,
            handsPlayed: updatedHands,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          db.collection('leaderboard').doc(slot.uid),
          {
            uid: slot.uid,
            displayName: slot.name,
            crystals: updatedCrystals,
            wins: updatedWins,
            handsPlayed: updatedHands,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return updatedCrystals
      })
      slot.crystals = nextCrystals
      if (slot.ws && slot.ws.readyState === 1) {
        sendJson(slot.ws, { type: 'crystals_update', crystals: nextCrystals, delta })
      }
    } catch (err) {
      console.error('Firestore settle error:', err)
    }
  }
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload))
    } catch {
      // ignore closed socket
    }
  }
}

/** Strip ALL hints/waits from GameView so Online mode is strictly ZERO-HINT & anti-peek. */
function sanitizeOnlineView(rawView) {
  const v = { ...rawView }
  delete v.waits
  delete v.discard_waits
  return v
}

// ===== In-memory Rooms & Quick-Match Queues (handles 100+ concurrent players easily on 1 instance) =====
const rooms = new Map() // roomId -> Room
const userToRoom = new Map() // uid -> roomId
const matchQueues = new Map() // variant -> [{ uid, ws, name, equipped, joinedAt }]
let evSeq = 1

function genRoomCode() {
  for (let i = 0; i < 30; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000))
    if (!rooms.has(code)) return code
  }
  return String(Date.now()).slice(-6)
}

function roomSummary(room) {
  return {
    code: room.code,
    isPrivate: room.isPrivate,
    hostUid: room.hostUid,
    variant: room.variant,
    stakeLabel: room.stakeLabel,
    maxPlayers: room.maxPlayers,
    started: room.started,
    handNumber: room.handNumber,
    seats: room.seats.map((s, idx) => ({
      seat: idx,
      uid: s ? s.uid : null,
      name: s ? s.name : `等待加入 (${idx + 1})`,
      isBot: s ? s.isBot : false,
      connected: s ? Boolean(s.ws && s.ws.readyState === 1) : false,
      afk: s ? Boolean(s.afk) : false,
      winFx: s?.equipped?.winFx || 'default',
      slamFx: s?.equipped?.slamFx || 'default',
    })),
  }
}

function broadcastRoom(room) {
  const summary = roomSummary(room)
  for (const s of room.seats) {
    if (s && !s.isBot && s.ws) {
      sendJson(s.ws, { type: 'room', room: summary })
    }
  }
}

function clearTimers(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer)
    room.botTimer = null
  }
  if (room.turnTimer) {
    clearTimeout(room.turnTimer)
    room.turnTimer = null
  }
}

function pickAfkAction(view) {
  if (!view || !Array.isArray(view.legal) || view.legal.length === 0) return null
  const winAct = view.legal.find((l) => l.action === 34 || l.action === 104)
  if (winAct) return winAct.action
  if (view.observation.phase !== 'turn') {
    const pass = view.legal.find((l) => l.action === PASS_ACTION)
    if (pass) return pass.action
  }
  const drawn = view.observation.last_drawn
  if (drawn !== null && view.legal.some((l) => l.action === drawn)) return drawn
  const discards = view.legal.filter((l) => l.action >= 0 && l.action < 34)
  if (discards.length > 0) return discards[Math.floor(Math.random() * discards.length)].action
  return view.legal[0].action
}

function broadcastViewsAndSchedule(room) {
  if (!room.gameId) return
  clearTimers(room)

  const seatNames = room.seats.map((s, idx) => (s ? s.name : `AI 電腦 ${idx + 1}`))
  const seatWinFx = room.seats.map((s) => s?.equipped?.winFx || 'default')
  let activeView = null
  let activeSeat = null
  let finishedResult = null

  for (let s = 0; s < room.maxPlayers; s++) {
    const raw = JSON.parse(engine.view_for_seat(room.gameId, s))
    const clean = sanitizeOnlineView(raw)
    if (clean.result) finishedResult = clean.result
    if (!clean.result && !clean.bot_to_act && clean.legal && clean.legal.length > 0) {
      activeView = clean
      activeSeat = s
    }
    const slot = room.seats[s]
    if (slot && !slot.isBot && slot.ws) {
      sendJson(slot.ws, {
        type: 'view',
        room: roomSummary(room),
        seat: s,
        seatNames,
        seatWinFx,
        turnDeadlineMs: !clean.result && activeSeat === s ? Date.now() + TURN_TIMEOUT_MS : null,
        view: clean,
      })
    }
  }

  if (finishedResult) {
    settleHandInFirestore(room, finishedResult).catch(() => {})
    return
  }

  // Check if a bot seat needs to act
  const sampleRaw = JSON.parse(engine.view_for_seat(room.gameId, 0))
  if (sampleRaw.bot_to_act && activeSeat === null) {
    room.botTimer = setTimeout(() => {
      try {
        engine.step_any_bot(room.gameId)
        broadcastViewsAndSchedule(room)
      } catch (e) {
        console.error('Bot step error:', e)
      }
    }, 520)
    return
  }

  // Human seat's turn -> check if AFK/disconnected or start 15s turn timer
  if (activeSeat !== null && activeView) {
    const slot = room.seats[activeSeat]
    const isOffline = !slot || slot.isBot || !slot.ws || slot.ws.readyState !== 1
    const delay = isOffline || slot.afk ? 650 : TURN_TIMEOUT_MS
    room.turnTimer = setTimeout(() => {
      try {
        if (slot && !slot.isBot && !isOffline) {
          slot.afk = true
          broadcastRoom(room)
        }
        const act = pickAfkAction(activeView)
        if (act !== null) {
          engine.act_as_seat(room.gameId, activeSeat, act)
          broadcastViewsAndSchedule(room)
        }
      } catch (e) {
        console.error('Turn timeout auto-act error:', e)
      }
    }, delay)
  }
}

function startHandInRoom(room) {
  // Fill any empty seats with AI bots
  const botNames = ['🤖 雲端雀神', '🤖 旺角阿強', '🤖 鐵壁三姑', '🤖 尖沙咀雀王']
  const humanSeats = []
  for (let i = 0; i < room.maxPlayers; i++) {
    if (!room.seats[i]) {
      room.seats[i] = {
        uid: null,
        ws: null,
        name: botNames[i % botNames.length],
        isBot: true,
        afk: false,
        equipped: { winFx: 'default', slamFx: 'default' },
      }
    }
    if (!room.seats[i].isBot) humanSeats.push(i)
  }
  room.started = true
  room.handNumber += 1
  const rules = buildRules(room.variant)
  const created = JSON.parse(
    engine.new_game(
      JSON.stringify({
        level: 'hard',
        seat: humanSeats[0] ?? 0,
        human_seats: humanSeats,
        rules,
      }),
    ),
  )
  room.gameId = created.id
  broadcastViewsAndSchedule(room)
}

function removeFromQueues(uid) {
  for (const [variant, q] of matchQueues.entries()) {
    const next = q.filter((e) => e.uid !== uid)
    if (next.length !== q.length) {
      matchQueues.set(variant, next)
      next.forEach((e) =>
        sendJson(e.ws, {
          type: 'queue_status',
          variant,
          waiting: next.length,
          needed: variant === 'two_player' ? 2 : 4,
        }),
      )
    }
  }
}

function leaveRoom(uid, wsOnly = false) {
  const code = userToRoom.get(uid)
  if (!code) return
  const room = rooms.get(code)
  if (!room) {
    userToRoom.delete(uid)
    return
  }
  const idx = room.seats.findIndex((s) => s && s.uid === uid)
  if (idx === -1) {
    userToRoom.delete(uid)
    return
  }

  if (wsOnly && room.started) {
    // Keep seat reserved for 3 minutes for reconnect!
    room.seats[idx].ws = null
    room.seats[idx].disconnectedAt = Date.now()
    broadcastRoom(room)
    setTimeout(() => {
      const curRoom = rooms.get(code)
      if (!curRoom) return
      const slot = curRoom.seats[idx]
      if (slot && slot.uid === uid && !slot.ws && Date.now() - (slot.disconnectedAt || 0) >= RECONNECT_GRACE_MS - 1000) {
        userToRoom.delete(uid)
        slot.isBot = true
        slot.uid = null
        slot.name = `🤖 託管替補`
        const anyHumans = curRoom.seats.some((s) => s && !s.isBot)
        if (!anyHumans) {
          clearTimers(curRoom)
          rooms.delete(code)
        } else {
          broadcastRoom(curRoom)
        }
      }
    }, RECONNECT_GRACE_MS)
    return
  }

  userToRoom.delete(uid)
  if (!room.started) {
    room.seats[idx] = null
    const remaining = room.seats.filter((s) => s && !s.isBot)
    if (remaining.length === 0) {
      clearTimers(room)
      rooms.delete(code)
    } else {
      if (room.hostUid === uid) room.hostUid = remaining[0].uid
      broadcastRoom(room)
    }
  } else {
    room.seats[idx].isBot = true
    room.seats[idx].ws = null
    room.seats[idx].uid = null
    room.seats[idx].name = '🤖 託管替補'
    const anyHumans = room.seats.some((s) => s && !s.isBot)
    if (!anyHumans) {
      clearTimers(room)
      rooms.delete(code)
    } else {
      broadcastViewsAndSchedule(room)
    }
  }
}

// ===== HTTP Server (REST API + Static Web Frontend) =====
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        ok: true,
        rooms: rooms.size,
        onlineUsers: userToRoom.size,
        projectId: PROJECT_ID,
        database: FIRESTORE_DB_ID,
      }),
    )
    return
  }

  if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
    try {
      const snap = await db.collection('leaderboard').orderBy('crystals', 'desc').limit(20).get()
      const list = snap.docs.map((d) => d.data())
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ leaderboard: list }))
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: String(e) }))
    }
    return
  }

  if (url.pathname === '/api/checkin' && req.method === 'POST') {
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Missing Authorization token' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        const lastMs = typeof cur?.lastCheckinMs === 'number' ? cur.lastCheckinMs : 0
        const now = Date.now()
        if (now - lastMs < CHECKIN_COOLDOWN_MS) {
          return { ok: false, waitMs: CHECKIN_COOLDOWN_MS - (now - lastMs), crystals: cur?.crystals ?? 5000 }
        }
        const nextCrystals = (typeof cur?.crystals === 'number' ? cur.crystals : 5000) + CHECKIN_REWARD
        tx.set(
          uRef,
          { crystals: nextCrystals, lastCheckinMs: now, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        )
        tx.set(
          db.collection('leaderboard').doc(decoded.uid),
          { crystals: nextCrystals, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        )
        return { ok: true, reward: CHECKIN_REWARD, crystals: nextCrystals, lastCheckinMs: now }
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(outcome))
    } catch (e) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: String(e) }))
    }
    return
  }

  // Online Rename Ticket (改名卷: 1,000 Online crystals, server-authoritative)
  if (url.pathname === '/api/rename' && req.method === 'POST') {
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請先登入帳號' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const chunks = []
      let totalBytes = 0
      for await (const chunk of req) {
        totalBytes += chunk.length
        if (totalBytes > 4096) break
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      const cleanName = String(body.displayName || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 20)
      if (!cleanName || cleanName.length < 1) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '請輸入有效的新暱稱（1–20 字）' }))
        return
      }

      const RENAME_COST = 1000
      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        const prevName = String(cur?.displayName || '')
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        if (prevName === cleanName) {
          return { ok: false, status: 400, error: '新暱稱與現有名稱相同，未有扣減鑽石。', crystals: prevCrystals }
        }
        if (prevCrystals < RENAME_COST) {
          return {
            ok: false,
            status: 400,
            error: `Online 鑽石不足！改名卷需要 ${RENAME_COST.toLocaleString()} 💎（目前得 ${prevCrystals.toLocaleString()} 💎）`,
            crystals: prevCrystals,
          }
        }
        const nextCrystals = prevCrystals - RENAME_COST
        tx.set(
          uRef,
          {
            displayName: cleanName,
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          db.collection('leaderboard').doc(decoded.uid),
          {
            uid: decoded.uid,
            displayName: cleanName,
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return { ok: true, status: 200, displayName: cleanName, crystals: nextCrystals, cost: RENAME_COST }
      })

      if (!outcome.ok) {
        res.writeHead(outcome.status || 400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: outcome.error, crystals: outcome.crystals }))
        return
      }

      // Best-effort sync to Firebase Auth + active room seat
      admin.auth().updateUser(decoded.uid, { displayName: cleanName }).catch(() => {})
      const existingCode = userToRoom.get(decoded.uid)
      if (existingCode && rooms.has(existingCode)) {
        const room = rooms.get(existingCode)
        const slot = room.seats.find((s) => s && s.uid === decoded.uid)
        if (slot) {
          slot.name = cleanName
          if (!room.started) broadcastRoom(room)
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, displayName: cleanName, crystals: outcome.crystals, cost: outcome.cost }))
    } catch (e) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: String(e) }))
    }
    return
  }

  // Lightweight anonymous app-open & unique device counter (Web + Android APK + iOS)
  if (url.pathname === '/api/telemetry/visit' && req.method === 'POST') {
    try {
      const chunks = []
      let totalBytes = 0
      for await (const chunk of req) {
        totalBytes += chunk.length
        if (totalBytes > 4096) break
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      const rawId = String(body.clientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      const clientId = rawId.length >= 8 ? rawId : `anon_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
      const platform = ['android', 'ios', 'web'].includes(body.platform) ? body.platform : 'web'
      const version = String(body.version || 'unknown').slice(0, 24)
      const hkDate = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)

      const visitorRef = db.collection('admin_visitors').doc(clientId)
      const summaryRef = db.collection('admin_stats').doc('summary')
      const dailyRef = db.collection('admin_daily').doc(hkDate)

      await db.runTransaction(async (tx) => {
        const [vSnap, sSnap, dSnap] = await Promise.all([
          tx.get(visitorRef),
          tx.get(summaryRef),
          tx.get(dailyRef),
        ])
        const isNewVisitor = !vSnap.exists
        const prevVisitor = vSnap.exists ? vSnap.data() : null
        const isNewDailyVisitor = !prevVisitor || prevVisitor.lastDate !== hkDate

        const sCur = sSnap.exists ? sSnap.data() : {}
        const platCounts = {
          web: Number(sCur?.platformCounts?.web || 0),
          android: Number(sCur?.platformCounts?.android || 0),
          ios: Number(sCur?.platformCounts?.ios || 0),
        }
        if (isNewVisitor) platCounts[platform] += 1

        tx.set(
          summaryRef,
          {
            totalVisits: Number(sCur?.totalVisits || 0) + 1,
            uniqueVisitors: Number(sCur?.uniqueVisitors || 0) + (isNewVisitor ? 1 : 0),
            platformCounts: platCounts,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )

        const dCur = dSnap.exists ? dSnap.data() : {}
        tx.set(
          dailyRef,
          {
            date: hkDate,
            visits: Number(dCur?.visits || 0) + 1,
            uniqueVisitors: Number(dCur?.uniqueVisitors || 0) + (isNewDailyVisitor ? 1 : 0),
            newVisitors: Number(dCur?.newVisitors || 0) + (isNewVisitor ? 1 : 0),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )

        tx.set(
          visitorRef,
          {
            clientId,
            platform,
            version,
            lastDate: hkDate,
            visits: Number(prevVisitor?.visits || 0) + 1,
            firstSeenAt: prevVisitor?.firstSeenAt || FieldValue.serverTimestamp(),
            lastSeenAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
      })

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false }))
    }
    return
  }

  // Superadmin-only Usage & Visitor Analytics Dashboard API
  if (url.pathname === '/api/admin/stats' && req.method === 'GET') {
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Unauthorized' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const adminSnap = await db.collection('users').doc(decoded.uid).get()
      if (!adminSnap.exists || adminSnap.data()?.role !== 'superadmin') {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Forbidden: superadmin only' }))
        return
      }

      const [summarySnap, usersSnap, dailySnap] = await Promise.all([
        db.collection('admin_stats').doc('summary').get(),
        db.collection('users').get(),
        db.collection('admin_daily').orderBy('date', 'desc').limit(7).get(),
      ])

      const summary = summarySnap.exists ? summarySnap.data() : {}
      let totalOnlineHands = 0
      const allUsers = usersSnap.docs.map((d) => {
        const u = d.data() || {}
        const hands = Number(u.handsPlayed || 0)
        totalOnlineHands += hands
        return {
          uid: u.uid || d.id,
          displayName: String(u.displayName || '雀神玩家'),
          crystals: Number(u.crystals || 0),
          wins: Number(u.wins || 0),
          handsPlayed: hands,
          role: String(u.role || 'player'),
          updatedMs: u.updatedAt?.toMillis ? u.updatedAt.toMillis() : 0,
        }
      })
      allUsers.sort((a, b) => b.updatedMs - a.updatedMs)

      let queuedPlayers = 0
      for (const q of matchQueues.values()) queuedPlayers += q.length

      const daily = dailySnap.docs
        .map((d) => {
          const x = d.data() || {}
          return {
            date: String(x.date || d.id),
            visits: Number(x.visits || 0),
            uniqueVisitors: Number(x.uniqueVisitors || 0),
            newVisitors: Number(x.newVisitors || 0),
          }
        })
        .sort((a, b) => b.date.localeCompare(a.date))

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          live: {
            connectedSockets: wss.clients.size,
            activeRooms: rooms.size,
            queuedPlayers,
          },
          totals: {
            uniqueVisitors: Number(summary?.uniqueVisitors || 0),
            totalVisits: Number(summary?.totalVisits || 0),
            registeredUsers: allUsers.length,
            totalOnlineHands,
            platformCounts: {
              web: Number(summary?.platformCounts?.web || 0),
              android: Number(summary?.platformCounts?.android || 0),
              ios: Number(summary?.platformCounts?.ios || 0),
            },
          },
          daily,
          recentUsers: allUsers.slice(0, 25),
          serverTime: new Date().toISOString(),
        }),
      )
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: String(e) }))
    }
    return
  }

  // Static frontend files
  let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname)
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html')
  }
  if (fs.existsSync(filePath)) {
    const ext = path.extname(filePath).toLowerCase()
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
    fs.createReadStream(filePath).pipe(res)
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('我毒至打牌 Online WebSocket Server Running')
  }
})

// ===== WebSocket Server (/ws) =====
const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', (ws) => {
  let authedUid = null
  let authedName = '雀神玩家'
  let authedEquipped = { winFx: 'default', slamFx: 'default', squeezeFx: 'default', tileSkin: 'default', tableTheme: 'void' }

  ws.on('message', async (raw) => {
    let msg
    try {
      msg = JSON.parse(String(raw))
    } catch {
      return
    }

    if (msg.type === 'ping') {
      sendJson(ws, { type: 'pong', ts: Date.now() })
      return
    }

    if (msg.type === 'auth') {
      try {
        const decoded = await admin.auth().verifyIdToken(String(msg.idToken || ''))
        authedUid = decoded.uid
        const desiredName = String(msg.displayName || decoded.name || decoded.email?.split('@')[0] || '雀神玩家').trim().slice(0, 40)
        const profile = await ensureUserProfile(authedUid, desiredName)
        authedName = profile.displayName || desiredName
        if (msg.equipped && typeof msg.equipped === 'object') {
          authedEquipped = {
            winFx: String(msg.equipped.winFx || 'default').slice(0, 40),
            slamFx: String(msg.equipped.slamFx || 'default').slice(0, 40),
            squeezeFx: String(msg.equipped.squeezeFx || 'default').slice(0, 40),
            tileSkin: String(msg.equipped.tileSkin || 'default').slice(0, 40),
            tableTheme: String(msg.equipped.tableTheme || 'void').slice(0, 40),
          }
        }
        // Sync local unlocked cosmetics into Firestore (displayName & crystals remain server-authoritative!)
        const owned = Array.isArray(msg.ownedCosmetics)
          ? msg.ownedCosmetics.filter((x) => typeof x === 'string').slice(0, 60)
          : profile.ownedCosmetics || []
        await db.collection('users').doc(authedUid).set(
          {
            ownedCosmetics: owned,
            equipped: authedEquipped,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )

        sendJson(ws, {
          type: 'authed',
          uid: authedUid,
          profile: {
            uid: authedUid,
            displayName: authedName,
            crystals: profile.crystals ?? 5000,
            wins: profile.wins ?? 0,
            handsPlayed: profile.handsPlayed ?? 0,
            lastCheckinMs: profile.lastCheckinMs ?? 0,
            role: profile.role ?? 'player',
          },
        })

        // Auto-reconnect if player had an active match within 3-minute grace window!
        const existingCode = userToRoom.get(authedUid)
        if (existingCode && rooms.has(existingCode)) {
          const room = rooms.get(existingCode)
          const slot = room.seats.find((s) => s && s.uid === authedUid)
          if (slot) {
            slot.ws = ws
            slot.afk = false
            slot.equipped = authedEquipped
            slot.name = authedName
            if (room.started && room.gameId) {
              broadcastViewsAndSchedule(room)
            } else {
              broadcastRoom(room)
            }
          }
        }
      } catch (e) {
        sendJson(ws, { type: 'error', message: `登入驗證失敗：${e.message || e}` })
      }
      return
    }

    if (!authedUid) {
      sendJson(ws, { type: 'error', message: '請先登入帳號再進行 Online 對戰' })
      return
    }

    if (msg.type === 'refresh_profile') {
      try {
        const snap = await db.collection('users').doc(authedUid).get()
        if (snap.exists) {
          const p = snap.data() || {}
          if (p.displayName) authedName = String(p.displayName)
        }
      } catch {
        // ignore
      }
      return
    }

    if (msg.type === 'quick_match') {
      leaveRoom(authedUid, false)
      removeFromQueues(authedUid)
      const variant = ['hk', 'paomazai', 'two_player', 'taiwan'].includes(msg.variant) ? msg.variant : 'hk'
      const needed = variant === 'two_player' ? 2 : 4
      const q = matchQueues.get(variant) || []
      q.push({ uid: authedUid, ws, name: authedName, equipped: authedEquipped, joinedAt: Date.now() })
      matchQueues.set(variant, q)

      if (q.length >= needed) {
        const matched = q.splice(0, needed)
        matchQueues.set(variant, q)
        const code = genRoomCode()
        const room = {
          code,
          isPrivate: false,
          hostUid: matched[0].uid,
          variant,
          stakeLabel: defaultStakeLabel(variant),
          maxPlayers: needed,
          started: false,
          handNumber: 0,
          gameId: null,
          settledGameIds: new Set(),
          seats: matched.map((m) => ({
            uid: m.uid,
            ws: m.ws,
            name: m.name,
            isBot: false,
            afk: false,
            equipped: m.equipped,
          })),
          botTimer: null,
          turnTimer: null,
        }
        rooms.set(code, room)
        matched.forEach((m) => userToRoom.set(m.uid, code))
        startHandInRoom(room)
      } else {
        q.forEach((e) => sendJson(e.ws, { type: 'queue_status', variant, waiting: q.length, needed }))
      }
      return
    }

    if (msg.type === 'cancel_match') {
      removeFromQueues(authedUid)
      sendJson(ws, { type: 'queue_cancelled' })
      return
    }

    if (msg.type === 'fill_bots') {
      // Allow waiting quick-match players to start immediately with AI bots!
      let foundVariant = null
      for (const [v, q] of matchQueues.entries()) {
        if (q.some((e) => e.uid === authedUid)) {
          foundVariant = v
          break
        }
      }
      if (!foundVariant) return
      const q = matchQueues.get(foundVariant) || []
      const needed = foundVariant === 'two_player' ? 2 : 4
      const matched = q.splice(0, needed)
      matchQueues.set(foundVariant, q)
      const code = genRoomCode()
      const seats = Array.from({ length: needed }, (_, i) =>
        matched[i]
          ? {
              uid: matched[i].uid,
              ws: matched[i].ws,
              name: matched[i].name,
              isBot: false,
              afk: false,
              equipped: matched[i].equipped,
            }
          : null,
      )
      const room = {
        code,
        isPrivate: false,
        hostUid: matched[0].uid,
        variant: foundVariant,
        stakeLabel: defaultStakeLabel(foundVariant),
        maxPlayers: needed,
        started: false,
        handNumber: 0,
        gameId: null,
        settledGameIds: new Set(),
        seats,
        botTimer: null,
        turnTimer: null,
      }
      rooms.set(code, room)
      matched.forEach((m) => userToRoom.set(m.uid, code))
      startHandInRoom(room)
      return
    }

    if (msg.type === 'create_private') {
      leaveRoom(authedUid, false)
      removeFromQueues(authedUid)
      const variant = ['hk', 'paomazai', 'two_player', 'taiwan', 'riichi'].includes(msg.variant) ? msg.variant : 'hk'
      const maxPlayers = variant === 'two_player' ? 2 : 4
      const code = genRoomCode()
      const seats = Array.from({ length: maxPlayers }, () => null)
      seats[0] = {
        uid: authedUid,
        ws,
        name: authedName,
        isBot: false,
        afk: false,
        equipped: authedEquipped,
      }
      const room = {
        code,
        isPrivate: true,
        hostUid: authedUid,
        variant,
        stakeLabel: String(msg.stakeLabel || defaultStakeLabel(variant)).slice(0, 40),
        maxPlayers,
        started: false,
        handNumber: 0,
        gameId: null,
        settledGameIds: new Set(),
        seats,
        botTimer: null,
        turnTimer: null,
      }
      rooms.set(code, room)
      userToRoom.set(authedUid, code)
      broadcastRoom(room)
      return
    }

    if (msg.type === 'join_private') {
      const code = String(msg.code || '').trim()
      const room = rooms.get(code)
      if (!room) {
        sendJson(ws, { type: 'error', message: `搵唔到房號 ${code}，請確認房號正確！` })
        return
      }
      if (room.started) {
        sendJson(ws, { type: 'error', message: '呢間房已經開咗枱，等下一局再入啦！' })
        return
      }
      const openIdx = room.seats.findIndex((s) => s === null)
      if (openIdx === -1) {
        sendJson(ws, { type: 'error', message: '房間已滿人！' })
        return
      }
      leaveRoom(authedUid, false)
      removeFromQueues(authedUid)
      room.seats[openIdx] = {
        uid: authedUid,
        ws,
        name: authedName,
        isBot: false,
        afk: false,
        equipped: authedEquipped,
      }
      userToRoom.set(authedUid, code)
      broadcastRoom(room)
      return
    }

    if (msg.type === 'start_private') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || room.hostUid !== authedUid || room.started) return
      startHandInRoom(room)
      return
    }

    if (msg.type === 'next_hand') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.started) return
      startHandInRoom(room)
      return
    }

    if (msg.type === 'action') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.started || !room.gameId) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      room.seats[seatIdx].afk = false
      try {
        engine.act_as_seat(room.gameId, seatIdx, Number(msg.action))
        broadcastViewsAndSchedule(room)
      } catch (e) {
        sendJson(ws, { type: 'error', message: String(e) })
      }
      return
    }

    if (msg.type === 'chat' || msg.type === 'slam') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      const ev =
        msg.type === 'chat'
          ? {
              type: 'table_event',
              event: {
                kind: 'chat',
                seat: seatIdx,
                senderName: room.seats[seatIdx].name,
                text: String(msg.text || '').slice(0, 120),
                id: evSeq++,
              },
            }
          : {
              type: 'table_event',
              event: {
                kind: 'slam',
                seat: seatIdx,
                senderName: room.seats[seatIdx].name,
                slamFx: String(msg.slamFx || room.seats[seatIdx].equipped?.slamFx || 'default'),
                id: evSeq++,
              },
            }
      for (const s of room.seats) {
        if (s && !s.isBot && s.ws) sendJson(s.ws, ev)
      }
      return
    }

    if (msg.type === 'leave_room') {
      removeFromQueues(authedUid)
      leaveRoom(authedUid, false)
      sendJson(ws, { type: 'left_room' })
    }
  })

  ws.on('close', () => {
    if (authedUid) {
      removeFromQueues(authedUid)
      leaveRoom(authedUid, true)
    }
  })
})

server.listen(PORT, () => {
  console.log(`我毒至打牌 Online Server listening on port ${PORT} (project=${PROJECT_ID}, db=${FIRESTORE_DB_ID})`)
})
