'use strict'

const crypto = require('crypto')

/**
 * Modular Superadmin & Operations Suite for `wo-duk-zi-mahjong` Cloud Run Server.
 * Persists all operational, economy, security, and audit data in Firestore (`wo-duk-zi-db`).
 */
function createAdminModule(deps) {
  const {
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
    broadcastRoomState,
    broadcastSpectateUpdate,
    endSpectateForRoom,
    leaveRoom,
    getClientIp,
  } = deps

  const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/
  function isValidDocId(id) {
    return typeof id === 'string' && DOC_ID_RE.test(id)
  }

  const DEFAULT_SYSTEM_CONFIG = {
    maintenanceMode: false,
    maintenanceMessage: '系統維護中，暫時無法開新局或配對（現有對局可繼續打完）。',
    featureFlags: {
      hk: true,
      paomazai: true,
      two_player: true,
      taiwan: true,
      riichi: true,
      promo_event: true,
    },
    updatedAtMs: 0,
    updatedBy: '',
  }

  let systemConfig = {
    ...DEFAULT_SYSTEM_CONFIG,
    featureFlags: { ...DEFAULT_SYSTEM_CONFIG.featureFlags },
  }

  // Short TTL in-memory cache for active announcements (prevents unauthenticated Firestore scan DoS)
  const ANNOUNCEMENTS_CACHE_TTL_MS = 30_000
  let announcementsCache = { items: null, expiresAt: 0 }
  function invalidateAnnouncementsCache() {
    announcementsCache = { items: null, expiresAt: 0 }
  }

  // Cached sensitive words list loaded from Firestore config/sensitive_words
  let sensitiveWordsCache = []
  async function loadSensitiveWords() {
    try {
      const snap = await db.collection('config').doc('sensitive_words').get()
      const raw = snap.exists && Array.isArray(snap.data()?.words) ? snap.data().words : []
      sensitiveWordsCache = raw
        .map((w) => String(w || '').trim())
        .filter((w) => w.length > 0 && w.length <= 40)
        .slice(0, 500)
    } catch (e) {
      recordServerError('loadSensitiveWords', e)
    }
    return sensitiveWordsCache
  }

  function containsSensitiveWord(text) {
    if (!text || sensitiveWordsCache.length === 0) return false
    const lower = String(text).toLowerCase()
    for (const w of sensitiveWordsCache) {
      if (w && lower.includes(w.toLowerCase())) return true
    }
    return false
  }

  function filterSensitiveText(text) {
    let out = String(text || '')
    if (!out || sensitiveWordsCache.length === 0) return out
    for (const w of sensitiveWordsCache) {
      if (!w) continue
      const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      out = out.replace(new RegExp(escaped, 'gi'), '*'.repeat(Math.min(w.length, 6)))
    }
    return out
  }

  // In-memory error ring buffer (max 100) + Firestore persistence
  const errorLogRing = []
  const MAX_ERROR_RING = 100

  function recordServerError(context, err) {
    const entry = {
      id: `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      context: String(context || 'server').slice(0, 80),
      message: String(err?.message || err || 'Unknown error').slice(0, 500),
      stack: err?.stack ? String(err.stack).slice(0, 1200) : '',
      createdAtMs: Date.now(),
    }
    errorLogRing.unshift(entry)
    if (errorLogRing.length > MAX_ERROR_RING) errorLogRing.pop()
    db.collection('admin_error_logs')
      .doc(entry.id)
      .set(entry)
      .catch(() => {})
  }

  async function writeAuditLog({ actorUid, actorName, action, target = '', details = {} }) {
    try {
      const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
      await db.collection('admin_audit_logs').doc(id).set({
        id,
        actorUid: String(actorUid || ''),
        actorName: String(actorName || 'GM').slice(0, 48),
        action: String(action || '').slice(0, 64),
        target: String(target || '').slice(0, 120),
        details: details && typeof details === 'object' ? details : {},
        createdAtMs: Date.now(),
      })
    } catch (e) {
      console.error('writeAuditLog failed:', e)
    }
  }

  function broadcastAllSockets(payload) {
    if (!wss || !wss.clients) return
    for (const client of wss.clients) {
      if (client && client.readyState === 1) {
        sendJson(client, payload)
      }
    }
  }

  async function loadSystemConfig() {
    try {
      const snap = await db.collection('config').doc('system_flags').get()
      if (snap.exists) {
        const d = snap.data() || {}
        systemConfig = {
          maintenanceMode: Boolean(d.maintenanceMode),
          maintenanceMessage: String(d.maintenanceMessage || DEFAULT_SYSTEM_CONFIG.maintenanceMessage).slice(0, 200),
          featureFlags: {
            ...DEFAULT_SYSTEM_CONFIG.featureFlags,
            ...(d.featureFlags && typeof d.featureFlags === 'object' ? d.featureFlags : {}),
          },
          updatedAtMs: Number(d.updatedAtMs || 0),
          updatedBy: String(d.updatedBy || ''),
        }
      }
    } catch (e) {
      recordServerError('loadSystemConfig', e)
    }
    return systemConfig
  }

  function getSystemConfig() {
    return systemConfig
  }

  function getPublicSystemConfig() {
    return {
      maintenanceMode: systemConfig.maintenanceMode,
      maintenanceMessage: systemConfig.maintenanceMessage,
      featureFlags: { ...systemConfig.featureFlags },
      updatedAtMs: systemConfig.updatedAtMs,
    }
  }

  /**
   * Server-side enforcement for Maintenance Mode & Feature Flags.
   * Superadmin bypasses both so GM can test freely.
   */
  function checkCanStartOrJoin(ws, role, variant) {
    if (role === 'superadmin') return true
    if (systemConfig.maintenanceMode) {
      sendJson(ws, {
        type: 'error',
        message: systemConfig.maintenanceMessage || DEFAULT_SYSTEM_CONFIG.maintenanceMessage,
      })
      return false
    }
    if (variant && systemConfig.featureFlags && systemConfig.featureFlags[variant] === false) {
      sendJson(ws, {
        type: 'error',
        message: `「${variant}」模式目前暫時關閉維護中，請先遊玩其他模式。`,
      })
      return false
    }
    return true
  }

  async function getActiveAnnouncements() {
    const now = Date.now()
    if (announcementsCache.items && now < announcementsCache.expiresAt) {
      return announcementsCache.items.filter((it) => !(it.expiresAtMs > 0 && it.expiresAtMs <= now))
    }
    try {
      const snap = await db.collection('announcements').get()
      const items = []
      snap.forEach((doc) => {
        const d = doc.data() || {}
        if (d.active === false) return
        const exp = Number(d.expiresAtMs || 0)
        if (exp > 0 && exp <= now) return
        items.push({
          id: doc.id,
          text: String(d.text || ''),
          type: d.type === 'toast' ? 'toast' : 'banner',
          pinned: Boolean(d.pinned),
          active: true,
          expiresAtMs: exp,
          createdAtMs: Number(d.createdAtMs || 0),
        })
      })
      items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs)
      const top = items.slice(0, 12)
      announcementsCache = { items: top, expiresAt: now + ANNOUNCEMENTS_CACHE_TTL_MS }
      return top
    } catch (e) {
      recordServerError('getActiveAnnouncements', e)
      return []
    }
  }

  /** Record 24h match pairs (for win-trading anti-cheat) & daily variant/hand counters. */
  async function recordMatchPairsAndDaily(room, winnerSeats) {
    const now = Date.now()
    const dayKey = new Date(now).toISOString().slice(0, 10)
    const variantKey = `variant_${String(room.variant || 'hk').replace(/[^a-z0-9_]/gi, '')}`
    try {
      await db.collection('admin_daily').doc(dayKey).set(
        {
          handsPlayed: FieldValue.increment(1),
          [variantKey]: FieldValue.increment(1),
          updatedAtMs: now,
        },
        { merge: true },
      )
    } catch {
      // non-fatal
    }

    const humans = []
    for (let s = 0; s < room.maxPlayers; s++) {
      const slot = room.seats[s]
      if (slot && !slot.isBot && slot.uid) {
        humans.push({ seat: s, uid: slot.uid, name: slot.name || '玩家', won: winnerSeats.has(s) })
      }
    }
    if (humans.length < 2) return

    const DAY_MS = 24 * 60 * 60 * 1000
    for (let i = 0; i < humans.length; i++) {
      for (let j = i + 1; j < humans.length; j++) {
        const [a, b] = humans[i].uid < humans[j].uid ? [humans[i], humans[j]] : [humans[j], humans[i]]
        const pairId = `${a.uid}__${b.uid}`
        const ref = db.collection('match_pairs').doc(pairId)
        try {
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref)
            const cur = snap.exists ? snap.data() || {} : {}
            const expired = !cur.windowStartMs || now - Number(cur.windowStartMs) > DAY_MS
            const hands24h = (expired ? 0 : Number(cur.hands24h || 0)) + 1
            const winsA = (expired ? 0 : Number(cur.winsA || 0)) + (a.won ? 1 : 0)
            const winsB = (expired ? 0 : Number(cur.winsB || 0)) + (b.won ? 1 : 0)
            tx.set(
              ref,
              {
                uidA: a.uid,
                uidB: b.uid,
                nameA: a.name,
                nameB: b.name,
                hands24h,
                winsA,
                winsB,
                windowStartMs: expired ? now : Number(cur.windowStartMs),
                lastMatchMs: now,
              },
              { merge: true },
            )
          })
        } catch {
          // non-fatal
        }
      }
    }
  }

  /** Helper: verify any authenticated Firebase user (for player-facing promo redeem). */
  async function verifyAuthenticatedUser(req) {
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!token) return { ok: false, status: 401, error: '請先登入 Online 帳號' }
    try {
      const decoded = await admin.auth().verifyIdToken(token)
      return { ok: true, uid: decoded.uid }
    } catch {
      return { ok: false, status: 401, error: '登入憑證無效或已過期' }
    }
  }

  function sendJsonHttp(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }

  function filterUsersForBulk(docs, filterType, titleFilter) {
    const now = Date.now()
    const D7 = 7 * 24 * 60 * 60 * 1000
    const D30 = 30 * 24 * 60 * 60 * 1000
    return docs.filter((d) => {
      if (d.banned) return false
      if (filterType === 'active_7d') {
        return d.updatedAtMs > 0 && now - d.updatedAtMs <= D7
      }
      if (filterType === 'active_30d') {
        return d.updatedAtMs > 0 && now - d.updatedAtMs <= D30
      }
      if (filterType === 'vip') {
        return d.vipUntilMs > now
      }
      if (filterType === 'title') {
        return Boolean(titleFilter) && d.title === titleFilter
      }
      return true // 'all'
    })
  }

  /**
   * Handle all newly added public & superadmin HTTP endpoints.
   * Returns `true` if handled, `false` to fall through.
   */
  async function handleAdminAndSystemHttp(req, res, url) {
    const p = url.pathname
    const clientIp = getClientIp(req)

    // ===== Public / Player-Facing Endpoints =====
    if (p === '/api/system/config' && req.method === 'GET') {
      if (blockedIps && blockedIps.has(clientIp)) {
        sendJsonHttp(res, 403, { error: '🚫 你的 IP 已被封鎖' })
        return true
      }
      if (!checkRateLimit(`sys_cfg:${clientIp}`, 60, 60_000)) {
        sendJsonHttp(res, 429, { error: '請求過於頻繁，請稍後再試' })
        return true
      }
      sendJsonHttp(res, 200, { ok: true, config: getPublicSystemConfig() })
      return true
    }

    if (p === '/api/announcements/active' && req.method === 'GET') {
      if (blockedIps && blockedIps.has(clientIp)) {
        sendJsonHttp(res, 403, { error: '🚫 你的 IP 已被封鎖' })
        return true
      }
      if (!checkRateLimit(`ann_active:${clientIp}`, 60, 60_000)) {
        sendJsonHttp(res, 429, { error: '請求過於頻繁，請稍後再試' })
        return true
      }
      const items = await getActiveAnnouncements()
      sendJsonHttp(res, 200, { ok: true, items })
      return true
    }

    if (p === '/api/promo-codes/redeem' && req.method === 'POST') {
      try {
        if (blockedIps && blockedIps.has(clientIp)) {
          sendJsonHttp(res, 403, { error: '🚫 你的 IP 已被封鎖' })
          return true
        }
        if (!checkRateLimit(`promo_redeem_ip:${clientIp}`, 15, 60_000)) {
          sendJsonHttp(res, 429, { error: '兌換次數過於頻繁，請稍後再試' })
          return true
        }
        if (systemConfig.featureFlags && systemConfig.featureFlags.promo_event === false) {
          sendJsonHttp(res, 403, { error: '兌換碼活動目前暫時關閉，請稍後再試' })
          return true
        }
        const authCheck = await verifyAuthenticatedUser(req)
        if (!authCheck.ok) {
          sendJsonHttp(res, authCheck.status, { error: authCheck.error })
          return true
        }
        const uid = authCheck.uid
        if (!checkRateLimit(`promo_redeem_uid:${uid}`, 10, 60_000)) {
          sendJsonHttp(res, 429, { error: '兌換次數過於頻繁，請稍後再試' })
          return true
        }
        const body = await readJsonBody(req)
        const rawCode = String(body.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
        if (!rawCode || rawCode.length < 3 || rawCode.length > 32) {
          sendJsonHttp(res, 400, { error: '請輸入有效兌換碼（3–32 位英數字）' })
          return true
        }

        const codeRef = db.collection('promo_codes').doc(rawCode)
        const redeemRef = codeRef.collection('redemptions').doc(uid)
        const userRef = db.collection('users').doc(uid)
        const lbRef = db.collection('leaderboard').doc(uid)

        const result = await db.runTransaction(async (tx) => {
          const [codeSnap, redeemSnap, userSnap] = await Promise.all([
            tx.get(codeRef),
            tx.get(redeemRef),
            tx.get(userRef),
          ])
          const cur = userSnap.exists ? userSnap.data() || {} : {}
          if (cur.banned) {
            const err = new Error('🚫 你的帳號已被封鎖')
            err.httpStatus = 403
            throw err
          }
          if (!codeSnap.exists) {
            const err = new Error('無效兌換碼，請檢查有冇打錯字')
            err.httpStatus = 400
            throw err
          }
          const cd = codeSnap.data() || {}
          if (cd.active === false) {
            const err = new Error('此兌換碼已停用')
            err.httpStatus = 400
            throw err
          }
          const now = Date.now()
          if (cd.expiresAtMs && Number(cd.expiresAtMs) > 0 && Number(cd.expiresAtMs) <= now) {
            const err = new Error('此兌換碼已過期')
            err.httpStatus = 400
            throw err
          }
          const maxUses = Number(cd.maxUses || 0)
          const usedCount = Number(cd.usedCount || 0)
          if (maxUses > 0 && usedCount >= maxUses) {
            const err = new Error('此兌換碼已被領取完畢')
            err.httpStatus = 400
            throw err
          }
          if (redeemSnap.exists) {
            const err = new Error('你已經領取過此兌換碼')
            err.httpStatus = 400
            throw err
          }

          const grantCrystals = safeNonNegInt(cd.crystals || 0, MAX_CRYSTALS)
          const vipDays = safeNonNegInt(cd.vipDays || 0, 3650)
          const grantTitle =
            typeof cd.title === 'string' && VALID_TITLES.has(cd.title) && cd.title !== 'gm' ? cd.title : ''

          const prevCrystals = typeof cur.crystals === 'number' ? cur.crystals : 5000
          const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, prevCrystals + grantCrystals))
          const prevVip = Number(cur.vipUntilMs || 0)
          const nextVipUntilMs =
            vipDays > 0 ? Math.max(now, prevVip) + vipDays * 24 * 60 * 60 * 1000 : prevVip

          const userPatch = {
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          }
          const lbPatch = {
            uid,
            displayName: String(cur.displayName || '玩家'),
            crystals: nextCrystals,
            updatedAt: FieldValue.serverTimestamp(),
          }
          if (vipDays > 0) {
            userPatch.vipUntilMs = nextVipUntilMs
            lbPatch.vipUntilMs = nextVipUntilMs
          }
          if (grantTitle) {
            userPatch.title = grantTitle
            lbPatch.title = grantTitle
          }

          tx.set(userRef, userPatch, { merge: true })
          tx.set(lbRef, lbPatch, { merge: true })
          tx.set(codeRef, { usedCount: usedCount + 1, updatedAtMs: now }, { merge: true })
          tx.set(redeemRef, { uid, redeemedAtMs: now, crystals: grantCrystals, vipDays, title: grantTitle })

          return { nextCrystals, grantCrystals, vipDays, grantTitle, nextVipUntilMs }
        })

        if (result.grantCrystals > 0) {
          pushToUserSockets(uid, {
            type: 'crystals_update',
            crystals: result.nextCrystals,
            delta: result.grantCrystals,
          })
        }
        sendJsonHttp(res, 200, { ok: true, code: rawCode, ...result })
      } catch (e) {
        if (e?.httpStatus === 400 || e?.httpStatus === 403 || e?.status === 400 || e?.status === 413) {
          sendJsonHttp(res, e.httpStatus || e.status, { error: String(e.message || '請求無效') })
        } else {
          recordServerError('promo-codes/redeem', e)
          sendJsonHttp(res, 500, { error: '兌換失敗，請稍後再試' })
        }
      }
      return true
    }

    // ===== Superadmin: Extended Feedback Update (with optional grantCrystals + Audit Log) =====
    if (p === '/api/admin/feedback/update' && req.method === 'POST') {
      try {
        const check = await verifySuperadmin(req)
        if (!check.ok) {
          sendJsonHttp(res, check.status, { error: check.error })
          return true
        }
        const body = await readJsonBody(req)
        const id = String(body.id || '').trim()
        const status = String(body.status || '').trim()
        let reply = String(body.reply ?? '').trim().slice(0, 500)
        const grantCrystals = safeNonNegInt(body.grantCrystals || 0, 1_000_000)
        if (!isValidDocId(id) || !['unread', 'in_progress', 'resolved'].includes(status)) {
          sendJsonHttp(res, 400, { error: '無效參數' })
          return true
        }
        const ref = db.collection('feedback').doc(id)
        const snap = await ref.get()
        if (!snap.exists) {
          sendJsonHttp(res, 404, { error: '搵唔到該則意見' })
          return true
        }
        const fbData = snap.data() || {}
        const targetUid = String(fbData.uid || '').trim()

        let nextCrystals = null
        if (grantCrystals > 0 && targetUid) {
          const rewardNote = `（已為你發放 ${grantCrystals.toLocaleString()} 💎 補償水晶）`
          if (!reply.includes('補償水晶')) {
            reply = `${reply}${reply ? '\n' : ''}${rewardNote}`.slice(0, 500)
          }
          const uRef = db.collection('users').doc(targetUid)
          const lbRef = db.collection('leaderboard').doc(targetUid)
          nextCrystals = await db.runTransaction(async (tx) => {
            const uSnap = await tx.get(uRef)
            if (!uSnap.exists) return null
            const cur = uSnap.data() || {}
            const updated = Math.max(0, Math.min(MAX_CRYSTALS, Number(cur.crystals || 0) + grantCrystals))
            tx.set(uRef, { crystals: updated, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
            tx.set(lbRef, { crystals: updated, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
            return updated
          })
          if (nextCrystals !== null) {
            pushToUserSockets(targetUid, { type: 'crystals_update', crystals: nextCrystals, delta: grantCrystals })
          }
        }

        const patch = {
          status,
          reply,
          updatedAtMs: Date.now(),
        }
        if (reply) patch.repliedAtMs = Date.now()
        if (grantCrystals > 0) patch.grantedCrystals = FieldValue.increment(grantCrystals)
        await ref.set(patch, { merge: true })

        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'feedback_update',
          target: targetUid || id,
          details: { feedbackId: id, status, grantCrystals },
        })
        sendJsonHttp(res, 200, { ok: true, id, status, reply, grantCrystals, nextCrystals })
      } catch (e) {
        recordServerError('admin/feedback/update', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Announcements =====
    if (p === '/api/admin/announcements' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const snap = await db.collection('announcements').get()
        const items = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          items.push({
            id: doc.id,
            text: String(d.text || ''),
            type: d.type === 'toast' ? 'toast' : 'banner',
            pinned: Boolean(d.pinned),
            active: d.active !== false,
            expiresAtMs: Number(d.expiresAtMs || 0),
            createdAtMs: Number(d.createdAtMs || 0),
            createdBy: String(d.createdBy || ''),
          })
        })
        items.sort((a, b) => b.createdAtMs - a.createdAtMs)
        sendJsonHttp(res, 200, { ok: true, items: items.slice(0, 50) })
      } catch (e) {
        recordServerError('admin/announcements:get', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/announcements' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const text = String(body.text || '').trim().slice(0, 240)
        if (!text) {
          sendJsonHttp(res, 400, { error: '公告內容不能為空' })
          return true
        }
        const type = body.type === 'toast' ? 'toast' : 'banner'
        const pinned = Boolean(body.pinned)
        const durationMin = Math.max(0, Math.min(43200, Number(body.durationMinutes || 0)))
        const now = Date.now()
        const expiresAtMs = durationMin > 0 ? now + durationMin * 60_000 : 0
        const id = `ann_${now}_${crypto.randomBytes(3).toString('hex')}`
        const item = {
          id,
          text,
          type,
          pinned,
          active: true,
          expiresAtMs,
          createdAtMs: now,
          createdBy: check.displayName || check.uid,
        }
        await db.collection('announcements').doc(id).set(item)
        invalidateAnnouncementsCache()
        const publicItem = { id, text, type, pinned, active: true, expiresAtMs, createdAtMs: now }
        broadcastAllSockets({ type: 'announcement', item: publicItem })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'announcement_create',
          target: id,
          details: { type, pinned, durationMin, text: text.slice(0, 80) },
        })
        sendJsonHttp(res, 200, { ok: true, item })
      } catch (e) {
        recordServerError('admin/announcements:post', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/announcements/delete' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const id = String(body.id || '').trim()
        if (!isValidDocId(id)) {
          sendJsonHttp(res, 400, { error: '無效公告 ID' })
          return true
        }
        await db.collection('announcements').doc(id).delete()
        invalidateAnnouncementsCache()
        const active = await getActiveAnnouncements()
        broadcastAllSockets({ type: 'announcements_sync', items: active })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'announcement_delete',
          target: id,
        })
        sendJsonHttp(res, 200, { ok: true, id })
      } catch (e) {
        recordServerError('admin/announcements/delete', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Promo Codes =====
    if (p === '/api/admin/promo-codes' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const snap = await db.collection('promo_codes').get()
        const items = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          items.push({
            code: doc.id,
            crystals: Number(d.crystals || 0),
            vipDays: Number(d.vipDays || 0),
            title: String(d.title || ''),
            maxUses: Number(d.maxUses || 0),
            usedCount: Number(d.usedCount || 0),
            expiresAtMs: Number(d.expiresAtMs || 0),
            active: d.active !== false,
            note: String(d.note || ''),
            createdAtMs: Number(d.createdAtMs || 0),
          })
        })
        items.sort((a, b) => b.createdAtMs - a.createdAtMs)
        sendJsonHttp(res, 200, { ok: true, items })
      } catch (e) {
        recordServerError('admin/promo-codes:get', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/promo-codes' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const code = String(body.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
        if (!code || code.length < 3 || code.length > 32) {
          sendJsonHttp(res, 400, { error: '兌換碼需為 3–32 位大寫英數字' })
          return true
        }
        const crystals = safeNonNegInt(body.crystals || 0, MAX_CRYSTALS)
        const vipDays = safeNonNegInt(body.vipDays || 0, 3650)
        // Never allow promo codes to grant the privileged 'gm' title
        const title =
          typeof body.title === 'string' && VALID_TITLES.has(body.title) && body.title !== 'gm' ? body.title : ''
        const maxUses = safeNonNegInt(body.maxUses || 0, 1_000_000)
        const expiresInHours = Math.max(0, Math.min(87600, Number(body.expiresInHours || 0)))
        const now = Date.now()
        const expiresAtMs = expiresInHours > 0 ? now + expiresInHours * 3600_000 : 0
        const note = String(body.note || '').trim().slice(0, 120)

        const docData = {
          crystals,
          vipDays,
          title,
          maxUses,
          usedCount: 0,
          expiresAtMs,
          active: true,
          note,
          createdAtMs: now,
          createdBy: check.displayName || check.uid,
        }
        await db.collection('promo_codes').doc(code).set(docData, { merge: true })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'promo_code_create',
          target: code,
          details: { crystals, vipDays, title, maxUses, expiresAtMs },
        })
        sendJsonHttp(res, 200, { ok: true, item: { code, ...docData } })
      } catch (e) {
        recordServerError('admin/promo-codes:post', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/promo-codes/toggle' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const code = String(body.code || '').trim().toUpperCase()
        const active = Boolean(body.active)
        if (!isValidDocId(code)) {
          sendJsonHttp(res, 400, { error: '無效兌換碼' })
          return true
        }
        const ref = db.collection('promo_codes').doc(code)
        const snap = await ref.get()
        if (!snap.exists) {
          sendJsonHttp(res, 404, { error: '搵唔到該兌換碼' })
          return true
        }
        await ref.set({ active, updatedAtMs: Date.now() }, { merge: true })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'promo_code_toggle',
          target: code,
          details: { active },
        })
        sendJsonHttp(res, 200, { ok: true, code, active })
      } catch (e) {
        recordServerError('admin/promo-codes/toggle', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Bulk Crystal Grant (Preview + Chunked Execute) =====
    if (p === '/api/admin/bulk-grant/preview' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const filterType = String(body.filter || 'all')
        const titleFilter = String(body.title || '')
        const snap = await db.collection('users').get()
        const allUsers = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          allUsers.push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            banned: Boolean(d.banned),
            vipUntilMs: Number(d.vipUntilMs || 0),
            title: String(d.title || ''),
            updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Number(d.updatedAtMs || 0),
          })
        })
        const matched = filterUsersForBulk(allUsers, filterType, titleFilter)
        sendJsonHttp(res, 200, {
          ok: true,
          estimatedCount: matched.length,
          sampleNames: matched.slice(0, 8).map((u) => u.displayName),
        })
      } catch (e) {
        recordServerError('admin/bulk-grant/preview', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/bulk-grant/execute' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const filterType = String(body.filter || 'all')
        const titleFilter = String(body.title || '')
        const amount = safeNonNegInt(body.amount || 0, 5_000_000)
        const reason = String(body.reason || '全服活動補償').trim().slice(0, 120)
        if (amount <= 0) {
          sendJsonHttp(res, 400, { error: '派發水晶數量必須大於 0' })
          return true
        }
        const snap = await db.collection('users').get()
        const allUsers = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          allUsers.push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            banned: Boolean(d.banned),
            vipUntilMs: Number(d.vipUntilMs || 0),
            title: String(d.title || ''),
            updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Number(d.updatedAtMs || 0),
          })
        })
        const targets = filterUsersForBulk(allUsers, filterType, titleFilter)
        // Chunked Firestore batch writes using atomic FieldValue.increment (prevents lost updates during active games)
        const CHUNK = 200
        for (let i = 0; i < targets.length; i += CHUNK) {
          const slice = targets.slice(i, i + CHUNK)
          const batch = db.batch()
          for (const u of slice) {
            const delta = Math.max(0, Math.min(amount, MAX_CRYSTALS - u.crystals))
            if (delta <= 0) continue
            batch.set(
              db.collection('users').doc(u.uid),
              { crystals: FieldValue.increment(delta), updatedAt: FieldValue.serverTimestamp() },
              { merge: true },
            )
            batch.set(
              db.collection('leaderboard').doc(u.uid),
              { crystals: FieldValue.increment(delta), updatedAt: FieldValue.serverTimestamp() },
              { merge: true },
            )
          }
          await batch.commit()
          for (const u of slice) {
            const delta = Math.max(0, Math.min(amount, MAX_CRYSTALS - u.crystals))
            if (delta <= 0) continue
            const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, u.crystals + delta))
            pushToUserSockets(u.uid, { type: 'crystals_update', crystals: nextCrystals, delta })
          }
        }
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'bulk_grant_crystals',
          target: `${filterType}${titleFilter ? `:${titleFilter}` : ''}`,
          details: { amount, affectedCount: targets.length, reason },
        })
        sendJsonHttp(res, 200, { ok: true, affectedCount: targets.length, amount })
      } catch (e) {
        recordServerError('admin/bulk-grant/execute', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: System Config (Maintenance Mode + Feature Flags) =====
    if (p === '/api/admin/config' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      sendJsonHttp(res, 200, { ok: true, config: systemConfig })
      return true
    }

    if (p === '/api/admin/config' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const nextFlags = { ...systemConfig.featureFlags }
        if (body.featureFlags && typeof body.featureFlags === 'object') {
          for (const [k, v] of Object.entries(body.featureFlags)) {
            if (/^[a-z0-9_]{1,24}$/.test(k)) {
              nextFlags[k] = Boolean(v)
            }
          }
        }
        systemConfig = {
          maintenanceMode:
            typeof body.maintenanceMode === 'boolean' ? body.maintenanceMode : systemConfig.maintenanceMode,
          maintenanceMessage: String(
            body.maintenanceMessage ?? systemConfig.maintenanceMessage ?? DEFAULT_SYSTEM_CONFIG.maintenanceMessage,
          )
            .trim()
            .slice(0, 200),
          featureFlags: nextFlags,
          updatedAtMs: Date.now(),
          updatedBy: check.displayName || check.uid,
        }
        await db.collection('config').doc('system_flags').set(systemConfig, { merge: true })
        broadcastAllSockets({ type: 'system_config', config: getPublicSystemConfig() })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'system_config_update',
          target: 'config/system_flags',
          details: { maintenanceMode: systemConfig.maintenanceMode, featureFlags: systemConfig.featureFlags },
        })
        sendJsonHttp(res, 200, { ok: true, config: systemConfig })
      } catch (e) {
        recordServerError('admin/config:post', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Live Room Controls (Disband / Kick / Broadcast) =====
    if (p === '/api/admin/rooms/disband' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const code = String(body.code || '').trim()
        const reason = String(body.reason || '管理員已強制解散此房間').trim().slice(0, 120)
        const room = rooms.get(code)
        if (!room) {
          sendJsonHttp(res, 404, { error: `搵唔到房號 ${code}` })
          return true
        }
        if (typeof clearTimers === 'function') {
          clearTimers(room, true)
        } else {
          if (room.botTimer) clearTimeout(room.botTimer)
          if (room.turnTimer) clearTimeout(room.turnTimer)
          if (room.readyTimer) clearTimeout(room.readyTimer)
        }
        for (const s of room.seats) {
          if (s && !s.isBot && s.uid) {
            userToRoom.delete(s.uid)
            if (s.ws && s.ws.readyState === 1) {
              sendJson(s.ws, { type: 'room_disbanded', code, reason })
              sendJson(s.ws, { type: 'error', message: `⚠️ ${reason}` })
            }
          }
        }
        endSpectateForRoom(code, reason)
        rooms.delete(code)
        broadcastLobbyStats()
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'room_disband',
          target: code,
          details: { reason },
        })
        sendJsonHttp(res, 200, { ok: true, code })
      } catch (e) {
        recordServerError('admin/rooms/disband', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/rooms/kick' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const code = String(body.code || '').trim()
        const seatIdx = Number(body.seat)
        const reason = String(body.reason || '管理員已將你請離房間').trim().slice(0, 120)
        const room = rooms.get(code)
        if (!room) {
          sendJsonHttp(res, 404, { error: `搵唔到房號 ${code}` })
          return true
        }
        if (!Number.isInteger(seatIdx) || seatIdx < 0 || seatIdx >= room.seats.length) {
          sendJsonHttp(res, 400, { error: '無效座位編號' })
          return true
        }
        const slot = room.seats[seatIdx]
        if (!slot || slot.isBot || !slot.uid) {
          sendJsonHttp(res, 400, { error: '該座位沒有真人玩家' })
          return true
        }
        const kickedUid = slot.uid
        const kickedName = slot.name
        if (slot.ws && slot.ws.readyState === 1) {
          sendJson(slot.ws, { type: 'kicked', code, reason })
        }
        // wsOnly = false so kicked player cannot reconnect back into the reserved seat
        leaveRoom(kickedUid, false)
        if (rooms.has(code)) {
          broadcastRoomState(room)
          broadcastSpectateUpdate(room)
        }
        broadcastLobbyStats()
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'room_kick',
          target: kickedUid,
          details: { code, seat: seatIdx, kickedName, reason },
        })
        sendJsonHttp(res, 200, { ok: true, code, seat: seatIdx, kickedUid })
      } catch (e) {
        recordServerError('admin/rooms/kick', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/rooms/broadcast' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const code = String(body.code || '').trim()
        const text = String(body.text || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 160)
        if (!code || !text) {
          sendJsonHttp(res, 400, { error: '缺少房號或訊息內容' })
          return true
        }
        const room = rooms.get(code)
        if (!room) {
          sendJsonHttp(res, 404, { error: `搵唔到房號 ${code}` })
          return true
        }
        const payload = {
          type: 'table_event',
          event: {
            kind: 'chat',
            seat: -1,
            senderName: '👑 [GM 系統提示]',
            text,
            id: Date.now(),
          },
        }
        for (const s of room.seats) {
          if (s && !s.isBot && s.ws && s.ws.readyState === 1) {
            sendJson(s.ws, payload)
          }
        }
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'room_gm_broadcast',
          target: code,
          details: { text },
        })
        sendJsonHttp(res, 200, { ok: true, code })
      } catch (e) {
        recordServerError('admin/rooms/broadcast', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Advanced User Search & Detail =====
    if (p === '/api/admin/users' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const q = String(url.searchParams.get('q') || '').trim().toLowerCase()
        const sort = String(url.searchParams.get('sort') || 'crystals')
        const limit = Math.max(10, Math.min(200, Number(url.searchParams.get('limit') || 60)))
        const snap = await db.collection('users').limit(500).get()
        let rows = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          const wins = Number(d.wins || 0)
          const handsPlayed = Number(d.handsPlayed || 0)
          const updatedAtMs = d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Number(d.updatedAtMs || 0)
          rows.push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            wins,
            handsPlayed,
            winRate: handsPlayed > 0 ? Math.round((wins / handsPlayed) * 1000) / 10 : 0,
            role: String(d.role || 'player'),
            title: String(d.title || ''),
            vipUntilMs: Number(d.vipUntilMs || 0),
            banned: Boolean(d.banned),
            banReason: String(d.banReason || ''),
            lastIp: String(d.lastIp || ''),
            updatedAtMs,
          })
        })
        if (q) {
          rows = rows.filter(
            (r) =>
              r.displayName.toLowerCase().includes(q) ||
              r.uid.toLowerCase().includes(q) ||
              r.lastIp.toLowerCase().includes(q),
          )
        }
        if (sort === 'winRate') {
          rows.sort((a, b) => b.winRate - a.winRate || b.handsPlayed - a.handsPlayed)
        } else if (sort === 'handsPlayed') {
          rows.sort((a, b) => b.handsPlayed - a.handsPlayed)
        } else if (sort === 'lastSeen') {
          rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        } else {
          rows.sort((a, b) => b.crystals - a.crystals)
        }
        sendJsonHttp(res, 200, { ok: true, total: rows.length, users: rows.slice(0, limit) })
      } catch (e) {
        recordServerError('admin/users:get', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/users/detail' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const uid = String(url.searchParams.get('uid') || '').trim()
        if (!isValidDocId(uid)) {
          sendJsonHttp(res, 400, { error: '無效 uid' })
          return true
        }
        const uSnap = await db.collection('users').doc(uid).get()
        if (!uSnap.exists) {
          sendJsonHttp(res, 404, { error: '搵唔到該玩家' })
          return true
        }
        const d = uSnap.data() || {}
        const lastIp = String(d.lastIp || '')
        const [logsSnap, allUsersSnap] = await Promise.all([
          db.collection('admin_audit_logs').orderBy('createdAtMs', 'desc').limit(500).get(),
          lastIp
            ? db.collection('users').where('lastIp', '==', lastIp).limit(50).get()
            : Promise.resolve({ forEach() {} }),
        ])
        const sameIpAccounts = []
        if (lastIp) {
          allUsersSnap.forEach((doc) => {
            if (doc.id === uid) return
            const o = doc.data() || {}
            if (String(o.lastIp || '') === lastIp) {
              sameIpAccounts.push({
                uid: doc.id,
                displayName: String(o.displayName || '玩家'),
                crystals: Number(o.crystals || 0),
                banned: Boolean(o.banned),
              })
            }
          })
        }
        const history = []
        logsSnap.forEach((doc) => {
          const ld = doc.data() || {}
          if (ld.target === uid || ld.details?.uid === uid) {
            history.push(ld)
          }
        })
        history.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0))
        sendJsonHttp(res, 200, {
          ok: true,
          user: {
            uid,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            wins: Number(d.wins || 0),
            handsPlayed: Number(d.handsPlayed || 0),
            role: String(d.role || 'player'),
            title: String(d.title || ''),
            vipUntilMs: Number(d.vipUntilMs || 0),
            banned: Boolean(d.banned),
            banReason: String(d.banReason || ''),
            lastIp,
            ownedCosmetics: Array.isArray(d.ownedCosmetics) ? d.ownedCosmetics : [],
            createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : 0,
            updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : 0,
          },
          sameIpAccounts,
          auditHistory: history.slice(0, 30),
        })
      } catch (e) {
        recordServerError('admin/users/detail', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Economy, Retention & Variant Analytics =====
    if (p === '/api/admin/analytics' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const [usersSnap, dailySnap] = await Promise.all([
          db.collection('users').get(),
          db.collection('admin_daily').get(),
        ])
        const now = Date.now()
        const D1 = 24 * 60 * 60 * 1000
        const D7 = 7 * D1
        let totalCrystals = 0
        let userCount = 0
        let d1Eligible = 0
        let d1Retained = 0
        let d7Eligible = 0
        let d7Retained = 0
        usersSnap.forEach((doc) => {
          const d = doc.data() || {}
          userCount += 1
          totalCrystals += Number(d.crystals || 0)
          const created = d.createdAt?.toMillis ? d.createdAt.toMillis() : 0
          const updated = d.updatedAt?.toMillis ? d.updatedAt.toMillis() : 0
          if (created > 0 && now - created >= D1) {
            d1Eligible += 1
            if (updated - created >= D1) d1Retained += 1
          }
          if (created > 0 && now - created >= D7) {
            d7Eligible += 1
            if (updated - created >= D7) d7Retained += 1
          }
        })

        const dailySeries = []
        const variantTotals = { hk: 0, paomazai: 0, two_player: 0, taiwan: 0, riichi: 0 }
        dailySnap.forEach((doc) => {
          const d = doc.data() || {}
          dailySeries.push({
            date: doc.id,
            visits: Number(d.visits || 0),
            handsPlayed: Number(d.handsPlayed || 0),
          })
          for (const v of Object.keys(variantTotals)) {
            variantTotals[v] += Number(d[`variant_${v}`] || 0)
          }
        })
        dailySeries.sort((a, b) => a.date.localeCompare(b.date))

        sendJsonHttp(res, 200, {
          ok: true,
          economy: {
            totalCrystals,
            avgCrystals: userCount > 0 ? Math.round(totalCrystals / userCount) : 0,
            userCount,
          },
          retention: {
            d1Rate: d1Eligible > 0 ? Math.round((d1Retained / d1Eligible) * 1000) / 10 : 0,
            d7Rate: d7Eligible > 0 ? Math.round((d7Retained / d7Eligible) * 1000) / 10 : 0,
            d1Eligible,
            d7Eligible,
          },
          dailySeries: dailySeries.slice(-14),
          variantTotals,
        })
      } catch (e) {
        recordServerError('admin/analytics', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Leaderboard & Season Settlement =====
    if (p === '/api/admin/leaderboard' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const [lbSnap, snapsSnap] = await Promise.all([
          db.collection('leaderboard').get(),
          db.collection('season_snapshots').get(),
        ])
        const entries = []
        lbSnap.forEach((doc) => {
          const d = doc.data() || {}
          entries.push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            wins: Number(d.wins || 0),
            handsPlayed: Number(d.handsPlayed || 0),
            title: String(d.title || ''),
          })
        })
        entries.sort((a, b) => b.wins - a.wins || b.crystals - a.crystals)
        const snapshots = []
        snapsSnap.forEach((doc) => {
          const d = doc.data() || {}
          snapshots.push({
            id: doc.id,
            seasonName: String(d.seasonName || doc.id),
            settledAtMs: Number(d.settledAtMs || 0),
            settledBy: String(d.settledBy || ''),
            topCount: Array.isArray(d.topEntries) ? d.topEntries.length : 0,
          })
        })
        snapshots.sort((a, b) => b.settledAtMs - a.settledAtMs)
        sendJsonHttp(res, 200, { ok: true, entries: entries.slice(0, 50), snapshots: snapshots.slice(0, 12) })
      } catch (e) {
        recordServerError('admin/leaderboard', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/season/settle' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const seasonName = String(body.seasonName || `S_${new Date().toISOString().slice(0, 7)}`).trim().slice(0, 40)
        const top1Crystals = safeNonNegInt(body.top1Crystals ?? 50000, MAX_CRYSTALS)
        const top1Title =
          typeof body.top1Title === 'string' && VALID_TITLES.has(body.top1Title) && body.top1Title !== 'gm'
            ? body.top1Title
            : 'champion'
        const top23Crystals = safeNonNegInt(body.top23Crystals ?? 30000, MAX_CRYSTALS)
        const top410Crystals = safeNonNegInt(body.top410Crystals ?? 10000, MAX_CRYSTALS)
        const resetScores = body.resetScores !== false

        const lbSnap = await db.collection('leaderboard').get()
        const entries = []
        lbSnap.forEach((doc) => {
          const d = doc.data() || {}
          entries.push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            wins: Number(d.wins || 0),
            handsPlayed: Number(d.handsPlayed || 0),
            title: String(d.title || ''),
          })
        })
        entries.sort((a, b) => b.wins - a.wins || b.crystals - a.crystals)

        const now = Date.now()
        const snapshotId = `season_${now}`
        const rewarded = []
        const topEntries = entries.slice(0, 50)

        // 1. Backup season snapshot
        await db.collection('season_snapshots').doc(snapshotId).set({
          id: snapshotId,
          seasonName,
          settledAtMs: now,
          settledBy: check.displayName || check.uid,
          rules: { top1Crystals, top1Title, top23Crystals, top410Crystals, resetScores },
          topEntries,
        })

        // 2. Grant rewards to Top 1, Top 2-3, Top 4-10
        const rewardMap = new Map()
        entries.slice(0, 10).forEach((entry, idx) => {
          const rank = idx + 1
          const bonus = rank === 1 ? top1Crystals : rank <= 3 ? top23Crystals : top410Crystals
          const title = rank === 1 ? top1Title : ''
          rewardMap.set(entry.uid, { rank, bonus, title, displayName: entry.displayName })
          rewarded.push({ rank, uid: entry.uid, displayName: entry.displayName, bonus, title })
        })

        // 3. Chunked batch update using atomic FieldValue.increment for bonus crystals + optional score reset
        const CHUNK = 200
        for (let i = 0; i < entries.length; i += CHUNK) {
          const slice = entries.slice(i, i + CHUNK)
          const batch = db.batch()
          for (const e of slice) {
            const rw = rewardMap.get(e.uid)
            const uPatch = { updatedAt: FieldValue.serverTimestamp() }
            const lPatch = { updatedAt: FieldValue.serverTimestamp() }
            if (rw) {
              const delta = Math.max(0, Math.min(rw.bonus, MAX_CRYSTALS - e.crystals))
              if (delta > 0) {
                uPatch.crystals = FieldValue.increment(delta)
                lPatch.crystals = FieldValue.increment(delta)
              }
              if (rw.title) {
                uPatch.title = rw.title
                lPatch.title = rw.title
              }
            }
            if (resetScores) {
              uPatch.wins = 0
              uPatch.handsPlayed = 0
              lPatch.wins = 0
              lPatch.handsPlayed = 0
            }
            if (rw || resetScores) {
              batch.set(db.collection('users').doc(e.uid), uPatch, { merge: true })
              batch.set(db.collection('leaderboard').doc(e.uid), lPatch, { merge: true })
            }
          }
          await batch.commit()
          for (const e of slice) {
            const rw = rewardMap.get(e.uid)
            if (rw && rw.bonus > 0) {
              const delta = Math.max(0, Math.min(rw.bonus, MAX_CRYSTALS - e.crystals))
              if (delta > 0) {
                const nextCrystals = Math.max(0, Math.min(MAX_CRYSTALS, e.crystals + delta))
                pushToUserSockets(e.uid, { type: 'crystals_update', crystals: nextCrystals, delta })
              }
            }
          }
        }

        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'season_settle',
          target: snapshotId,
          details: { seasonName, rewardedCount: rewarded.length, resetScores },
        })
        sendJsonHttp(res, 200, { ok: true, snapshotId, seasonName, rewarded, resetScores })
      } catch (e) {
        recordServerError('admin/season/settle', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Anti-Cheat Anomalies =====
    if (p === '/api/admin/security/anomalies' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const [usersSnap, pairsSnap] = await Promise.all([
          db.collection('users').get(),
          db.collection('match_pairs').get(),
        ])
        const ipMap = new Map()
        usersSnap.forEach((doc) => {
          const d = doc.data() || {}
          const ip = String(d.lastIp || '').trim()
          if (!ip || ip === 'unknown') return
          if (!ipMap.has(ip)) ipMap.set(ip, [])
          ipMap.get(ip).push({
            uid: doc.id,
            displayName: String(d.displayName || '玩家'),
            crystals: Number(d.crystals || 0),
            banned: Boolean(d.banned),
          })
        })
        const sameIpGroups = []
        for (const [ip, accounts] of ipMap.entries()) {
          if (accounts.length > 1) {
            sameIpGroups.push({ ip, count: accounts.length, accounts })
          }
        }
        sameIpGroups.sort((a, b) => b.count - a.count)

        const now = Date.now()
        const DAY_MS = 24 * 60 * 60 * 1000
        const suspiciousPairs = []
        pairsSnap.forEach((doc) => {
          const d = doc.data() || {}
          const lastMs = Number(d.lastMatchMs || 0)
          const hands24h = Number(d.hands24h || 0)
          if (now - lastMs > DAY_MS || hands24h < 5) return
          const winsA = Number(d.winsA || 0)
          const winsB = Number(d.winsB || 0)
          const maxRate = Math.max(winsA, winsB) / hands24h
          if (maxRate >= 0.8) {
            suspiciousPairs.push({
              id: doc.id,
              uidA: String(d.uidA || ''),
              uidB: String(d.uidB || ''),
              nameA: String(d.nameA || '玩家A'),
              nameB: String(d.nameB || '玩家B'),
              hands24h,
              winsA,
              winsB,
              maxWinRate: Math.round(maxRate * 1000) / 10,
              lastMatchMs: lastMs,
            })
          }
        })
        suspiciousPairs.sort((a, b) => b.hands24h - a.hands24h || b.maxWinRate - a.maxWinRate)

        sendJsonHttp(res, 200, { ok: true, sameIpGroups, suspiciousPairs })
      } catch (e) {
        recordServerError('admin/security/anomalies', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Sensitive Words CRUD =====
    if (p === '/api/admin/sensitive-words' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const snap = await db.collection('config').doc('sensitive_words').get()
        const words = snap.exists && Array.isArray(snap.data()?.words) ? snap.data().words : []
        sensitiveWordsCache = words
          .map((w) => String(w || '').trim())
          .filter((w) => w.length > 0 && w.length <= 40)
          .slice(0, 500)
        sendJsonHttp(res, 200, { ok: true, words: sensitiveWordsCache })
      } catch (e) {
        recordServerError('admin/sensitive-words:get', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/sensitive-words' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const raw = Array.isArray(body.words) ? body.words : []
        const words = Array.from(
          new Set(raw.map((w) => String(w || '').trim()).filter((w) => w.length > 0 && w.length <= 40)),
        ).slice(0, 500)
        await db.collection('config').doc('sensitive_words').set({
          words,
          updatedAtMs: Date.now(),
          updatedBy: check.displayName || check.uid,
        })
        sensitiveWordsCache = words
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'sensitive_words_update',
          target: 'config/sensitive_words',
          details: { count: words.length },
        })
        sendJsonHttp(res, 200, { ok: true, words })
      } catch (e) {
        recordServerError('admin/sensitive-words:post', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Player Reports Queue =====
    if (p === '/api/admin/reports' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const snap = await db.collection('reports').orderBy('createdAtMs', 'desc').limit(500).get()
        const items = []
        snap.forEach((doc) => {
          const d = doc.data() || {}
          items.push({
            id: doc.id,
            reporterUid: String(d.reporterUid || ''),
            reporterName: String(d.reporterName || '玩家'),
            targetUid: String(d.targetUid || ''),
            targetName: String(d.targetName || '目標玩家'),
            reason: String(d.reason || ''),
            status: ['open', 'resolved', 'dismissed'].includes(d.status) ? d.status : 'open',
            note: String(d.note || ''),
            createdAtMs: Number(d.createdAtMs || 0),
          })
        })
        items.sort((a, b) => b.createdAtMs - a.createdAtMs)
        sendJsonHttp(res, 200, { ok: true, items: items.slice(0, 100) })
      } catch (e) {
        recordServerError('admin/reports:get', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    if (p === '/api/admin/reports/update' && req.method === 'POST') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const body = await readJsonBody(req)
        const id = String(body.id || '').trim()
        const status = ['open', 'resolved', 'dismissed'].includes(body.status) ? body.status : ''
        const note = String(body.note || '').trim().slice(0, 200)
        if (!isValidDocId(id) || !status) {
          sendJsonHttp(res, 400, { error: '無效參數' })
          return true
        }
        const ref = db.collection('reports').doc(id)
        const snap = await ref.get()
        if (!snap.exists) {
          sendJsonHttp(res, 404, { error: '搵唔到該檢舉紀錄' })
          return true
        }
        await ref.set({ status, note, updatedAtMs: Date.now() }, { merge: true })
        await writeAuditLog({
          actorUid: check.uid,
          actorName: check.displayName,
          action: 'report_update',
          target: id,
          details: { status, note },
        })
        sendJsonHttp(res, 200, { ok: true, id, status })
      } catch (e) {
        recordServerError('admin/reports/update', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Audit Logs =====
    if (p === '/api/admin/audit-logs' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const snap = await db.collection('admin_audit_logs').orderBy('createdAtMs', 'desc').limit(500).get()
        const logs = []
        snap.forEach((doc) => {
          logs.push(doc.data() || {})
        })
        logs.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0))
        sendJsonHttp(res, 200, { ok: true, logs: logs.slice(0, 120) })
      } catch (e) {
        recordServerError('admin/audit-logs', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    // ===== Superadmin: Server Health & Error Logs =====
    if (p === '/api/admin/health' && req.method === 'GET') {
      const check = await verifySuperadmin(req)
      if (!check.ok) {
        sendJsonHttp(res, check.status, { error: check.error })
        return true
      }
      try {
        const mem = process.memoryUsage()
        let queuedPlayers = 0
        for (const q of matchQueues.values()) queuedPlayers += q.length
        let persistedErrors = []
        if (errorLogRing.length < 20) {
          const eSnap = await db.collection('admin_error_logs').orderBy('createdAtMs', 'desc').limit(100).get()
          eSnap.forEach((doc) => persistedErrors.push(doc.data() || {}))
          persistedErrors.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0))
          persistedErrors = persistedErrors.slice(0, 40)
        }
        const mergedErrors = errorLogRing.length >= 20 ? errorLogRing.slice(0, 40) : persistedErrors
        sendJsonHttp(res, 200, {
          ok: true,
          uptimeSec: Math.round(process.uptime()),
          nodeVersion: process.version,
          memoryMb: {
            rss: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
            heapUsed: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
            heapTotal: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
          },
          connectedSockets: wss ? wss.clients.size : 0,
          activeRooms: rooms.size,
          queuedPlayers,
          errorLogs: mergedErrors,
        })
      } catch (e) {
        recordServerError('admin/health', e)
        sendJsonHttp(res, 500, { error: '伺服器處理失敗，請稍後再試' })
      }
      return true
    }

    return false
  }

  return {
    loadSystemConfig,
    getSystemConfig,
    getPublicSystemConfig,
    loadSensitiveWords,
    containsSensitiveWord,
    filterSensitiveText,
    checkCanStartOrJoin,
    getActiveAnnouncements,
    recordMatchPairsAndDaily,
    writeAuditLog,
    recordServerError,
    broadcastAllSockets,
    handleAdminAndSystemHttp,
  }
}

module.exports = { createAdminModule }
