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
