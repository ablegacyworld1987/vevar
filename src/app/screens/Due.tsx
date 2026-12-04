import { useApp } from '../state'
import { dueTitle, dueWhen, todayISO, upcoming, type DueItem } from '../engine'
import { t, type Lang } from '../../i18n'
import { dateLabel, money } from '../format'
import { downloadIcs, googleCalendarLink, type CalEvent } from '../calendar'
import { WhatsAppButton } from '../components/WhatsApp'
import type { Ledger } from '../../ledger/ledger'

const tone = (it: DueItem) => (it.kind === 'collect' ? 'tone-lent' : it.kind === 'pay' ? 'tone-out' : '')

/** The calendar event for an item: a one-off for money owed, a repeating event for an EMI or bill. */
function calEvent(ledger: Ledger, it: DueItem, lang: Lang): CalEvent {
  const r = it.recurringId ? ledger.recurring.get(it.recurringId) : undefined
  return {
    uid: it.recurringId ? `rec-${it.recurringId}` : `due-${it.personId}-${it.date}`,
    title: `${dueTitle(ledger, it, lang)} ${money(it.amount, lang)}`,
    date: it.date,
    details: 'Vevar',
    repeat: r ? { freq: r.freq, day: r.day, month: r.month } : undefined,
  }
}

function DueRow({ it, actions }: { it: DueItem; actions?: boolean }) {
  const { ledger, lang } = useApp()
  const today = todayISO()
  const late = it.days < 0
  return (
    <li className="due-row">
      <div className="bar-head">
        <span className="txn-title">{dueTitle(ledger, it, lang)}</span>
        <span className={`num ${tone(it)}`}>{money(it.amount, lang)}</span>
      </div>
      <span className={`small ${late ? 'error' : 'muted'}`}>
        {dateLabel(it.date, lang, today)} · {dueWhen(it.days, lang)}
        {it.kind === 'repeat' && ` · ↻ ${t(lang, 'due.repeatNote')}`}
      </span>
      {actions && (
        <div className="due-actions">
          {it.personId && <WhatsAppButton personId={it.personId} compact />}
          <a className="link" href={googleCalendarLink(calEvent(ledger, it, lang))} target="_blank" rel="noopener noreferrer">
            📅 {t(lang, 'due.google')}
          </a>
          <button className="link" onClick={() => downloadIcs(calEvent(ledger, it, lang), dueTitle(ledger, it, lang))}>
            {t(lang, 'due.ics')}
          </button>
        </div>
      )}
    </li>
  )
}

export function Due() {
  const { ledger, lang, setTab } = useApp()
  const items = upcoming(ledger, todayISO(), 60)
  return (
    <div className="page">
      <button className="link back" onClick={() => setTab('dashboard')}>
        ← {t(lang, 'tab.dashboard')}
      </button>
      <section className="card">
        <span className="label">{t(lang, 'due.title')}</span>
        <p className="muted small">{t(lang, 'due.help')}</p>
        {items.length ? (
          <ul className="list due-list">
            {items.map((it) => (
              <DueRow key={it.key} it={it} actions />
            ))}
          </ul>
        ) : (
          <>
            <strong>{t(lang, 'due.empty')}</strong>
            <p className="muted small">{t(lang, 'due.emptyHelp')}</p>
          </>
        )}
      </section>
    </div>
  )
}

/** Dashboard card: the next few things due. */
export function DueCard() {
  const { ledger, lang, setTab } = useApp()
  const items = upcoming(ledger, todayISO(), 30)
  return (
    <section className="card tappable" onClick={() => setTab('due')}>
      <div className="bar-head">
        <span className="label">{t(lang, 'due.title')}</span>
        <span className="muted small">›</span>
      </div>
      {items.length ? (
        <ul className="list due-list">
          {items.slice(0, 3).map((it) => (
            <DueRow key={it.key} it={it} />
          ))}
        </ul>
      ) : (
        <>
          <strong>{t(lang, 'due.empty')}</strong>
          <p className="muted small">{t(lang, 'due.emptyHelp')}</p>
        </>
      )}
    </section>
  )
}
