/** When to remind the person to download a backup. Their records live only on this phone. */
import type { Ledger } from '../ledger/ledger'

/** Days between reminders once there is something new to back up. */
export const REMIND_EVERY_DAYS = 7
/** A new book waits this long (or for FIRST_ENTRIES entries) before the first reminder. */
export const FIRST_AFTER_DAYS = 3
export const FIRST_ENTRIES = 10
/** "Later" hides the reminder for this many days. */
export const SNOOZE_DAYS = 3

export interface BackupReminder {
  /** Never backed up, or the last backup is getting old. */
  kind: 'never' | 'old'
  /** Whole days since the last backup ('old' only). */
  days: number
  /** Entries added since the last backup (or ever, for 'never'). */
  newEntries: number
}

const DAY = 864e5
const dayOf = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z')

/** The reminder to show today, or null. `lastBackupAt` is an ISO timestamp; `today` is YYYY-MM-DD. */
export function backupReminder(ledger: Ledger, lastBackupAt: string | null, today: string, snoozedUntil?: string): BackupReminder | null {
  if (snoozedUntil && today < snoozedUntil) return null
  // what the person typed in themselves: opening balances alone are quick to redo
  const entries = ledger.posted().filter((t) => t.type !== 'opening')
  const since = lastBackupAt ? entries.filter((t) => t.createdAt > lastBackupAt) : entries
  if (!since.length) return null
  if (!lastBackupAt) {
    const first = Math.min(...entries.map((t) => dayOf(t.createdAt)))
    const used = Math.floor((dayOf(today) - first) / DAY)
    return used >= FIRST_AFTER_DAYS || entries.length >= FIRST_ENTRIES ? { kind: 'never', days: 0, newEntries: entries.length } : null
  }
  const days = Math.floor((dayOf(today) - dayOf(lastBackupAt)) / DAY)
  return days >= REMIND_EVERY_DAYS ? { kind: 'old', days, newEntries: since.length } : null
}

/** The date "Later" hides the reminder until. */
export function snoozeUntil(today: string): string {
  return new Date(dayOf(today) + SNOOZE_DAYS * DAY).toISOString().slice(0, 10)
}
