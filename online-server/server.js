'use strict'

const http = require('http')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { WebSocketServer } = require('ws')
const admin = require('firebase-admin')
const { getFirestore, FieldValue } = require('firebase-admin/firestore')
const { WebEngine } = require('./wasm/mahjong_web_wasm.js')
const { createAdminModule } = require('./adminRoutes')
const {
  GACHA_SINGLE_COST,
  GACHA_TEN_COST,
  DEFAULT_SHOP_ECONOMY,
  isEditablePriceItem,
  SHOP_CATALOG,
  CATALOG_BY_ID,
  CRYSTAL_XMAS_BUNDLE_IDS,
  normalizeOwnedCosmetics,
  isOwnedValue,
  sanitizeOwnedEquipped,
  rollServerGacha,
} = require('./shopCatalog')
const {
  computeUserQuestStatuses,
  resolveClaimableQuests,
} = require('./questCatalog')
let adminMod = null

const PORT = Number(process.env.PORT || 8080)
const IS_PROD = Boolean(process.env.K_SERVICE || process.env.NODE_ENV === 'production')
const ALLOW_LOCALHOST_ORIGIN = !IS_PROD || process.env.ALLOW_LOCALHOST_ORIGIN === '1'
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || 'level-runway-s4flp'
const FIRESTORE_DB_ID = process.env.FIRESTORE_DATABASE_ID || 'wo-duk-zi-db'
const PUBLIC_DIR = path.resolve(__dirname, 'public')
const TURN_TIMEOUT_MS = 15_000
const ALLOWED_PRIVATE_TIMEOUT_SECS = new Set([0, 15, 30, 60])
function getRoomTurnTimeoutMs(room) {
  if (!room || !room.isPrivate) return TURN_TIMEOUT_MS
  const sec = typeof room.turnTimeoutSec === 'number' ? room.turnTimeoutSec : 15
  return sec === 0 ? 0 : sec * 1000
}
function stripAfkSuffix(name) {
  return typeof name === 'string' ? name.replace(/\s*\(託管\)\s*$/, '') : name
}
const RECONNECT_GRACE_MS = 180_000
const CHECKIN_COOLDOWN_MS = 24 * 60 * 60 * 1000
const CHECKIN_REWARD = 1200
const DAILY_ACTIVE_HANDS_TARGET = 3
const DAILY_ACTIVE_BONUS = 300
const VIP_COST = 1000
const VIP_DURATION_MS = 30 * 24 * 60 * 60 * 1000
const FILL_BOTS_MIN_WAIT_MS = 10_000
const PASS_ACTION = 103
const MAX_ROOMS = 500
const MAX_WS_PER_IP = 10
const WS_MAX_PAYLOAD_BYTES = 32 * 1024
const WS_AUTH_TIMEOUT_MS = 20_000
const MAX_CRYSTALS = 100_000_000
const MAX_PRIVATE_STAKE_MULT = 10
const VERSION_CACHE_TTL_MS = 60_000
const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/
const VALID_TITLES = new Set(['', 'gm', 'vip', 'veteran', 'champion', 'patron'])
const COSMETIC_ID_RE = /^(fx|vp|slam|sq|boss|theme|tile)_[a-z0-9_]{1,32}$/
const ACH_ID_RE = /^[a-z0-9_]{2,40}$/
const EQUIP_VAL_RE = /^[a-z0-9_-]{1,40}$/
const TITLE_TAG = {
  gm: '[GM]',
  vip: '[VIP]',
  veteran: '[資深]',
  champion: '[雀神]',
  patron: '[大佬]',
}

// Initialize Firebase Admin (uses Cloud Run ADC automatically — zero secret keys!)
const fbApp = admin.initializeApp({ projectId: PROJECT_ID })
const db = getFirestore(fbApp, FIRESTORE_DB_ID)
db.settings({ ignoreUndefinedProperties: true })
const engine = new WebEngine()

const blockedIps = new Set()
const uidToSockets = new Map() // uid -> Set<WebSocket>
const ipWsCount = new Map() // ip -> active WebSocket count
const rateLimitBuckets = new Map() // key -> { count, resetAt }
const versionCache = { data: null, expiresAt: 0 }

const SHOP_PRICING_TTL_MS = 60_000
const DEFAULT_ITEM_PRICES = Object.fromEntries(
  SHOP_CATALOG.filter((item) => isEditablePriceItem(item)).map((item) => [item.id, item.price]),
)
let shopPricingCache = { data: null, expiresAt: 0 }

function buildShopPricingPayload(raw = null) {
  const rawPrices = raw && typeof raw.itemPrices === 'object' && raw.itemPrices ? raw.itemPrices : {}
  const itemPrices = {}
  for (const [id, defPrice] of Object.entries(DEFAULT_ITEM_PRICES)) {
    const v = rawPrices[id]
    if (typeof v === 'number' && Number.isFinite(v) && v >= 100 && v <= 200_000) {
      const rounded = Math.round(v)
      if (rounded !== defPrice) itemPrices[id] = rounded
    }
  }
  const rawEco = raw && typeof raw.economy === 'object' && raw.economy ? raw.economy : {}
  const clampInt = (v, min, max, fallback) => {
    const n = Number(v)
    if (!Number.isFinite(n)) return fallback
    return Math.max(min, Math.min(max, Math.round(n)))
  }
  const economy = {
    gachaSingleCost: clampInt(rawEco.gachaSingleCost, 100, 50_000, DEFAULT_SHOP_ECONOMY.gachaSingleCost),
    gachaTenCost: clampInt(rawEco.gachaTenCost, 500, 450_000, DEFAULT_SHOP_ECONOMY.gachaTenCost),
    gachaOnlyDupRefund: clampInt(rawEco.gachaOnlyDupRefund, 0, 50_000, DEFAULT_SHOP_ECONOMY.gachaOnlyDupRefund),
    gachaSsrPityMax: clampInt(rawEco.gachaSsrPityMax, 5, 200, DEFAULT_SHOP_ECONOMY.gachaSsrPityMax),
    checkinReward: clampInt(rawEco.checkinReward, 0, 10_000, DEFAULT_SHOP_ECONOMY.checkinReward),
    dailyActiveTarget: clampInt(rawEco.dailyActiveTarget, 1, 50, DEFAULT_SHOP_ECONOMY.dailyActiveTarget),
    dailyActiveBonus: clampInt(rawEco.dailyActiveBonus, 0, 5_000, DEFAULT_SHOP_ECONOMY.dailyActiveBonus),
  }
  return {
    itemPrices,
    defaults: DEFAULT_ITEM_PRICES,
    economy,
    defaultEconomy: { ...DEFAULT_SHOP_ECONOMY },
    version: Number(raw?.version || 1),
    updatedAtMs: Number(raw?.updatedAtMs || 0),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : '',
  }
}

async function loadShopPricingFromFirestore(force = false) {
  const now = Date.now()
  if (!force && shopPricingCache.data && shopPricingCache.expiresAt > now) {
    return shopPricingCache.data
  }
  try {
    const snap = await db.collection('config').doc('shop_pricing').get()
    const payload = buildShopPricingPayload(snap.exists ? snap.data() : null)
    shopPricingCache = { data: payload, expiresAt: now + SHOP_PRICING_TTL_MS }
    return payload
  } catch (e) {
    console.error('loadShopPricing error:', e)
    return shopPricingCache.data || buildShopPricingPayload(null)
  }
}

function broadcastShopPricing(pricing) {
  const msg = JSON.stringify({ type: 'shop_pricing_update', pricing })
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try {
        client.send(msg)
      } catch {
        // ignore disconnected socket
      }
    }
  }
}

function applyQuestStatsUpdate(prevStats, { won = 0, selfDrawn = 0, faan = 0, isOnline = false, fallbackOnlineHands = 0, fallbackOnlineWins = 0 }) {
  const cur = prevStats && typeof prevStats === 'object' ? prevStats : {}
  const onlineHands = Math.max(Number(cur.onlineHands || 0), fallbackOnlineHands) + (isOnline ? 1 : 0)
  const onlineWins = Math.max(Number(cur.onlineWins || 0), fallbackOnlineWins) + (isOnline && won ? 1 : 0)
  const totalHands = Math.max(Number(cur.totalHands || 0), fallbackOnlineHands) + 1
  const wins = Math.max(Number(cur.wins || 0), fallbackOnlineWins) + (won ? 1 : 0)
  const selfDraws = Number(cur.selfDraws || 0) + (won && selfDrawn ? 1 : 0)
  const safeFaan = won ? Math.min(13, Math.max(0, Math.round(Number(faan) || 0))) : 0
  const highestFaan = Math.max(Number(cur.highestFaan || 0), safeFaan)
  const winStreak = won ? Number(cur.winStreak || 0) + 1 : 0
  const bestWinStreak = Math.max(Number(cur.bestWinStreak || 0), winStreak)
  return {
    totalHands,
    wins,
    selfDraws,
    highestFaan,
    winStreak,
    bestWinStreak,
    onlineHands,
    onlineWins,
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function safeNonNegInt(val, max = 1_000_000) {
  const n = Number(val)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(max, Math.floor(n))
}

function sanitizeCosmeticList(arr, maxLen = 100) {
  if (!Array.isArray(arr)) return []
  const out = []
  const seen = new Set()
  for (const item of arr) {
    if (typeof item !== 'string') continue
    if (!COSMETIC_ID_RE.test(item) || seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (out.length >= maxLen) break
  }
  return out
}

function sanitizeAchList(arr, maxLen = 60) {
  if (!Array.isArray(arr)) return []
  const out = []
  const seen = new Set()
  for (const item of arr) {
    if (typeof item !== 'string') continue
    if (!ACH_ID_RE.test(item) || seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (out.length >= maxLen) break
  }
  return out
}

function sanitizeEquipVal(val, fallback) {
  const s = typeof val === 'string' ? val.trim() : ''
  return EQUIP_VAL_RE.test(s) ? s : fallback
}

function checkRateLimit(key, maxCount, windowMs) {
  const now = Date.now()
  if (rateLimitBuckets.size > 10_000) {
    for (const [k, v] of rateLimitBuckets.entries()) {
      if (now >= v.resetAt) rateLimitBuckets.delete(k)
    }
  }
  const entry = rateLimitBuckets.get(key)
  if (!entry || now >= entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= maxCount) return false
  entry.count += 1
  return true
}

// Periodic cleanup of expired rate-limit entries to bound memory
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of rateLimitBuckets.entries()) {
    if (now >= v.resetAt) rateLimitBuckets.delete(k)
  }
}, 60_000).unref()

function isTrustedOrigin(origin, reqHost = '') {
  if (!origin) return true // native non-browser clients / same-origin non-CORS
  if (origin === 'null') return false // never trust sandboxed iframe Origin: null
  try {
    const u = new URL(origin)
    const host = u.hostname.toLowerCase()
    const cleanReqHost = String(reqHost || '').split(':')[0].toLowerCase()
    if (
      host === 'ngodukzi-mj.cloud.run' ||
      host === 'tlwong19-hub.github.io' ||
      host === 'appassets.local' ||
      (cleanReqHost && host === cleanReqHost)
    ) {
      return u.protocol === 'https:' || (u.protocol === 'hkmahjong:' && host === 'appassets.local')
    }
    if (ALLOW_LOCALHOST_ORIGIN && (host === 'localhost' || host === '127.0.0.1')) {
      return u.protocol === 'http:' || u.protocol === 'https:'
    }
    if (u.protocol === 'ngodukzi:' || u.protocol === 'wodukzi:' || u.protocol === 'capacitor:' || u.protocol === 'hkmahjong:') {
      return true
    }
    return false
  } catch {
    return false
  }
}

function applySecurityAndCorsHeaders(req, res) {
  const origin = req.headers.origin
  if (origin && origin !== 'null' && isTrustedOrigin(origin, req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()')
}

function getClientIp(req) {
  // Behind Google Cloud Run (GFE), the real client IP is appended at the END of X-Forwarded-For.
  // Reading the first entry would allow trivial IP-block bypass via spoofed X-Forwarded-For headers.
  // Note: If another reverse proxy/CDN is ever placed in front of Cloud Run, update this hop selection.
  const xff = req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length > 0) {
      return parts[parts.length - 1].replace(/^::ffff:/, '')
    }
  }
  const addr = req.socket?.remoteAddress || ''
  return addr.replace(/^::ffff:/, '') || 'unknown'
}

function ipDocId(ip) {
  return String(ip || '').trim().replace(/[^a-zA-Z0-9._:-]/g, '').replace(/[/:]/g, '_')
}

function isUserVip(profile) {
  if (!profile) return false
  if (profile.role === 'superadmin') return true
  if (Number(profile.vipUntilMs || 0) > Date.now()) return true
  if (profile.title === 'vip' || profile.title === 'gm') return true
  return false
}

function effectiveTitle(profile) {
  if (!profile) return ''
  const t = String(profile.title || '')
  if (t && t !== 'vip') return t
  if (Number(profile.vipUntilMs || 0) > Date.now() || t === 'vip') return 'vip'
  return ''
}

function formatSeatName(name, title) {
  const tag = TITLE_TAG[title]
  return tag ? `${tag} ${name}` : name
}

async function loadBlockedIps() {
  try {
    const snap = await db.collection('admin_blocked_ips').get()
    blockedIps.clear()
    snap.docs.forEach((d) => {
      const ip = String(d.data()?.ip || '').trim()
      if (ip) blockedIps.add(ip)
    })
  } catch (e) {
    console.error('Failed to load blocked IPs:', e)
  }
}
void loadBlockedIps()

async function readJsonBody(req, maxBytes = 8192) {
  const chunks = []
  let totalBytes = 0
  for await (const chunk of req) {
    totalBytes += chunk.length
    if (totalBytes > maxBytes) {
      throw new HttpError(413, '請求內容過大')
    }
    chunks.push(chunk)
  }
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    throw new HttpError(400, 'JSON 格式無效')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, '請求內容必須為 JSON 物件')
  }
  return parsed
}

async function verifySuperadmin(req) {
  const clientIp = getClientIp(req)
  if (!checkRateLimit(`admin_ip:${clientIp}`, 120, 60_000)) {
    return { ok: false, status: 429, error: '管理請求過於頻繁，請稍後再試' }
  }
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) return { ok: false, status: 401, error: 'Unauthorized' }
  let decoded
  try {
    decoded = await admin.auth().verifyIdToken(token, true)
  } catch (e) {
    const code = String(e?.code || '')
    if (code === 'auth/id-token-revoked' || code === 'auth/id-token-expired' || code === 'auth/argument-error') {
      return { ok: false, status: 401, error: 'Unauthorized: invalid or revoked token' }
    }
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch (e2) {
      console.warn('verifySuperadmin verifyIdToken failed:', e2?.code || e2?.message || e2)
      return { ok: false, status: 401, error: 'Unauthorized: invalid or expired token' }
    }
  }
  try {
    const snap = await db.collection('users').doc(decoded.uid).get()
    const data = snap.exists ? snap.data() || {} : {}
    if (!snap.exists || data.role !== 'superadmin' || data.banned) {
      return { ok: false, status: 403, error: 'Forbidden: superadmin only' }
    }
    return { ok: true, uid: decoded.uid, displayName: String(data.displayName || 'GM') }
  } catch (e) {
    console.error('verifySuperadmin lookup error:', e)
    return { ok: false, status: 500, error: '權限驗證失敗，請稍後再試' }
  }
}

