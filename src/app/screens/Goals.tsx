import { useState } from 'react'
import { useApp } from '../state'
import { goalStatuses, todayISO, type GoalStatus } from '../engine'
import { t, type Lang } from '../../i18n'
import { dateLabel, money, parseAmount } from '../format'
import type { Ledger } from '../../ledger/ledger'

function GoalBar({ s, lang }: { s: GoalStatus; lang: Lang }) {
  const today = todayISO()
  return (
    <>
      <div className={`bar budget-bar goal-bar ${s.left === 0 ? 'done' : ''}`} aria-hidden>
        <div style={{ width: `${Math.max(3, s.pct)}%` }} />
      </div>
      <div className="bar-head small">
        <span className="muted">
          {money(s.saved, lang)} / {money(s.target, lang)} · {s.pct}%
        </span>
        <span className={s.late ? 'error' : 'muted'}>
          {s.left === 0
            ? `🎉 ${t(lang, 'goals.reached')}`
            : s.late
              ? t(lang, 'goals.lateShort')
              : s.perMonth
                ? t(lang, 'goals.perMonth', { amount: money(s.perMonth, lang), date: dateLabel(s.deadline!, lang, today) })
                : s.deadline
                  ? dateLabel(s.deadline, lang, today)
                  : ''}
        </span>
      </div>
    </>
  )
}

/** Money set aside across all goals. */
export function setAside(ledger: Ledger): number {
  let s = 0
  for (const g of ledger.goals.values()) s += ledger.goalSaved(g.id)
  return s
}

type Panel = { id: string; mode: 'add' | 'take' | 'edit' } | null

export function Goals() {
  const { ledger, lang, setTab } = useApp()
  const [panel, setPanel] = useState<Panel>(null)
  const list = goalStatuses(ledger, todayISO())
  const toggle = (id: string, mode: 'add' | 'take' | 'edit') => setPanel(panel?.id === id && panel.mode === mode ? null : { id, mode })
  return (
    <div className="page">
      <button className="link back" onClick={() => setTab('dashboard')}>
        ← {t(lang, 'tab.dashboard')}
      </button>
      <section className="card">
        <span className="label">{t(lang, 'goals.title')}</span>
        <p className="muted small">{t(lang, 'goals.help')}</p>
        {list.length > 0 && <p className="small">{t(lang, 'goals.setAside', { amount: money(setAside(ledger), lang) })}</p>}
      </section>
      {list.map((s) => (
        <section key={s.id} className="card goal-card">
          <div className="bar-head">
            <strong>{s.name}</strong>
            <span className="num">{money(s.saved, lang)}</span>
          </div>
          <GoalBar s={s} lang={lang} />
          <div className="goal-actions">
            <button className={panel?.id === s.id && panel.mode === 'add' ? 'primary' : 'secondary'} onClick={() => toggle(s.id, 'add')}>
              {t(lang, 'goals.add')}
            </button>
            <button className="link" onClick={() => toggle(s.id, 'take')} disabled={s.saved === 0}>
              {t(lang, 'goals.take')}
            </button>
            <span className="spacer" />
            <button className="link" onClick={() => toggle(s.id, 'edit')}>
              {t(lang, 'goals.edit')}
            </button>
          </div>
          {panel?.id === s.id && panel.mode !== 'edit' && <MoveForm s={s} out={panel.mode === 'take'} onDone={() => setPanel(null)} />}
          {panel?.id === s.id && panel.mode === 'edit' && <EditForm s={s} onDone={() => setPanel(null)} />}
        </section>
      ))}
      <NewGoal empty={!list.length} />
    </div>
  )
}

