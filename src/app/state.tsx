import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Ledger } from '../ledger/ledger'
import type { Loaded, Settings, StoredMessage, Vault } from '../storage/vault'
import { dueDigest, runRecurring, type BadgeMsg, type ChatMsg } from './engine'
import { badges } from './badges'
import type { Lang } from '../i18n'

export type Tab = 'chat' | 'dashboard' | 'ledger' | 'reports' | 'settings' | 'badges' | 'budgets' | 'due' | 'goals'

interface AppState {
  vault: Vault
  ledger: Ledger
  messages: ChatMsg[]
  settings: Settings
  lang: Lang
  /** Bumps on every change so views re-read the ledger. */
  rev: number
  tab: Tab
  setTab: (t: Tab) => void
  /** Runs a change against the ledger/messages, then saves it encrypted. */
  apply: (fn: () => { changed: boolean; messages?: ChatMsg[] } | void) => void
  setSettings: (s: Settings) => void
  /** Posts a chat message for any badge earned since the last check. */
  checkBadges: () => void
  replaceAll: (l: Loaded) => void
  lock: () => void
  saving: boolean
  saveError: string | null
}

const Ctx = createContext<AppState | null>(null)

export function useApp(): AppState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

export function AppProvider(props: { vault: Vault; loaded: Loaded; onLock: () => void; children: ReactNode }) {
  const { vault, onLock } = props
  const [ledger, setLedger] = useState(props.loaded.ledger)
  const [messages, setMessages] = useState<ChatMsg[]>(props.loaded.messages as unknown as ChatMsg[])
  const [settings, setSettingsState] = useState(props.loaded.settings)
  const [rev, setRev] = useState(0)
  const [tab, setTab] = useState<Tab>('chat')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const chain = useRef(Promise.resolve())
  const live = useRef({ ledger, messages, settings })
  live.current = { ledger, messages, settings }

  const persist = useCallback(() => {
    setSaving(true)
    chain.current = chain.current
      .then(() => {
        const { ledger: l, messages: m, settings: s } = live.current
        return vault.save(l, m as unknown as StoredMessage[], s)
      })
      .then(() => setSaveError(null))
      .catch((e: unknown) => setSaveError(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false))
  }, [vault])

  const checkBadges = useCallback(() => {
    void vault.lastBackupAt().then((backupAt) => {
      const { ledger: l, messages: m, settings: s } = live.current
      const userTexts = m.flatMap((x) => (x.role === 'user' ? [x.text] : []))
      const seen = new Set(s.seenBadges ?? [])
      const fresh = badges({ ledger: l, userTexts, backedUp: !!backupAt }).filter((b) => b.earned && !seen.has(b.id))
      if (!fresh.length) return
      const at = new Date().toISOString()
      const added: BadgeMsg[] = fresh.map((b) => ({ id: crypto.randomUUID(), at, role: 'app', kind: 'badge', badge: b.id }))
      const nextMessages = [...live.current.messages, ...added]
      const nextSettings = { ...live.current.settings, seenBadges: [...seen, ...fresh.map((b) => b.id)] }
      live.current.messages = nextMessages
      live.current.settings = nextSettings
      setMessages(nextMessages)
      setSettingsState(nextSettings)
      persist()
    })
  }, [vault, persist])

  const apply = useCallback<AppState['apply']>(
    (fn) => {
      const res = fn()
      const added = res?.messages ?? []
      const next = [...live.current.messages, ...added]
      live.current.messages = next
      setMessages(next)
      setRev((r) => r + 1)
      persist()
      if (res?.changed || added.length) checkBadges()
    },
    [persist, checkBadges],
  )

  // Post repeating entries that came due: when the book opens, and whenever the app comes back into view.
  useEffect(() => {
    const run = () => {
      const { ledger: l, settings: s } = live.current
      if ([...l.recurring.values()].some((r) => r.active)) apply(() => runRecurring(l, s.lang))
      const due = dueDigest(l, s.lang, live.current.messages)
      if (due.messages.length) apply(() => due)
    }
    run()
    const onVisible = () => {
      if (!document.hidden) run()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [apply])

  const setSettings = useCallback(
    (s: Settings) => {
      live.current.settings = s
      setSettingsState(s)
      persist()
    },
    [persist],
  )

  const replaceAll = useCallback((l: Loaded) => {
    live.current = { ledger: l.ledger, messages: l.messages as unknown as ChatMsg[], settings: l.settings }
    setLedger(l.ledger)
    setMessages(l.messages as unknown as ChatMsg[])
    setSettingsState(l.settings)
    setRev((r) => r + 1)
  }, [])

  const lock = useCallback(() => {
    void chain.current.then(() => {
      vault.lock()
      onLock()
    })
  }, [vault, onLock])

  const value = useMemo<AppState>(
    () => ({ vault, ledger, messages, settings, lang: settings.lang, rev, tab, setTab, apply, setSettings, checkBadges, replaceAll, lock, saving, saveError }),
    [vault, ledger, messages, settings, rev, tab, apply, setSettings, checkBadges, replaceAll, lock, saving, saveError],
  )
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>
}
