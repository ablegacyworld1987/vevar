import { useEffect, useState } from 'react'
import { useApp } from '../state'
import { todayISO } from '../engine'
import { backupReminder, snoozeUntil } from '../backup'
import { t } from '../../i18n'

/** "Back up now / Later": shown in Chat and on the Dashboard when a backup is due. */
export function BackupBanner({ className = '' }: { className?: string }) {
  const { ledger, vault, rev, lang, settings, setSettings, setTab } = useApp()
  const [last, setLast] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void vault.lastBackupAt().then((at) => live && setLast(at))
    return () => {
      live = false
    }
  }, [vault, rev])
  if (last === undefined) return null
  const today = todayISO()
  const r = backupReminder(ledger, last, today, settings.backupSnoozedUntil)
  if (!r) return null

  const goBackup = () => {
    setTab('settings')
    // after Settings has drawn, bring the backup box into view with the password field ready
    setTimeout(() => {
      document.getElementById('backup')?.scrollIntoView({ block: 'center' })
      document.getElementById('backup-password')?.focus()
    }, 50)
  }

  return (
    <div className={`banner warn backup-banner ${className}`} role="status">
      <span>
        {r.kind === 'never' ? t(lang, 'bk.never', { n: r.newEntries }) : t(lang, 'bk.old', { days: r.days, n: r.newEntries })}
      </span>
      <span className="backup-actions">
        <button className="link strong" onClick={goBackup}>
          {t(lang, 'dash.backupNow')}
        </button>
        <button className="link" onClick={() => setSettings({ ...settings, backupSnoozedUntil: snoozeUntil(today) })}>
          {t(lang, 'bk.later')}
        </button>
      </span>
    </div>
  )
}
