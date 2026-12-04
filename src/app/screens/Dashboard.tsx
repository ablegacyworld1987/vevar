import { useEffect, useState } from 'react'
import { useApp } from '../state'
import { available, categoryName, periodRange, todayISO } from '../engine'
import { t } from '../../i18n'
import { money } from '../format'
import { BadgesCard } from './Badges'
import { BudgetsCard } from './Budgets'
import { DueCard } from './Due'
import { GoalsCard } from './Goals'

export function Dashboard() {
  const { ledger, lang, rev, vault, setTab } = useApp()
  const today = todayISO()
  const [from, to] = periodRange('month', today)
  const tot = ledger.totals(from, to)
  const top = [...tot.byCategory.entries()]
    .filter(([id]) => ledger.accounts.get(id)?.kind === 'expense')
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  const max = top[0]?.[1] ?? 1
  const owed = ledger.totalOwedToYou()
  const owe = ledger.totalYouOwe()
  const hasEntries = ledger.posted().some((x) => x.type !== 'opening')

  const [backupDays, setBackupDays] = useState<number | null | undefined>(undefined)
  useEffect(() => {
    void vault.lastBackupAt().then((at) => setBackupDays(at ? Math.floor((Date.now() - Date.parse(at)) / 864e5) : null))
  }, [vault, rev])

  return (
    <div className="page">
      {hasEntries && backupDays !== undefined && (backupDays === null || backupDays >= 7) && (
        <div className="banner warn">
          <span>{backupDays === null ? t(lang, 'dash.backupNever') : t(lang, 'dash.backupOld', { days: backupDays })}</span>
          <button className="link" onClick={() => setTab('settings')}>
            {t(lang, 'dash.backupNow')}
          </button>
        </div>
      )}

      <section className="hero card">
        <span className="label">{t(lang, 'dash.available')}</span>
        <span className="hero-amount num">{money(available(ledger), lang)}</span>
      </section>

      <section className="card">
        <span className="label">{t(lang, 'dash.thisMonth')}</span>
        <div className="pair">
          <div>
            <span className="muted small">{t(lang, 'dash.in')}</span>
            <span className="num tone-in big">+{money(tot.income, lang)}</span>
          </div>
          <div>
            <span className="muted small">{t(lang, 'dash.out')}</span>
            <span className="num tone-out big">−{money(tot.expense, lang)}</span>
          </div>
        </div>
      </section>

      <section className="card tappable" onClick={() => setTab('ledger')}>
        <div className="pair">
          <div>
            <span className="muted small">{t(lang, 'dash.owedToYou')}</span>
            <span className="num tone-lent big">{money(owed, lang)}</span>
          </div>
          <div>
            <span className="muted small">{t(lang, 'dash.youOwe')}</span>
            <span className="num tone-out big">{money(owe, lang)}</span>
          </div>
        </div>
      </section>

      {hasEntries && <DueCard />}
      {hasEntries && <GoalsCard />}
      {hasEntries && <BudgetsCard />}

      {hasEntries && <BadgesCard />}

      <section className="card">
        <span className="label">{t(lang, 'dash.top')}</span>
        {top.length === 0 ? (
          <p className="muted">{t(lang, 'dash.empty')}</p>
        ) : (
          <ul className="bars">
            {top.map(([id, amt]) => (
              <li key={id}>
                <div className="bar-head">
                  <span>{categoryName(ledger, id, lang)}</span>
                  <span className="num">{money(amt, lang)}</span>
                </div>
                <div className="bar">
                  <div style={{ width: `${Math.max(4, (amt / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
