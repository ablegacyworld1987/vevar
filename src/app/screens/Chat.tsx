import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state'
import { answerAsk, joinNames, latestVersion, personLine, respond, restoreMsg, undo, type AskMsg, type ChatMsg, type TxnMsg } from '../engine'
import { EXAMPLES, t } from '../../i18n'
import { money } from '../format'
import { TxnCard } from '../components/TxnCard'
import { EditSheet } from '../components/EditSheet'
import { PhotoPicker } from '../components/Receipt'
import { WhatsAppButton } from '../components/WhatsApp'
import { BackupBanner } from '../components/BackupBanner'
import { shrinkPhoto } from '../photo'
import { addContact, contactsSupported, pickContacts } from '../contacts'
import { BADGE_ICONS, type BadgeId } from '../badges'
import { allowCloud, cloudAllowed, listen, voiceMode, voiceSupported, type Listening } from '../voice'

const UNDO_MS = 10_000

export function Chat() {
  const { vault, ledger, messages, lang, apply } = useApp()
  const [text, setText] = useState('')
  /** A receipt photo picked before typing; it goes on the next entry this chat adds. Kept in memory until then. */
  const [pending, setPending] = useState<{ blob: Blob; url: string; since: number } | null>(null)
  const [shrinking, setShrinking] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [, tick] = useState(0)
  const endRef = useRef<HTMLDivElement>(null)
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const recRef = useRef<Listening | null>(null)
  const canVoice = voiceSupported()

  useEffect(() => () => recRef.current?.stop(), [])

  const startVoice = async () => {
    setVoiceNote('')
    const mode = await voiceMode(lang)
    if (!mode) return setVoiceNote(t(lang, 'voice.unsupported'))
    if (mode === 'cloud' && !cloudAllowed()) {
      if (!confirm(t(lang, 'voice.cloudConfirm'))) return
      allowCloud()
    }
    if (mode === 'cloud' && !navigator.onLine) return setVoiceNote(t(lang, 'voice.offline'))
    setText('')
    setListening(true)
    recRef.current = listen(
      lang,
      mode === 'local',
      (heard) => setText(heard),
      (error) => {
        recRef.current = null
        setListening(false)
        if (error === 'not-allowed' || error === 'service-not-allowed') setVoiceNote(t(lang, 'voice.denied'))
        else if (error === 'network') setVoiceNote(t(lang, 'voice.offline'))
        else if (error) setVoiceNote(t(lang, 'voice.failed'))
      },
    )
  }
  const stopVoice = () => recRef.current?.stop()

  /** Adds the picked contacts as people (with their numbers) and puts their names in the message box. */
  const pickPeople = async () => {
    const picked = await pickContacts(true)
    if (!picked.length) return
    let names: string[] = []
    apply(() => {
      names = picked.map((c) => addContact(ledger, c).name)
      return { changed: true }
    })
    setText((old) => `${old.trim()} ${joinNames(names, lang)} `.trimStart())
    inputRef.current?.focus()
  }
  const inputRef = useRef<HTMLInputElement>(null)

  const pickPhoto = async (file: File) => {
    setShrinking(true)
    const blob = await shrinkPhoto(file)
    setShrinking(false)
    setPending((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return { blob, url: URL.createObjectURL(blob), since: messages.length }
    })
  }
  const dropPhoto = () =>
    setPending((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return null
    })

  // Attach the waiting photo to the first entry added after the user's next message (directly or after a question).
  useEffect(() => {
    if (!pending) return
    const tail = messages.slice(pending.since)
    const u = tail.findIndex((m) => m.role === 'user')
    if (u < 0) return
    const msg = tail.slice(u).find((m): m is TxnMsg => m.role === 'app' && m.kind === 'txn' && !m.undone && m.txnIds.length > 0)
    if (!msg) return
    const { blob, url } = pending
    setPending(null)
    URL.revokeObjectURL(url)
    vault
      .putReceipt(blob)
      .then((id) =>
        apply(() => {
          ledger.setReceipt(msg.txnIds[0], id)
          return { changed: true }
        }),
      )
      .catch(() => setVoiceNote(t(lang, 'receipt.failed')))
  }, [messages, pending, vault, ledger, apply, lang])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  // Re-render once a second while an Undo countdown is visible.
  const newest = [...messages].reverse().find((m): m is TxnMsg => m.role === 'app' && m.kind === 'txn')
  const counting = newest && !newest.undone && Date.now() - Date.parse(newest.at) < UNDO_MS
  useEffect(() => {
    if (!counting) return
    const id = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(id)
  }, [counting])

  const send = (raw: string) => {
    const s = raw.trim()
    if (!s) return
    setText('')
    apply(() => {
      const user: ChatMsg = { id: crypto.randomUUID(), at: new Date().toISOString(), role: 'user', text: s }
      const turn = respond(ledger, [...messages, user], s, lang)
      return { changed: turn.changed, messages: [user, ...turn.messages] }
    })
  }

  return (
    <div className="chat">
      <BackupBanner className="chat-banner" />
      <div className="chat-scroll" role="log" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>{t(lang, 'chat.empty')}</p>
            <div className="chips">
              {EXAMPLES[lang].map((ex) => (
                <button key={ex} className="chip" onClick={() => send(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <Message key={m.id} m={m} onEdit={setEditing} />
        ))}
        <div ref={endRef} />
      </div>
      {(listening || voiceNote) && (
        <p className={`voice-note ${listening ? 'on' : ''}`} role="status">
          {listening ? t(lang, 'voice.listening') : voiceNote}
        </p>
      )}
      {pending && (
        <div className="receipt-pending" role="status">
          <img src={pending.url} alt="" />
          <span>{t(lang, 'receipt.pending')}</span>
          <button type="button" className="link" onClick={dropPhoto} aria-label={t(lang, 'receipt.discard')}>
            ✕
          </button>
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <PhotoPicker className={`send cam ${pending ? 'ready' : ''}`} label={t(lang, 'receipt.attach')} onPick={(f) => void pickPhoto(f)} disabled={shrinking || listening}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </PhotoPicker>
        {contactsSupported() && (
          <button type="button" className="send cam" onClick={() => void pickPeople()} disabled={listening} aria-label={t(lang, 'contacts.chat')} title={t(lang, 'contacts.chat')}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M4.8 19.5c1.2-3.3 3.9-5 7.2-5s6 1.7 7.2 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setVoiceNote('')
          }}
          readOnly={listening}
          placeholder={t(lang, pending ? 'receipt.prompt' : 'chat.placeholder')}
          aria-label={t(lang, 'chat.placeholder')}
          enterKeyHint="send"
          autoComplete="off"
        />
        {listening ? (
          <button type="button" className="send mic on" onClick={stopVoice} aria-label={t(lang, 'voice.stop')}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
            </svg>
          </button>
        ) : canVoice && !text.trim() ? (
          <button type="button" className="send mic" onClick={startVoice} aria-label={t(lang, 'voice.start')}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" fill="currentColor" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        ) : (
          <button className="send" disabled={!text.trim()} aria-label={t(lang, 'chat.send')}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path d="M3 11.5 20 4l-7.5 17-2.2-7.3L3 11.5Z" fill="currentColor" />
            </svg>
          </button>
        )}
      </form>
      {editing && <EditSheet txnId={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Message({ m, onEdit }: { m: ChatMsg; onEdit: (id: string) => void }) {
  const { ledger, lang, apply } = useApp()
  if (m.role === 'user') return <div className="bubble user">{m.text}</div>

  if (m.kind === 'info')
    return (
      <div className="bubble app">
        {m.text}
        {m.wa && ledger.people.has(m.wa) && <WhatsAppButton personId={m.wa} compact />}
      </div>
    )

  if (m.kind === 'badge') return <BadgeBubble id={m.badge} />

  if (m.kind === 'answer')
    return (
      <div className="bubble app answer">
        <p>{m.text}</p>
        {m.rows && m.rows.length > 0 && (
          <ul className="rows">
            {m.rows.map((r) => (
              <li key={r.label}>
                <span>{r.label}</span>
                <span className="num">{money(r.amount, lang)}</span>
              </li>
            ))}
          </ul>
        )}
        {m.txnIds && m.txnIds.length > 0 && <p className="muted small">{t(lang, 'q.entries', { n: m.txnIds.length })}</p>}
      </div>
    )

  if (m.kind === 'ask') return <AskCard m={m} />

  // transaction card(s)
  const live = m.txnIds.map((id) => latestVersion(ledger, id) ?? ledger.txns.get(id)).filter((x) => x !== undefined)
  const fresh = Date.now() - Date.parse(m.at) < UNDO_MS
  const left = Math.max(0, Math.ceil((UNDO_MS - (Date.now() - Date.parse(m.at))) / 1000))
  const personIds = [...new Set(live.flatMap((x) => ledger.txnPeople(x)))]
  const shared = live.some((x) => x.split)
  return (
    <div className={`txn-group ${m.undone ? 'undone' : ''}`}>
      {live.map((x) => (
        <TxnCard key={x.id} txn={x} onClick={m.undone ? undefined : () => onEdit(x.id)} />
      ))}
      {!m.undone &&
        personIds.map((pid) => (
          <p key={pid} className="person-line">
            {personLine(ledger, pid, lang)}
            {shared && ledger.personBalance(pid).net > 0 && <WhatsAppButton personId={pid} compact />}
          </p>
        ))}
      <div className="txn-actions">
        {m.undone ? (
          <>
            <span className="muted">{t(lang, 'chat.removed')}</span>
            <button className="link" onClick={() => apply(() => restoreMsg(ledger, m, lang))}>
              {t(lang, 'chat.restore')}
            </button>
          </>
        ) : fresh ? (
          <button className="link" onClick={() => apply(() => undo(ledger, m, lang))}>
            {t(lang, 'chat.undo')} · {left}s
          </button>
        ) : (
          live.length === 1 && (
            <button className="link" onClick={() => onEdit(live[0].id)}>
              {t(lang, 'chat.edit')}
            </button>
          )
        )}
      </div>
    </div>
  )
}

function BadgeBubble({ id }: { id: string }) {
  const { lang, setTab } = useApp()
  return (
    <div className="bubble app badge-msg">
      <span className="badge-msg-icon" aria-hidden>
        {BADGE_ICONS[id as BadgeId] ?? '🏅'}
      </span>
      <span className="grow">
        <span className="badge-msg-kicker">{t(lang, 'badges.new')}</span>
        <strong>{t(lang, `badge.${id}.name`)}</strong>
        <span className="muted small">{t(lang, `badge.${id}.desc`)}</span>
        <button className="link" onClick={() => setTab('badges')}>
          {t(lang, 'badges.seeAll')}
        </button>
      </span>
    </div>
  )
}

function AskCard({ m }: { m: AskMsg }) {
  const { ledger, lang, apply } = useApp()
  return (
    <div className="bubble app ask">
      <p>{t(lang, `ask.${m.reason}`, m.vars)}</p>
      <div className="chips">
        {m.options.map((o) => (
          <button
            key={o}
            className={`chip ${m.resolved === o ? 'on' : ''}`}
            disabled={!!m.resolved}
            onClick={() => apply(() => answerAsk(ledger, m, o, lang))}
          >
            {t(lang, `opt.${o}`, m.vars)}
          </button>
        ))}
      </div>
    </div>
  )
}