/** Add money to a goal, or take it out, from or to one of the user's accounts. */
function MoveForm({ s, out, onDone }: { s: GoalStatus; out: boolean; onDone: () => void }) {
  const { ledger, lang, apply } = useApp()
  const accounts = ledger.moneyAccounts().filter((a) => a.kind === 'asset')
  const [amount, setAmount] = useState(out ? '' : s.perMonth ? String(s.perMonth / 100) : '')
  const [acc, setAcc] = useState((accounts.find((a) => a.subtype === 'bank') ?? accounts.find((a) => a.subtype === 'upi') ?? accounts[0])?.id ?? '')
  const [err, setErr] = useState('')
  const goal = ledger.goals.get(s.id)!
  const go = () => {
    const amt = parseAmount(amount)
    if (!amt) return setErr(t(lang, 'edit.amount'))
    if (out && amt > s.saved) return setErr(t(lang, 'goal.notEnough', { name: s.name, saved: money(s.saved, lang) }))
    try {
      apply(() => {
        ledger.post({ type: 'transfer', amount: amt, date: todayISO(), memo: s.name, fromId: out ? goal.accountId : acc, toId: out ? acc : goal.accountId })
        return { changed: true }
      })
      onDone()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <div className="goal-form">
      <div className="row2">
        <label className="field">
          <span>{t(lang, 'goals.amount')}</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>{t(lang, out ? 'goals.to' : 'goals.from')}</span>
          <select value={acc} onChange={(e) => setAcc(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {money(ledger.balance(a.id), lang)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {err && <p className="error small">{err}</p>}
      <button className="primary" onClick={go}>
        {t(lang, out ? 'goals.take' : 'goals.add')}
      </button>
    </div>
  )
}

function EditForm({ s, onDone }: { s: GoalStatus; onDone: () => void }) {
  const { ledger, lang, apply } = useApp()
  const [name, setName] = useState(s.name)
  const [target, setTarget] = useState(String(s.target / 100))
  const [deadline, setDeadline] = useState(s.deadline ?? '')
  const [err, setErr] = useState('')
  const save = () => {
    const amt = parseAmount(target)
    if (!amt) return setErr(t(lang, 'goals.target'))
    try {
      apply(() => {
        ledger.updateGoal(s.id, { name, target: amt, deadline: deadline || null })
        return { changed: true }
      })
      onDone()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const remove = () => {
    try {
      apply(() => {
        ledger.removeGoal(s.id)
        return { changed: true }
      })
      onDone()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <div className="goal-form">
      <GoalFields lang={lang} name={name} setName={setName} target={target} setTarget={setTarget} deadline={deadline} setDeadline={setDeadline} />
      {err && <p className="error small">{err}</p>}
      <div className="sheet-actions">
        <button className="danger" onClick={remove} disabled={s.saved > 0} title={s.saved > 0 ? t(lang, 'goals.deleteHelp') : undefined}>
          {t(lang, 'goals.delete')}
        </button>
        <span className="spacer" />
        <button className="primary" onClick={save}>
          {t(lang, 'goals.save')}
        </button>
      </div>
      {s.saved > 0 && <p className="muted small">{t(lang, 'goals.deleteHelp')}</p>}
    </div>
  )
}

function GoalFields(p: {
  lang: Lang
  name: string
  setName: (v: string) => void
  target: string
  setTarget: (v: string) => void
  deadline: string
  setDeadline: (v: string) => void
}) {
  return (
    <>
      <label className="field">
        <span>{t(p.lang, 'goals.name')}</span>
        <input value={p.name} onChange={(e) => p.setName(e.target.value)} placeholder="Goa trip" />
      </label>
      <div className="row2">
        <label className="field">
          <span>{t(p.lang, 'goals.target')}</span>
          <input inputMode="decimal" value={p.target} onChange={(e) => p.setTarget(e.target.value)} placeholder="50000" />
        </label>
        <label className="field">
          <span>{t(p.lang, 'goals.deadline')}</span>
          <input type="date" value={p.deadline} min={todayISO()} onChange={(e) => p.setDeadline(e.target.value)} />
        </label>
      </div>
    </>
  )
}

function NewGoal({ empty }: { empty: boolean }) {
  const { ledger, lang, apply } = useApp()
  const [open, setOpen] = useState(empty)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [deadline, setDeadline] = useState('')
  const [err, setErr] = useState('')
  const create = () => {
    const amt = parseAmount(target)
    if (!name.trim()) return setErr(t(lang, 'goals.name'))
    if (!amt) return setErr(t(lang, 'goals.target'))
    try {
      apply(() => {
        ledger.addGoal(name, amt, deadline || undefined)
        return { changed: true }
      })
      setName('')
      setTarget('')
      setDeadline('')
      setErr('')
      setOpen(false)
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  if (!open)
    return (
      <button className="secondary" onClick={() => setOpen(true)}>
        + {t(lang, 'goals.new')}
      </button>
    )
  return (
    <section className="card">
      <span className="label">{t(lang, 'goals.new')}</span>
      {empty && <p className="muted small">{t(lang, 'goals.emptyHelp')}</p>}
      <GoalFields lang={lang} name={name} setName={setName} target={target} setTarget={setTarget} deadline={deadline} setDeadline={setDeadline} />
      {err && <p className="error small">{err}</p>}
      <button className="primary" onClick={create}>
        {t(lang, 'goals.create')}
      </button>
    </section>
  )
}

/** Dashboard card: goals closest to done, and how much is set aside. */
export function GoalsCard() {
  const { ledger, lang, setTab } = useApp()
  const list = goalStatuses(ledger, todayISO())
  return (
    <section className="card tappable" onClick={() => setTab('goals')}>
      <div className="bar-head">
        <span className="label">{t(lang, 'goals.title')}</span>
        <span className="muted small">›</span>
      </div>
      {list.length === 0 ? (
        <>
          <strong>{t(lang, 'goals.empty')}</strong>
          <p className="muted small">{t(lang, 'goals.emptyHelp')}</p>
        </>
      ) : (
        <>
          <ul className="list budget-list">
            {list.slice(0, 3).map((s) => (
              <li key={s.id} className="budget-row">
                <span className="txn-title">{s.name}</span>
                <GoalBar s={s} lang={lang} />
              </li>
            ))}
          </ul>
          <span className="muted small">{t(lang, 'goals.setAside', { amount: money(setAside(ledger), lang) })}</span>
        </>
      )}
    </section>
  )
}
