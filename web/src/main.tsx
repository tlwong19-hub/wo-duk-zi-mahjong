import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { MobileAuthBridge } from './components/MobileAuthBridge'
import { TileSheet } from './components/TileSheet'
import { CURRENT_APP_VERSION_NAME, reportAppVisit } from './online'
import './index.css'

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
    <Root />
  </StrictMode>,
)
