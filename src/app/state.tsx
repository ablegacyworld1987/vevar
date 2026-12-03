import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Ledger } from '../ledger/ledger'
import type { Loaded, Settings, StoredMessage, Vault } from '../storage/vault'
import type { ChatMsg } from './engine'
import type { Lang } from '../i18n'

export type Tab = 'chat' | 'dashboard' | 'ledger' | 'reports' | 'settings'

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

  const apply = useCallback<AppState['apply']>(
    (fn) => {
      const res = fn()
      const added = res?.messages ?? []
      const next = [...live.current.messages, ...added]
      live.current.messages = next
      setMessages(next)
      setRev((r) => r + 1)
      persist()
    },
    [persist],
  )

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
    () => ({ vault, ledger, messages, settings, lang: settings.lang, rev, tab, setTab, apply, setSettings, replaceAll, lock, saving, saveError }),
    [vault, ledger, messages, settings, rev, tab, apply, setSettings, replaceAll, lock, saving, saveError],
  )
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>
}
