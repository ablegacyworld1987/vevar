import { useCallback, useEffect, useState } from 'react'
import { Vault, type Loaded } from './storage/vault'
import { AppProvider, useApp, type Tab } from './app/state'
import { Lock, Setup } from './app/screens/Gate'
import { Chat } from './app/screens/Chat'
import { Dashboard } from './app/screens/Dashboard'
import { LedgerView } from './app/screens/LedgerView'
import { Reports } from './app/screens/Reports'
import { Settings } from './app/screens/Settings'
import { Badges } from './app/screens/Badges'
import { Budgets } from './app/screens/Budgets'
import { Due } from './app/screens/Due'
import { Goals } from './app/screens/Goals'
import { t, type Lang } from './i18n'

const vault = new Vault()
const AUTO_LOCK_MS = 5 * 60 * 1000

export default function App() {
  const [phase, setPhase] = useState<'loading' | 'setup' | 'locked' | 'ready'>('loading')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const savedLang = (localStorage.getItem('vevar.lang') as Lang | null) ?? 'en'

  useEffect(() => {
    void vault.isSetUp().then((yes) => setPhase(yes ? 'locked' : 'setup'))
  }, [])

  const onUnlock = useCallback((l: Loaded) => {
    localStorage.setItem('vevar.lang', l.settings.lang)
    setLoaded(l)
    setPhase('ready')
  }, [])

  const onLock = useCallback(() => {
    setLoaded(null)
    setPhase('locked')
  }, [])

  if (phase === 'loading') return <div className="gate" />
  if (phase === 'setup') return <Setup vault={vault} onDone={onUnlock} />
  if (phase === 'locked' || !loaded) return <Lock vault={vault} lang={savedLang} onUnlock={onUnlock} />
  return (
    <AppProvider vault={vault} loaded={loaded} onLock={onLock}>
      <Shell />
    </AppProvider>
  )
}

const TABS: { id: Tab; icon: string }[] = [
  { id: 'chat', icon: 'M4 5h16v11H8l-4 4V5Z' },
  { id: 'dashboard', icon: 'M4 13h6v7H4zM14 4h6v16h-6zM4 4h6v6H4z' },
  { id: 'ledger', icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5' },
  { id: 'reports', icon: 'M4 20V10M10 20V4M16 20v-8M21 20H3' },
  { id: 'settings', icon: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2' },
]

function Shell() {
  const { tab, setTab, lang, settings, lock, saveError } = useApp()

  useEffect(() => {
    const root = document.documentElement
    if (settings.theme === 'auto') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', settings.theme)
    root.lang = lang
  }, [settings.theme, lang])

  // Lock after 5 minutes in the background.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onVis = () => {
      if (document.hidden) timer = setTimeout(lock, AUTO_LOCK_MS)
      else clearTimeout(timer)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      clearTimeout(timer)
    }
  }, [lock])

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand nav-brand">
          <div className="brand-mark" aria-hidden>
            V
          </div>
          <span>Vevar</span>
        </div>
        {TABS.map((x) => (
          <button key={x.id} className={`nav-item ${tab === x.id || ((tab === 'badges' || tab === 'budgets' || tab === 'due' || tab === 'goals') && x.id === 'dashboard') ? 'on' : ''}`} aria-current={tab === x.id || ((tab === 'badges' || tab === 'budgets' || tab === 'due' || tab === 'goals') && x.id === 'dashboard') ? 'page' : undefined} onClick={() => setTab(x.id)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path d={x.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            <span>{t(lang, `tab.${x.id}`)}</span>
          </button>
        ))}
      </nav>
      <main className="content">
        {saveError && <div className="banner warn">⚠ {saveError}</div>}
        {tab === 'chat' && <Chat />}
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'ledger' && <LedgerView />}
        {tab === 'reports' && <Reports />}
        {tab === 'settings' && <Settings />}
        {tab === 'badges' && <Badges />}
        {tab === 'budgets' && <Budgets />}
        {tab === 'due' && <Due />}
        {tab === 'goals' && <Goals />}
      </main>
    </div>
  )
}
