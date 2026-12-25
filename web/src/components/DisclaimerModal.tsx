interface Props {
  onClose: () => void
}

/**
 * Legal Disclaimer, Non-Gambling Notice, AI Calculator Notice, and Privacy Policy modal.
 */
export function DisclaimerModal({ onClose }: Props) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="免責聲明與私隱條款"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 560, maxHeight: '85dvh', overflowY: 'auto', textAlign: 'left' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>⚖️ 免責聲明與私隱條款</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉">
            ✕
          </button>
        </div>

        <div className="small" style={{ lineHeight: 1.65, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section>
            <h3 style={{ margin: '0 0 4px', fontSize: '0.95rem', color: '#fde047' }}>
              1. 非真實賭博與虛擬籌碼聲明
            </h3>
            <p style={{ margin: 0 }}>
              「我毒至打牌」僅供娛樂、麻雀計數及牌技練習之用。程式內所有「鑽石／水晶」、積分、牌章標籤（如「20蚊／40蚊」、「點5」等）及 VIP 稱號均屬<strong>純虛擬遊戲數值</strong>，<strong>不可兌換任何現金、實物或有價財產</strong>。本程式不提供、亦不協助任何真實金錢賭博、代收代付或下注活動。
            </p>
          </section>

          <section>
            <h3 style={{ margin: '0 0 4px', fontSize: '0.95rem', color: '#fde047' }}>
              2. AI 計算器與相機辨識免責
            </h3>
            <p style={{ margin: 0 }}>
              單機 AI 建議、實戰計算器及相機辨識結果僅供牌技學習參考，不保證於所有光線、牌型或規則下皆 100% 準確。用戶須自行承擔使用結果，且不得將本程式用於違反任何第三方平台或賽事規則之行為。
            </p>
          </section>

          <section>
            <h3 style={{ margin: '0 0 4px', fontSize: '0.95rem', color: '#fde047' }}>
              3. 私隱聲明與資料收集範圍
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong>單機對戰／實戰計算器／相機掃牌</strong>：牌局運算與 TFLite 相機辨識完全於本機離線執行，<strong>不會上傳相片或單機手牌</strong>。
              </li>
              <li>
                <strong>LAN 區域網聯機</strong>：僅於同一 Wi-Fi 內網裝置之間傳送牌局狀態，不經互聯網伺服器。
              </li>
              <li>
                <strong>Online 線上對戰</strong>：登入後會經 Google Firebase Auth 及 Google Cloud Run／Firestore（海外雲端伺服器）儲存你的帳號 UID、顯示暱稱、虛擬鑽石餘額、勝場／局數、外觀設定及最近登入 IP（僅用於防作弊、濫用防護與違規封鎖）。排行榜僅顯示暱稱、稱號與虛擬戰績，不會公開電郵或 IP。
              </li>
              <li>
                <strong>匿名使用量統計</strong>：開啟程式時會發送匿名裝置隨機 ID、平台類型（Web / Android / iOS）及版本號作活躍度與穩定性統計，不含任何個人身份資料。
              </li>
            </ul>
          </section>

          <section>
            <h3 style={{ margin: '0 0 4px', fontSize: '0.95rem', color: '#fde047' }}>
              4. 帳號管理、資料查詢與刪除
            </h3>
            <p style={{ margin: 0 }}>
              為維護公平對戰環境，管理員有權對作弊、惡意刷屏或濫用系統之帳號／IP 實施封鎖。如欲查詢或要求永久刪除你的 Online 帳號及相關 Firestore 紀錄，請透過 GitHub 專案頁（<code>tlwong19-hub/wo-duk-zi-mahjong</code>）提交刪除要求。
            </p>
          </section>
        </div>

        <div style={{ marginTop: 16, textAlign: 'right' }}>
          <button type="button" className="primary" onClick={onClose}>
            明白並關閉
          </button>
        </div>
      </div>
    </div>
  )
}
