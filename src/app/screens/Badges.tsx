import { useEffect, useState } from 'react'
import { useApp } from '../state'
import { badges, streaks } from '../badges'
import { t } from '../../i18n'

/** Hook for the badge list, which needs to know whether a backup was ever made. */
export function useBadges() {
  const { ledger, messages, vault, rev } = useApp()
  const [backedUp, setBackedUp] = useState(false)
  useEffect(() => {
    void vault.lastBackupAt().then((at) => setBackedUp(!!at))
  }, [vault, rev])
  const userTexts = messages.flatMap((m) => (m.role === 'user' ? [m.text] : []))
  return { list: badges({ ledger, userTexts, backedUp }), streak: streaks(ledger) }
}

export function Badges() {
  const { lang, setTab } = useApp()
  const { list, streak } = useBadges()
  const days = (n: number) => t(lang, n === 1 ? 'badges.day' : 'badges.days', { n })
  const earned = list.filter((b) => b.earned).length
  return (
    <div className="page">
      <button className="link back" onClick={() => setTab('dashboard')}>
        ← {t(lang, 'tab.dashboard')}
      </button>
      <section className="hero card">
        <span className="label">{t(lang, 'badges.title')}</span>
        <span className="hero-amount small-hero">{t(lang, 'badges.count', { n: earned, total: list.length })}</span>
        <div className="pair">
          <div>
            <span className="muted small">{t(lang, 'badges.current')}</span>
            <span className="big">🔥 {days(streak.current)}</span>
          </div>
          <div>
            <span className="muted small">{t(lang, 'badges.best')}</span>
            <span className="big">{days(streak.best)}</span>
          </div>
        </div>
      </section>
      <ul className="badge-grid">
        {list.map((b) => (
          <li key={b.id} className={`badge-tile ${b.earned ? 'earned' : ''}`}>
            <span className="badge-icon" aria-hidden>
              {b.icon}
            </span>
            <strong>{t(lang, `badge.${b.id}.name`)}</strong>
            <span className="muted small">{t(lang, `badge.${b.id}.desc`)}</span>
            {b.earned ? (
              <span className="badge-state">✓ {t(lang, 'badges.earned')}</span>
            ) : (
              <>
                {b.need > 1 && (
                  <div className="bar" aria-hidden>
                    <div style={{ width: `${Math.max(4, (b.have / b.need) * 100)}%` }} />
                  </div>
                )}
                <span className="badge-state muted">
                  {b.need > 1 ? `${b.have} / ${b.need}` : t(lang, 'badges.locked')}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Small summary card for the dashboard. */
export function BadgesCard() {
  const { lang, setTab } = useApp()
  const { list, streak } = useBadges()
  const days = (n: number) => t(lang, n === 1 ? 'badges.day' : 'badges.days', { n })
  const earned = list.filter((b) => b.earned)
  return (
    <section className="card tappable" onClick={() => setTab('badges')}>
      <div className="bar-head">
        <span className="label">{t(lang, 'badges.title')}</span>
        <span className="muted small">{t(lang, 'badges.count', { n: earned.length, total: list.length })} ›</span>
      </div>
      <div className="badge-strip">
        <span className="big">🔥 {days(streak.current)}</span>
        <span className="badge-strip-icons" aria-hidden>
          {earned.length ? earned.map((b) => b.icon).join(' ') : '—'}
        </span>
      </div>
    </section>
  )
}
