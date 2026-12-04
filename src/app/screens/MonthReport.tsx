import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../state'
import { categoryName, todayISO } from '../engine'
import { monthReport, type ReportEntry } from '../report'
import { t, type Lang } from '../../i18n'
import { money } from '../format'
import { moneyAccountName, txnTitle } from '../components/TxnCard'

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }

export function monthName(month: string, lang: Lang): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' })
}

const dayLabel = (iso: string, lang: Lang) => new Date(`${iso}T00:00:00`).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short' })

/** Prints just the report. The PDF's file name comes from the page title, so it is set for the moment. */
export function printReport(month: string) {
  const old = document.title
  document.title = `Vevar-spending-${month}`
  const done = () => {
    document.title = old
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
}

/**
 * A one-month spending report laid out for A4. Shown on screen as a preview;
 * "Save as PDF" opens the phone's print screen, where the PDF is made and saved or shared.
 */
export function MonthReport({ month, onClose }: { month: string; onClose: () => void }) {
  const { ledger, lang } = useApp()
  const today = todayISO()
  const r = monthReport(ledger, month, today)
  const m = (x: number) => money(x, lang)
  const lastName = monthName(r.lastMonth.month, lang)
  const maxCat = Math.max(1, ...r.categories.map((c) => c.amount))
  const maxDay = Math.max(1, ...r.days.map((d) => d.amount))
  const person = (id: string) => ledger.people.get(id)?.name ?? ''

  useEffect(() => {
    document.body.classList.add('report-open')
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => {
      document.body.classList.remove('report-open')
      window.removeEventListener('keydown', key)
    }
  }, [onClose])

  const change =
    r.change === null ? '' : r.change === 0 ? t(lang, 'rep.same', { month: lastName }) : t(lang, r.change > 0 ? 'rep.up' : 'rep.down', { pct: Math.abs(r.change), month: lastName })

  const row = (e: ReportEntry) => (
    <tr key={e.txn.id}>
      <td>{dayLabel(e.txn.date, lang)}</td>
      <td>
        {txnTitle(ledger, e.txn, lang)}
        {e.txn.memo && <span className="rep-memo"> · {e.txn.memo}</span>}
      </td>
      <td>{moneyAccountName(ledger, e.txn) || (e.txn.split?.paidBy ? t(lang, 'split.paidBy', { name: person(e.txn.split.paidBy) }) : '')}</td>
      <td className="num">{m(e.amount)}</td>
    </tr>
  )

  return createPortal(
    <div className="report-portal" role="dialog" aria-modal="true" aria-label={t(lang, 'rep.title')}>
      <div className="report-toolbar">
        <button className="link" onClick={onClose}>
          ← {t(lang, 'rep.close')}
        </button>
        <button className="primary" onClick={() => printReport(month)}>
          📄 {t(lang, 'rep.save')}
        </button>
      </div>
      <p className="report-hint">{t(lang, 'rep.hint')}</p>

      <article className="report-sheet" lang={lang}>
        <header className="rep-head">
          <div>
            <div className="rep-brand">Vevar</div>
            <h1>{t(lang, 'rep.title')}</h1>
            <div className="rep-month">{monthName(month, lang)}</div>
          </div>
          <div className="rep-made">
            {t(lang, 'rep.generated', { date: dayLabel(today, lang) })}
            {r.through < r.to && <div>{t(lang, 'rep.through', { date: dayLabel(r.through, lang) })}</div>}
          </div>
        </header>

        <section className="rep-kpis">
          <div>
            <span>{t(lang, 'rep.spent')}</span>
            <strong className="rep-out">{m(r.expense)}</strong>
            {change && <em>{change}</em>}
          </div>
          <div>
            <span>{t(lang, 'rep.income')}</span>
            <strong className="rep-in">{m(r.income)}</strong>
          </div>
          <div>
            <span>{t(lang, 'rep.saved')}</span>
            <strong>{m(r.saved)}</strong>
          </div>
          <div>
            <span>{t(lang, 'rep.perDay')}</span>
            <strong>{m(r.perDay)}</strong>
            {r.biggestDay && <em>{t(lang, 'rep.biggestDay', { date: dayLabel(r.biggestDay.date, lang), amount: m(r.biggestDay.amount) })}</em>}
          </div>
        </section>
        {r.budgetTotal !== undefined && (
          <p className={`rep-line ${r.expense > r.budgetTotal ? 'rep-out' : ''}`}>
            {t(lang, 'rep.budgetLine', { budget: m(r.budgetTotal), pct: Math.round((r.expense / r.budgetTotal) * 100) })}{' '}
            {r.expense > r.budgetTotal ? t(lang, 'rep.over', { amount: m(r.expense - r.budgetTotal) }) : t(lang, 'rep.left', { amount: m(r.budgetTotal - r.expense) })}
          </p>
        )}

        {r.entries.length === 0 ? (
          <p className="rep-empty">{t(lang, 'rep.empty')}</p>
        ) : (
          <>
            <section className="rep-block">
              <h2>{t(lang, 'rep.categories')}</h2>
              <table className="rep-table">
                <thead>
                  <tr>
                    <th>{t(lang, 'rep.category')}</th>
                    <th className="rep-barcol" />
                    <th className="num">{t(lang, 'rep.amount')}</th>
                    <th className="num">%</th>
                    <th className="num">{lastName}</th>
                    <th className="num">{t(lang, 'rep.budget')}</th>
                  </tr>
                </thead>
                <tbody>
                  {r.categories.map((c) => (
                    <tr key={c.accountId}>
                      <td>{categoryName(ledger, c.accountId, lang)}</td>
                      <td className="rep-barcol">
                        <div className="rep-bar">
                          <div style={{ width: `${Math.max(2, (c.amount / maxCat) * 100)}%` }} />
                        </div>
                      </td>
                      <td className="num">{m(c.amount)}</td>
                      <td className="num">{c.pct}%</td>
                      <td className="num rep-muted">{c.lastMonth ? m(c.lastMonth) : '—'}</td>
                      <td className={`num ${c.budget !== undefined && c.amount > c.budget ? 'rep-out' : 'rep-muted'}`}>{c.budget !== undefined ? m(c.budget) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t(lang, 'rep.total')}</td>
                    <td className="rep-barcol" />
                    <td className="num">{m(r.expense)}</td>
                    <td className="num">100%</td>
                    <td className="num rep-muted">{r.lastMonth.expense ? m(r.lastMonth.expense) : '—'}</td>
                    <td className="num rep-muted">{r.budgetTotal !== undefined ? m(r.budgetTotal) : '—'}</td>
                  </tr>
                </tfoot>
              </table>
            </section>

            <section className="rep-block">
              <h2>{t(lang, 'rep.daily')}</h2>
              <div className="rep-days" aria-hidden>
                {r.days.map((d) => (
                  <div key={d.date} className="rep-day" title={`${dayLabel(d.date, lang)}: ${m(d.amount)}`}>
                    <div style={{ height: `${d.amount ? Math.max(3, (d.amount / maxDay) * 100) : 0}%` }} />
                    <span>{Number(d.date.slice(8))}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rep-block">
              <h2>{t(lang, 'rep.top')}</h2>
              <table className="rep-table">
                <tbody>{r.top.map(row)}</tbody>
              </table>
            </section>

            {(r.splits.count > 0 || r.goals.movedIn !== 0 || r.goals.setAside !== 0) && (
              <section className="rep-block">
                {r.splits.count > 0 && <p className="rep-line">{t(lang, 'rep.splits', { n: r.splits.count, amount: m(r.splits.yourShare) })}</p>}
                {(r.goals.movedIn !== 0 || r.goals.setAside !== 0) && (
                  <p className="rep-line">{t(lang, 'rep.goals', { amount: m(r.goals.movedIn), total: m(r.goals.setAside) })}</p>
                )}
              </section>
            )}
          </>
        )}

        {r.people.length > 0 && (
          <section className="rep-block">
            <h2>{t(lang, 'rep.people', { date: dayLabel(r.to < today ? r.to : today, lang) })}</h2>
            <table className="rep-table">
              <thead>
                <tr>
                  <th />
                  <th className="num">{t(lang, 'dash.owedToYou')}</th>
                  <th className="num">{t(lang, 'dash.youOwe')}</th>
                </tr>
              </thead>
              <tbody>
                {r.people.map((p) => (
                  <tr key={p.personId}>
                    <td>{person(p.personId)}</td>
                    <td className="num">{p.owedToYou ? m(p.owedToYou) : '—'}</td>
                    <td className="num">{p.youOwe ? m(p.youOwe) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {r.entries.length > 0 && (
          <section className="rep-block rep-all">
            <h2>
              {t(lang, 'rep.entries')} <span className="rep-muted">({r.entries.length})</span>
            </h2>
            <table className="rep-table">
              <thead>
                <tr>
                  <th>{t(lang, 'rep.date')}</th>
                  <th>{t(lang, 'rep.item')}</th>
                  <th>{t(lang, 'rep.paidFrom')}</th>
                  <th className="num">{t(lang, 'rep.amount')}</th>
                </tr>
              </thead>
              <tbody>{r.entries.map(row)}</tbody>
            </table>
          </section>
        )}

        <footer className="rep-foot">{t(lang, 'rep.private')}</footer>
      </article>
    </div>,
    document.body,
  )
}
