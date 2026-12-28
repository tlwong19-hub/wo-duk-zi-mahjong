# Server Agent Handoff — `wo-duk-zi-mahjong` (`v4.9.0` / Build `65`)

- **Target Release:** `v4.9.0` (`versionCode: 65`)
- **Branch:** `main`
- **GCP / Firebase Project:** `level-runway-s4flp`
- **Cloud Run Service URL:** `https://ngodukzi-mj.cloud.run`
- **Firestore Database:** `wo-duk-zi-db`

---

## 1. Summary of Changes in `v4.9.0`

### New SSR Flagship Suite:《冰晶聖誕 · 奢華雪殿》(`crystal_xmas`)
- **Shop & Bundle Economy (`web/src/shop.ts`, `web/src/App.tsx`, `web/src/components/ShopModal.tsx`):**
  - Permanent direct-purchase SSR flagship suite at **18,000 crystals** (`theme_crystal_xmas`), excluded from the Gacha pool.
  - Purchasing `theme_crystal_xmas` unlocks all 4 components together: `theme_crystal_xmas`, `tile_crystal_xmas`, `slam_crystal_xmas`, `fx_crystal_xmas`.
  - Equipping `theme_crystal_xmas` auto-links all 4 components, while still allowing players to mix & match each component individually.
  - All 4 cosmetic IDs and value `crystal_xmas` already conform to `COSMETIC_ID_RE` and `EQUIP_VAL_RE` in `online-server/server.js` (no regex change required).
- **Visual & 60fps Mobile Architecture (Pure 2D Canvas + Multi-layer SVG/CSS):**
  - **Table (`web/src/components/CrystalXmasTableCanvas.tsx`):** Midnight velvet felt (`#0B162C` → `#162C52`) with woven micro-normal overlay, 5–8% Art-Deco geometric snowflake watermark, brushed champagne-gold inner chamfered bezel, recessed sapphire compass with breathing active-turn arc, sparse outer-edge frost motes, and reactive `tableFrostIntensity` (`0.0` → `1.0`) frost veins driven by Tenpai / Win state.
  - **3-Layer Physical Crystal Tiles (`web/src/components/Tile.tsx`, `TileFace.tsx`, `web/src/index.css`):** Translucent beveled glacial sapphire back with champagne-gold inlay & pointer-driven parallax laser-etched snowflake; multi-layer frosted ice-acrylic side sandwich; high-readability satin pearlescent ivory front (`#F5F8FC`) with jewel-tone enamel CSS variables (`#9E2435`, `#1B6B52`, `#1C4B82`) and diagonal specular sheen sweep.
  - **3-Beat Table Slam VFX (`web/src/components/CrystalXmasSlamCanvas.tsx`):** 450–550ms sequence — Anticipation scale (`1.0 → 1.015`), 3-frame Hitstop, Y-dominant `trauma^2` shake, distance-attenuated DOM tile hop ripple, refractive shockwave + ice shards, noise-eroded frost mist ring, 350ms spam guardrail, and synchronized `onSlamContact` / `onTileClatter` WebAudio hooks.
  - **3-Tier Winning Hand VFX (`web/src/components/CrystalXmasWinCanvas.tsx`):** Scales across Tier 1 (0–2 fan), Tier 2 (3–7 fan), and Tier 3 (8+ fan / Limit) with spotlight vignette, 2-frame exposure flash & edge-only prismatic CA (Tier 2/3), pre-baked Swarovski-cut faceted snowflake burst with 3D tumble, selective 4-point starburst glints, beveled foil-sheen typography, and outer-corner bokeh orbs.
  - **Audio & Settings (`web/src/skins/crystalXmasSfx.ts`, `web/src/soundEngine.ts`, `web/src/prefs.ts`):** Procedural winter celesta/music-box BGM for `crystal_xmas`, dedicated WebAudio slam & 3-tier win synthesis, plus new **VFX Quality (`High` / `Balanced`)** and **Reduced Motion** toggles in Settings.
