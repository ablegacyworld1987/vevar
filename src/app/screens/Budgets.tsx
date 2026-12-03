import { useState } from 'react'
import { useApp } from '../state'
import { budgetName, categoryName, todayISO } from '../engine'
import { t, type Lang } from '../../i18n'
import { money, parseAmount } from '../format'
import type { BudgetLine, Ledger } from '../../ledger/ledger'

const tone = (pct: number) => (pct >= 100 ? 'over' : pct >= 80 ? 'near' : 'ok')

function BudgetBar({ b, lang }: { b: BudgetLine; lang: Lang }) {
  return (
    <>
      <div className={`bar budget-bar ${tone(b.pct)}`} aria-hidden>
        <div style={{ width: `${Math.min(100, Math.max(3, b.pct))}%` }} />
      </div>
      <div className="bar-head small">
        <span className="muted">{t(lang, 'budgets.of', { spent: money(b.spent, lang), limit: money(b.limit, lang) })}</span>
        <span className={`budget-left ${tone(b.pct)}`}>
          {b.left >= 0 ? t(lang, 'budgets.left', { left: money(b.left, lang) }) : t(lang, 'budgets.overBy', { over: money(-b.left, lang) })}
        </span>
      </div>
    </>
  )
}

/** Spending categories that can have a budget. */
function budgetKeys(ledger: Ledger): string[] {
  return [...ledger.accounts.values()]
    .filter((a) => a.kind === 'expense' && a.category && a.category !== 'bad_debt' && !a.archived)
    .map((a) => a.category!)
}

export function Budgets() {
  const { ledger, lang, setTab, apply } = useApp()
  const today = todayISO()
  const status = new Map(ledger.budgetStatus(today).map((b) => [b.key, b]))
  const spent = ledger.totals(`${today.slice(0, 7)}-01`, today.slice(0, 7) + '-31')
  const save = (key: string, raw: string) => {
    const amount = raw.trim() ? (parseAmount(raw) ?? 0) : 0
    if ((ledger.budgets.get(key) ?? 0) === amount) return
    apply(() => {
      ledger.setBudget(key, amount)
      return { changed: true }
    })
  }

  const row = (key: string) => {
    const b = status.get(key)
    const used = key === 'total' ? spent.expense : (spent.byCategory.get(ledger.categoryAccount(key).id) ?? 0)
    return (
      <li key={key} className="budget-row">
        <div className="bar-head">
          <span className="txn-title">{key === 'total' ? t(lang, 'budgets.overall') : categoryName(ledger, ledger.categoryAccount(key).id, lang)}</span>
          <LimitInput key={`${key}:${b?.limit ?? 0}`} value={b?.limit} lang={lang} onSave={(v) => save(key, v)} label={budgetName(ledger, key, lang)} />
        </div>
        {b ? <BudgetBar b={b} lang={lang} /> : <span className="muted small">{t(lang, 'budgets.spent', { spent: money(used, lang) })}</span>}
      </li>
    )
  }

  return (
    <div className="page">
      <button className="link back" onClick={() => setTab('dashboard')}>
        ← {t(lang, 'tab.dashboard')}
      </button>
      <section className="card">
        <span className="label">{t(lang, 'budgets.title')}</span>
        <p className="muted small">{t(lang, 'budgets.help')}</p>
        <ul className="list budget-list">{row('total')}</ul>
      </section>
      <section className="card">
        <span className="label">{t(lang, 'budgets.byCategory')}</span>
        <ul className="list budget-list">{budgetKeys(ledger).map(row)}</ul>
      </section>
    </div>
  )
}

function LimitInput(props: { value?: number; lang: Lang; label: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(props.value ? String(props.value / 100) : '')
  return (
    <input
      className="budget-input num"
      inputMode="decimal"
      placeholder={t(props.lang, 'budgets.none')}
      aria-label={props.label}
      value={v}
      onChange={(e) => setV(e.target.value.replace(/[^\d.,]/g, ''))}
      onBlur={() => props.onSave(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}

/** Dashboard card: the budgets closest to their limit, or a prompt to set one. */
export function BudgetsCard() {
  const { ledger, lang, setTab } = useApp()
  const list = ledger.budgetStatus(todayISO())
  return (
    <section className="card tappable" onClick={() => setTab('budgets')}>
      <div className="bar-head">
        <span className="label">{t(lang, 'budgets.title')}</span>
        <span className="muted small">›</span>
      </div>
      {list.length === 0 ? (
        <>
          <strong>{t(lang, 'budgets.setOne')}</strong>
          <p className="muted small">{t(lang, 'budgets.setOneHelp')}</p>
        </>
      ) : (
        <ul className="list budget-list">
          {list.slice(0, 4).map((b) => (
            <li key={b.key} className="budget-row">
              <span className="txn-title">{budgetName(ledger, b.key, lang)}</span>
              <BudgetBar b={b} lang={lang} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
