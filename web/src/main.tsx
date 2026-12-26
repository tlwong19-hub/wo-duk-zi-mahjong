import { Component, StrictMode, useEffect, useState } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { MobileAuthBridge } from './components/MobileAuthBridge'
import { TileSheet } from './components/TileSheet'
import { CURRENT_APP_VERSION_NAME, reportAppVisit } from './online'
import './index.css'

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AppErrorBoundary caught:', error, info)
  }
  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            background: '#0f172a',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 36 }}>🀄</div>
          <h2 style={{ margin: 0 }}>畫面發生少少問題</h2>
          <p style={{ color: '#cbd5e1', maxWidth: 420, margin: 0, fontSize: 13 }}>
            {this.state.error.message || '未知錯誤'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: '#facc15',
              color: '#0f172a',
              border: 'none',
              borderRadius: 10,
              padding: '10px 20px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🔄 重新載入返回主頁
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

/** `?mobile_auth=1` runs the APK Google OAuth bridge; `#tiles` shows the tile sheet; anything else the game. */
function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const on = () => setHash(window.location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mobile_auth') !== '1') {
      reportAppVisit(CURRENT_APP_VERSION_NAME)
    }
  }, [])
  if (new URLSearchParams(window.location.search).get('mobile_auth') === '1') {
    return <MobileAuthBridge />
  }
  return hash === '#tiles' ? <TileSheet /> : <App />
}

// Register offline Service Worker on web/iOS PWA (skip inside native Android/iOS WebView wrappers).
if (
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
  window.location.hostname !== 'appassets.local'
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const next = reg.installing
          if (!next) return
          next.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('wo-duk-zi-sw-update'))
            }
          })
        })
      })
      .catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Root />
    </AppErrorBoundary>
  </StrictMode>,
)