function pushToUserSockets(uid, payload) {
  const set = uidToSockets.get(uid)
  if (!set) return
  for (const sock of set) {
    sendJson(sock, payload)
  }
}

function syncUserOwnedSockets(uid, ownedList) {
  const set = uidToSockets.get(uid)
  if (!set) return
  const normalized = new Set(normalizeOwnedCosmetics(ownedList))
  for (const sock of set) {
    sock._ownedSet = normalized
  }
}

function kickUserSockets(uid, message) {
  const set = uidToSockets.get(uid)
  if (!set) return
  for (const sock of set) {
    sendJson(sock, { type: 'error', message })
    try {
      sock.close(4003, 'banned')
    } catch {
      // ignore
    }
  }
  uidToSockets.delete(uid)
}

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
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function buildRules(variant, opts = null) {
  const customMinFaan =
    opts && Number.isFinite(Number(opts.minFaan)) ? Math.max(0, Math.min(8, Math.round(Number(opts.minFaan)))) : null
  const customFaanCap =
    opts && Number.isFinite(Number(opts.faanCap)) ? Math.max(3, Math.min(16, Math.round(Number(opts.faanCap)))) : null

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
      min_faan: customMinFaan ?? 1,
      faan_cap: customFaanCap ?? 13,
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
    min_faan: customMinFaan ?? 3,
    faan_cap: customFaanCap ?? 13,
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

function scaleResultByStake(result, mult) {
  if (!result || !Number.isFinite(mult) || Math.abs(mult - 1) < 1e-6) return result
  const scaleArr = (arr) => (Array.isArray(arr) ? arr.map((v) => Math.round(Number(v || 0) * mult)) : arr)
  return {
    ...result,
    deltas: scaleArr(result.deltas),
    kong_deltas: result.kong_deltas ? scaleArr(result.kong_deltas) : result.kong_deltas,
  }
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
  if (!result || room.lastSettledGameId === room.gameId) return
  // Private rooms with AI bots are friendly matches (no Online crystal gain/loss to prevent bot farming)
  const hasBots = room.seats.some((s) => !s || s.isBot)
  if (room.isPrivate && hasBots) {
    room.lastSettledGameId = room.gameId
    return
  }
  const winnerSeats = new Set((result.wins || []).map((w) => w.seat))
  const winBySeat = new Map((result.wins || []).map((w) => [w.seat, w]))
  const pricing = await loadShopPricingFromFirestore()
  const activeTarget = pricing.economy.dailyActiveTarget
  const activeBonus = pricing.economy.dailyActiveBonus
  let anySettled = false

  for (let s = 0; s < room.maxPlayers; s++) {
    const slot = room.seats[s]
    if (!slot || slot.isBot || !slot.uid) continue
    const delta = Math.round(result.deltas[s] || 0)
    const seatWin = winBySeat.get(s)
    const won = seatWin ? 1 : 0
    const selfDrawn = seatWin?.self_drawn ? 1 : 0
    const faan = seatWin ? Math.min(13, Math.max(0, Math.round(seatWin.score?.faan || 0))) : 0
    try {
      const uRef = db.collection('users').doc(slot.uid)
      const { nextCrystals, bonusAwarded } = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        const now = Date.now()
        const todayKey = new Date(now + 8 * 3600_000).toISOString().slice(0, 10)
        const prevHands = cur?.dailyHandsDate === todayKey ? Number(cur?.dailyHandsCount || 0) : 0
        const nextHands = prevHands + 1
        const alreadyClaimedBonus = cur?.dailyBonusDate === todayKey
        const dailyBonusAwarded =
          !alreadyClaimedBonus && nextHands >= activeTarget ? activeBonus : 0
        const updatedCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals + delta + dailyBonusAwarded))
        const prevWins = typeof cur?.wins === 'number' ? cur.wins : 0
        const prevTotalHands = typeof cur?.handsPlayed === 'number' ? cur.handsPlayed : 0
        const updatedWins = prevWins + won
        const updatedHands = prevTotalHands + 1
        const questStats = applyQuestStatsUpdate(cur?.questStats, {
          won,
          selfDrawn,
          faan,
          isOnline: true,
          fallbackOnlineHands: prevTotalHands,
          fallbackOnlineWins: prevWins,
        })
        tx.set(
          uRef,
          {
            crystals: updatedCrystals,
            wins: updatedWins,
            handsPlayed: updatedHands,
            questStats,
            dailyHandsDate: todayKey,
            dailyHandsCount: nextHands,
            ...(dailyBonusAwarded > 0 ? { dailyBonusDate: todayKey } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          db.collection('leaderboard').doc(slot.uid),
          {
            uid: slot.uid,
            displayName: slot.rawName || stripAfkSuffix(slot.name),
            crystals: updatedCrystals,
            wins: updatedWins,
            handsPlayed: updatedHands,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return { nextCrystals: updatedCrystals, bonusAwarded: dailyBonusAwarded }
      })
      anySettled = true
      slot.crystals = nextCrystals
      if (slot.ws && slot.ws.readyState === 1) {
        sendJson(slot.ws, { type: 'crystals_update', crystals: nextCrystals, delta: delta + bonusAwarded })
      }
    } catch (err) {
      console.error('Firestore settle error:', err)
    }
  }
  if (anySettled) {
    room.lastSettledGameId = room.gameId
    if (adminMod) {
      adminMod.recordMatchPairsAndDaily(room, winnerSeats).catch(() => {})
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
    const code = String(crypto.randomInt(100000, 1000000))
    if (!rooms.has(code)) return code
  }
  return String(crypto.randomInt(100000, 1000000))
}

function roomSummary(room) {
  return {
    code: room.code,
    isPrivate: room.isPrivate,
    hostUid: room.hostUid,
    variant: room.variant,
    stakeLabel: room.stakeLabel,
    turnTimeoutSec: room.isPrivate ? (typeof room.turnTimeoutSec === 'number' ? room.turnTimeoutSec : 15) : 15,
    maxPlayers: room.maxPlayers,
    started: room.started,
    handNumber: room.handNumber,
    postHandPrompt: room.postHandPrompt || null,
    readyDeadlineMs: room.readyDeadlineMs || null,
    readyUids: room.readyUids ? Array.from(room.readyUids) : [],
    seats: room.seats.map((s, idx) => ({
      seat: idx,
      uid: s ? s.uid : null,
      name: s ? s.name : `等待加入 (${idx + 1})`,
      title: s ? String(s.title || '') : '',
      isBot: s ? s.isBot : false,
      connected: s ? Boolean(s.ws && s.ws.readyState === 1) : false,
      afk: s ? Boolean(s.afk) : false,
      leftMidGame: s ? Boolean(s.leftMidGame) : false,
      winFx: s?.equipped?.winFx || 'default',
      slamFx: s?.equipped?.slamFx || 'default',
    })),
  }
}

function broadcastRoom(room) {
  const summary = roomSummary(room)
  for (const s of room.seats) {
    if (s && !s.isBot && !s.leftMidGame && s.ws) {
      sendJson(s.ws, { type: 'room', room: summary })
    }
  }
}

function clearTimers(room, includeReconnect = false) {
  if (room.botTimer) {
    clearTimeout(room.botTimer)
    room.botTimer = null
  }
  if (room.turnTimer) {
    clearTimeout(room.turnTimer)
    room.turnTimer = null
  }
  if (room.readyTimer) {
    clearTimeout(room.readyTimer)
    room.readyTimer = null
  }
  if (includeReconnect && Array.isArray(room.seats)) {
    for (const s of room.seats) {
      if (s?.reconnectTimer) {
        clearTimeout(s.reconnectTimer)
        s.reconnectTimer = null
      }
    }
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

function buildSpectateSnapshot(room, cachedViews, activeSeat, finishedResult) {
  const seatNames = room.seats.map((s, idx) => (s ? s.name : `AI 電腦 ${idx + 1}`))
  const stakeMult = Number(room.stakeMultiplier || 1)
  const seatHands = []
  let baseView = null
  for (let s = 0; s < room.maxPlayers; s++) {
    let v = cachedViews?.[s]
    if (!v && room.gameId) {
      try {
        v = sanitizeOnlineView(JSON.parse(engine.view_for_seat(room.gameId, s)))
        if (v.result) v.result = scaleResultByStake(v.result, stakeMult)
      } catch {
        v = null
      }
    }
    if (v && !baseView) baseView = v
    seatHands.push({
      seat: s,
      name: seatNames[s],
      isBot: !room.seats[s] || Boolean(room.seats[s].isBot),
      afk: Boolean(room.seats[s]?.afk),
      title: room.seats[s]?.title || '',
      hand: v?.obs?.hand ?? [],
      melds: v?.obs?.melds?.[s] ?? [],
      flowers: v?.obs?.flowers?.[s] ?? [],
      river: v?.obs?.rivers?.[s] ?? [],
    })
  }
  return {
    room: roomSummary(room),
    seatNames,
    activeSeat: activeSeat ?? baseView?.obs?.turn ?? null,
    wallLeft: baseView?.obs?.wall_left ?? null,
    phase: baseView?.obs?.phase ?? (room.started ? 'turn' : 'waiting'),
    dealer: baseView?.obs?.dealer ?? 0,
    prevailing: baseView?.obs?.prevailing ?? 0,
    seatHands,
    result: finishedResult ?? baseView?.result ?? null,
    updatedAt: Date.now(),
  }
}

function pushSpectateUpdate(room, cachedViews, activeSeat, finishedResult) {
  if (!room.spectators || room.spectators.size === 0) return
  const snapshot = buildSpectateSnapshot(room, cachedViews, activeSeat, finishedResult)
  for (const sws of Array.from(room.spectators)) {
    if (sws.readyState === 1) {
      sendJson(sws, { type: 'spectate_view', snapshot })
    } else {
      room.spectators.delete(sws)
    }
  }
}

function notifySpectatorsClosed(room, reason = '該房間已結束或解散') {
  if (!room?.spectators || room.spectators.size === 0) return
  for (const sws of Array.from(room.spectators)) {
    if (sws.readyState === 1) {
      sendJson(sws, { type: 'spectate_ended', code: room.code, reason })
    }
  }
  room.spectators.clear()
}

function broadcastViewsAndSchedule(room) {
  if (!room.gameId) return
  clearTimers(room)

  const seatNames = room.seats.map((s, idx) => (s ? s.name : `AI 電腦 ${idx + 1}`))
  const seatWinFx = room.seats.map((s) => s?.equipped?.winFx || 'default')
  let activeView = null
  let activeSeat = null
  let finishedResult = null
  const cachedViews = []

  const stakeMult = Number(room.stakeMultiplier || 1)
  for (let s = 0; s < room.maxPlayers; s++) {
    const raw = JSON.parse(engine.view_for_seat(room.gameId, s))
    const clean = sanitizeOnlineView(raw)
    if (clean.result) {
      clean.result = scaleResultByStake(clean.result, stakeMult)
      finishedResult = clean.result
    }
    cachedViews[s] = clean
    if (!clean.result && !clean.bot_to_act && clean.legal && clean.legal.length > 0) {
      activeView = clean
      activeSeat = s
    }
  }

  const turnTimeoutMs = getRoomTurnTimeoutMs(room)
  const turnKey =
    !finishedResult && activeSeat !== null && activeView
      ? `${room.gameId}:${activeSeat}:${activeView.observation?.turn}:${activeView.observation?.phase}`
      : null
  if (!turnKey) {
    room.activeTurnKey = null
    room.activeTurnHardDeadlineMs = null
  } else if (room.activeTurnKey !== turnKey) {
    room.activeTurnKey = turnKey
    room.activeTurnHardDeadlineMs = turnTimeoutMs > 0 ? Date.now() + turnTimeoutMs : null
  }
  const activeSlot = activeSeat !== null ? room.seats[activeSeat] : null
  const activeIsOffline =
    !activeSlot || activeSlot.isBot || activeSlot.leftMidGame || !activeSlot.ws || activeSlot.ws.readyState !== 1
  const activeIsAfk = Boolean(activeSlot?.afk)
  const activeDelay =
    activeIsOffline || activeIsAfk
      ? 650
      : turnTimeoutMs > 0
        ? room.activeTurnHardDeadlineMs
          ? Math.max(2500, room.activeTurnHardDeadlineMs - Date.now())
          : turnTimeoutMs
        : 0
  const activeDeadlineMs =
    !finishedResult && activeSeat !== null && !activeIsOffline && !activeIsAfk && activeDelay > 0
      ? Date.now() + activeDelay
      : null
  const summary = roomSummary(room)

  for (let s = 0; s < room.maxPlayers; s++) {
    const slot = room.seats[s]
    if (slot && !slot.isBot && !slot.leftMidGame && slot.ws) {
      sendJson(slot.ws, {
        type: 'view',
        room: summary,
        seat: s,
        seatNames,
        seatWinFx,
        turnDeadlineMs: activeSeat === s ? activeDeadlineMs : null,
        view: cachedViews[s],
      })
    }
  }

  pushSpectateUpdate(room, cachedViews, activeSeat, finishedResult)

  if (finishedResult) {
    room.handFinished = true
    settleHandInFirestore(room, finishedResult).catch(() => {})

    // Check if any human player left mid-game
    let hadLeavers = false
    for (let i = 0; i < room.maxPlayers; i++) {
      if (room.seats[i]?.leftMidGame) {
        hadLeavers = true
        room.seats[i] = null
      }
    }
    const remainingHumans = room.seats.filter((s) => s && !s.isBot && !s.leftMidGame)
    if (remainingHumans.length === 0) {
      clearTimers(room)
      notifySpectatorsClosed(room, '所有真人玩家已離開，對戰結束')
      rooms.delete(room.code)
      broadcastLobbyStats()
      return
    }
    if (!remainingHumans.some((s) => s.uid === room.hostUid)) {
      room.hostUid = remainingHumans[0].uid
    }

    if (hadLeavers) {
      // Ask room host whether to fill with AI or keep waiting for players
      room.postHandPrompt = 'host_decide'
      room.readyDeadlineMs = null
      room.readyUids = new Set()
      broadcastRoom(room)
      return
    }

    if (!room.isPrivate) {
      // Quick Match: fixed 10-second Ready countdown (auto-ready at 0s)
      room.postHandPrompt = 'quick_ready'
      room.readyUids = new Set()
      room.readyDeadlineMs = Date.now() + 10_000
      broadcastRoom(room)
      room.readyTimer = setTimeout(() => {
        room.readyTimer = null
        if (rooms.has(room.code) && room.handFinished && room.postHandPrompt === 'quick_ready') {
          try {
            startHandInRoom(room)
          } catch (e) {
            console.error('Quick-match auto-ready start error:', e)
          }
        }
      }, 10_000)
      return
    }

    // Private room without leavers: standard host/player next-hand flow
    room.postHandPrompt = null
    room.readyDeadlineMs = null
    broadcastRoom(room)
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

  // Human seat's turn -> check if AFK/disconnected/leftMidGame or start configured turn timer (skip if unlimited 0)
  if (activeSeat !== null && activeView && activeDelay > 0) {
    const slot = activeSlot
    const isOffline = activeIsOffline
    room.turnTimer = setTimeout(() => {
      try {
        if (slot && !slot.isBot && !slot.leftMidGame && !isOffline) {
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
    }, activeDelay)
  }
}

function startHandInRoom(room) {
  clearTimers(room)
  // Fill any empty seats with AI bots and reset AFK for connected human seats
  const botNames = ['🤖 雲端雀神', '🤖 旺角阿強', '🤖 鐵壁三姑', '🤖 尖沙咀雀王']
  const humanSeats = []
  for (let i = 0; i < room.maxPlayers; i++) {
    if (!room.seats[i] || room.seats[i].leftMidGame) {
      room.seats[i] = {
        uid: null,
        ws: null,
        name: botNames[i % botNames.length],
        title: '',
        isBot: true,
        afk: false,
        leftMidGame: false,
        equipped: { winFx: 'default', slamFx: 'default' },
      }
    } else if (!room.seats[i].isBot && room.seats[i].ws && room.seats[i].ws.readyState === 1) {
      room.seats[i].afk = false
      room.seats[i].name = stripAfkSuffix(room.seats[i].name)
    }
    if (!room.seats[i].isBot) humanSeats.push(i)
  }
  room.started = true
  room.handFinished = false
  room.postHandPrompt = null
  room.readyDeadlineMs = null
  room.readyUids = new Set()
  room.activeTurnKey = null
  room.activeTurnHardDeadlineMs = null
  room.handNumber += 1
  const rules = buildRules(room.variant, room.customRules || null)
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

function leaveRoom(uid, wsOnly = false, closingWs = null) {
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

  const targetSlot = room.seats[idx]
  if (wsOnly && closingWs && targetSlot.ws && targetSlot.ws !== closingWs) {
    // Stale socket closed after a newer tab/socket already reconnected
    return
  }

  if (wsOnly && room.started && !room.handFinished) {
    // Keep seat reserved for 3 minutes for reconnect while AFK bot plays!
    targetSlot.ws = null
    targetSlot.disconnectedAt = Date.now()
    if (targetSlot.reconnectTimer) {
      clearTimeout(targetSlot.reconnectTimer)
      targetSlot.reconnectTimer = null
    }
    broadcastRoom(room)
    targetSlot.reconnectTimer = setTimeout(() => {
      targetSlot.reconnectTimer = null
      const curRoom = rooms.get(code)
      if (!curRoom) return
      const slot = curRoom.seats[idx]
      if (slot && slot.uid === uid && !slot.ws && Date.now() - (slot.disconnectedAt || 0) >= RECONNECT_GRACE_MS - 1000) {
        userToRoom.delete(uid)
        slot.leftMidGame = true
        slot.afk = true
        slot.name = slot.name.includes('(託管)') ? slot.name : `${slot.name} (託管)`
        const anyHumans = curRoom.seats.some((s) => s && !s.isBot && !s.leftMidGame)
        if (!anyHumans) {
          clearTimers(curRoom, true)
          notifySpectatorsClosed(curRoom, '所有真人玩家已離線，對戰結束')
          rooms.delete(code)
        } else {
          broadcastRoom(curRoom)
        }
      }
    }, RECONNECT_GRACE_MS)
    return
  }

  if (targetSlot.reconnectTimer) {
    clearTimeout(targetSlot.reconnectTimer)
    targetSlot.reconnectTimer = null
  }
  userToRoom.delete(uid)
  if (!room.started || room.handFinished) {
    room.seats[idx] = null
    if (room.readyUids) room.readyUids.delete(uid)
    const remaining = room.seats.filter((s) => s && !s.isBot && !s.leftMidGame)
    if (remaining.length === 0) {
      clearTimers(room, true)
      notifySpectatorsClosed(room, '房間已解散')
      rooms.delete(code)
    } else {
      if (room.hostUid === uid) room.hostUid = remaining[0].uid
      if (room.handFinished) {
        clearTimers(room)
        room.postHandPrompt = 'host_decide'
        room.readyDeadlineMs = null
      }
      broadcastRoom(room)
    }
  } else {
    // Player explicitly exited mid-game: convert to AFK auto-pilot (直摸直打、有糊會食、唔碰唔上) for remainder of hand!
    const slot = room.seats[idx]
    slot.ws = null
    slot.afk = true
    slot.leftMidGame = true
    slot.name = slot.name.includes('(託管)') ? slot.name : `${slot.name} (託管)`
    const remaining = room.seats.filter((s) => s && !s.isBot && !s.leftMidGame)
    if (remaining.length === 0) {
      clearTimers(room, true)
      notifySpectatorsClosed(room, '所有真人玩家已離開，對戰結束')
      rooms.delete(code)
    } else {
      if (room.hostUid === uid) room.hostUid = remaining[0].uid
      broadcastViewsAndSchedule(room)
    }
  }
}

// ===== HTTP Server (REST API + Static Web Frontend) =====
const server = http.createServer(async (req, res) => {
  try {
  applySecurityAndCorsHeaders(req, res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const clientIp = getClientIp(req)
  let url
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: '無效的請求網址' }))
    return
  }

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  if (url.pathname === '/api/rooms-count' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`rooms_count:${clientIp}`, 60, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ activeRooms: rooms.size }))
    return
  }

  if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`lb:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請先登入帳號' }))
      return
    }
    try {
      await admin.auth().verifyIdToken(token)
      const snap = await db.collection('leaderboard').orderBy('crystals', 'desc').limit(20).get()
      const list = snap.docs.map((d) => d.data())
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ leaderboard: list }))
    } catch (e) {
      console.error('Leaderboard error:', e)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '讀取排行榜失敗' }))
    }
    return
  }

  if (url.pathname === '/api/checkin' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`checkin:${clientIp}`, 15, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Missing Authorization token' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const pricing = await loadShopPricingFromFirestore()
      const checkinReward = pricing.economy.checkinReward
      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        if (cur?.banned) {
          return { ok: false, status: 403, error: '🚫 你的帳號已被封鎖' }
        }
        const lastMs = typeof cur?.lastCheckinMs === 'number' ? cur.lastCheckinMs : 0
        const now = Date.now()
        if (now - lastMs < CHECKIN_COOLDOWN_MS) {
          return { ok: false, waitMs: CHECKIN_COOLDOWN_MS - (now - lastMs), crystals: cur?.crystals ?? 5000 }
        }
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals + checkinReward))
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
        return { ok: true, reward: checkinReward, crystals: nextCrystals, lastCheckinMs: now }
      })
      if (outcome.status === 403) {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: outcome.error }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(outcome))
    } catch (e) {
      console.error('Checkin error:', e)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '登入驗證失敗，請重新登入' }))
    }
    return
  }

  // Single-player match reward settlement into Online crystals (server-authoritative, anti-abuse capped)
  if ((url.pathname === '/api/solo/settle' || url.pathname === '/api/solo-reward') && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`solo-settle:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請先登入帳號' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      if (!checkRateLimit(`solo_uid:${decoded.uid}`, 4, 60_000)) {
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '單機結算過於頻繁，請稍後再試' }))
        return
      }
      const body = await readJsonBody(req, 4096)
      const handId = typeof body?.handId === 'string' ? body.handId.trim() : ''
      const deltaNum = Number(body?.delta)
      const variant = typeof body?.variant === 'string' ? body.variant : ''
      if (!handId || handId.length > 80 || !Number.isFinite(deltaNum)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '無效的結算資料' }))
        return
      }
      const rawDelta = Math.round(deltaNum)
      const validWon = Boolean(body?.won) && rawDelta > 0
      const validSelfDrawn = validWon && Boolean(body?.selfDrawn)
      const validFaan = validWon ? Math.min(13, Math.max(0, Math.round(Number(body?.faan) || 0))) : 0
      const MAX_SOLO_HAND_REWARD = 600
      const SOLO_DAILY_CAP = 5000
      const SOLO_QUEST_DAILY_CAP = 25
      const scaledDelta =
        rawDelta <= 0
          ? 0
          : variant === 'riichi'
            ? Math.max(10, Math.round(rawDelta / 100))
            : rawDelta
      const clampedReward = Math.min(MAX_SOLO_HAND_REWARD, Math.max(0, scaledDelta))
      const pricing = await loadShopPricingFromFirestore()
      const activeTarget = pricing.economy.dailyActiveTarget
      const activeBonus = pricing.economy.dailyActiveBonus

      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        if (cur?.banned) {
          return { ok: false, status: 403, error: '🚫 你的帳號已被封鎖' }
        }
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        const prevRecentIds = Array.isArray(cur?.recentSoloHandIds) ? cur.recentSoloHandIds : []
        if (cur?.lastSoloHandId === handId || prevRecentIds.includes(handId)) {
          return { ok: true, reward: 0, dailyBonusAwarded: 0, crystals: prevCrystals, duplicate: true }
        }
        const now = Date.now()
        const lastSettleMs = typeof cur?.lastSoloSettleMs === 'number' ? cur.lastSoloSettleMs : 0
        if (now - lastSettleMs < 25_000) {
          return { ok: false, status: 429, error: '結算過於頻繁，請稍後再試', crystals: prevCrystals }
        }
        const todayKey = new Date(now + 8 * 3600_000).toISOString().slice(0, 10)
        const todayUsed = cur?.soloRewardDate === todayKey ? Number(cur?.soloRewardToday || 0) : 0
        const remaining = Math.max(0, SOLO_DAILY_CAP - todayUsed)
        const actualReward = clampedReward > 0 ? Math.min(clampedReward, remaining) : 0
        const prevHands = cur?.dailyHandsDate === todayKey ? Number(cur?.dailyHandsCount || 0) : 0
        const nextHands = prevHands + 1
        const alreadyClaimedBonus = cur?.dailyBonusDate === todayKey
        const dailyBonusAwarded =
          !alreadyClaimedBonus && nextHands >= activeTarget ? activeBonus : 0
        const totalAdd = actualReward + dailyBonusAwarded
        const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals + totalAdd))
        const prevSoloQuestHands = cur?.soloQuestDate === todayKey ? Number(cur?.soloQuestHandsToday || 0) : 0
        const allowSoloQuestInc =
          prevSoloQuestHands < SOLO_QUEST_DAILY_CAP &&
          !(todayUsed >= SOLO_DAILY_CAP && prevSoloQuestHands >= SOLO_QUEST_DAILY_CAP)
        const questStats = allowSoloQuestInc
          ? applyQuestStatsUpdate(cur?.questStats, {
              won: validWon ? 1 : 0,
              selfDrawn: validSelfDrawn ? 1 : 0,
              faan: validFaan,
              isOnline: false,
              fallbackOnlineHands: typeof cur?.handsPlayed === 'number' ? cur.handsPlayed : 0,
              fallbackOnlineWins: typeof cur?.wins === 'number' ? cur.wins : 0,
            })
          : cur?.questStats || null
        const nextRecentIds = [...prevRecentIds.filter((id) => typeof id === 'string' && id !== handId), handId].slice(-30)
        tx.set(
          uRef,
          {
            crystals: nextCrystals,
            lastSoloHandId: handId,
            recentSoloHandIds: nextRecentIds,
            lastSoloSettleMs: now,
            soloRewardDate: todayKey,
            soloRewardToday: todayUsed + actualReward,
            soloQuestDate: todayKey,
            soloQuestHandsToday: allowSoloQuestInc ? prevSoloQuestHands + 1 : prevSoloQuestHands,
            dailyHandsDate: todayKey,
            dailyHandsCount: nextHands,
            ...(questStats ? { questStats } : {}),
            ...(dailyBonusAwarded > 0 ? { dailyBonusDate: todayKey } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        if (totalAdd > 0) {
          tx.set(
            db.collection('leaderboard').doc(decoded.uid),
            { crystals: nextCrystals, updatedAt: FieldValue.serverTimestamp() },
            { merge: true },
          )
        }
        return {
          ok: true,
          reward: actualReward,
          dailyBonusAwarded,
          dailyHandsCount: nextHands,
          crystals: nextCrystals,
          capped: clampedReward > 0 && todayUsed + actualReward >= SOLO_DAILY_CAP,
        }
      })
      if (outcome.status) {
        res.writeHead(outcome.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(outcome))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(outcome))
    } catch (e) {
      console.error('Solo settle error:', e)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
    }
    return
  }

  // Online Rename Ticket (改名卷: 1,000 Online crystals, server-authoritative)
  if (url.pathname === '/api/rename' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`rename:${clientIp}`, 10, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請先登入帳號' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const body = await readJsonBody(req, 4096)
      const cleanName = String(body.displayName || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 20)
      if (!cleanName || cleanName.length < 1) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '請輸入有效的新暱稱（1–20 字）' }))
        return
      }
      if (adminMod && adminMod.containsSensitiveWord(cleanName)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '暱稱包含不當或受限字詞，請重新輸入' }))
        return
      }

      const RENAME_COST = 1000
      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        if (cur?.banned) {
          return { ok: false, status: 403, error: '🚫 你的帳號已被封鎖' }
        }
        const prevName = String(cur?.displayName || '')
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        if (prevName === cleanName) {
          return { ok: false, status: 400, error: '新暱稱與現有名稱相同，未有扣減水晶。', crystals: prevCrystals }
        }
        if (prevCrystals < RENAME_COST) {
          return {
            ok: false,
            status: 400,
            error: `Online 水晶不足！改名卷需要 ${RENAME_COST.toLocaleString()} 💎（目前得 ${prevCrystals.toLocaleString()} 💎）`,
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
          slot.rawName = cleanName
          slot.name = formatSeatName(cleanName, slot.title)
          if (!room.started) broadcastRoom(room)
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, displayName: cleanName, crystals: outcome.crystals, cost: outcome.cost }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      console.error('Rename error:', e)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '登入驗證失敗，請重新登入' }))
    }
    return
  }

  // Public dynamic shop pricing & economy config (cached 60s, live-updated on admin save)
  if (url.pathname === '/api/shop/pricing' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`shop_pricing:${clientIp}`, 60, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const pricing = await loadShopPricingFromFirestore()
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' })
    res.end(JSON.stringify({ ok: true, pricing }))
    return
  }

  // Superadmin: read full shop pricing & editable catalog metadata
  if (url.pathname === '/api/admin/shop-pricing' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    const actor = await verifySuperadmin(req)
    if (!actor || !actor.ok) {
      res.writeHead(actor?.status || 401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: actor?.error || '無權限存取管理員商城定價' }))
      return
    }
    const pricing = await loadShopPricingFromFirestore(true)
    const catalog = SHOP_CATALOG.map((item) => ({
      id: item.id,
      category: item.category,
      rarity: item.rarity,
      defaultPrice: item.price,
      editable: isEditablePriceItem(item),
      gachaOnly: Boolean(item.gachaOnly),
      bundleRootId: item.bundleRootId || null,
    }))
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, pricing, catalog }))
    return
  }

  // Superadmin: batch update shop pricing & economy parameters with bounds validation, audit log, and WS broadcast
  if (url.pathname === '/api/admin/shop-pricing' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    const actor = await verifySuperadmin(req)
    if (!actor || !actor.ok) {
      res.writeHead(actor?.status || 401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: actor?.error || '無權限修改商城定價' }))
      return
    }
    try {
      const body = await readJsonBody(req, 32_768)
      const prev = await loadShopPricingFromFirestore(true)
      const changes = []

      // Validate item prices
      const nextItemPrices = {}
      const incomingPrices = body && typeof body.itemPrices === 'object' && body.itemPrices ? body.itemPrices : {}
      for (const item of SHOP_CATALOG) {
        if (!isEditablePriceItem(item)) continue
        const rawVal = Object.prototype.hasOwnProperty.call(incomingPrices, item.id)
          ? incomingPrices[item.id]
          : prev.itemPrices[item.id]
        const prevEffective =
          typeof prev.itemPrices[item.id] === 'number' ? prev.itemPrices[item.id] : item.price
        if (rawVal === undefined || rawVal === null || rawVal === '') continue
        const num = Number(rawVal)
        if (!Number.isFinite(num) || num < 100 || num > 200_000) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: `商品 ${item.id} 價錢必須介乎 100 – 200,000 💎` }))
          return
        }
        const rounded = Math.round(num)
        if (rounded !== item.price) nextItemPrices[item.id] = rounded
        if (rounded !== prevEffective) {
          changes.push(`${item.id}: ${prevEffective} → ${rounded}`)
        }
      }
      // Track items reset back to default
      for (const [id, oldPrice] of Object.entries(prev.itemPrices)) {
        if (
          Object.prototype.hasOwnProperty.call(incomingPrices, id) &&
          (incomingPrices[id] === null || incomingPrices[id] === '')
        ) {
          const item = CATALOG_BY_ID.get(id)
          if (item && oldPrice !== item.price) {
            changes.push(`${id}: ${oldPrice} → ${item.price}`)
          }
        }
      }

      // Validate global economy parameters
      const incomingEco = body && typeof body.economy === 'object' && body.economy ? body.economy : {}
      const ecoBounds = {
        gachaSingleCost: [100, 50_000, '扭蛋單抽價'],
        gachaTenCost: [500, 450_000, '扭蛋十連價'],
        gachaOnlyDupRefund: [0, 50_000, '限定重複退還'],
        gachaSsrPityMax: [5, 200, 'SSR/神話硬保底抽數'],
        checkinReward: [0, 10_000, '每日簽到獎勵'],
        dailyActiveTarget: [1, 50, '每日活躍目標局數'],
        dailyActiveBonus: [0, 5_000, '每日活躍獎金'],
      }
      const nextEconomy = { ...prev.economy }
      for (const [key, [min, max, label]] of Object.entries(ecoBounds)) {
        if (!Object.prototype.hasOwnProperty.call(incomingEco, key)) continue
        const num = Number(incomingEco[key])
        if (!Number.isFinite(num) || num < min || num > max) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: `${label}必須介乎 ${min.toLocaleString()} – ${max.toLocaleString()}` }))
          return
        }
        const rounded = Math.round(num)
        if (rounded !== prev.economy[key]) {
          changes.push(`${key}: ${prev.economy[key]} → ${rounded}`)
        }
        nextEconomy[key] = rounded
      }
      if (nextEconomy.gachaTenCost > nextEconomy.gachaSingleCost * 10) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '扭蛋十連價唔可以高過單抽價嘅 10 倍' }))
        return
      }
      if (nextEconomy.gachaOnlyDupRefund > nextEconomy.gachaSingleCost * 2) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '限定重複退還唔可以高過單抽價嘅 2 倍' }))
        return
      }

      const now = Date.now()
      const nextVersion = Number(prev.version || 1) + 1
      const updatedBy = String(actor.displayName || actor.email || actor.uid || 'superadmin')
      const docData = {
        itemPrices: nextItemPrices,
        economy: nextEconomy,
        version: nextVersion,
        updatedAtMs: now,
        updatedBy,
        updatedAt: FieldValue.serverTimestamp(),
      }
      await db.collection('config').doc('shop_pricing').set(docData)
      const payload = buildShopPricingPayload(docData)
      shopPricingCache = { data: payload, expiresAt: now + SHOP_PRICING_TTL_MS }
      broadcastShopPricing(payload)

      if (adminMod && typeof adminMod.writeAuditLog === 'function') {
        await adminMod.writeAuditLog({
          actorUid: actor.uid || '',
          actorName: updatedBy,
          action: 'update_shop_pricing',
          target: 'config/shop_pricing',
          details: changes.length > 0 ? changes.slice(0, 40).join('; ') : '儲存並重新推播物價（無數值變更）',
        })
      }

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, pricing: payload, changeCount: changes.length }))
    } catch (e) {
      if (adminMod) adminMod.recordServerError('admin/shop-pricing', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '儲存商城定價失敗，請稍後再試' }))
    }
    return
  }

  // Player-facing 30-Quest Crystal Reward System: GET progress
  if (url.pathname === '/api/quests' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`quests_ip:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請先登入 Online 帳號' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      if (!checkRateLimit(`quests_uid:${decoded.uid}`, 30, 60_000)) {
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '請求過於頻繁，請稍後再試' }))
        return
      }
      const snap = await db.collection('users').doc(decoded.uid).get()
      const cur = snap.exists ? snap.data() || {} : {}
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' })
      res.end(JSON.stringify({ ok: true, ...computeUserQuestStatuses(cur) }))
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
    }
    return
  }

  // Player-facing 30-Quest Crystal Reward System: POST claim single or claimAll (atomic Firestore transaction)
  if (url.pathname === '/api/quests/claim' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`quests_claim_ip:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請先登入 Online 帳號' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
      return
    }
    if (!checkRateLimit(`quests_claim_uid:${decoded.uid}`, 20, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '領取過於頻繁，請稍後再試' }))
      return
    }
    try {
      const body = await readJsonBody(req, 4096)
      const claimAll = Boolean(body?.claimAll)
      const questId = typeof body?.questId === 'string' ? body.questId.trim() : ''
      if (!claimAll && !questId) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '請指定要領取的任務 ID 或一鍵全領' }))
        return
      }
      const uRef = db.collection('users').doc(decoded.uid)
      const lbRef = db.collection('leaderboard').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() || {} : {}
        if (cur.banned) {
          throw new HttpError(403, '🚫 你的帳號已被封鎖')
        }
        const { toClaim, nextClaimed, totalReward } = resolveClaimableQuests(cur, { questId, claimAll })
        const prevCrystals = typeof cur.crystals === 'number' ? cur.crystals : 5000
        if (toClaim.length === 0) {
          return {
            ok: false,
            status: 400,
            error: claimAll ? '目前未有可領取的任務獎勵' : '此任務尚未完成或已經領取過獎勵',
            crystals: prevCrystals,
            ...computeUserQuestStatuses(cur),
          }
        }
        const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals + totalReward))
        const updatedUser = {
          ...cur,
          crystals: nextCrystals,
          claimedQuests: nextClaimed,
        }
        tx.set(
          uRef,
          {
            crystals: nextCrystals,
            claimedQuests: nextClaimed,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          lbRef,
          {
            uid: decoded.uid,
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return {
          ok: true,
          claimedIds: toClaim.map((q) => q.id),
          reward: totalReward,
          crystals: nextCrystals,
          ...computeUserQuestStatuses(updatedUser),
        }
      })

      if (!outcome.ok) {
        res.writeHead(outcome.status || 400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(outcome))
        return
      }
      pushToUserSockets(decoded.uid, {
        type: 'crystals_update',
        crystals: outcome.crystals,
        delta: outcome.reward,
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(outcome))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('quests/claim', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '領取任務獎勵失敗，請稍後再試' }))
    }
    return
  }

  // Server-Authoritative Online Shop Purchase (deducts Online crystals & unlocks catalog item in Firestore)
  if (url.pathname === '/api/shop/buy' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`shop_buy_ip:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '購買過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請先登入 Online 帳號' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
      return
    }
    if (!checkRateLimit(`shop_buy_uid:${decoded.uid}`, 20, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '購買過於頻繁，請稍後再試' }))
      return
    }
    try {
      const body = await readJsonBody(req, 4096)
      const itemId = String(body.itemId || '').trim()
      const item = CATALOG_BY_ID.get(itemId)
      if (!item || item.gachaOnly || item.bundleRootId || item.price <= 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '無效或不支援直接購買的商品' }))
        return
      }
      const pricing = await loadShopPricingFromFirestore()
      const effectivePrice =
        typeof pricing.itemPrices[item.id] === 'number' ? pricing.itemPrices[item.id] : item.price
      if (typeof body.expectedPrice === 'number' && Number.isFinite(body.expectedPrice)) {
        if (Math.round(body.expectedPrice) !== effectivePrice) {
          res.writeHead(409, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              ok: false,
              priceChanged: true,
              latestPrice: effectivePrice,
              pricing,
              error: `商品價錢剛已更新為 ${effectivePrice.toLocaleString()} 💎，請重新確認！`,
            }),
          )
          return
        }
      }

      const uRef = db.collection('users').doc(decoded.uid)
      const lbRef = db.collection('leaderboard').doc(decoded.uid)
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() || {} : {}
        if (cur.banned) {
          throw new HttpError(403, '🚫 你的帳號已被封鎖')
        }
        const owned = normalizeOwnedCosmetics(cur.ownedCosmetics)
        if (owned.includes(item.id)) {
          throw new HttpError(400, '你已經擁有呢件商品啦！')
        }
        const prevCrystals = typeof cur.crystals === 'number' ? cur.crystals : 5000
        if (prevCrystals < effectivePrice) {
          throw new HttpError(
            400,
            `Online 水晶不足！需要 ${effectivePrice.toLocaleString()} 💎（目前得 ${prevCrystals.toLocaleString()} 💎）`,
          )
        }
        const unlockedIds = item.id === 'theme_crystal_xmas' ? [...CRYSTAL_XMAS_BUNDLE_IDS] : [item.id]
        const nextOwned = normalizeOwnedCosmetics([...owned, ...unlockedIds])
        const nextCrystals = prevCrystals - effectivePrice

        tx.set(
          uRef,
          {
            crystals: nextCrystals,
            ownedCosmetics: nextOwned,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          lbRef,
          {
            uid: decoded.uid,
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return { crystals: nextCrystals, ownedCosmetics: nextOwned, unlockedIds, cost: effectivePrice }
      })

      syncUserOwnedSockets(decoded.uid, result.ownedCosmetics)
      pushToUserSockets(decoded.uid, {
        type: 'crystals_update',
        crystals: result.crystals,
        delta: -result.cost,
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, ...result }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('shop/buy', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '購買失敗，請稍後再試' }))
    }
    return
  }

  // Server-Authoritative Online Gacha Roll (atomic Online crystal deduction + crypto RNG + dup refund)
  if (url.pathname === '/api/shop/gacha' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`shop_gacha_ip:${clientIp}`, 25, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '抽獎過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '請先登入 Online 帳號' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
      return
    }
    if (!checkRateLimit(`shop_gacha_uid:${decoded.uid}`, 15, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '抽獎過於頻繁，請稍後再試' }))
      return
    }
    try {
      const body = await readJsonBody(req, 4096)
      const count = body.count === 10 ? 10 : body.count === 1 ? 1 : 0
      if (!count) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: '抽獎次數必須為 1 或 10' }))
        return
      }
      const pricing = await loadShopPricingFromFirestore()
      const cost = count === 10 ? pricing.economy.gachaTenCost : pricing.economy.gachaSingleCost
      if (typeof body.expectedCost === 'number' && Number.isFinite(body.expectedCost)) {
        if (Math.round(body.expectedCost) !== cost) {
          res.writeHead(409, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              ok: false,
              priceChanged: true,
              latestCost: cost,
              pricing,
              error: `扭蛋價錢剛已更新為 ${cost.toLocaleString()} 💎，請重新確認！`,
            }),
          )
          return
        }
      }
      const uRef = db.collection('users').doc(decoded.uid)
      const lbRef = db.collection('leaderboard').doc(decoded.uid)

      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() || {} : {}
        if (cur.banned) {
          throw new HttpError(403, '🚫 你的帳號已被封鎖')
        }
        const prevCrystals = typeof cur.crystals === 'number' ? cur.crystals : 5000
        if (prevCrystals < cost) {
          throw new HttpError(
            400,
            `Online 水晶不足！需要 ${cost.toLocaleString()} 💎（目前得 ${prevCrystals.toLocaleString()} 💎）`,
          )
        }
        const overrides = {
          itemPrices: pricing.itemPrices,
          gachaOnlyDupRefund: pricing.economy.gachaOnlyDupRefund,
          gachaSsrPityMax: pricing.economy.gachaSsrPityMax,
          pullUnitCost: cost / count,
        }
        const { nextOwned, outcomes, totalRefund, nextSsrPity } = rollServerGacha(
          cur.ownedCosmetics,
          count,
          typeof cur.gachaSsrPity === 'number' ? cur.gachaSsrPity : 0,
          overrides,
        )
        const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals - cost + totalRefund))
        tx.set(
          uRef,
          {
            crystals: nextCrystals,
            ownedCosmetics: nextOwned,
            gachaSsrPity: nextSsrPity,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          lbRef,
          {
            uid: decoded.uid,
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return {
          crystals: nextCrystals,
          ownedCosmetics: nextOwned,
          outcomes,
          totalRefund,
          gachaSsrPity: nextSsrPity,
          delta: totalRefund - cost,
        }
      })

      syncUserOwnedSockets(decoded.uid, result.ownedCosmetics)
      pushToUserSockets(decoded.uid, {
        type: 'crystals_update',
        crystals: result.crystals,
        delta: result.delta,
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, ...result }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('shop/gacha', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '抽獎失敗，請稍後再試' }))
    }
    return
  }

  // Public App Version Check (used by Android APK / Web to prompt gentle update banner)
  if (url.pathname === '/api/version' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`version:${clientIp}`, 60, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const fallback = {
      versionName: '4.18.1',
      versionCode: 94,
      releaseNotes: '安全性與經濟系統全面加固：修補商城定價管理員驗證漏洞、強化防掛機計時鎖定與扭蛋防套利機制、優化單機水晶任務防刷、iOS 記憶體特效快取上限與長連線穩定性升級',
      apkUrl: 'https://github.com/tlwong19-hub/wo-duk-zi-mahjong/releases/download/v4.18.1/NgoDukZiMahjong-Android-v4.18.1.apk',
      webUrl: 'https://ngodukzi-mj.cloud.run',
    }
    const now = Date.now()
    if (versionCache.data && now < versionCache.expiresAt) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(versionCache.data))
      return
    }
    try {
      const snap = await db.collection('config').doc('app_release').get()
      const data = snap.exists ? snap.data() || {} : {}
      const payload = {
        versionName: String(data.versionName || fallback.versionName),
        versionCode: safeNonNegInt(data.versionCode || fallback.versionCode, 999_999),
        releaseNotes: String(data.releaseNotes || fallback.releaseNotes).slice(0, 400),
        apkUrl: String(data.apkUrl || fallback.apkUrl).slice(0, 300),
        webUrl: String(data.webUrl || fallback.webUrl).slice(0, 300),
      }
      versionCache.data = payload
      versionCache.expiresAt = now + VERSION_CACHE_TTL_MS
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(fallback))
    }
    return
  }

  // Authenticated Cloud Save Sync (server-authoritative ownedCosmetics & crystals; ownership-verified equipped; sanitized stats)
  if (url.pathname === '/api/profile/sync' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`sync_ip:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '同步過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '未登入' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '登入驗證失敗，請重新登入' }))
      return
    }
    if (!checkRateLimit(`sync_uid:${decoded.uid}`, 20, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '同步過於頻繁，請稍後再試' }))
      return
    }
    try {
      const body = await readJsonBody(req, 16_384)
      const isPullMode = body.mode === 'pull'
      const uRef = db.collection('users').doc(decoded.uid)
      const merged = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() || {} : {}
        if (cur.banned) {
          throw new HttpError(403, '🚫 你的帳號已被封鎖')
        }
        // Server-authoritative: NEVER trust client-supplied ownedCosmetics!
        // Only cosmetics purchased via /api/shop/buy, /api/shop/gacha, or granted by server exist in cur.ownedCosmetics.
        const ownedCosmetics = normalizeOwnedCosmetics(cur.ownedCosmetics)
        const crystals = typeof cur.crystals === 'number' ? cur.crystals : 5000

        const localAch = sanitizeAchList(body.unlockedAchievements, 60)
        const cloudAch = sanitizeAchList(cur.unlockedAchievements, 60)
        const unlockedAchievements = Array.from(new Set([...cloudAch, ...localAch])).slice(0, 60)

        const ls = body.playerStats && typeof body.playerStats === 'object' && !Array.isArray(body.playerStats) ? body.playerStats : {}
        const cs = cur.playerStats && typeof cur.playerStats === 'object' && !Array.isArray(cur.playerStats) ? cur.playerStats : {}
        const oppMap = new Map()
        const rawOpps = [
          ...(Array.isArray(cs.recentOpponents) ? cs.recentOpponents : []),
          ...(Array.isArray(ls.recentOpponents) ? ls.recentOpponents : []),
        ]
        for (const o of rawOpps) {
          if (!o || typeof o.name !== 'string') continue
          const cleanName = o.name.replace(/[\r\n\t]/g, ' ').trim().slice(0, 32)
          if (!cleanName) continue
          const cleanUid = typeof o.uid === 'string' && o.uid.trim() ? o.uid.trim().slice(0, 64) : ''
          const k = cleanUid || cleanName
          const prev = oppMap.get(k)
          const tsRaw = Number(o.lastPlayedMs)
          const lastPlayedMs = Number.isFinite(tsRaw) && tsRaw > 0 ? Math.min(Date.now() + 86_400_000, Math.floor(tsRaw)) : Date.now()
          if (!prev || lastPlayedMs > Number(prev.lastPlayedMs || 0)) {
            const entry = {
              name: cleanName,
              title: typeof o.title === 'string' ? o.title.slice(0, 20) : '',
              variant: typeof o.variant === 'string' ? o.variant.slice(0, 20) : 'hk',
              lastPlayedMs,
            }
            if (cleanUid) entry.uid = cleanUid
            oppMap.set(k, entry)
          }
        }

        const serverHands = safeNonNegInt(cur.handsPlayed, 1_000_000)
        const serverWins = safeNonNegInt(cur.wins, 1_000_000)
        const totalHands = Math.max(safeNonNegInt(cs.totalHands, 1_000_000), safeNonNegInt(ls.totalHands, 1_000_000), serverHands)
        const wins = Math.min(totalHands, Math.max(safeNonNegInt(cs.wins, 1_000_000), safeNonNegInt(ls.wins, 1_000_000), serverWins))
        const selfDraws = Math.min(wins, Math.max(safeNonNegInt(cs.selfDraws, 1_000_000), safeNonNegInt(ls.selfDraws, 1_000_000)))
        const dealIns = Math.min(totalHands, Math.max(safeNonNegInt(cs.dealIns, 1_000_000), safeNonNegInt(ls.dealIns, 1_000_000)))
        const highestFaan = Math.max(safeNonNegInt(cs.highestFaan, 99), safeNonNegInt(ls.highestFaan, 99))
        const csLastHandMs = safeNonNegInt(cs.lastHandAtMs, Date.now() + 86_400_000)
        const lsLastHandMs = safeNonNegInt(ls.lastHandAtMs, Date.now() + 86_400_000)
        const lastHandAtMs = Math.max(csLastHandMs, lsLastHandMs)
        const winStreak =
          lsLastHandMs > csLastHandMs
            ? safeNonNegInt(ls.winStreak, 999)
            : csLastHandMs > lsLastHandMs
              ? safeNonNegInt(cs.winStreak, 999)
              : Math.max(safeNonNegInt(cs.winStreak, 999), safeNonNegInt(ls.winStreak, 999))
        const bestWinStreak = Math.max(safeNonNegInt(cs.bestWinStreak, 999), safeNonNegInt(ls.bestWinStreak, 999), winStreak)
        const onlineHands = Math.max(serverHands, safeNonNegInt(cs.onlineHands, 1_000_000))
        const onlineWins = Math.min(onlineHands, Math.max(serverWins, safeNonNegInt(cs.onlineWins, 1_000_000)))

        const playerStats = {
          totalHands,
          wins,
          selfDraws,
          dealIns,
          highestFaan,
          winStreak,
          bestWinStreak,
          lastHandAtMs,
          onlineHands,
          onlineWins,
          recentOpponents: Array.from(oppMap.values())
            .sort((a, b) => b.lastPlayedMs - a.lastPlayedMs)
            .slice(0, 12),
        }

        // Validate equipped strictly against server-authoritative ownedCosmetics
        const equipped =
          !isPullMode && body.equipped && typeof body.equipped === 'object' && !Array.isArray(body.equipped)
            ? sanitizeOwnedEquipped(body.equipped, cur.equipped, ownedCosmetics)
            : sanitizeOwnedEquipped(cur.equipped, null, ownedCosmetics)

        tx.set(
          uRef,
          {
            ownedCosmetics,
            unlockedAchievements,
            playerStats,
            equipped,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        const lastCheckinMs = typeof cur.lastCheckinMs === 'number' ? cur.lastCheckinMs : 0
        const displayName = typeof cur.displayName === 'string' ? cur.displayName.trim() : ''
        const title = typeof cur.title === 'string' ? cur.title : ''
        const gachaSsrPity = typeof cur.gachaSsrPity === 'number' ? cur.gachaSsrPity : 0
        return { crystals, lastCheckinMs, displayName, title, gachaSsrPity, ownedCosmetics, unlockedAchievements, playerStats, equipped }
      })

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, ...merged }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: e.message }))
        return
      }
      console.error('Profile sync error:', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: '雲端同步失敗，請稍後再試' }))
    }
    return
  }

  // Lightweight anonymous app-open & unique device counter (Web + Android APK + iOS)
  if (url.pathname === '/api/telemetry/visit' && req.method === 'POST') {
    if (blockedIps.has(clientIp) || !checkRateLimit(`telemetry:${clientIp}`, 5, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false }))
      return
    }
    try {
      const body = await readJsonBody(req, 4096)
      const rawId = String(body.clientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      if (rawId.length < 8) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false }))
        return
      }
      const clientId = rawId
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

  // Buy or extend 30-day VIP membership (1,000 Online crystals -> VIP purple badge + private room kick privilege)
  if (url.pathname === '/api/vip/buy' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`vip:${clientIp}`, 10, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請先登入帳號' }))
      return
    }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      const uRef = db.collection('users').doc(decoded.uid)
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        const cur = snap.exists ? snap.data() : null
        if (cur?.banned) {
          return { ok: false, status: 403, error: '🚫 你的帳號已被封鎖' }
        }
        const prevCrystals = typeof cur?.crystals === 'number' ? cur.crystals : 5000
        if (prevCrystals < VIP_COST) {
          return {
            ok: false,
            status: 400,
            error: `Online 水晶不足！購買 VIP 需要 ${VIP_COST.toLocaleString()} 💎（目前得 ${prevCrystals.toLocaleString()} 💎）`,
            crystals: prevCrystals,
          }
        }
        const now = Date.now()
        const baseMs = Math.max(now, Number(cur?.vipUntilMs || 0))
        const nextVipUntilMs = baseMs + VIP_DURATION_MS
        const nextCrystals = prevCrystals - VIP_COST
        const existingTitle = String(cur?.title || '')
        const nextTitle = existingTitle && existingTitle !== 'vip' ? existingTitle : 'vip'

        tx.set(
          uRef,
          {
            crystals: nextCrystals,
            vipUntilMs: nextVipUntilMs,
            title: nextTitle,
            lastIp: clientIp,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        tx.set(
          db.collection('leaderboard').doc(decoded.uid),
          {
            uid: decoded.uid,
            crystals: nextCrystals,
            title: nextTitle,
            vipUntilMs: nextVipUntilMs,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        return {
          ok: true,
          status: 200,
          crystals: nextCrystals,
          vipUntilMs: nextVipUntilMs,
          title: nextTitle,
          cost: VIP_COST,
        }
      })

      if (!outcome.ok) {
        res.writeHead(outcome.status || 400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(outcome))
        return
      }
      pushToUserSockets(decoded.uid, {
        type: 'profile_update',
        crystals: outcome.crystals,
        vipUntilMs: outcome.vipUntilMs,
        title: outcome.title,
        isVip: true,
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(outcome))
    } catch (e) {
      console.error('VIP buy error:', e)
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '登入驗證失敗，請重新登入' }))
    }
    return
  }

  // Superadmin-only Usage, Visitor Analytics & User Management API
  if (url.pathname === '/api/admin/stats' && req.method === 'GET') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }

      const [summarySnap, usersSnap, dailySnap, blockedIpSnap] = await Promise.all([
        db.collection('admin_stats').doc('summary').get(),
        db.collection('users').limit(500).get(),
        db.collection('admin_daily').orderBy('date', 'desc').limit(7).get(),
        db.collection('admin_blocked_ips').limit(500).get(),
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
          title: effectiveTitle(u),
          vipUntilMs: Number(u.vipUntilMs || 0),
          banned: Boolean(u.banned),
          banReason: String(u.banReason || ''),
          lastIp: String(u.lastIp || ''),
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

      const blockedIpList = blockedIpSnap.docs.map((d) => {
        const x = d.data() || {}
        return {
          ip: String(x.ip || d.id),
          reason: String(x.reason || ''),
          blockedAtMs: x.blockedAt?.toMillis ? x.blockedAt.toMillis() : 0,
        }
      })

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
          recentUsers: allUsers.slice(0, 50),
          blockedIps: blockedIpList,
          activeRooms: Array.from(rooms.values()).map((r) => ({
            code: r.code,
            isPrivate: Boolean(r.isPrivate),
            variant: r.variant,
            stakeLabel: r.stakeLabel || defaultStakeLabel(r.variant),
            started: Boolean(r.started),
            handNumber: Number(r.handNumber || 0),
            handFinished: Boolean(r.handFinished),
            maxPlayers: r.maxPlayers,
            humanCount: r.seats.filter((s) => s && !s.isBot && !s.leftMidGame).length,
            spectatorCount: r.spectators ? r.spectators.size : 0,
            seats: r.seats.map((s, idx) => ({
              seat: idx,
              name: s ? s.name : '空位 / AI',
              isBot: !s || Boolean(s.isBot),
              afk: Boolean(s?.afk),
              title: s?.title || '',
            })),
          })),
          serverTime: new Date().toISOString(),
        }),
      )
    } catch (e) {
      if (adminMod) adminMod.recordServerError('admin/stats', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin: Ban / Unban account
  if (url.pathname === '/api/admin/ban' && req.method === 'POST') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }
      const body = await readJsonBody(req)
      const targetUid = String(body.uid || '').trim()
      const banned = Boolean(body.banned)
      const reason = String(body.reason || '').trim().slice(0, 120)
      if (!DOC_ID_RE.test(targetUid)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '無效目標用戶 UID' }))
        return
      }
      if (targetUid === check.uid) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '不能封鎖自己（Superadmin）帳號' }))
        return
      }
      const targetRef = db.collection('users').doc(targetUid)
      const targetSnap = await targetRef.get()
      if (!targetSnap.exists) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '搵唔到該用戶' }))
        return
      }
      if (targetSnap.data()?.role === 'superadmin') {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '不能封鎖 Superadmin 帳號' }))
        return
      }
      await targetRef.set(
        { banned, banReason: banned ? reason : '', updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      )
      if (banned) {
        leaveRoom(targetUid, false)
        removeFromQueues(targetUid)
        kickUserSockets(targetUid, `🚫 你的帳號已被管理員封鎖${reason ? `（原因：${reason}）` : ''}`)
      }
      if (adminMod) {
        await adminMod.writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: banned ? 'user_ban' : 'user_unban',
          target: targetUid,
          details: { banned, reason },
        })
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, uid: targetUid, banned }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('admin/ban', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin: Block / Unblock IP
  if (url.pathname === '/api/admin/block-ip' && req.method === 'POST') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }
      const body = await readJsonBody(req)
      const ip = String(body.ip || '').trim().slice(0, 64)
      const blocked = Boolean(body.blocked)
      const reason = String(body.reason || '').trim().slice(0, 120)
      const docId = ipDocId(ip)
      if (!ip || !docId || ip === 'unknown') {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '請輸入有效 IP 地址' }))
        return
      }
      const ref = db.collection('admin_blocked_ips').doc(docId)
      if (blocked) {
        await ref.set({ ip, reason, blockedBy: check.uid, blockedAt: FieldValue.serverTimestamp() })
        blockedIps.add(ip)
        // Disconnect any currently connected sockets from that IP
        for (const client of wss.clients) {
          if (client._clientIp === ip && client._role !== 'superadmin') {
            sendJson(client, { type: 'error', message: '🚫 你的 IP 已被管理員封鎖' })
            try {
              client.close(4003, 'ip_blocked')
            } catch {
              // ignore
            }
          }
        }
      } else {
        await ref.delete()
        blockedIps.delete(ip)
      }
      if (adminMod) {
        await adminMod.writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: blocked ? 'ip_block' : 'ip_unblock',
          target: ip,
          details: { blocked, reason },
        })
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, ip, blocked }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('admin/block-ip', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin: Grant (or deduct) Online crystals
  if (url.pathname === '/api/admin/grant-crystals' && req.method === 'POST') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }
      const body = await readJsonBody(req)
      const targetUid = String(body.uid || '').trim()
      const amount = Math.round(Number(body.amount || 0))
      if (!DOC_ID_RE.test(targetUid) || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100_000_000) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '請輸入有效目標用戶及水晶數量（非 0）' }))
        return
      }
      const uRef = db.collection('users').doc(targetUid)
      const nextCrystals = await db.runTransaction(async (tx) => {
        const snap = await tx.get(uRef)
        if (!snap.exists) throw new HttpError(404, '搵唔到該用戶')
        const prev = Number(snap.data()?.crystals || 0)
        const next = Math.max(0, Math.min(100_000_000, prev + amount))
        tx.set(uRef, { crystals: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        tx.set(
          db.collection('leaderboard').doc(targetUid),
          { uid: targetUid, crystals: next, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        )
        return next
      })
      pushToUserSockets(targetUid, { type: 'crystals_update', crystals: nextCrystals, delta: amount })
      if (adminMod) {
        await adminMod.writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'grant_crystals',
          target: targetUid,
          details: { amount, nextCrystals },
        })
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, uid: targetUid, crystals: nextCrystals, delta: amount }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('admin/grant-crystals', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin: Grant highlighted title (gm, vip, veteran, champion, patron, or '' to clear)
  if (url.pathname === '/api/admin/grant-title' && req.method === 'POST') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }
      const body = await readJsonBody(req)
      const targetUid = String(body.uid || '').trim()
      const title = String(body.title || '').trim()
      if (!DOC_ID_RE.test(targetUid) || !VALID_TITLES.has(title)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '無效稱號選項' }))
        return
      }
      const uRef = db.collection('users').doc(targetUid)
      const snap = await uRef.get()
      if (!snap.exists) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '搵唔到該用戶' }))
        return
      }
      const updatePayload = { title, updatedAt: FieldValue.serverTimestamp() }
      // If granting VIP title via admin and user has no active vipUntilMs, also grant 30 days VIP privilege!
      let vipUntilMs = Number(snap.data()?.vipUntilMs || 0)
      if (title === 'vip' && vipUntilMs < Date.now()) {
        vipUntilMs = Date.now() + VIP_DURATION_MS
        updatePayload.vipUntilMs = vipUntilMs
      }
      await uRef.set(updatePayload, { merge: true })
      await db
        .collection('leaderboard')
        .doc(targetUid)
        .set({ uid: targetUid, title, vipUntilMs, updatedAt: FieldValue.serverTimestamp() }, { merge: true })

      const isVipNow = isUserVip({ ...snap.data(), title, vipUntilMs })
      pushToUserSockets(targetUid, { type: 'profile_update', title, vipUntilMs, isVip: isVipNow })
      if (adminMod) {
        await adminMod.writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'grant_title',
          target: targetUid,
          details: { title, vipUntilMs },
        })
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, uid: targetUid, title, vipUntilMs }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('admin/grant-title', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // ===== Contact Author / Feedback System (authenticated Online users only + GM Inbox) =====
  const VALID_FEEDBACK_CATS = new Set(['bug', 'suggestion', 'crystal', 'other'])
  const VALID_FEEDBACK_STATUS = new Set(['unread', 'in_progress', 'resolved'])
  const FEEDBACK_COOLDOWN_MS = 60_000
  const FEEDBACK_DAILY_LIMIT = 5

  // Player: Submit feedback
  if (url.pathname === '/api/feedback' && req.method === 'POST') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`feedback_ip:${clientIp}`, 10, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請先登入 Online 帳號先可以發送意見' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '登入驗證失敗，請重新登入' }))
      return
    }
    if (!checkRateLimit(`feedback_uid:${decoded.uid}`, 5, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '提交過快，請稍後再試' }))
      return
    }
    try {
      const uid = decoded.uid
      const body = await readJsonBody(req)
      const category = String(body.category || 'other').trim()
      const rawMessage = String(body.message || '').trim()
      if (!VALID_FEEDBACK_CATS.has(category)) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '無效意見類型' }))
        return
      }
      if (!rawMessage || rawMessage.length > 500) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '內文須為 1 至 500 字' }))
        return
      }
      const message = adminMod ? adminMod.filterSensitiveText(rawMessage) : rawMessage

      const uSnap = await db.collection('users').doc(uid).get()
      const uData = uSnap.exists ? uSnap.data() || {} : {}
      if (uData.banned) {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '🚫 你的帳號已被封鎖' }))
        return
      }

      const now = Date.now()
      const todayKey = new Date(now).toISOString().slice(0, 10)
      // Enforce cooldown & daily cap inside a Firestore transaction using user metadata to prevent parallel bypass
      const latestMs = Number(uData.lastFeedbackMs || 0)
      const todayCount = uData.feedbackDay === todayKey ? Number(uData.feedbackTodayCount || 0) : 0
      if (latestMs > 0 && now - latestMs < FEEDBACK_COOLDOWN_MS) {
        const waitSec = Math.ceil((FEEDBACK_COOLDOWN_MS - (now - latestMs)) / 1000)
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: `提交過快，請等 ${waitSec} 秒後再試` }))
        return
      }
      if (todayCount >= FEEDBACK_DAILY_LIMIT) {
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '今日已達上限（每日最多 5 則），聽日再聯絡啦！' }))
        return
      }

      const nickname = String(uData.displayName || decoded.name || '玩家').slice(0, 30)
      const rawDev = body.deviceInfo && typeof body.deviceInfo === 'object' ? body.deviceInfo : {}
      const deviceInfo = {
        versionName: String(rawDev.versionName || '').slice(0, 20),
        platform: String(rawDev.platform || '').slice(0, 24),
        screen: String(rawDev.screen || '').slice(0, 24),
      }
      const uRef = db.collection('users').doc(uid)
      const docRef = db.collection('feedback').doc()
      const record = {
        id: docRef.id,
        uid,
        nickname,
        category,
        message,
        status: 'unread',
        reply: '',
        repliedAtMs: 0,
        deviceInfo,
        createdAtMs: now,
        createdDate: todayKey,
      }
      await db.runTransaction(async (tx) => {
        const freshSnap = await tx.get(uRef)
        const fd = freshSnap.exists ? freshSnap.data() || {} : {}
        if (fd.banned) throw new HttpError(403, '🚫 你的帳號已被封鎖')
        const prevMs = Number(fd.lastFeedbackMs || 0)
        const prevCount = fd.feedbackDay === todayKey ? Number(fd.feedbackTodayCount || 0) : 0
        if (prevMs > 0 && now - prevMs < FEEDBACK_COOLDOWN_MS) {
          throw new HttpError(429, '提交過快，請稍後再試')
        }
        if (prevCount >= FEEDBACK_DAILY_LIMIT) {
          throw new HttpError(429, '今日已達上限（每日最多 5 則），聽日再聯絡啦！')
        }
        tx.set(docRef, record)
        tx.set(
          uRef,
          { lastFeedbackMs: now, feedbackDay: todayKey, feedbackTodayCount: prevCount + 1 },
          { merge: true },
        )
      })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, item: record }))
    } catch (e) {
      if (e instanceof HttpError) {
        res.writeHead(e.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: e.message }))
        return
      }
      if (adminMod) adminMod.recordServerError('feedback:post', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '提交意見失敗，請稍後再試' }))
    }
    return
  }

  // Player: Get own feedback history + GM replies
  if (url.pathname === '/api/feedback/mine' && req.method === 'GET') {
    if (blockedIps.has(clientIp)) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '🚫 你的 IP 已被封鎖' }))
      return
    }
    if (!checkRateLimit(`feedback_mine:${clientIp}`, 30, 60_000)) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '請求過於頻繁，請稍後再試' }))
      return
    }
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Unauthorized' }))
      return
    }
    let decoded
    try {
      decoded = await admin.auth().verifyIdToken(token)
    } catch {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '登入驗證失敗，請重新登入' }))
      return
    }
    try {
      const uSnap = await db.collection('users').doc(decoded.uid).get()
      if (uSnap.exists && uSnap.data()?.banned) {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: '🚫 你的帳號已被封鎖' }))
        return
      }
      const snap = await db.collection('feedback').where('uid', '==', decoded.uid).get()
      const items = []
      snap.forEach((doc) => {
        const d = doc.data() || {}
        items.push({
          id: doc.id,
          category: String(d.category || 'other'),
          message: String(d.message || ''),
          status: String(d.status || 'unread'),
          reply: String(d.reply || ''),
          repliedAtMs: Number(d.repliedAtMs || 0),
          deviceInfo: d.deviceInfo || {},
          createdAtMs: Number(d.createdAtMs || 0),
        })
      })
      items.sort((a, b) => b.createdAtMs - a.createdAtMs)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, items: items.slice(0, 30) }))
    } catch (e) {
      if (adminMod) adminMod.recordServerError('feedback/mine', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '讀取意見紀錄失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin: List all feedback + unreadCount
  if (url.pathname === '/api/admin/feedback' && req.method === 'GET') {
    try {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        res.writeHead(check.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: check.error }))
        return
      }
      const snap = await db.collection('feedback').orderBy('createdAtMs', 'desc').limit(500).get()
      const items = []
      let unreadCount = 0
      snap.forEach((doc) => {
        const d = doc.data() || {}
        const status = VALID_FEEDBACK_STATUS.has(d.status) ? d.status : 'unread'
        if (status === 'unread') unreadCount += 1
        items.push({
          id: doc.id,
          uid: String(d.uid || ''),
          nickname: String(d.nickname || '玩家'),
          category: String(d.category || 'other'),
          message: String(d.message || ''),
          status,
          reply: String(d.reply || ''),
          repliedAtMs: Number(d.repliedAtMs || 0),
          deviceInfo: d.deviceInfo || {},
          createdAtMs: Number(d.createdAtMs || 0),
        })
      })
      items.sort((a, b) => b.createdAtMs - a.createdAtMs)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, unreadCount, items: items.slice(0, 100) }))
    } catch (e) {
      if (adminMod) adminMod.recordServerError('admin/feedback', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器處理失敗，請稍後再試' }))
    }
    return
  }

  // Superadmin & System Operations Suite (announcements, promo codes, bulk grant, config, room control, users, analytics, season settle, security, health, extended feedback update)
  if (adminMod && (await adminMod.handleAdminAndSystemHttp(req, res, url))) {
    return
  }

  // Static frontend files
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ error: 'Not Found' }))
    return
  }
  const reqPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')
  let filePath = path.resolve(PUBLIC_DIR, reqPath)
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  const hasFileExt = path.extname(reqPath) !== ''
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Never return index.html for missing JS/CSS/WASM/image assets (prevents MIME-type white screen & SW cache poisoning)
    if (hasFileExt || reqPath.startsWith('assets/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('Not Found')
      return
    }
    filePath = path.join(PUBLIC_DIR, 'index.html')
  }
  if (fs.existsSync(filePath)) {
    const ext = path.extname(filePath).toLowerCase()
    const baseName = path.basename(filePath)
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' }
    if (ext === '.html' || baseName === 'sw.js') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    } else if (reqPath.startsWith('assets/')) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    }
    if (ext === '.html') {
      headers['Content-Security-Policy'] =
        "default-src 'self'; " +
        "script-src 'self' 'wasm-unsafe-eval' https://apis.google.com https://www.gstatic.com; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob: https://*.googleusercontent.com; " +
        "connect-src 'self' wss://ngodukzi-mj.cloud.run wss://*.cloud.run wss://*.run.app https://*.cloud.run https://*.run.app https://*.googleapis.com https://*.firebaseapp.com; " +
        "frame-src https://*.firebaseapp.com https://accounts.google.com; " +
        "worker-src 'self' blob:; " +
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    }
    res.writeHead(200, headers)
    fs.createReadStream(filePath).pipe(res)
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('我毒至打牌 Online WebSocket Server Running')
  }
  } catch (err) {
    console.error('Unhandled HTTP error:', err)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: '伺服器內部錯誤' }))
    }
  }
})

