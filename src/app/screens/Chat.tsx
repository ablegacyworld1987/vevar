import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state'
import { answerAsk, latestVersion, personLine, respond, restoreMsg, undo, type AskMsg, type ChatMsg, type TxnMsg } from '../engine'
import { EXAMPLES, t } from '../../i18n'
import { money } from '../format'
import { TxnCard } from '../components/TxnCard'
import { EditSheet } from '../components/EditSheet'

const UNDO_MS = 10_000

export function Chat() {
  const { ledger, messages, lang, apply } = useApp()
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [, tick] = useState(0)
  const endRef = useRef<HTMLDivElement>(null)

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
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t(lang, 'chat.placeholder')}
          aria-label={t(lang, 'chat.placeholder')}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button className="send" disabled={!text.trim()} aria-label={t(lang, 'chat.send')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path d="M3 11.5 20 4l-7.5 17-2.2-7.3L3 11.5Z" fill="currentColor" />
          </svg>
        </button>
      </form>
      {editing && <EditSheet txnId={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Message({ m, onEdit }: { m: ChatMsg; onEdit: (id: string) => void }) {
  const { ledger, lang, apply } = useApp()
  if (m.role === 'user') return <div className="bubble user">{m.text}</div>

  if (m.kind === 'info') return <div className="bubble app">{m.text}</div>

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
  const personIds = [...new Set(live.map((x) => x.personId).filter((x): x is string => !!x))]
  return (
    <div className={`txn-group ${m.undone ? 'undone' : ''}`}>
      {live.map((x) => (
        <TxnCard key={x.id} txn={x} onClick={m.undone ? undefined : () => onEdit(x.id)} />
      ))}
      {!m.undone && personIds.map((pid) => <p key={pid} className="person-line">{personLine(ledger, pid, lang)}</p>)}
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
