import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { MobileAuthBridge } from './components/MobileAuthBridge'
import { TileSheet } from './components/TileSheet'
import { reportAppVisit } from './online'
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
      reportAppVisit('3.1.0')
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
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