- **Cleanup:** Removed obsolete disabled `starlight_walnut` files (`Starlight25DCanvas`, `Starlight3DCanvas`, `StarlightWinCanvas`, `IceCrackSlamCanvas`, `starlightTextures`, `starlightSfx`).
- **Version Sync (`4.9.0` / build `65`):** Synced across `web/package.json`, `online-server/package.json`, `online-server/server.js`, `web/public/sw.js` (`wo-duk-zi-mahjong-v4.9.0`), `web/src/online.ts`, `web/src/components/LandingPage.tsx`, `android/AndroidManifest.xml`, and `ios/HKMahjongLab/Info.plist`.

---

## 2. Deployment Checklist for Google Cloud Server Agent

| Target | Action Needed? | Details |
| --- | --- | --- |
| **Web Frontend Build (`web/dist/`)** | **YES** | Run `npm ci --prefix web && npm run build --prefix web` (or `VITE_OFFLINE=1 npm run build --prefix web` for offline PWA). Copy `web/dist/*` into `online-server/public/` if Cloud Run serves the web client directly. |
| **Cloud Run (`online-server/`)** | **YES** | Pull `main` and redeploy `online-server/` to Cloud Run (`level-runway-s4flp` -> `ngodukzi-mj.cloud.run`) so `/api/version` fallback reflects `4.9.0` / `65` and the updated `online-server/public/` assets are live. |
| **Firestore `config/app_release`** | **OPTIONAL / AFTER APK** | If `config/app_release` exists in `wo-duk-zi-db`, update `versionName: "4.9.0"`, `versionCode: 65`, `releaseNotes`, and `apkUrl` once the `v4.9.0` Android APK is built & uploaded. |
| **Firestore Rules (`firestore.rules`)** | **NO** | No schema or permission changes. |
| **Rust / WASM (`crates/`, `wasm/`)** | **NO** | No Rust engine or WASM binary changes. |
| **Environment Variables / Secrets** | **NO** | No new env vars or secrets required (uses Cloud Run ADC). |

---

## 3. Verification Performed Before Push

- `node --check online-server/server.js` — **PASS**
- `npm run build --prefix web` (`tsc -b && vite build`) — **PASS**
- `npm run lint --prefix web` (`oxlint`) — **PASS**
- `npm test --prefix web` (`vitest run`: 5 test files, 13/13 tests) — **PASS**

### Suggested Post-Deploy Checks on Cloud Run
1. `curl -s https://ngodukzi-mj.cloud.run/api/version | jq .` — verify `versionName` is `4.9.0` and `versionCode` is `65`.
2. Open `https://ngodukzi-mj.cloud.run` → Crystal Shop → preview `冰晶聖誕 · 奢華雪殿` (Table + Frost intensity buttons, Crystal Tiles, Slam FX, Win FX) and verify 60fps rendering & zero console errors.
3. Verify cloud profile sync (`/api/profile/sync`) preserves `theme_crystal_xmas`, `tile_crystal_xmas`, `slam_crystal_xmas`, `fx_crystal_xmas` in `ownedCosmetics` and `equipped`.

---

# Server Agent Handoff Addendum — Superadmin Admin Panel Overhaul (`v4.9.0+` / Pending Deployment Batch)

> **NOTE FOR SERVER AGENT:** Keep **both** the `v4.9.0` (`crystal_xmas`) changes above AND this Superadmin Admin Panel Overhaul in the same Cloud Run deployment batch. Do **not** skip the `v4.9.0` steps above.

## 1. Summary of Backend & Frontend Changes

### Backend (`online-server/adminRoutes.js` + `online-server/server.js`)
- Added modular [`online-server/adminRoutes.js`](online-server/adminRoutes.js) wired into [`online-server/server.js`](online-server/server.js) (included automatically in Cloud Run source deploy; no new npm packages required).
- **Firestore Collections Used (all server-authoritative via Cloud Run Admin SDK; already covered by default-deny `firestore.rules`):**
  - `config/system_flags` — Maintenance Mode & Feature Flags (`hk`, `paomazai`, `two_player`, `taiwan`, `riichi`, `promo_event`)
  - `config/sensitive_words` — Sensitive word list CRUD
  - `announcements` — Global marquee/toast announcements (`banner`/`toast`, `pinned`, `expiresAtMs`)
  - `promo_codes` + subcollection `redemptions/{uid}` — Atomic Firestore Transaction promo code redemption
  - `admin_audit_logs` — Audit trail for all GM mutations
  - `admin_error_logs` — Persisted server error logs (+ in-memory ring buffer of 100 entries)
  - `match_pairs` — 24h head-to-head match pair counters (updated inside `settleHandInFirestore`) for win-trading detection (`≥5` hands & `≥80%` win rate)
  - `season_snapshots` — Backed-up leaderboard snapshots from manual season settlement
  - `reports` — Player report queue
