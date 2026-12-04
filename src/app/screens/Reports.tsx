import { useState } from 'react'
import { useApp } from '../state'
import { categoryName, todayISO } from '../engine'
import { t } from '../../i18n'
import { money } from '../format'
import { MonthReport, YearReport } from './ReportPdf'
import { download } from '../download'
import { workbook } from '../export'
import { xlsx, XLSX_TYPE } from '../xlsx'

type Mode = 'month' | 'year'

function shift(anchor: string, mode: Mode, by: number): string {
  const [y, m] = anchor.split('-').map(Number)
  if (mode === 'year') return `${y + by}-01-01`
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return d.toISOString().slice(0, 10)
}

function range(anchor: string, mode: Mode): [string, string] {
  const [y, m] = anchor.split('-').map(Number)
  if (mode === 'year') return [`${y}-01-01`, `${y}-12-31`]
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  return [`${anchor.slice(0, 7)}-01`, last]
}

export function Reports() {
  const { ledger, lang } = useApp()
  const [mode, setMode] = useState<Mode>('month')
  const [anchor, setAnchor] = useState(todayISO())
  const [pdf, setPdf] = useState(false)
  const [from, to] = range(anchor, mode)
  const tot = ledger.totals(from, to)
  const cats = [...tot.byCategory.entries()].filter(([id]) => ledger.accounts.get(id)?.kind === 'expense').sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...cats.map((c) => c[1]))
  const label =
    mode === 'year'
      ? anchor.slice(0, 4)
      : new Date(`${from}T00:00:00`).toLocaleDateString(lang === 'en' ? 'en-IN' : `${lang}-IN`, { month: 'long', year: 'numeric' })
  const people = [...ledger.people.values()]
    .map((p) => ({ p, b: ledger.personBalance(p.id) }))
    .filter((x) => x.b.receivable || x.b.payable)
    .sort((a, b) => b.b.net - a.b.net)

  return (
    <div className="page">
      <div className="segmented">
        {(['month', 'year'] as Mode[]).map((m) => (
          <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {t(lang, `reports.${m}`)}
          </button>
        ))}
      </div>
      <div className="period-nav">
        <button aria-label="Previous" onClick={() => setAnchor(shift(anchor, mode, -1))}>
          ‹
        </button>
        <strong>{label}</strong>
        <button aria-label="Next" disabled={to >= todayISO()} onClick={() => setAnchor(shift(anchor, mode, 1))}>
          ›
        </button>
      </div>

      <section className="card">
        <div className="triple">
          <div>
            <span className="muted small">{t(lang, 'reports.income')}</span>
            <span className="num tone-in">{money(tot.income, lang)}</span>
          </div>
          <div>
            <span className="muted small">{t(lang, 'reports.expense')}</span>
            <span className="num tone-out">{money(tot.expense, lang)}</span>
          </div>
          <div>
            <span className="muted small">{t(lang, 'reports.net')}</span>
            <span className="num">{money(tot.income - tot.expense, lang)}</span>
          </div>
        </div>
        <div className="io-bar" aria-hidden>
          <div className="io-in" style={{ flex: Math.max(tot.income, 1) }} />
          <div className="io-out" style={{ flex: Math.max(tot.expense, 1) }} />
        </div>
      </section>

      <button className="secondary report-btn" onClick={() => setPdf(true)}>
        📄 {t(lang, mode === 'year' ? 'rep.pdfYear' : 'rep.pdf')}
      </button>
      <button
        className="secondary report-btn"
        onClick={() => {
          const bytes = xlsx(workbook(ledger, lang, todayISO(), { from, to }))
          download(`Vevar-${mode === 'year' ? anchor.slice(0, 4) : anchor.slice(0, 7)}.xlsx`, new Blob([bytes as BlobPart], { type: XLSX_TYPE }))
        }}
      >
        📊 {t(lang, 'xl.export')}
      </button>
      {pdf && mode === 'month' && <MonthReport month={anchor.slice(0, 7)} onClose={() => setPdf(false)} />}
      {pdf && mode === 'year' && <YearReport year={Number(anchor.slice(0, 4))} onClose={() => setPdf(false)} />}

      <section className="card">
        <span className="label">{t(lang, 'reports.byCategory')}</span>
        {cats.length === 0 ? (
          <p className="muted">{t(lang, 'reports.empty')}</p>
        ) : (
          <ul className="bars">
            {cats.map(([id, amt]) => (
              <li key={id}>
                <div className="bar-head">
                  <span>{categoryName(ledger, id, lang)}</span>
                  <span className="num">
                    {money(amt, lang)} <span className="muted small">{Math.round((amt / Math.max(tot.expense, 1)) * 100)}%</span>
                  </span>
                </div>
                <div className="bar">
                  <div style={{ width: `${Math.max(4, (amt / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {people.length > 0 && (
        <section className="card">
          <span className="label">{t(lang, 'reports.byPerson')}</span>
          <table className="table">
            <thead>
              <tr>
                <th />
                <th className="num">{t(lang, 'dash.owedToYou')}</th>
                <th className="num">{t(lang, 'dash.youOwe')}</th>
              </tr>
            </thead>
            <tbody>
              {people.map(({ p, b }) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td className="num tone-lent">{b.receivable ? money(b.receivable, lang) : '—'}</td>
                  <td className="num tone-out">{b.payable ? money(b.payable, lang) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