// ===== WebSocket Server (/ws) =====
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: WS_MAX_PAYLOAD_BYTES,
  verifyClient: ({ origin, req }) => isTrustedOrigin(origin, req?.headers?.host),
})

function getLobbyStatsPayload() {
  const queues = { hk: 0, paomazai: 0, two_player: 0, taiwan: 0 }
  for (const [v, q] of matchQueues.entries()) {
    if (v in queues) queues[v] = q.length
  }
  return {
    type: 'lobby_stats',
    onlineCount: wss.clients.size,
    activeRooms: rooms.size,
    queues,
  }
}

function broadcastLobbyStats() {
  const payload = getLobbyStatsPayload()
  for (const client of wss.clients) {
    sendJson(client, payload)
  }
}

adminMod = createAdminModule({
  admin,
  db,
  FieldValue,
  verifySuperadmin,
  readJsonBody,
  checkRateLimit,
  safeNonNegInt,
  MAX_CRYSTALS,
  VALID_TITLES,
  blockedIps,
  clearTimers,
  rooms,
  userToRoom,
  matchQueues,
  wss,
  uidToSockets,
  sendJson,
  pushToUserSockets,
  broadcastLobbyStats,
  broadcastRoomState: (room) => broadcastRoom(room),
  broadcastSpectateUpdate: (room) => pushSpectateUpdate(room, null, null, null),
  endSpectateForRoom: (code, reason) => {
    const rm = rooms.get(code)
    if (rm && rm.spectators) {
      for (const sws of rm.spectators) {
        sendJson(sws, { type: 'spectate_ended', code, reason })
      }
      rm.spectators.clear()
    }
  },
  leaveRoom,
  getClientIp,
})
void adminMod.loadSystemConfig()
void adminMod.loadSensitiveWords()