- **New Public / Player REST Endpoints:**
  - `GET /api/system/config`, `GET /api/announcements/active`, `POST /api/promo-codes/redeem`
- **New Superadmin REST Endpoints (all protected by `verifySuperadmin(req)`):**
  - Announcements: `GET /api/admin/announcements`, `POST /api/admin/announcements`, `POST /api/admin/announcements/delete`
  - Promo Codes: `GET /api/admin/promo-codes`, `POST /api/admin/promo-codes`, `POST /api/admin/promo-codes/toggle`
  - Bulk Crystal Grant: `POST /api/admin/bulk-grant/preview`, `POST /api/admin/bulk-grant/execute` (chunked Firestore batches ≤ 400 writes/batch)
  - System Config: `GET /api/admin/config`, `POST /api/admin/config` (enforced server-side in `quick_match`, `create_private`, and `join_private`; superadmin bypasses maintenance & flags; ongoing matches finish normally)
  - Room Control: `POST /api/admin/rooms/disband`, `POST /api/admin/rooms/kick`, `POST /api/admin/rooms/broadcast`
  - Users / Analytics / Leaderboard: `GET /api/admin/users`, `GET /api/admin/users/detail?uid=...`, `GET /api/admin/analytics`, `GET /api/admin/leaderboard`, `POST /api/admin/season/settle`
  - Feedback (extended): `POST /api/admin/feedback/update` now supports optional `grantCrystals` (atomic transaction + WS push + auto-appended reply note + Audit Log)
  - Security & Health: `GET /api/admin/security/anomalies`, `GET/POST /api/admin/sensitive-words`, `GET /api/admin/reports`, `POST /api/admin/reports/update`, `GET /api/admin/audit-logs`, `GET /api/admin/health`
- **WebSocket Real-Time Sync:**
  - On `authed`, server pushes `system_config` and `announcements_sync`.
  - Live updates broadcast `announcement`, `announcements_sync`, `system_config`, and `room_disbanded`.

### Frontend (`web/src/`)
- Refactored Admin tab into 6 responsive sub-tabs ([`web/src/components/AdminPanel.tsx`](web/src/components/AdminPanel.tsx)): **總覽 / 玩家 / 房間 / 營運 / 意見箱 / 系統安全**.
- Added [`web/src/adminApi.ts`](web/src/adminApi.ts) and [`web/src/components/AnnouncementBanner.tsx`](web/src/components/AnnouncementBanner.tsx) (displayed both in Online Lobby and in-game top overlay, with manual dismiss).
- Upgraded [`web/src/components/AdminFeedbackPanel.tsx`](web/src/components/AdminFeedbackPanel.tsx) with Cantonese quick-reply templates + one-click crystal compensation.
- Upgraded [`web/src/components/AdminSpectateModal.tsx`](web/src/components/AdminSpectateModal.tsx) with in-room GM notice broadcast bar.
- Added **「🎁 兌換碼」** button & redemption form in [`web/src/components/OnlineLobby.tsx`](web/src/components/OnlineLobby.tsx).

---

## 2. Deployment & Verification Checklist for Server Agent

1. **Pull `main`** (includes both `v4.9.0` `crystal_xmas` and the Superadmin Admin Panel Overhaul).
2. **Build frontend & copy into `online-server/public/`:**
   ```bash
   npm ci --prefix web && npm run build --prefix web
   ```
