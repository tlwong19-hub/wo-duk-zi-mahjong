# Project Handover: `wo-duk-zi-mahjong` (我毒至打牌)

- **Repository:** https://github.com/tlwong19-hub/wo-duk-zi-mahjong
- **Branch / Snapshot HEAD:** `main` @ `3772411` (`v4.3.0`, clean working tree at handover creation)
- **Last Updated:** 2026-12-26

---

## 1. Summary of Work Completed (up to `v4.3.0`)

- **v3.0.0 – v3.5.0 (Online Multiplayer & GM System)**
  - Authoritative WebSocket server on Google Cloud Run (`online-server/server.js`) backed by Firestore and Firebase Auth (Google Sign-In + Android deep-link `wodukzi://auth-callback`).
  - Quick Match (10s auto-ready + bot fill), Private Rooms (10-faan 128/256/512/1024, Paomazai, Taiwan, Riichi presets + custom stake/faan), auto-reconnect with 15s keepalive ping, and mid-game AFK exit handling.
  - Anonymous visit telemetry & superadmin usage analytics dashboard, Online Rename Ticket (1,000 crystals), 30-day VIP (1,000 crystals, includes host kick), Superadmin ban / IP block / grant crystals / highlighted titles / full auto-play.
- **v4.0.0 – v4.2.1 (Content, Visuals, Voice, Audio & Sync)**
  - Crystal Shop expanded to 16 items, 60fps starry gacha + live SSR preview, Online interactive throwable props.
  - 60 Neural Cantonese MP3 voice clips, Three.js 3D Solid-Gold Lucky Cat win FX, Online GM Active Rooms & Live Spectate.
  - Security hardening (legal disclaimer/privacy modal, Firestore rules, SW, Android).
  - Procedural theme BGM + ceramic tile SFX + independent volume sliders + 1.5s AI pacing (waiting for player voice MP3 to finish before AI reply), Profile & PNG share card, Cloud Save Sync, auto update banner, Online recent opponents.
- **v4.3.0 (`3772411`)**
  - Security & UX hardening; removed stale `ios/HKMahjongLab/www/` (~4.6 MB).
  - Synced version to `4.3.0` (build `57`) across `web/package.json`, `online-server/package.json`, `web/public/sw.js` (`wo-duk-zi-mahjong-v4.3.0`), `android/AndroidManifest.xml`, and `ios/HKMahjongLab/Info.plist`.
  - Android WebView updated to `MIXED_CONTENT_COMPATIBILITY_MODE`.
  - Added WhatsApp invite card + live ping, tense BGM (tenpai / low wall), Crucial Turn review (`web/src/crucialTurn.ts`), Squeeze Draw SFX/haptics, custom quick-chat + Admin Soundboard (`web/src/components/AdminSoundboard.tsx`), and native update link fix.
  - Baseline release review documented in `docs/reviews/v4.2.0.md`.

---

## 2. Configuration Overview

| Category | Setting / Value | Source |
| --- | --- | --- |
| **GitHub Repo** | `https://github.com/tlwong19-hub/wo-duk-zi-mahjong` (`main`) | `git remote -v` |
| **GCP / Firebase Project** | `level-runway-s4flp` (`projectNumber: 810976341927`) | `.firebaserc`, `firebase-applet-config.json` |
| **Firestore DB** | `wo-duk-zi-db` (default-deny `firestore.rules`; owner-only `users/{uid}` read, authenticated `leaderboard/{uid}` read, all writes via Cloud Run Admin SDK) | `firestore.rules`, `firebase-blueprint.json` |
| **Firebase Auth / Web App** | `level-runway-s4flp.firebaseapp.com` (appId `1:810976341927:web:2ffe4553658e934c529082`, storageBucket `level-runway-s4flp.firebasestorage.app`) | `firebase-applet-config.json` (note: duplicated in `web/src/firebase-applet-config.json`) |
| **Cloud Run Online Server** | `https://ngodukzi-mj.cloud.run` (overridable via `VITE_ONLINE_URL`; WS `/ws`; `PORT=8080`; ADC auth, no secret key files) | `web/src/online.ts`, `online-server/server.js` |
| **Server Constants** | `TURN_TIMEOUT_MS=15000`, `RECONNECT_GRACE_MS=180000`, `CHECKIN_REWARD=1000` (24h), `VIP_COST=1000` (30d), `MAX_ROOMS=500`, `MAX_WS_PER_IP=10`, `WS_MAX_PAYLOAD_BYTES=32768`, `WS_AUTH_TIMEOUT_MS=20000`, `MAX_CRYSTALS=100000000`, `MAX_PRIVATE_STAKE_MULT=10`, `VERSION_CACHE_TTL_MS=60000` | `online-server/server.js` |
| **Web Frontend** | React `19.2.8`, Three.js `0.188.0`, Firebase `13.5.1`, Vite `8.3.0`, TypeScript `~6.0.2`, Vitest `4.1.12`, Playwright `1.64.1`, version `4.3.0` | `web/package.json` |
| **Service Worker** | `CACHE_NAME = 'wo-duk-zi-mahjong-v4.3.0'` | `web/public/sw.js` |
| **Android** | Package `com.hkmahjong.lab`, `versionCode="57"`, `versionName="4.3.0"`, `minSdk=23`, `targetSdk=35`, deep-link `wodukzi://auth-callback`, `allowBackup="false"` | `android/AndroidManifest.xml` |
| **iOS** | Bundle ID `com.hkmahjong.lab`, iOS `15.0+`, Swift `5.9`; `Info.plist` is `4.3.0` / `57`, while `ios/project.yml` still hardcodes `1.8.0` / `17` | `ios/project.yml`, `ios/HKMahjongLab/Info.plist` |
| **GitHub Actions** | `ci.yml` (Rust + Python tests; passed on `v4.3.0`), `deploy-pages.yml` (offline iOS PWA -> GitHub Pages; passed on `v4.3.0`), `build-ios-ipa.yml` (`macos-latest`; artifact name hardcoded to `v1.8.0`, failed due to runner capacity) | `.github/workflows/` |

