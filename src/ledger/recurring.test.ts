import { describe, expect, it } from 'vitest'
import { Ledger } from './ledger'
import { firstOnOrAfter, nextAfter, scheduleFrom, weekday } from './schedule'
import type { Account } from './types'

describe('schedule', () => {
  it('monthly on the 31st falls on the last day of shorter months', () => {
    const s = { freq: 'monthly' as const, day: 31 }
    expect(firstOnOrAfter(s, '2027-01-31')).toBe('2027-01-31')
    expect(nextAfter(s, '2027-01-31')).toBe('2027-02-28')
    expect(nextAfter(s, '2027-02-28')).toBe('2027-03-31')
    expect(nextAfter(s, '2028-01-31')).toBe('2028-02-29') // leap year
  })

  it('monthly finds the next matching day, rolling over the year', () => {
    const s = { freq: 'monthly' as const, day: 5 }
    expect(firstOnOrAfter(s, '2026-12-03')).toBe('2026-12-05')
    expect(firstOnOrAfter(s, '2026-12-06')).toBe('2027-01-05')
  })

  it('weekly lands on the named weekday', () => {
    const s = { freq: 'weekly' as const, day: 1 } // Monday
    const d = firstOnOrAfter(s, '2026-12-03') // a Thursday
    expect(weekday(d)).toBe(1)
    expect(d).toBe('2026-12-07')
    expect(nextAfter(s, d)).toBe('2026-12-14')
  })

  it('daily and yearly', () => {
    expect(nextAfter({ freq: 'daily', day: 0 }, '2026-12-31')).toBe('2027-01-01')
    const y = scheduleFrom('yearly', '2024-02-29')
    expect(nextAfter(y, '2024-02-29')).toBe('2025-02-28')
  })

  it('a schedule started on a date repeats on that date', () => {
    expect(scheduleFrom('monthly', '2026-12-15')).toEqual({ freq: 'monthly', day: 15 })
    expect(scheduleFrom('weekly', '2026-12-03')).toEqual({ freq: 'weekly', day: 4 })
    expect(scheduleFrom('monthly', '2026-12-15', 1)).toEqual({ freq: 'monthly', day: 1 })
  })
})

describe('repeating entries in the ledger', () => {
  function setup() {
    const l = Ledger.create()
    const cash = [...l.accounts.values()].find((a) => a.subtype === 'cash') as Account
    l.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-01-01' })
    const rent = { type: 'expense' as const, amount: 1_500_000, accountId: cash.id, categoryAccountId: l.categoryAccount('rent').id, memo: 'rent' }
    return { l, cash, rent }
  }

  it('posts what is due, catches up missed months, and never posts twice', () => {
    const { l, cash, rent } = setup()
    const r = l.addRecurring(rent, { freq: 'monthly', day: 1 }, '2026-10-15')
    expect(r.next).toBe('2026-11-01')
    expect(l.postDue('2026-10-31')).toHaveLength(0)
    const posted = l.postDue('2027-01-10')
    expect(posted.map((x) => x.date)).toEqual(['2026-11-01', '2026-12-01', '2027-01-01'])
    expect(posted.every((x) => x.recurringId === r.id && x.memo === 'rent')).toBe(true)
    expect(l.postDue('2027-01-10')).toHaveLength(0)
    expect(r.next).toBe('2027-02-01')
    expect(l.balance(cash.id)).toBe(10_000_000 - 3 * 1_500_000)
  })

  it('pausing stops posting; resuming skips what was missed', () => {
    const { l, rent } = setup()
    const r = l.addRecurring(rent, { freq: 'monthly', day: 1 }, '2026-11-01')
    l.setRecurringActive(r.id, false, '2026-11-02')
    expect(l.postDue('2027-03-01')).toHaveLength(0)
    l.setRecurringActive(r.id, true, '2027-03-15')
    expect(r.next).toBe('2027-04-01')
  })

  it('removing a rule keeps the entries it already posted', () => {
    const { l, rent } = setup()
    const r = l.addRecurring(rent, { freq: 'monthly', day: 1 }, '2026-11-01')
    l.postDue('2026-11-01')
    l.removeRecurring(r.id)
    expect(l.recurring.size).toBe(0)
    expect(l.posted().filter((x) => x.recurringId === r.id)).toHaveLength(1)
  })

  it('refuses a broken rule up front, and survives a snapshot', () => {
    const { l, rent } = setup()
    expect(() => l.addRecurring({ ...rent, accountId: 'nope' }, { freq: 'monthly', day: 1 }, '2026-11-01')).toThrow()
    l.addRecurring(rent, { freq: 'weekly', day: 1 }, '2026-11-01')
    const back = Ledger.fromSnapshot(JSON.parse(JSON.stringify(l.toSnapshot())))
    expect([...back.recurring.values()]).toEqual([...l.recurring.values()])
  })
})

describe('receipt photos on entries', () => {
  it('attaches, carries through edits, and removes', () => {
    const l = Ledger.create()
    const cash = [...l.accounts.values()].find((a) => a.subtype === 'cash') as Account
    const food = l.categoryAccount('food').id
    const t = l.post({ type: 'expense', amount: 50_000, accountId: cash.id, categoryAccountId: food, date: '2026-12-03' })
    expect(l.setReceipt(t.id, 'r1')).toBeUndefined()
    const t2 = l.edit(t.id, { type: 'expense', amount: 60_000, accountId: cash.id, categoryAccountId: food, date: '2026-12-03' })
    expect(t2.receiptId).toBe('r1')
    expect(l.setReceipt(t2.id, 'r2')).toBe('r1')
    expect(l.setReceipt(t2.id, undefined)).toBe('r2')
    expect('receiptId' in l.txns.get(t2.id)!).toBe(false)
    expect(l.audit.filter((a) => a.action === 'receipt')).toHaveLength(3)
  })
})