wss.on('connection', (ws, req) => {
  const clientIp = getClientIp(req)
  if (blockedIps.has(clientIp)) {
    sendJson(ws, { type: 'error', message: '🚫 你的 IP 已被管理員封鎖，無法連線。' })
    try {
      ws.close(4003, 'ip_blocked')
    } catch {
      // ignore
    }
    return
  }
  const curIpConns = ipWsCount.get(clientIp) || 0
  if (curIpConns >= MAX_WS_PER_IP) {
    sendJson(ws, { type: 'error', message: '同一 IP 連線數過多，請關閉多餘分頁再試' })
    try {
      ws.close(4008, 'too_many_connections')
    } catch {
      // ignore
    }
    return
  }
  ipWsCount.set(clientIp, curIpConns + 1)
  ws._clientIp = clientIp
  ws._role = 'player'
  ws._ownedSet = new Set(normalizeOwnedCosmetics([]))

  let authedUid = null
  let authedName = '雀神玩家'
  let authedTitle = ''
  let authedIsVip = false
  let authedRole = 'player'
  let authedEquipped = { winFx: 'default', slamFx: 'default', squeezeFx: 'default', tileSkin: 'default', tableTheme: 'void' }

  // Close idle unauthenticated sockets after 20s to prevent connection-slot exhaustion
  let authTimeout = setTimeout(() => {
    authTimeout = null
    if (!authedUid && ws.readyState === 1) {
      try {
        ws.close(4001, 'auth_timeout')
      } catch {
        // ignore
      }
    }
  }, WS_AUTH_TIMEOUT_MS)

  const wsMsgWindow = { count: 0, resetAt: Date.now() + 10_000 }
  ws.on('message', async (raw) => {
    const now = Date.now()
    if (now >= wsMsgWindow.resetAt) {
      wsMsgWindow.count = 0
      wsMsgWindow.resetAt = now + 10_000
    }
    wsMsgWindow.count += 1
    if (wsMsgWindow.count > 60) {
      sendJson(ws, { type: 'error', message: '操作過於頻繁，請稍候再試' })
      return
    }
    let msg
    try {
      msg = JSON.parse(String(raw))
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'ping') {
      sendJson(ws, { type: 'pong', ts: Date.now() })
      return
    }

    if (msg.type === 'auth') {
      if (!checkRateLimit(`ws_auth:${clientIp}`, 15, 60_000)) {
        sendJson(ws, { type: 'error', message: '登入嘗試過於頻繁，請稍候再試' })
        return
      }
      try {
        const decoded = await admin.auth().verifyIdToken(String(msg.idToken || ''))
        const uid = decoded.uid
        const rawDesired = String(msg.displayName || decoded.name || decoded.email?.split('@')[0] || '雀神玩家')
          .replace(/[\r\n\t]/g, ' ')
          .trim()
          .slice(0, 40)
        const desiredName = (adminMod ? adminMod.filterSensitiveText(rawDesired) : rawDesired) || '雀神玩家'
        const profile = await ensureUserProfile(uid, desiredName)
        const role = String(profile.role || 'player')

        if (role !== 'superadmin' && blockedIps.has(clientIp)) {
          sendJson(ws, { type: 'error', message: '🚫 你的 IP 已被管理員封鎖，無法連線。' })
          try {
            ws.close(4003, 'ip_blocked')
          } catch {
            // ignore
          }
          return
        }
        if (profile.banned) {
          const reason = profile.banReason ? `（原因：${profile.banReason}）` : ''
          sendJson(ws, { type: 'error', message: `🚫 你的帳號已被管理員封鎖${reason}` })
          try {
            ws.close(4003, 'banned')
          } catch {
            // ignore
          }
          return
        }

        if (authTimeout) {
          clearTimeout(authTimeout)
          authTimeout = null
        }

        // Clean up previous uidToSockets entry if this socket re-authenticates as a different uid
        if (authedUid && authedUid !== uid) {
          const prevSet = uidToSockets.get(authedUid)
          if (prevSet) {
            prevSet.delete(ws)
            if (prevSet.size === 0) uidToSockets.delete(authedUid)
          }
        }

        authedUid = uid
        authedRole = role
        ws._role = role
        authedName = profile.displayName || desiredName
        authedTitle = effectiveTitle(profile)
        authedIsVip = isUserVip(profile)

        if (!uidToSockets.has(authedUid)) uidToSockets.set(authedUid, new Set())
        uidToSockets.get(authedUid).add(ws)

        // Server-authoritative: NEVER trust client-supplied ownedCosmetics on WS auth!
        const owned = normalizeOwnedCosmetics(profile.ownedCosmetics)
        ws._ownedSet = new Set(owned)
        const cloudEq = profile.equipped && typeof profile.equipped === 'object' ? profile.equipped : {}
        authedEquipped = sanitizeOwnedEquipped(
          msg.equipped && typeof msg.equipped === 'object' ? msg.equipped : cloudEq,
          cloudEq,
          owned,
        )
        await db.collection('users').doc(authedUid).set(
          {
            ownedCosmetics: owned,
            equipped: authedEquipped,
            lastIp: clientIp,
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
            role: authedRole,
            title: authedTitle,
            vipUntilMs: Number(profile.vipUntilMs || 0),
            isVip: authedIsVip,
            ownedCosmetics: owned,
          },
        })
        broadcastLobbyStats()
        if (adminMod) {
          sendJson(ws, { type: 'system_config', config: adminMod.getPublicSystemConfig() })
          adminMod
            .getActiveAnnouncements()
            .then((items) => sendJson(ws, { type: 'announcements_sync', items }))
            .catch(() => {})
        }

        // Auto-reconnect if player had an active match within 3-minute grace window!
        const existingCode = userToRoom.get(authedUid)
        if (existingCode && rooms.has(existingCode)) {
          const room = rooms.get(existingCode)
          const slot = room.seats.find((s) => s && s.uid === authedUid)
          if (slot) {
            if (slot.reconnectTimer) {
              clearTimeout(slot.reconnectTimer)
              slot.reconnectTimer = null
            }
            slot.ws = ws
            slot.afk = false
            slot.equipped = authedEquipped
            slot.rawName = authedName
            slot.title = authedTitle
            slot.name = formatSeatName(authedName, authedTitle)
            if (room.started && room.gameId) {
              broadcastViewsAndSchedule(room)
            } else {
              broadcastRoom(room)
            }
          }
        }
      } catch (e) {
        console.error('WS auth error:', e)
        sendJson(ws, { type: 'error', message: '登入驗證失敗，請重新登入' })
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
          authedTitle = effectiveTitle(p)
          authedIsVip = isUserVip(p)
          const owned = normalizeOwnedCosmetics(p.ownedCosmetics)
          ws._ownedSet = new Set(owned)
          sendJson(ws, {
            type: 'profile_update',
            displayName: authedName,
            crystals: Number(p.crystals ?? 5000),
            title: authedTitle,
            vipUntilMs: Number(p.vipUntilMs || 0),
            isVip: authedIsVip,
            ownedCosmetics: owned,
          })
        }
      } catch {
        // ignore
      }
      return
    }

    if (msg.type === 'quick_match') {
      const variant = ['hk', 'paomazai', 'two_player', 'taiwan'].includes(msg.variant) ? msg.variant : 'hk'
      if (adminMod && !adminMod.checkCanStartOrJoin(ws, authedRole, variant)) return
      leaveRoom(authedUid, false)
      removeFromQueues(authedUid)
      const needed = variant === 'two_player' ? 2 : 4
      const q = matchQueues.get(variant) || []
      q.push({
        uid: authedUid,
        ws,
        rawName: authedName,
        name: formatSeatName(authedName, authedTitle),
        title: authedTitle,
        equipped: authedEquipped,
        joinedAt: Date.now(),
      })
      matchQueues.set(variant, q)

      if (q.length >= needed) {
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'error', message: '伺服器房間已滿，請稍後再試' })
          return
        }
        const matched = q.splice(0, needed)
        matchQueues.set(variant, q)
        const code = genRoomCode()
        const room = {
          code,
          isPrivate: false,
          hostUid: matched[0].uid,
          variant,
          stakeLabel: defaultStakeLabel(variant),
          turnTimeoutSec: 15,
          maxPlayers: needed,
          started: false,
          handNumber: 0,
          gameId: null,
          lastSettledGameId: null,
          seats: matched.map((m) => ({
            uid: m.uid,
            ws: m.ws,
            rawName: m.rawName || stripAfkSuffix(m.name),
            name: m.name,
            title: m.title || '',
            isBot: false,
            afk: false,
            equipped: m.equipped,
          })),
          botTimer: null,
          turnTimer: null,
        }
        rooms.set(code, room)
        matched.forEach((m) => userToRoom.set(m.uid, code))
        try {
          startHandInRoom(room)
        } catch (e) {
          console.error('quick_match start error:', e)
          sendJson(ws, { type: 'error', message: '開枱失敗，請重試' })
        }
      } else {
        q.forEach((e) => sendJson(e.ws, { type: 'queue_status', variant, waiting: q.length, needed }))
      }
      broadcastLobbyStats()
      return
    }

    if (msg.type === 'cancel_match') {
      removeFromQueues(authedUid)
      sendJson(ws, { type: 'queue_cancelled' })
      broadcastLobbyStats()
      return
    }

    if (msg.type === 'fill_bots') {
      if (!checkRateLimit(`fill_bots:${authedUid}`, 6, 60_000)) {
        sendJson(ws, { type: 'error', message: '操作過於頻繁，請稍候再試' })
        return
      }
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, { type: 'error', message: '伺服器房間已滿，請稍後再試' })
        return
      }
      let foundVariant = null
      let myEntry = null
      for (const [v, q] of matchQueues.entries()) {
        const entry = q.find((e) => e.uid === authedUid)
        if (entry) {
          foundVariant = v
          myEntry = entry
          break
        }
      }
      const targetVariant =
        foundVariant || (['hk', 'paomazai', 'two_player', 'taiwan'].includes(msg.variant) ? msg.variant : 'hk')
      // Enforce Maintenance Mode & Feature Flags on fill_bots too!
      if (adminMod && !adminMod.checkCanStartOrJoin(ws, authedRole, targetVariant)) return

      // Require players to wait at least 10 seconds in quick-match queue before filling with AI bots
      if (authedRole !== 'superadmin') {
        if (!foundVariant || !myEntry) {
          sendJson(ws, { type: 'error', message: '請先進入快速配對排隊滿 10 秒先可以補 AI 開枱！' })
          return
        }
        const waitedMs = Date.now() - Number(myEntry.joinedAt || 0)
        if (waitedMs < FILL_BOTS_MIN_WAIT_MS) {
          const remainSec = Math.ceil((FILL_BOTS_MIN_WAIT_MS - waitedMs) / 1000)
          sendJson(ws, { type: 'error', message: `正在尋找真人玩家，請再等 ${remainSec} 秒先可以補 AI 開枱！` })
          return
        }
      }

      let matched = []
      if (foundVariant) {
        const q = matchQueues.get(foundVariant) || []
        const needed = foundVariant === 'two_player' ? 2 : 4
        matched = q.splice(0, needed)
        matchQueues.set(foundVariant, q)
      } else {
        leaveRoom(authedUid, false)
        matched = [
          {
            uid: authedUid,
            ws,
            rawName: authedName,
            name: formatSeatName(authedName, authedTitle),
            title: authedTitle,
            equipped: authedEquipped,
          },
        ]
      }
      const needed = targetVariant === 'two_player' ? 2 : 4
      const code = genRoomCode()
      const seats = Array.from({ length: needed }, (_, i) =>
        matched[i]
          ? {
              uid: matched[i].uid,
              ws: matched[i].ws,
              rawName: matched[i].rawName || stripAfkSuffix(matched[i].name),
              name: matched[i].name,
              title: matched[i].title || '',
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
        variant: targetVariant,
        stakeLabel: defaultStakeLabel(targetVariant),
        turnTimeoutSec: 15,
        maxPlayers: needed,
        started: false,
        handNumber: 0,
        gameId: null,
        lastSettledGameId: null,
        seats,
        botTimer: null,
        turnTimer: null,
      }
      rooms.set(code, room)
      matched.forEach((m) => userToRoom.set(m.uid, code))
      try {
        startHandInRoom(room)
      } catch (e) {
        console.error('fill_bots start error:', e)
        sendJson(ws, { type: 'error', message: '補 AI 開枱失敗，請重試' })
      }
      broadcastLobbyStats()
      return
    }

    if (msg.type === 'create_private') {
      if (!checkRateLimit(`create_room:${authedUid}`, 6, 60_000)) {
        sendJson(ws, { type: 'error', message: '開房過於頻繁，請稍候再試' })
        return
      }
      const variant = ['hk', 'paomazai', 'two_player', 'taiwan', 'riichi'].includes(msg.variant) ? msg.variant : 'hk'
      if (adminMod && !adminMod.checkCanStartOrJoin(ws, authedRole, variant)) return
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, { type: 'error', message: '伺服器房間已滿，請稍後再試' })
        return
      }
      leaveRoom(authedUid, false)
      removeFromQueues(authedUid)
      const maxPlayers = variant === 'two_player' ? 2 : 4
      const code = genRoomCode()
      const seats = Array.from({ length: maxPlayers }, () => null)
      seats[0] = {
        uid: authedUid,
        ws,
        rawName: authedName,
        name: formatSeatName(authedName, authedTitle),
        title: authedTitle,
        isBot: false,
        afk: false,
        equipped: authedEquipped,
      }
      const rawMult = Number(msg.stakeMultiplier ?? 1)
      const stakeMultiplier = Number.isFinite(rawMult) ? Math.max(0.1, Math.min(MAX_PRIVATE_STAKE_MULT, rawMult)) : 1
      const customRules =
        msg.customRules && typeof msg.customRules === 'object'
          ? {
              minFaan: msg.customRules.minFaan,
              faanCap: msg.customRules.faanCap,
            }
          : null
      const rawStakeLabel = String(msg.stakeLabel || defaultStakeLabel(variant))
        .replace(/[\r\n\t]/g, ' ')
        .trim()
        .slice(0, 48)
      const rawTimeoutSec = Number(msg.turnTimeoutSec)
      const turnTimeoutSec = ALLOWED_PRIVATE_TIMEOUT_SECS.has(rawTimeoutSec) ? rawTimeoutSec : 15
      const room = {
        code,
        isPrivate: true,
        hostUid: authedUid,
        variant,
        stakeLabel: adminMod ? adminMod.filterSensitiveText(rawStakeLabel) : rawStakeLabel,
        stakeMultiplier,
        turnTimeoutSec,
        customRules,
        maxPlayers,
        started: false,
        handNumber: 0,
        gameId: null,
        lastSettledGameId: null,
        seats,
        botTimer: null,
        turnTimer: null,
      }
      rooms.set(code, room)
      userToRoom.set(authedUid, code)
      broadcastRoom(room)
      return
    }

    if (msg.type === 'invite_player') {
      if (!checkRateLimit(`invite:${authedUid}`, 8, 60_000)) {
        sendJson(ws, { type: 'error', message: '邀請過於頻繁，請稍候再試' })
        return
      }
      const targetUid = String(msg.targetUid || '').trim().slice(0, 64)
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!targetUid || targetUid === authedUid || !room || !room.isPrivate || room.started) {
        sendJson(ws, { type: 'invite_result', delivered: false, targetUid })
        return
      }
      const targets = uidToSockets.get(targetUid)
      let delivered = false
      if (targets && targets.size > 0) {
        const invitePayload = {
          type: 'room_invite',
          code: room.code,
          fromUid: authedUid,
          fromName: formatSeatName(authedName, authedTitle),
          variant: room.variant,
          stakeLabel: room.stakeLabel,
          ts: Date.now(),
        }
        for (const tws of targets) {
          if (tws.readyState === 1) {
            sendJson(tws, invitePayload)
            delivered = true
          }
        }
      }
      sendJson(ws, { type: 'invite_result', delivered, targetUid, code: room.code })
      return
    }

    if (msg.type === 'join_private') {
      if (!checkRateLimit(`join_room:${authedUid}`, 10, 60_000)) {
        sendJson(ws, { type: 'error', message: '輸入房號次數過多，請稍候再試' })
        return
      }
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
      if (adminMod && !adminMod.checkCanStartOrJoin(ws, authedRole, room.variant)) return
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
        rawName: authedName,
        name: formatSeatName(authedName, authedTitle),
        title: authedTitle,
        isBot: false,
        afk: false,
        equipped: authedEquipped,
      }
      userToRoom.set(authedUid, code)
      broadcastRoom(room)
      return
    }

    if (msg.type === 'kick_player') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.isPrivate || room.hostUid !== authedUid || room.started) return
      // Re-verify VIP status server-side
      let canKick = authedRole === 'superadmin' || authedIsVip
      try {
        const snap = await db.collection('users').doc(authedUid).get()
        if (snap.exists) {
          canKick = isUserVip(snap.data())
          authedIsVip = canKick
        }
      } catch {
        // fallback to cached authedIsVip
      }
      if (!canKick) {
        sendJson(ws, { type: 'error', message: '👑 踢人功能只限 VIP 房主使用（可用 1,000 💎 購買 30 日 VIP）！' })
        return
      }
      const targetUid = String(msg.targetUid || '').trim()
      if (!targetUid || targetUid === authedUid) return
      const idx = room.seats.findIndex((s) => s && s.uid === targetUid)
      if (idx === -1) return
      const kickedSlot = room.seats[idx]
      room.seats[idx] = null
      userToRoom.delete(targetUid)
      if (kickedSlot?.ws) {
        sendJson(kickedSlot.ws, { type: 'left_room' })
        sendJson(kickedSlot.ws, { type: 'error', message: '🥾 你已被 VIP 房主請離私人房間。' })
      }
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
      if (!room || !room.started || !room.handFinished) return
      if (room.postHandPrompt === 'host_decide' && room.hostUid !== authedUid) return
      const callerSeat = room.seats.find((s) => s && s.uid === authedUid)
      if (callerSeat) {
        callerSeat.afk = false
        callerSeat.name = stripAfkSuffix(callerSeat.name)
      }
      startHandInRoom(room)
      return
    }

    if (msg.type === 'ready_next') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.handFinished || room.postHandPrompt !== 'quick_ready') return
      const callerSeat = room.seats.find((s) => s && s.uid === authedUid)
      if (callerSeat) {
        callerSeat.afk = false
        callerSeat.name = stripAfkSuffix(callerSeat.name)
      }
      if (!room.readyUids) room.readyUids = new Set()
      room.readyUids.add(authedUid)
      const humans = room.seats.filter((s) => s && !s.isBot && !s.leftMidGame && s.uid)
      if (humans.length > 0 && humans.every((s) => room.readyUids.has(s.uid))) {
        clearTimers(room)
        startHandInRoom(room)
      } else {
        broadcastRoom(room)
      }
      return
    }

    if (msg.type === 'host_next_decision') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.handFinished || room.hostUid !== authedUid) return
      const callerSeat = room.seats.find((s) => s && s.uid === authedUid)
      if (callerSeat) {
        callerSeat.afk = false
        callerSeat.name = stripAfkSuffix(callerSeat.name)
      }
      const mode = msg.mode === 'wait_players' ? 'wait_players' : 'fill_ai'
      if (mode === 'fill_ai') {
        startHandInRoom(room)
      } else {
        clearTimers(room)
        room.started = false
        room.handFinished = false
        room.postHandPrompt = null
        room.readyDeadlineMs = null
        room.readyUids = new Set()
        // Replace AI bots or leavers with open seats and clear AFK for returning humans
        for (let i = 0; i < room.maxPlayers; i++) {
          if (room.seats[i] && (room.seats[i].isBot || room.seats[i].leftMidGame)) {
            room.seats[i] = null
          } else if (room.seats[i] && room.seats[i].ws && room.seats[i].ws.readyState === 1) {
            room.seats[i].afk = false
            room.seats[i].name = stripAfkSuffix(room.seats[i].name)
          }
        }
        broadcastRoom(room)
      }
      return
    }

    if (msg.type === 'superadmin_auto_step') {
      if (authedRole !== 'superadmin') return
      // Re-verify fresh superadmin status in Firestore to prevent stale privilege after demotion/ban
      try {
        const uSnap = await db.collection('users').doc(authedUid).get()
        const ud = uSnap.exists ? uSnap.data() || {} : {}
        if (ud.role !== 'superadmin' || ud.banned) {
          authedRole = String(ud.role || 'player')
          ws._role = authedRole
          return
        }
      } catch {
        return
      }
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.started || room.handFinished || !room.gameId) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      try {
        const raw = JSON.parse(engine.view_for_seat(room.gameId, seatIdx))
        if (raw.result || !Array.isArray(raw.legal) || raw.legal.length === 0) return
        const winAct = raw.legal.find((l) => l.action === 34 || l.action === 104)
        let chosen = winAct ? winAct.action : null
        if (chosen === null && typeof engine.hints === 'function') {
          try {
            const h = JSON.parse(engine.hints(room.gameId, 250))
            const best = h?.solver?.moves?.[0]?.action
            if (best !== undefined && raw.legal.some((l) => l.action === best)) {
              chosen = best
            }
          } catch {
            // fallback below
          }
        }
        if (chosen === null) chosen = pickAfkAction(raw)
        if (chosen !== null) {
          console.log(`[AUDIT] superadmin_auto_step uid=${authedUid} room=${code} seat=${seatIdx} action=${chosen}`)
          room.seats[seatIdx].afk = false
          engine.act_as_seat(room.gameId, seatIdx, Number(chosen))
          broadcastViewsAndSchedule(room)
        }
      } catch (e) {
        console.error('superadmin_auto_step error:', e)
        sendJson(ws, { type: 'error', message: '操作失敗' })
      }
      return
    }

    if (msg.type === 'cancel_afk') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      const slot = room.seats[seatIdx]
      if (!slot.afk) return
      if (!checkRateLimit(`cancel_afk:${authedUid}`, 3, 30_000)) return
      slot.afk = false
      slot.name = stripAfkSuffix(slot.name)
      let isMyTurn = false
      if (room.started && !room.handFinished && room.gameId) {
        try {
          const curView = JSON.parse(engine.view_for_seat(room.gameId, seatIdx))
          isMyTurn = Boolean(!curView.result && !curView.bot_to_act && Array.isArray(curView.legal) && curView.legal.length > 0)
        } catch {
          isMyTurn = false
        }
      }
      if (isMyTurn) {
        broadcastViewsAndSchedule(room)
      } else {
        broadcastRoom(room)
      }
      return
    }

    if (msg.type === 'action') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.started || !room.gameId) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      room.seats[seatIdx].afk = false
      room.seats[seatIdx].name = stripAfkSuffix(room.seats[seatIdx].name)
      try {
        engine.act_as_seat(room.gameId, seatIdx, Number(msg.action))
        broadcastViewsAndSchedule(room)
      } catch (e) {
        console.error('action error:', e)
        sendJson(ws, { type: 'error', message: '無效操作' })
      }
      return
    }

    if (msg.type === 'chat' || msg.type === 'slam') {
      if (!checkRateLimit(`chat:${authedUid}`, 8, 10_000)) return
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      const rawChat = String(msg.text || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 120)
      const filteredChat = adminMod ? adminMod.filterSensitiveText(rawChat) : rawChat
      const reqSlam = typeof msg.slamFx === 'string' ? msg.slamFx.trim() : ''
      const ownedSet = ws._ownedSet || new Set(normalizeOwnedCosmetics([]))
      const verifiedSlamFx = isOwnedValue('slam_fx', reqSlam, ownedSet)
        ? reqSlam
        : isOwnedValue('slam_fx', room.seats[seatIdx].equipped?.slamFx, ownedSet)
          ? room.seats[seatIdx].equipped.slamFx
          : 'default'
      const ev =
        msg.type === 'chat'
          ? {
              type: 'table_event',
              event: {
                kind: 'chat',
                seat: seatIdx,
                senderName: room.seats[seatIdx].name,
                text: filteredChat,
                id: evSeq++,
              },
            }
          : {
              type: 'table_event',
              event: {
                kind: 'slam',
                seat: seatIdx,
                senderName: room.seats[seatIdx].name,
                slamFx: verifiedSlamFx,
                id: evSeq++,
              },
            }
      for (const s of room.seats) {
        if (s && !s.isBot && s.ws) sendJson(s.ws, ev)
      }
      return
    }

    if (msg.type === 'throw_prop') {
      const code = userToRoom.get(authedUid)
      const room = code ? rooms.get(code) : null
      if (!room || !room.started) return
      const seatIdx = room.seats.findIndex((s) => s && s.uid === authedUid)
      if (seatIdx === -1) return
      const prop = String(msg.prop || '')
      if (!['tomato', 'rose', 'cash', 'lemon_tea'].includes(prop)) return
      const targetSeat = Number(msg.targetSeat)
      if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat >= room.maxPlayers || targetSeat === seatIdx) {
        return
      }
      const nowMs = Date.now()
      const lastMs = Number(room.seats[seatIdx].lastPropMs || 0)
      if (nowMs - lastMs < 5000) {
        sendJson(ws, { type: 'error', message: `掟道具冷卻中，請等 ${Math.ceil((5000 - (nowMs - lastMs)) / 1000)} 秒！` })
        return
      }
      const PROP_COST = 50
      try {
        const nextCrystals = await db.runTransaction(async (tx) => {
          const ref = db.collection('users').doc(authedUid)
          const snap = await tx.get(ref)
          const cur = Number((snap.data() || {}).crystals ?? 5000)
          if (cur < PROP_COST) {
            throw new HttpError(400, `Online 水晶不足（需要 ${PROP_COST} 💎，現有 ${cur} 💎）`)
          }
          const updated = cur - PROP_COST
          tx.set(ref, { crystals: updated, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
          return updated
        })
        room.seats[seatIdx].lastPropMs = nowMs
        sendJson(ws, { type: 'crystals_update', crystals: nextCrystals, delta: -PROP_COST })
        const targetSlot = room.seats[targetSeat]
        const ev = {
          type: 'table_event',
          event: {
            kind: 'prop',
            prop,
            fromSeat: seatIdx,
            toSeat: targetSeat,
            senderName: room.seats[seatIdx].name,
            targetName: targetSlot?.name || `座位 ${targetSeat + 1}`,
            id: evSeq++,
          },
        }
        for (const s of room.seats) {
          if (s && !s.isBot && s.ws) sendJson(s.ws, ev)
        }
      } catch (e) {
        sendJson(ws, { type: 'error', message: e instanceof HttpError ? e.message : '道具發送失敗，請稍後再試' })
      }
      return
    }

    if (msg.type === 'admin_spectate') {
      if (authedRole !== 'superadmin') {
        sendJson(ws, { type: 'error', message: '只有 Superadmin (GM) 可以進入即時觀戰' })
        return
      }
      // Re-verify fresh superadmin status in Firestore
      try {
        const uSnap = await db.collection('users').doc(authedUid).get()
        const ud = uSnap.exists ? uSnap.data() || {} : {}
        if (ud.role !== 'superadmin' || ud.banned) {
          authedRole = String(ud.role || 'player')
          ws._role = authedRole
          sendJson(ws, { type: 'error', message: '只有 Superadmin (GM) 可以進入即時觀戰' })
          return
        }
      } catch {
        sendJson(ws, { type: 'error', message: '權限驗證失敗，請稍後再試' })
        return
      }
      const targetCode = String(msg.code || '').trim().toUpperCase()
      // Detach from any previous spectated room
      for (const r of rooms.values()) {
        if (r.spectators) r.spectators.delete(ws)
      }
      const room = rooms.get(targetCode)
      if (!room) {
        sendJson(ws, { type: 'spectate_ended', code: targetCode, reason: '找不到該房間，可能已經結束' })
        return
      }
      if (!room.spectators) room.spectators = new Set()
      room.spectators.add(ws)
      sendJson(ws, { type: 'spectate_view', snapshot: buildSpectateSnapshot(room, null, null, null) })
      return
    }

    if (msg.type === 'admin_stop_spectate') {
      for (const r of rooms.values()) {
        if (r.spectators) r.spectators.delete(ws)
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
    if (authTimeout) {
      clearTimeout(authTimeout)
      authTimeout = null
    }
    for (const r of rooms.values()) {
      if (r.spectators) r.spectators.delete(ws)
    }
    const prev = ipWsCount.get(clientIp) || 0
    if (prev <= 1) ipWsCount.delete(clientIp)
    else ipWsCount.set(clientIp, prev - 1)
    if (authedUid) {
      const set = uidToSockets.get(authedUid)
      if (set) {
        set.delete(ws)
        if (set.size === 0) uidToSockets.delete(authedUid)
      }
      removeFromQueues(authedUid)
      leaveRoom(authedUid, true, ws)
    }
    broadcastLobbyStats()
  })
})

server.listen(PORT, () => {
  console.log(`我毒至打牌 Online Server listening on port ${PORT} (project=${PROJECT_ID}, db=${FIRESTORE_DB_ID})`)
})
