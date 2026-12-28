import { useState } from 'react'
import { signInWithGoogleForMobileBridge } from '../firebase'

/**
 * Lightweight OAuth bridge page opened in the system browser (`/?mobile_auth=1`)
 * from the Android APK. Completes Google Sign-In in Chrome (where Google OAuth is
 * allowed) and deep-links the credential straight back into the APK via `wodukzi://auth-callback`.
 */
export function MobileAuthBridge() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null)

  const handleStart = async () => {
    setBusy(true)
    setError(null)
    try {
      const stateParam = new URLSearchParams(window.location.search).get('state')?.trim() || ''
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(stateParam)) {
        throw new Error('缺少有效的安全驗證碼 (state)，請從「我毒至打牌」App 重新點擊 Google 登入。')
      }
      const { idToken, accessToken } = await signInWithGoogleForMobileBridge()
      if (!idToken && !accessToken) {
        throw new Error('未能取得 Google 登入憑證，請重試。')
      }
      const params = new URLSearchParams()
      params.set('state', stateParam)
      if (idToken) params.set('id_token', idToken)
      if (accessToken) params.set('access_token', accessToken)
      const url = `wodukzi://auth-callback#${params.toString()}`
      setCallbackUrl(url)
      window.location.href = url
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(`登入失敗：${msg}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'radial-gradient(circle at top, #1b2838 0%, #0b111a 100%)',
        color: '#f8fafc',
      }}
    >
      <div
        className="lan-card online-card"
        style={{ maxWidth: 420, width: '100%', textAlign: 'center', padding: 24 }}
      >
        <h2 style={{ marginTop: 0 }}>🀄 我毒至打牌 · Google 安全登入</h2>
        <p className="small muted" style={{ marginBottom: 18 }}>
          完成 Google 驗證後會自動跳返「我毒至打牌」App 並登入線上大廳。
        </p>

        {error && (
          <div className="error" style={{ marginBottom: 14, textAlign: 'left' }}>
            {error}
          </div>
        )}

        {!callbackUrl ? (
          <button
            type="button"
            className="primary online-google-btn"
            disabled={busy}
            onClick={handleStart}
          >
            {busy ? '驗證中…' : '🔐 繼續使用 Google 帳號登入'}
          </button>
        ) : (
          <>
            <div className="up" style={{ fontWeight: 700, marginBottom: 14 }}>
              ✅ Google 驗證成功！正在返回 App…
            </div>
            <a
              href={callbackUrl}
              className="primary online-google-btn"
              style={{ display: 'inline-block', textDecoration: 'none', lineHeight: '2.6' }}
            >
              🚀 返回「我毒至打牌」App
            </a>
          </>
        )}
      </div>
    </div>
  )
}
