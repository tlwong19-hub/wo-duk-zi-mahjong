# 🍎 我毒至打牌 — iOS / iPadOS 安裝指南 (v0.5.0)

本項目同時提供 **原生 iOS App (`.ipa` / Xcode)** 同 **100% 離線 iOS 主畫面 App (PWA)** 兩種方式，同樣支援 iOS 15.0+（iPhone 及 iPad），全程零數據上傳、開飛行模式都可照常打牌及計最優解。

---

## 方法一：免 Mac 免簽名・iPhone 即裝 100% 離線主畫面版（最快）
1. 將 `web/dist` 靜態資料夾放上任何靜態網頁空間（例如 **GitHub Pages**、Cloudflare Pages，或者喺自己電腦開 `npx serve dist` 用同一個 Wi-Fi 打開一次）。
2. 用 iPhone / iPad **Safari** 打開網址。
3. 撳底部 **「分享」圖示** → 揀 **「加入主畫面 (Add to Home Screen)」**。
4. 首次打開後，內置 Service Worker (`sw.js`) 會自動將成套 Rust WASM 引擎、音效同介面完整緩衝落部 iPhone，之後**就算熄 Wi-Fi／開飛行模式都可以 100% 離線全螢幕遊玩**！

---

## 方法二：免 Mac 電腦・用 GitHub Actions 自動雲端打包 `.ipa`（AltStore / SideStore / Sideloadly）
因為 Apple 限制 `.ipa` 必須喺 macOS Xcode 編譯，項目已內置自動雲端打包設定 `.github/workflows/build-ios-ipa.yml`：
1. Push 呢個 repo 上你自己嘅 GitHub（私密 Private Repo 都可以）。
2. 入 GitHub Repo → **Actions** → **Build iOS IPA & Offline PWA** → 撳 **Run workflow**。
3. 等約 3 分鐘，喺 Artifacts 下載 **`HKMahjongLab-iOS-v0.4.0-IPA`**（內含 `HKMahjongLab-v0.4.0.ipa`）。
4. 用 **AltStore**、**SideStore** 或 **Sideloadly** 配合你個人免費 Apple ID 即可裝落 iPhone / iPad！

---

## 方法三：有 Mac 電腦・用 Xcode 直接裝落 iPhone
1. 喺 Mac 打開 Terminal，進入項目目錄執行：
   ```bash
   brew install xcodegen
   cd ios && xcodegen generate
   open HKMahjongLab.xcodeproj
   ```
2. 喺 Xcode 嘅 **Signing & Capabilities** 揀你自己嘅 **Personal Team（免費 Apple ID）**，插線揀你部 iPhone 撳 **Run (▶)** 即可安裝。
