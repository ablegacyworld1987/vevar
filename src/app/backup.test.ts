import { describe, expect, it, vi } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { backupReminder, snoozeUntil } from './backup'

/** A book with entries typed on the given days (createdAt follows the clock). */
function book(days: string[]) {
  const l = Ledger.create()
  const cash = l.moneyAccounts().find((a) => a.subtype === 'cash')!
  const food = l.categoryAccount('food').id
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-01T09:00:00Z'))
  l.post({ type: 'opening', amount: 1_000_000, accountId: cash.id, date: '2026-11-01' })
  for (const d of days) {
    vi.setSystemTime(new Date(`${d}T12:00:00Z`))
    l.post({ type: 'expense', amount: 10_000, categoryAccountId: food, accountId: cash.id, date: d })
  }
  vi.useRealTimers()
  return l
}

describe('backup reminder', () => {
  it('a new book waits 3 days before the first reminder', () => {
    const l = book(['2026-12-01'])
    expect(backupReminder(l, null, '2026-12-02')).toBeNull()
    expect(backupReminder(l, null, '2026-12-04')).toEqual({ kind: 'never', days: 0, newEntries: 1 })
  })

  it('...or for 10 entries, whichever comes first', () => {
    const l = book(Array(10).fill('2026-12-04'))
    expect(backupReminder(l, null, '2026-12-04')?.kind).toBe('never')
  })

  it('only opening balances: nothing to remind about', () => {
    expect(backupReminder(book([]), null, '2026-12-30')).toBeNull()
  })

  it('every 7 days, only when something was added since', () => {
    const l = book(['2026-11-20'])
    const backup = '2026-11-25T10:00:00.000Z'
    expect(backupReminder(l, backup, '2026-12-10')).toBeNull() // nothing new
    const l2 = book(['2026-11-20', '2026-11-28'])
    expect(backupReminder(l2, backup, '2026-12-01')).toBeNull() // only 6 days
    expect(backupReminder(l2, backup, '2026-12-02')).toEqual({ kind: 'old', days: 7, newEntries: 1 })
  })

  it('"Later" hides it for 3 days', () => {
    const l = book(['2026-12-01'])
    const until = snoozeUntil('2026-12-04')
    expect(until).toBe('2026-12-07')
    expect(backupReminder(l, null, '2026-12-06', until)).toBeNull()
    expect(backupReminder(l, null, '2026-12-07', until)?.kind).toBe('never')
  })

  it('voided entries do not count', () => {
    const l = book(['2026-12-01'])
    for (const t of l.posted()) if (t.type !== 'opening') l.void(t.id)
    expect(backupReminder(l, null, '2026-12-10')).toBeNull()
  })
})
