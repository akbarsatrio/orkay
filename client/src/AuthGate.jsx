import { lazy, Suspense, useEffect, useState, useCallback } from 'react'
import { Loader2, Wallet } from 'lucide-react'
import LockScreen from './components/LockScreen.jsx'
import Wordmark from './components/Wordmark.jsx'
import { DataProvider } from './context/DataContext.jsx'
import { AssistantProvider } from './context/AssistantContext.jsx'
import { useUiVersion } from './context/UiVersionContext.jsx'
import App from './App.jsx'
import { checkSession, getToken, clearToken, setOnUnauthorized } from './lib/api.js'

// Tampilan lama hanya diunduh oleh perangkat yang memilihnya.
const LegacyApp = lazy(() => import('./legacy/LegacyApp.jsx'))
const LegacyLockScreen = lazy(() => import('./legacy/components/LockScreen.jsx'))

function Splash({ legacy }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-bg gap-3">
      {legacy ? (
        <div className="h-10 w-10 rounded-xl bg-accent flex items-center justify-center">
          <Wallet size={20} className="text-accent-fg" />
        </div>
      ) : (
        <Wordmark className="h-10 w-auto text-fg" />
      )}
      <Loader2 size={18} className="animate-spin text-muted" />
    </div>
  )
}

export default function AuthGate() {
  const [state, setState] = useState('checking') // checking | locked | unlocked
  const { ui } = useUiVersion()
  const legacy = ui === 'legacy'

  // Saat token ditolak server (401), kunci ulang app
  useEffect(() => {
    setOnUnauthorized(() => {
      clearToken()
      setState('locked')
    })
  }, [])

  useEffect(() => {
    let alive = true
    if (!getToken()) {
      setState('locked')
      return
    }
    checkSession().then((ok) => {
      if (!alive) return
      setState(ok ? 'unlocked' : 'locked')
    })
    return () => { alive = false }
  }, [])

  const handleUnlock = useCallback(() => setState('unlocked'), [])

  if (state === 'checking') return <Splash legacy={legacy} />

  if (state === 'locked') {
    return legacy ? (
      <Suspense fallback={<Splash legacy />}><LegacyLockScreen onUnlock={handleUnlock} /></Suspense>
    ) : (
      <LockScreen onUnlock={handleUnlock} />
    )
  }

  return (
    <DataProvider>
      {legacy ? (
        <Suspense fallback={<Splash legacy />}><LegacyApp /></Suspense>
      ) : (
        <AssistantProvider><App /></AssistantProvider>
      )}
    </DataProvider>
  )
}
