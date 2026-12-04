import { useState } from 'react'
import { useApp } from '../state'
import { PhoneField, WhatsAppButton } from '../components/WhatsApp'
import { describeSchedule, personLine, recurringTitle, todayISO } from '../engine'
import { t } from '../../i18n'
import { dateLabel, money } from '../format'
import { TxnCard, txnAmount } from '../components/TxnCard'
import { EditSheet } from '../components/EditSheet'
import { addContact, contactsSupported, pickContacts } from '../contacts'

type Seg = 'entries' | 'people' | 'accounts' | 'repeating'

export function LedgerView() {
  const { lang } = useApp()
  const [seg, setSeg] = useState<Seg>('entries')
  const [person, setPerson] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  if (person) return <PersonDetail personId={person} onBack={() => setPerson(null)} onEdit={setEditing} editing={editing} closeEdit={() => setEditing(null)} />

  return (
    <div className="page">
      <div className="segmented" role="tablist">
        {(['entries', 'people', 'accounts', 'repeating'] as Seg[]).map((s) => (
          <button key={s} role="tab" aria-selected={seg === s} className={seg === s ? 'on' : ''} onClick={() => setSeg(s)}>
            {t(lang, `ledger.${s}`)}
          </button>
        ))}
      </div>
      {seg === 'entries' && <Entries onEdit={setEditing} />}
      {seg === 'people' && <People onOpen={setPerson} />}
      {seg === 'accounts' && <Accounts />}
      {seg === 'repeating' && <Repeating />}
      {editing && <EditSheet txnId={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Entries({ onEdit }: { onEdit: (id: string) => void }) {
  const { ledger, lang } = useApp()
  const [q, setQ] = useState('')
  const today = todayISO()
  const needle = q.trim().toLowerCase()
  const txns = ledger
    .posted()
    .reverse()
    .filter((x) => !needle || x.memo.toLowerCase().includes(needle) || String(txnAmount(x) / 100).includes(needle))
  const days = new Map<string, typeof txns>()
  for (const x of txns) days.set(x.date, [...(days.get(x.date) ?? []), x])
  return (
    <>
      <input className="search" type="search" placeholder="🔍" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      {[...days.entries()].map(([d, list]) => {
        const spent = list.filter((x) => x.type === 'expense').reduce((s, x) => s + txnAmount(x), 0)
        return (
          <section key={d} className="day">
            <header>
              <span>{dateLabel(d, lang, today)}</span>
              {spent > 0 && <span className="num tone-out">−{money(spent, lang)}</span>}
            </header>
            {list.map((x) => (
              <TxnCard key={x.id} txn={x} onClick={() => onEdit(x.id)} />
            ))}
          </section>
        )
      })}
    </>
  )
}

function AddFromContacts({ onOpen }: { onOpen: (id: string) => void }) {
  const { ledger, lang, apply } = useApp()
  if (!contactsSupported()) return null
  const add = async () => {
    const picked = await pickContacts(true)
    if (!picked.length) return
    let ids: string[] = []
    apply(() => {
      ids = picked.map((c) => addContact(ledger, c).id)
      return { changed: true }
    })
    if (ids.length === 1) onOpen(ids[0])
  }
  return (
    <div className="contacts-add">
      <button className="secondary" onClick={() => void add()}>
        👤 {t(lang, 'contacts.add')}
      </button>
      <span className="muted small">{t(lang, 'contacts.private')}</span>
    </div>
  )
}

function People({ onOpen }: { onOpen: (id: string) => void }) {
  const { ledger, lang } = useApp()
  const people = [...ledger.people.values()].map((p) => ({ p, b: ledger.personBalance(p.id) })).sort((a, b) => Math.abs(b.b.net) - Math.abs(a.b.net))
  if (!people.length)
    return (
      <>
        <p className="muted center">{t(lang, 'ledger.noPeople')}</p>
        <AddFromContacts onOpen={onOpen} />
      </>
    )
  // grand total: what everyone owes you, what you owe, and how many people each side
  const owing = people.filter((x) => x.b.net > 0)
  const owed = people.filter((x) => x.b.net < 0)
  const toYou = owing.reduce((s, x) => s + x.b.net, 0)
  const byYou = owed.reduce((s, x) => s - x.b.net, 0)
  return (
    <>
    <section className="card people-total" aria-label={t(lang, 'ledger.total')}>
      <div className="triple">
        <div>
          <span className="muted small">{t(lang, 'dash.owedToYou')}</span>
          <span className={`num ${toYou ? 'tone-lent' : 'muted'}`}>{money(toYou, lang)}</span>
          <span className="muted small">{t(lang, owing.length === 1 ? 'ledger.onePerson' : 'ledger.nPeople', { n: owing.length })}</span>
        </div>
        <div>
          <span className="muted small">{t(lang, 'dash.youOwe')}</span>
          <span className={`num ${byYou ? 'tone-out' : 'muted'}`}>{money(byYou, lang)}</span>
          <span className="muted small">{t(lang, owed.length === 1 ? 'ledger.onePerson' : 'ledger.nPeople', { n: owed.length })}</span>
        </div>
        <div>
          <span className="muted small">{t(lang, 'ledger.net')}</span>
          <span className={`num ${toYou - byYou > 0 ? 'tone-lent' : toYou - byYou < 0 ? 'tone-out' : ''}`}>{money(Math.abs(toYou - byYou), lang)}</span>
          <span className="muted small">{t(lang, toYou - byYou >= 0 ? 'ledger.netToYou' : 'ledger.netByYou')}</span>
        </div>
      </div>
      <p className="muted small people-count">{t(lang, 'ledger.peopleCount', { open: owing.length + owed.length, all: people.length })}</p>
    </section>
    <AddFromContacts onOpen={onOpen} />
    <ul className="list">
      {people.map(({ p, b }) => (
        <li key={p.id}>
          <button className="list-row" onClick={() => onOpen(p.id)}>
            <span className="avatar" aria-hidden>
              {p.name.charAt(0).toUpperCase()}
            </span>
            <span className="grow">
              <span className="txn-title">{p.name}</span>
              <span className="txn-sub">{personLine(ledger, p.id, lang)}</span>
            </span>
            <span className={`num ${b.net > 0 ? 'tone-lent' : b.net < 0 ? 'tone-out' : 'muted'}`}>{money(Math.abs(b.net), lang)}</span>
          </button>
        </li>
      ))}
    </ul>
    </>
  )
}

function PersonDetail(props: { personId: string; onBack: () => void; onEdit: (id: string) => void; editing: string | null; closeEdit: () => void }) {
  const { ledger, lang, settings, apply } = useApp()
  const p = ledger.people.get(props.personId)!
  const txns = ledger.posted().filter((x) => ledger.txnPeople(x).includes(p.id))
  const recvId = ledger.personAccount(p.id, 'receivable').id
  const payId = ledger.personAccount(p.id, 'payable').id
  let running = 0
  const rows = txns.map((x) => {
    for (const l of x.lines) {
      if (l.accountId === recvId) running += l.amount
      if (l.accountId === payId) running += l.amount
    }
    return { x, running }
  })
  const share = async () => {
    const lines = [
      `Vevar — ${p.name}`,
      ...rows.map(({ x, running: r }) => `${x.date}  ${t('en', `type.${x.type}`)}  ${money(txnAmount(x), 'en')}  → ${money(r, 'en')}`),
      personLine(ledger, p.id, 'en'),
    ]
    const text = lines.join('\n')
    if (navigator.share) await navigator.share({ text }).catch(() => undefined)
    else await navigator.clipboard?.writeText(text)
  }
  return (
    <div className="page">
      <button className="link back" onClick={props.onBack}>
        ← {t(lang, 'ledger.people')}
      </button>
      <section className="hero card">
        <span className="label">{p.name}</span>
        <span className="hero-amount small-hero">{personLine(ledger, p.id, lang)}</span>
        <WhatsAppButton personId={p.id} />
        <button className="secondary" onClick={share}>
          {t(lang, 'ledger.share')}
        </button>
      </section>
      {ledger.personBalance(p.id).net !== 0 && (
        <section className="card">
          <label className="field">
            <span>{t(lang, 'due.date')}</span>
            <div className="due-field">
              <input
                type="date"
                value={p.due ?? ''}
                onChange={(e) =>
                  apply(() => {
                    ledger.setPersonDue(p.id, e.target.value || undefined)
                    return { changed: true }
                  })
                }
              />
              {p.due && (
                <button
                  className="link"
                  onClick={() =>
                    apply(() => {
                      ledger.setPersonDue(p.id, undefined)
                      return { changed: true }
                    })
                  }
                >
                  {t(lang, 'due.clear')}
                </button>
              )}
            </div>
            <span className="muted small">{t(lang, 'due.dateHint')}</span>
          </label>
        </section>
      )}
      <section className="card">
        <PhoneField personId={p.id} />
        {ledger.personBalance(p.id).net !== 0 && <p className="muted small">{t(lang, 'wa.note')}</p>}
        {ledger.personBalance(p.id).net > 0 && !settings.upiId && <p className="muted small">{t(lang, 'wa.addUpi')}</p>}
      </section>
      <span className="label">{t(lang, 'ledger.loans')}</span>
      {[...rows].reverse().map(({ x, running: r }) => (
        <div key={x.id} className="with-running">
          <TxnCard txn={x} onClick={() => props.onEdit(x.id)} />
          <span className={`running num ${r > 0 ? 'tone-lent' : r < 0 ? 'tone-out' : 'muted'}`}>
            {t(lang, 'ledger.balance')}: {money(r, lang)}
          </span>
        </div>
      ))}
      {props.editing && <EditSheet txnId={props.editing} onClose={props.closeEdit} />}
    </div>
  )
}

function Accounts() {
  const { ledger, lang } = useApp()
  return (
    <ul className="list">
      {ledger.moneyAccounts().map((a) => (
        <li key={a.id} className="list-row static">
          <span className="grow">
            <span className="txn-title">{a.name}</span>
            <span className="txn-sub">{t(lang, `sub.${a.subtype ?? 'bank'}`)}</span>
          </span>
          <span className={`num ${a.kind === 'liability' ? 'tone-out' : ''}`}>{money(ledger.balance(a.id), lang)}</span>
        </li>
      ))}
    </ul>
  )
}


function Repeating() {
  const { ledger, lang, apply } = useApp()
  const today = todayISO()
  const rules = [...ledger.recurring.values()].sort((a, b) => Number(b.active) - Number(a.active) || a.next.localeCompare(b.next))
  if (!rules.length) return <p className="muted center">{t(lang, 'rec.none')}</p>
  return (
    <ul className="list">
      {rules.map((r) => {
        const what = recurringTitle(ledger, r, lang)
        const out = r.intent.type === 'expense'
        return (
          <li key={r.id} className={`list-row static repeating ${r.active ? '' : 'paused'}`}>
            <span className="avatar" aria-hidden>
              ↻
            </span>
            <span className="grow">
              <span className="txn-title">{what}</span>
              <span className="txn-sub">{describeSchedule(r, lang)}</span>
              <span className="txn-sub">{r.active ? t(lang, 'rec.next', { date: dateLabel(r.next, lang, today) }) : t(lang, 'rec.paused')}</span>
              <span className="rec-actions">
                <button
                  className="link"
                  onClick={() =>
                    apply(() => {
                      ledger.setRecurringActive(r.id, !r.active, today)
                      return { changed: true }
                    })
                  }
                >
                  {r.active ? t(lang, 'rec.pause') : t(lang, 'rec.resume')}
                </button>
                <button
                  className="link danger-link"
                  onClick={() => {
                    if (!confirm(t(lang, 'rec.deleteConfirm', { what }))) return
                    apply(() => {
                      ledger.removeRecurring(r.id)
                      return { changed: true }
                    })
                  }}
                >
                  {t(lang, 'rec.delete')}
                </button>
              </span>
            </span>
            <span className={`num ${out ? 'tone-out' : r.intent.type === 'income' ? 'tone-in' : ''}`}>
              {out ? '−' : r.intent.type === 'income' ? '+' : ''}
              {money(r.intent.amount, lang)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
