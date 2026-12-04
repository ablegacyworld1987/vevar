import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { respond, type ChatMsg } from './engine'
import { monthReport, prevMonth } from './report'

function book() {
  const l = Ledger.create()
  const cash = l.moneyAccounts().find((a) => a.subtype === 'cash')!
  l.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-10-01' })
  const history: ChatMsg[] = []
  const say = (text: string, today: string) => history.push(...respond(l, history, text, 'en', today).messages)
  return { l, say }
}

describe('monthly report', () => {
  it('totals, categories, last month and the change', () => {
    const { l, say } = book()
    say('petrol 1000', '2026-11-10')
    say('lunch 500', '2026-11-12')
    say('petrol 1500', '2026-12-02')
    say('groceries 900', '2026-12-03')
    say('lunch 600', '2026-12-03')
    say('salary 30000', '2026-12-01')
    const r = monthReport(l, '2026-12', '2026-12-04')
    expect(r).toMatchObject({ from: '2026-12-01', to: '2026-12-31', through: '2026-12-04', income: 3_000_000, expense: 300_000, saved: 2_700_000 })
    expect(r.lastMonth).toEqual({ month: '2026-11', income: 0, expense: 150_000 })
    expect(r.change).toBe(100)
    const fuel = l.categoryAccount('fuel').id
    expect(r.categories[0]).toEqual({ accountId: fuel, amount: 150_000, pct: 50, lastMonth: 100_000 })
    expect(r.categories.map((c) => c.amount)).toEqual([150_000, 90_000, 60_000])
  })

  it('days run to today in the current month and to the end in a past one', () => {
    const { l, say } = book()
    say('petrol 1000', '2026-11-10')
    say('lunch 600', '2026-12-03')
    say('tea 100', '2026-12-03')
    const now = monthReport(l, '2026-12', '2026-12-04')
    expect(now.days).toHaveLength(4)
    expect(now.biggestDay).toEqual({ date: '2026-12-03', amount: 70_000 })
    expect(now.perDay).toBe(17_500)
    expect(monthReport(l, '2026-11', '2026-12-04').days).toHaveLength(30)
  })

  it('counts only your share of split bills, and leaves loans and transfers out', () => {
    const { l, say } = book()
    say('dinner 2400 split with Ramesh and Suresh', '2026-12-02')
    say('Lent 5000 to Mahesh', '2026-12-02')
    say('Ramesh paid 1000 for movie split with me', '2026-12-03')
    const r = monthReport(l, '2026-12', '2026-12-04')
    expect(r.expense).toBe(80_000 + 50_000)
    expect(r.entries.map((e) => e.amount)).toEqual([80_000, 50_000])
    expect(r.splits).toEqual({ count: 2, yourShare: 130_000 })
    expect(r.top[0].amount).toBe(80_000)
  })

  it('shows budgets, goals and who owed what at the month end', () => {
    const { l, say } = book()
    say('food budget 1000', '2026-12-01')
    say('budget 20000', '2026-12-01')
    say('lunch 1200', '2026-12-02')
    say('save 50000 for Goa trip', '2026-11-01')
    say('saved 3000 for goa trip', '2026-11-05')
    say('saved 2000 for goa trip', '2026-12-02')
    say('Lent 2000 to Ramesh', '2026-11-20')
    say('Ramesh returned 500', '2026-12-10')
    const nov = monthReport(l, '2026-11', '2026-12-20')
    expect(nov.goals).toEqual({ movedIn: 300_000, setAside: 300_000 })
    expect(nov.people).toEqual([{ personId: l.findPerson('Ramesh')!.id, owedToYou: 200_000, youOwe: 0 }])
    const dec = monthReport(l, '2026-12', '2026-12-20')
    expect(dec.goals).toEqual({ movedIn: 200_000, setAside: 500_000 })
    expect(dec.people[0].owedToYou).toBe(150_000)
    expect(dec.budgetTotal).toBe(2_000_000)
    expect(dec.categories[0].budget).toBe(100_000)
  })

  it('an empty month', () => {
    const { l } = book()
    const r = monthReport(l, '2026-12', '2026-12-04')
    expect(r).toMatchObject({ expense: 0, change: null, entries: [], categories: [], top: [], perDay: 0 })
    expect(r.biggestDay).toBeUndefined()
  })

  it('last month across a year end', () => {
    expect(prevMonth('2027-01')).toBe('2026-12')
  })
})