3. **Redeploy `online-server/` to Cloud Run** (`level-runway-s4flp` → `https://ngodukzi-mj.cloud.run`).
   - Make sure `online-server/adminRoutes.js` is included alongside `online-server/server.js`.
   - `firestore.rules` already blocks all client access to non-`users`/`leaderboard` collections via `match /{document=**} { allow read, write: if false; }`, so **no rules deploy is required** (no composite Firestore indexes are required either—all new queries use single-collection scans with in-memory sort).
4. **Post-Deploy Endpoint Smoke Checks:**
   - `curl -s https://ngodukzi-mj.cloud.run/api/system/config | jq .` → `{ "ok": true, "config": { "maintenanceMode": false, ... } }`
   - `curl -s https://ngodukzi-mj.cloud.run/api/announcements/active | jq .` → `{ "ok": true, "items": [] }`
   - Sign in as Superadmin → Online Lobby → Admin tab → verify all 6 sub-tabs load cleanly (`總覽`, `玩家`, `房間`, `營運`, `意見箱`, `系統安全`).

## 3. Verification Performed Before Push
- `node --check online-server/server.js` — **PASS**
- `node --check online-server/adminRoutes.js` — **PASS**
- `npm run build --prefix web` (`tsc -b && vite build`) — **PASS**
- `npm run lint --prefix web` (`oxlint`) — **PASS (0 errors)**
- `npm test --prefix web` (`vitest run`: 5/5 files, 13/13 tests) — **PASS**

---

# Server Agent Handoff Addendum — Cyber Security Hardening & Server-Authoritative Online Shop (`v4.9.0+`)

> **IMPORTANT FOR SERVER AGENT:** Deploy this batch together with the `v4.9.0` (`crystal_xmas`) and Superadmin Panel Overhaul above. Ensure the **new file `online-server/shopCatalog.js`** is included in the Cloud Run deployment alongside `online-server/server.js` and `online-server/adminRoutes.js`.

## 1. Summary of Security & Backend Changes
- **Server-Authoritative Online Shop (`online-server/shopCatalog.js`, `online-server/server.js`):**
  - Added `POST /api/shop/buy` (atomic Online crystal deduction + catalog price/bundle verification + Firestore `ownedCosmetics` write + WS `crystals_update` push).
  - Added `POST /api/shop/gacha` (atomic 1x/10x Online crystal deduction + `crypto.randomInt` RNG + 50% proportional duplicate refund + Firestore `ownedCosmetics` write).
  - Locked down `POST /api/profile/sync` and WS `auth` so **client-supplied `ownedCosmetics` are NEVER merged into Firestore**; `equipped` and WS `slamFx` are strictly validated against server-owned items (`sanitizeOwnedEquipped`, `isOwnedValue`).
  - Removed hardcoded plaintext `VALID_GIFT_CODES` from `web/src/shop.ts`; Online promo redemption uses server-verified `POST /api/promo-codes/redeem`.
- **Auth, Origin, Headers & Rate-Limit Hardening (`online-server/server.js`, `online-server/adminRoutes.js`):**
  - Rejected `Origin: null` in `isTrustedOrigin()` (closes sandboxed-iframe CORS & CSWSH bypass) and disabled `localhost` origins in production (`K_SERVICE` / `NODE_ENV=production`, override with `ALLOW_LOCALHOST_ORIGIN=1` if needed).
  - Added `Strict-Transport-Security: max-age=31536000; includeSubDomains` and tightened HTML CSP `connect-src` (removed bare `wss:`).
  - Hardened `verifySuperadmin()` with IP rate limiting, `try/catch` (returns `401` instead of `500`), `verifyIdToken(token, true)` (revocation check), and `!banned` check; re-verified Firestore `role === 'superadmin'` on WS `superadmin_auto_step` & `admin_spectate`.
  - Added `blockedIps` check on WS `connection` entry, `/api/rooms-count`, `/api/system/config`, `/api/announcements/active`, `/api/promo-codes/redeem`, `/api/feedback`, `/api/feedback/mine`.
  - Added 30s in-memory cache + IP rate limit on `GET /api/announcements/active` (mitigates Firestore scan Wallet DoS) and stripped `updatedBy`/`createdBy` from public config/announcements payloads.
  - Hardened `POST /api/promo-codes/redeem` (per-IP + per-UID rate limit, `cur.banned` check, `featureFlags.promo_event` check, disallowed `'gm'` title grants).
  - Hardened `POST /api/feedback` (IP/UID rate limit, `banned` check, transactional cooldown/daily cap, fixed `displayName` field lookup).
  - Enforced `config/sensitive_words` on `/api/rename`, WS `chat`, WS `create_private` `stakeLabel`, and `/api/feedback`.
  - Hardened WS `fill_bots` with `checkCanStartOrJoin()` (Maintenance Mode & Feature Flags), rate limit, and **10-second minimum queue wait** (`FILL_BOTS_MIN_WAIT_MS = 10_000`; Superadmin bypasses).
  - Fixed `POST /api/admin/rooms/kick` (`leaveRoom(uid, false)` + `seatIdx` bounds check so kicked players cannot reconnect) and `POST /api/admin/rooms/disband` (`clearTimers(room, true)`).
  - Added `writeAuditLog` to `/api/admin/ban`, `/api/admin/block-ip`, `/api/admin/grant-crystals`, and `/api/admin/grant-title`; validated Firestore doc IDs; switched bulk grant & season settlement crystal bonuses to atomic `FieldValue.increment`; sanitized HTTP 500 responses.