---

## 3. Roles & Stream Breakdown

### A. Server / In-Game Roles (`online-server/server.js`, `web/src/online.ts`)
- **Firestore `role` field:**
  - `player` — default regular player.
  - `superadmin` — GM administrator (bypasses IP block, `superadmin_auto_step` auto-play, Active Rooms & Live Spectate, Admin Dashboard, ban/IP-block, grant crystals, assign titles, room kick).
- **VIP status (`vipUntilMs`):** 1,000 crystals for 30 days; grants host/room kick (`canKick = superadmin || authedIsVip`).
- **Highlighted Titles (`VALID_TITLES`):** `''`, `gm` (`[GM]`), `vip` (`[VIP]`), `veteran` (`[資深]`), `champion` (`[雀神]`), `patron` (`[大佬]`).

### B. Engineering / Agent Stream Roles
- **Rust / WASM Engine** (`crates/`, `online-server/wasm/`, `web/src/wasm/`): rules engine, shanten, search, PIMC, neural net inference (dual WASM targets).
- **Python ML Lab** (`python/`, `experiments/`, `models/`, `runs/`): belief/value/policy training, distillation, self-play, rating experiments (see `docs/open-items.md`).
- **Online Backend & Security** (`online-server/`, `firestore.rules`): Cloud Run WS/HTTP API, Firestore transaction economy, permissions & hardening.
- **Web Frontend / UX / Audio / 3D** (`web/`): React UI, Three.js 3D FX, procedural BGM/SFX, PWA/SW.
- **Mobile Packaging & CI/CD** (`android/`, `ios/`, `.github/workflows/`): APK/IPA packaging, WebView security, deep-link auth, GitHub Actions.
- **Release Reviewer** (skill: `wo-duk-zi-release-review`): post-release review after each `vX.Y.Z` push/build.

---

## 4. Pending Items

### High Priority / CI & Builds
1. **iOS CI runner failure:** `Build iOS IPA & Offline PWA` failed on both `v4.2.1` (run `51879219315`) and `v4.3.0` (run `51883059626`) because GitHub-hosted `macos` arm64 runner could not be acquired due to capacity constraints. Re-run when capacity frees up.
2. **Stale hardcoded iOS version:** Update `ios/project.yml` (`MARKETING_VERSION: "1.8.0"`, `CURRENT_PROJECT_VERSION: "17"`) and `.github/workflows/build-ios-ipa.yml` (artifact/IPA filename `v1.8.0`) to read dynamically from `web/package.json` / `Info.plist` (`4.3.0` / `57`).
3. **`v4.3.0` release binaries:** Build and upload `v4.3.0` APK/IPA artifacts (previous Drive uploads go up to `v4.2.1`).

### Security, Config & Quality (`docs/reviews/v4.2.0.md` follow-ups)
4. **Android cleartext config:** `android/res/xml/network_security_config.xml:13` still has `<base-config cleartextTrafficPermitted="true" />`. Tighten to HTTPS-only globally.
5. **Android OAuth deep-link:** Migrate `wodukzi://auth-callback` to verified HTTPS App Links (`autoVerify="true"`) with `state`/PKCE validation and reject query-string tokens.
6. **CI workflow gaps:** Add `web/` (build/lint/test) and `online-server/` checks to `.github/workflows/ci.yml`, add `permissions: contents: read`, and pin GitHub Actions to commit SHAs.
7. **Server dependency audit:** `online-server/` reported 8 moderate transitive vulnerabilities (`uuid < 11.1.1` via `firebase-admin`); full fix requires breaking major bump.
8. **Duplicate Firebase config:** Consolidate `firebase-applet-config.json` (repo root) and `web/src/firebase-applet-config.json` into a single source of truth; verify GCP API key HTTP referrer restrictions.
9. **Verify remaining `v4.2.0` review items on `v4.3.0`:** Run `wo-duk-zi-release-review` on `3772411` and produce `docs/reviews/v4.3.0.md` (check `LanRoomServer` hardening, `.mp3` MIME types, CSP headers, `sw.js` caching, unoptimized `landing-hero.jpg` / `icon-512.png`).

### Legacy Engine / ML Research (`docs/open-items.md`)
10. Belief model tenpai calibration, Task 9 target table bias, Task 18 `belief-v2` / `cnn-distill-v2` default switch decisions.
