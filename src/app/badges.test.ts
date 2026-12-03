import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ledger } from '../ledger/ledger'
import type { Account } from '../ledger/types'
import { badges, streaks } from './badges'

const rs = (n: number) => n * 100

function setup() {
  const l = Ledger.create()
  const cash = [...l.accounts.values()].find((a) => a.subtype === 'cash') as Account
  l.post({ type: 'opening', amount: rs(100000), accountId: cash.id, date: '2026-10-01' })
  const spend = (date: string, amount = 100) =>
    l.post({ type: 'expense', amount: rs(amount), accountId: cash.id, categoryAccountId: l.categoryAccount('food').id, date })
  const earn = (date: string, amount: number) =>
    l.post({ type: 'income', amount: rs(amount), accountId: cash.id, categoryAccountId: l.categoryAccount('salary').id, date })
  return { l, cash, spend, earn }
}

/** Logs entries as if typed on each given day (local noon). */
function onDays(days: string[], log: (day: string) => void) {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const d of days) {
    const [y, m, dd] = d.split('-').map(Number)
    vi.setSystemTime(new Date(y, m - 1, dd, 12))
    log(d)
  }
  vi.useRealTimers()
}

const get = (list: ReturnType<typeof badges>, id: string) => list.find((b) => b.id === id)!

afterEach(() => vi.useRealTimers())

describe('badges', () => {
  it('earns nothing on a fresh book; opening balances do not count', () => {
    const { l } = setup()
    const list = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-12-03' })
    expect(list.filter((b) => b.earned)).toEqual([])
    expect(get(list, 'streak_7')).toMatchObject({ have: 0, need: 7 })
  })

  it('counts streaks by the day an entry was logged, with gaps breaking the run', () => {
    const { l, spend } = setup()
    onDays(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'], (d) => spend(d))
    expect(streaks(l, '2026-11-06')).toEqual({ current: 2, best: 3 })
    expect(streaks(l, '2026-11-07')).toEqual({ current: 2, best: 3 }) // yesterday still counts
    expect(streaks(l, '2026-11-08')).toEqual({ current: 0, best: 3 })
    const list = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-11-08' })
    expect(get(list, 'first_entry').earned).toBe(true)
    expect(get(list, 'streak_3').earned).toBe(true)
    expect(get(list, 'streak_7')).toMatchObject({ earned: false, have: 3 })
  })

  it('several entries on one day are one streak day', () => {
    const { l, spend } = setup()
    onDays(['2026-11-01', '2026-11-01', '2026-11-01'], (d) => spend(d))
    expect(streaks(l, '2026-11-01')).toEqual({ current: 1, best: 1 })
  })

  it('backdated entries count on the day they were logged, not the date they describe', () => {
    const { l, spend } = setup()
    onDays(['2026-11-10', '2026-11-11', '2026-11-12'], () => spend('2026-10-15'))
    expect(streaks(l, '2026-11-12').best).toBe(3)
  })

  it('undone entries do not count', () => {
    const { l, spend } = setup()
    onDays(['2026-11-01'], (d) => l.void(spend(d).id))
    expect(get(badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-11-01' }), 'first_entry').earned).toBe(false)
  })

  it('all square: a loan paid back in full', () => {
    const { l, cash } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: '2026-11-01' })
    const before = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-11-05' })
    expect(get(before, 'all_square').earned).toBe(false)
    l.post({ type: 'repay_in', amount: rs(2000), personId: r.id, accountId: cash.id, date: '2026-11-05' })
    expect(get(badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-11-05' }), 'all_square').earned).toBe(true)
  })

  it('saver and trimmed only look at finished months', () => {
    const { l, spend, earn } = setup()
    earn('2026-10-01', 30000)
    spend('2026-10-10', 20000)
    spend('2026-11-10', 15000)
    // During October nothing is finished yet.
    let list = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-10-31' })
    expect(get(list, 'saver').earned).toBe(false)
    // In November, October is finished: income 30,000 > spending 20,000.
    list = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-11-20' })
    expect(get(list, 'saver').earned).toBe(true)
    expect(get(list, 'trimmed').earned).toBe(false)
    // In December, November (15,000) is finished and lower than October (20,000).
    list = badges({ ledger: l, userTexts: [], backedUp: false, today: '2026-12-01' })
    expect(get(list, 'trimmed').earned).toBe(true)
  })

  it('backup and languages', () => {
    const { l } = setup()
    const list = badges({ ledger: l, userTexts: ['petrol 500', 'सब्जी 200'], backedUp: true, today: '2026-11-01' })
    expect(get(list, 'safe_keeper').earned).toBe(true)
    expect(get(list, 'multilingual').earned).toBe(true)
    const one = badges({ ledger: l, userTexts: ['પેટ્રોલ 300', 'દૂધ 60'], backedUp: false, today: '2026-11-01' })
    expect(get(one, 'multilingual')).toMatchObject({ earned: false, have: 1, need: 2 })
  })
})