- **Dependencies, Mobile & CI/CD:**
  - Patched **Critical** `vite` RCE CVE (`GHSA-p4f5-76q4-ffq7`) in `web/package-lock.json` (`npm audit --prefix web` = **0 vulnerabilities**).
  - Kept `online-server` on `firebase-admin@^13.4.0` to avoid an untested major jump to `14.7.0` (`uuid < 11.1.1` moderate transitive advisory — Server Agent may evaluate upgrading `firebase-admin@14.x` in a dedicated staging test).
  - Added single-use `state` CSRF nonce and fragment-only token parsing to Android Google OAuth bridge (`MainActivity.java` + `MobileAuthBridge.tsx` + `OnlineLobby.tsx`), hardened `LanRoomServer.java` (bounded thread pool, socket timeouts, header/line caps, WS Origin check, verified UDP source IP), `PhotoProvider.java`, iOS `ViewController.swift` / `LocalSchemeHandler.swift`, and GitHub Actions (`permissions: contents: read`, timeouts, `web-and-server` CI job).

## 2. Deployment & GCP Console Checklist for Server Agent
1. **Pull `main`** and verify `online-server/shopCatalog.js` is present alongside `server.js` and `adminRoutes.js`.
2. **Rebuild web frontend & copy to `online-server/public/`:**
   ```bash
   npm ci --prefix web && npm run build --prefix web
   ```
3. **Deploy `online-server/` to Cloud Run with `--max-instances=1`:**
   - Required because `rooms`, `blockedIps`, `rateLimitBuckets`, `systemConfig`, and `sensitiveWordsCache` are stored in memory.
4. **GCP Console Security Checks (manual once):**
   - Verify the Firebase Web API key (`firebase-applet-config.json`) has **HTTP Referrer & API restrictions** configured in GCP Console → Credentials.
   - *(Optional / Recommended)* Rebuild & publish the updated Android APK so Android Google Sign-In sends the new `state` nonce required by `MobileAuthBridge.tsx` (note: older APKs without `createGoogleAuthState()` will be prompted to update if using Chrome Google login, while email/password login continues working).
5. **Post-Deploy Smoke Checks:**
   - Verify `curl -sI https://ngodukzi-mj.cloud.run/healthz` includes `Strict-Transport-Security`.
   - Verify `curl -s -H "Origin: null" -i https://ngodukzi-mj.cloud.run/api/version` does **not** return `Access-Control-Allow-Origin: null`.
   - Verify `POST /api/shop/buy` and `POST /api/shop/gacha` succeed for a signed-in user and deduct Online crystals atomically in Firestore.
   - Verify `POST /api/profile/sync` ignores spoofed `ownedCosmetics` and returns only Firestore-authoritative cosmetics.
   - Verify `fill_bots` rejects requests before 10 seconds in queue and succeeds after 10 seconds.

