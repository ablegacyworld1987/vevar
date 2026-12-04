import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../state'
import { categoryName, todayISO } from '../engine'
import { monthReport, yearReport, type ReportEntry } from '../report'
import { t, type Lang } from '../../i18n'
import { money } from '../format'
import { moneyAccountName, txnTitle } from '../components/TxnCard'

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }

export function monthName(month: string, lang: Lang): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' })
}

const dayLabel = (iso: string, lang: Lang) => new Date(`${iso}T00:00:00`).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short' })

/** Prints just the report. The PDF's file name comes from the page title, so it is set for the moment. */
export function printReport(fileName: string) {
  const old = document.title
  document.title = fileName
  const done = () => {
    document.title = old
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
}

/** The parts every report shares: the preview toolbar, the white sheet, its heading and its footer. */
function ReportShell(props: { title: string; period: string; fileName: string; notes: string[]; onClose: () => void; children: ReactNode }) {
  const { lang } = useApp()
  const { onClose } = props
  useEffect(() => {
    document.body.classList.add('report-open')
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => {
      document.body.classList.remove('report-open')
      window.removeEventListener('keydown', key)
    }
  }, [onClose])
  return createPortal(
    <div className="report-portal" role="dialog" aria-modal="true" aria-label={props.title}>
      <div className="report-toolbar">
        <button className="link" onClick={onClose}>
          ← {t(lang, 'rep.close')}
        </button>
        <button className="primary" onClick={() => printReport(props.fileName)}>
          📄 {t(lang, 'rep.save')}
        </button>
      </div>
      <p className="report-hint">{t(lang, 'rep.hint')}</p>
      <article className="report-sheet" lang={lang}>
        <header className="rep-head">
          <div>
            <div className="rep-brand">Vevar</div>
            <h1>{props.title}</h1>
            <div className="rep-month">{props.period}</div>
          </div>
          <div className="rep-made">
            {props.notes.map((n) => (
              <div key={n}>{n}</div>
            ))}
          </div>
        </header>
        {props.children}
        <footer className="rep-foot">{t(lang, 'rep.private')}</footer>
      </article>
    </div>,
    document.body,
  )
}

/** Who owed what at the end of the period. */
function PeopleTable({ people, date }: { people: { personId: string; owedToYou: number; youOwe: number }[]; date: string }) {
  const { ledger, lang } = useApp()
  if (!people.length) return null
  const m = (x: number) => money(x, lang)
  return (
    <section className="rep-block">
      <h2>{t(lang, 'rep.people', { date: dayLabel(date, lang) })}</h2>
      <table className="rep-table">
        <thead>
          <tr>
            <th />
            <th className="num">{t(lang, 'dash.owedToYou')}</th>
            <th className="num">{t(lang, 'dash.youOwe')}</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.personId}>
              <td>{ledger.people.get(p.personId)?.name ?? ''}</td>
              <td className="num">{p.owedToYou ? m(p.owedToYou) : '—'}</td>
              <td className="num">{p.youOwe ? m(p.youOwe) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** One expense as a table row: date, what, paid from, amount. */
function EntryRow({ e }: { e: ReportEntry }) {
  const { ledger, lang } = useApp()
  const payer = e.txn.split?.paidBy ? ledger.people.get(e.txn.split.paidBy)?.name : undefined
  return (
    <tr>
      <td>{dayLabel(e.txn.date, lang)}</td>
      <td>
        {txnTitle(ledger, e.txn, lang)}
        {e.txn.memo && <span className="rep-memo"> · {e.txn.memo}</span>}
      </td>
      <td>{moneyAccountName(ledger, e.txn) || (payer ? t(lang, 'split.paidBy', { name: payer }) : '')}</td>
      <td className="num">{money(e.amount, lang)}</td>
    </tr>
  )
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

  const change =
    r.change === null ? '' : r.change === 0 ? t(lang, 'rep.same', { month: lastName }) : t(lang, r.change > 0 ? 'rep.up' : 'rep.down', { pct: Math.abs(r.change), month: lastName })

  const notes = [t(lang, 'rep.generated', { date: dayLabel(today, lang) }), ...(r.through < r.to ? [t(lang, 'rep.through', { date: dayLabel(r.through, lang) })] : [])]
  return (
    <ReportShell title={t(lang, 'rep.title')} period={monthName(month, lang)} fileName={`Vevar-spending-${month}`} notes={notes} onClose={onClose}>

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
                <tbody>
                  {r.top.map((e) => (
                    <EntryRow key={e.txn.id} e={e} />
                  ))}
                </tbody>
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

        <PeopleTable people={r.people} date={r.to < today ? r.to : today} />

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
              <tbody>
                {r.entries.map((e) => (
                  <EntryRow key={e.txn.id} e={e} />
                ))}
              </tbody>
            </table>
          </section>
        )}

    </ReportShell>
  )
}

const shortMonth = (month: string, lang: Lang) => new Date(`${month}-01T00:00:00`).toLocaleDateString(LOCALE[lang], { month: 'short' })

/** A whole year: totals against last year, each month, categories with a monthly average, the biggest expenses. */
export function YearReport({ year, onClose }: { year: number; onClose: () => void }) {
  const { ledger, lang } = useApp()
  const today = todayISO()
  const r = yearReport(ledger, year, today)
  const m = (x: number) => money(x, lang)
  const last = String(year - 1)
  const maxCat = Math.max(1, ...r.categories.map((c) => c.amount))
  const maxMonth = Math.max(1, ...r.months.flatMap((x) => [x.income, x.expense]))
  const change =
    r.change === null ? '' : r.change === 0 ? t(lang, 'rep.same', { month: last }) : t(lang, r.change > 0 ? 'rep.up' : 'rep.down', { pct: Math.abs(r.change), month: last })
  const notes = [t(lang, 'rep.generated', { date: dayLabel(today, lang) }), ...(r.through < r.to ? [t(lang, 'rep.through', { date: dayLabel(r.through, lang) })] : [])]
  const empty = r.entryCount === 0 && r.income === 0
  return (
    <ReportShell title={t(lang, 'rep.yearTitle')} period={String(year)} fileName={`Vevar-spending-${year}`} notes={notes} onClose={onClose}>
      <section className="rep-kpis">
        <div>
          <span>{t(lang, 'rep.spent')}</span>
          <strong className="rep-out">{m(r.expense)}</strong>
          {change && <em>{change}</em>}
        </div>
        <div>
          <span>{t(lang, 'rep.income')}</span>
          <strong className="rep-in">{m(r.income)}</strong>
          {r.lastYear.income > 0 && <em>{t(lang, 'rep.lastYearWas', { year: last, amount: m(r.lastYear.income) })}</em>}
        </div>
        <div>
          <span>{t(lang, 'rep.saved')}</span>
          <strong>{m(r.saved)}</strong>
          {r.savingsRate !== null && <em>{t(lang, 'rep.rate', { pct: r.savingsRate })}</em>}
        </div>
        <div>
          <span>{t(lang, 'rep.perMonth')}</span>
          <strong>{m(r.perMonth)}</strong>
          {r.biggestMonth && <em>{t(lang, 'rep.biggestMonth', { month: monthName(r.biggestMonth.month, lang), amount: m(r.biggestMonth.expense) })}</em>}
        </div>
      </section>

      {empty ? (
        <p className="rep-empty">{t(lang, 'rep.emptyYear')}</p>
      ) : (
        <>
          <section className="rep-block">
            <h2>{t(lang, 'rep.monthly')}</h2>
            <div className="rep-months" aria-hidden>
              {r.months.map((x) => (
                <div key={x.month} className="rep-mcol">
                  <div className="rep-mbars">
                    <div className="rep-mbar in" style={{ height: `${x.income ? Math.max(2, (x.income / maxMonth) * 100) : 0}%` }} />
                    <div className="rep-mbar out" style={{ height: `${x.expense ? Math.max(2, (x.expense / maxMonth) * 100) : 0}%` }} />
                  </div>
                  <span>{shortMonth(x.month, lang)}</span>
                </div>
              ))}
            </div>
            <p className="rep-legend">
              <i className="in" /> {t(lang, 'rep.income')} <i className="out" /> {t(lang, 'rep.spent')}
            </p>
            <table className="rep-table">
              <thead>
                <tr>
                  <th>{t(lang, 'reports.month')}</th>
                  <th className="num">{t(lang, 'rep.income')}</th>
                  <th className="num">{t(lang, 'rep.spent')}</th>
                  <th className="num">{t(lang, 'rep.saved')}</th>
                </tr>
              </thead>
              <tbody>
                {r.months.map((x) => (
                  <tr key={x.month}>
                    <td>{monthName(x.month, lang)}</td>
                    <td className="num">{x.income ? m(x.income) : '—'}</td>
                    <td className="num">{x.expense ? m(x.expense) : '—'}</td>
                    <td className={`num ${x.saved < 0 ? 'rep-out' : ''}`}>{x.income || x.expense ? m(x.saved) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t(lang, 'rep.total')}</td>
                  <td className="num">{m(r.income)}</td>
                  <td className="num">{m(r.expense)}</td>
                  <td className={`num ${r.saved < 0 ? 'rep-out' : ''}`}>{m(r.saved)}</td>
                </tr>
              </tfoot>
            </table>
          </section>

          {r.categories.length > 0 && (
            <section className="rep-block">
              <h2>{t(lang, 'rep.categories')}</h2>
              <table className="rep-table">
                <thead>
                  <tr>
                    <th>{t(lang, 'rep.category')}</th>
                    <th className="rep-barcol" />
                    <th className="num">{t(lang, 'rep.amount')}</th>
                    <th className="num">%</th>
                    <th className="num">{t(lang, 'rep.avgMonth')}</th>
                    <th className="num">{last}</th>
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
                      <td className="num rep-muted">{m(c.perMonth)}</td>
                      <td className="num rep-muted">{c.lastYear ? m(c.lastYear) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t(lang, 'rep.total')}</td>
                    <td className="rep-barcol" />
                    <td className="num">{m(r.expense)}</td>
                    <td className="num">100%</td>
                    <td className="num rep-muted">{m(r.perMonth)}</td>
                    <td className="num rep-muted">{r.lastYear.expense ? m(r.lastYear.expense) : '—'}</td>
                  </tr>
                </tfoot>
              </table>
            </section>
          )}

          {r.top.length > 0 && (
            <section className="rep-block">
              <h2>{t(lang, 'rep.topYear', { n: r.top.length })}</h2>
              <table className="rep-table">
                <tbody>
                  {r.top.map((e) => (
                    <EntryRow key={e.txn.id} e={e} />
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="rep-block">
            <p className="rep-line">{t(lang, 'rep.entryCount', { n: r.entryCount })}</p>
            {r.splits.count > 0 && <p className="rep-line">{t(lang, 'rep.splits', { n: r.splits.count, amount: m(r.splits.yourShare) })}</p>}
            {(r.goals.movedIn !== 0 || r.goals.setAside !== 0) && (
              <p className="rep-line">{t(lang, 'rep.goalsYear', { amount: m(r.goals.movedIn), total: m(r.goals.setAside) })}</p>
            )}
          </section>
        </>
      )}

      <PeopleTable people={r.people} date={r.to < today ? r.to : today} />
    </ReportShell>
  )
}
