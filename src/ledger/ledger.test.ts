import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { Ledger, LedgerError } from './ledger'
import type { Account } from './types'

const D = '2026-12-03'
const rs = (n: number) => n * 100 // rupees -> paise

/** Start state for every case: Cash ₹10,000, SBI ₹50,000, no loans. */
function setup() {
  const l = Ledger.create()
  const cash = [...l.accounts.values()].find((a) => a.subtype === 'cash') as Account
  const sbi = l.addAccount({ name: 'SBI', kind: 'asset', subtype: 'bank' })
  const gpay = l.addAccount({ name: 'GPay', kind: 'asset', subtype: 'upi' })
  l.post({ type: 'opening', amount: rs(10000), accountId: cash.id, date: '2026-12-01' })
  l.post({ type: 'opening', amount: rs(50000), accountId: sbi.id, date: '2026-12-01' })
  const cat = (k: string) => l.categoryAccount(k).id
  const month = () => l.totals('2026-12-01', '2026-12-31')
  return { l, cash, sbi, gpay, cat, month }
}

describe('posting rules (blueprint section 10)', () => {
  it('T1 expense reduces cash and counts as expense', () => {
    const { l, cash, cat, month } = setup()
    l.post({ type: 'expense', amount: rs(500), accountId: cash.id, categoryAccountId: cat('fuel'), date: D })
    expect(l.balance(cash.id)).toBe(rs(9500))
    expect(month().expense).toBe(rs(500))
    expect(month().income).toBe(0)
  })

  it('T2 income raises bank and counts as income', () => {
    const { l, sbi, cat, month } = setup()
    l.post({ type: 'income', amount: rs(30000), accountId: sbi.id, categoryAccountId: cat('salary'), date: D })
    expect(l.balance(sbi.id)).toBe(rs(80000))
    expect(month().income).toBe(rs(30000))
  })

  it('T3 transfer moves money without income, expense or net-worth change', () => {
    const { l, sbi, gpay, month } = setup()
    const before = l.netWorth()
    l.post({ type: 'transfer', amount: rs(5000), fromId: sbi.id, toId: gpay.id, date: D })
    expect(l.balance(sbi.id)).toBe(rs(45000))
    expect(l.balance(gpay.id)).toBe(rs(5000))
    expect(month()).toMatchObject({ income: 0, expense: 0 })
    expect(l.netWorth()).toBe(before)
  })

  it('T4 lending is a receivable, not an expense', () => {
    const { l, cash, month } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    expect(l.balance(cash.id)).toBe(rs(8000))
    expect(l.personBalance(r.id).receivable).toBe(rs(2000))
    expect(month().expense).toBe(0)
    expect(l.netWorth()).toBe(rs(60000))
  })

  it('T5 partial repayment reduces what is owed and is not income', () => {
    const { l, cash, month } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'repay_in', amount: rs(500), personId: r.id, accountId: cash.id, date: D })
    expect(l.balance(cash.id)).toBe(rs(8500))
    expect(l.personBalance(r.id).receivable).toBe(rs(1500))
    expect(month().income).toBe(0)
  })

  it('T6 full repayment settles the loan', () => {
    const { l, cash, month } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'repay_in', amount: rs(500), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'repay_in', amount: rs(1500), personId: r.id, accountId: cash.id, date: D })
    expect(l.personBalance(r.id).receivable).toBe(0)
    expect(l.loansGiven(r.id).every((x) => x.outstanding === 0)).toBe(true)
    expect(month().income).toBe(0)
  })

  it('T7 over-repayment is refused until the user says what the extra is', () => {
    const { l, cash } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    let err: unknown
    try {
      l.post({ type: 'repay_in', amount: rs(2500), personId: r.id, accountId: cash.id, date: D })
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(LedgerError)
    expect((err as LedgerError).code).toBe('overpayment')
    expect((err as LedgerError).data).toEqual({ owed: rs(2000), excess: rs(500) })
    l.post({ type: 'repay_in', amount: rs(2500), personId: r.id, accountId: cash.id, date: D, excessAs: 'payable' })
    expect(l.personBalance(r.id)).toEqual({ receivable: 0, payable: rs(500), net: -rs(500) })
  })

  it('T8 borrowing is a liability, not income', () => {
    const { l, cash, month } = setup()
    const m = l.ensurePerson('Mahesh')
    l.post({ type: 'borrow', amount: rs(1000), personId: m.id, accountId: cash.id, date: D })
    expect(l.balance(cash.id)).toBe(rs(11000))
    expect(l.personBalance(m.id).payable).toBe(rs(1000))
    expect(month().income).toBe(0)
  })

  it('T9 repaying a loan you took is not an expense', () => {
    const { l, cash, month } = setup()
    const m = l.ensurePerson('Mahesh')
    l.post({ type: 'borrow', amount: rs(1000), personId: m.id, accountId: cash.id, date: D })
    l.post({ type: 'repay_out', amount: rs(400), personId: m.id, accountId: cash.id, date: D })
    expect(l.balance(cash.id)).toBe(rs(10600))
    expect(l.personBalance(m.id).payable).toBe(rs(600))
    expect(month().expense).toBe(0)
  })

  it('T10 two-way loans show a net figure but keep gross amounts', () => {
    const { l, cash } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'borrow', amount: rs(800), personId: r.id, accountId: cash.id, date: D })
    expect(l.personBalance(r.id)).toEqual({ receivable: rs(2000), payable: rs(800), net: rs(1200) })
  })

  it('T11 repayments settle the oldest loan first', () => {
    const { l, cash } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(1000), personId: r.id, accountId: cash.id, date: '2026-03-01' })
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: '2026-03-05' })
    l.post({ type: 'repay_in', amount: rs(1500), personId: r.id, accountId: cash.id, date: '2026-03-10' })
    expect(l.loansGiven(r.id).map((x) => x.outstanding)).toEqual([0, rs(1500)])
  })

  it('T12 edit voids the old version and posts a new one', () => {
    const { l, cash, cat, month } = setup()
    const t1 = l.post({ type: 'expense', amount: rs(500), accountId: cash.id, categoryAccountId: cat('fuel'), date: D })
    const t2 = l.edit(t1.id, { type: 'expense', amount: rs(450), accountId: cash.id, categoryAccountId: cat('fuel'), date: D })
    expect(l.txns.get(t1.id)?.status).toBe('voided')
    expect(t2.version).toBe(2)
    expect(t2.supersedes).toBe(t1.id)
    expect(l.balance(cash.id)).toBe(rs(9550))
    expect(l.audit.filter((a) => a.txnId === t1.id || a.txnId === t2.id)).toHaveLength(2)
    expect(month().expense).toBe(rs(450))
    expect(() => l.restore(t1.id)).toThrow(LedgerError)
  })

  it('T13 delete is a soft void and restore brings it back exactly', () => {
    const { l, cash } = setup()
    const r = l.ensurePerson('Ramesh')
    const t = l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    l.void(t.id)
    expect(l.personBalance(r.id).receivable).toBe(0)
    l.restore(t.id)
    expect(l.personBalance(r.id).receivable).toBe(rs(2000))
  })

  it('T14 writing off a loan is an expense, only by explicit action', () => {
    const { l, cash, month } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(1500), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'writeoff', amount: rs(1500), personId: r.id, date: D })
    expect(month().expense).toBe(rs(1500))
    expect(l.personBalance(r.id).receivable).toBe(0)
    expect(() => l.post({ type: 'writeoff', amount: 1, personId: r.id, date: D })).toThrow(LedgerError)
  })

  it('T15 card purchase counts once; paying the card is a transfer', () => {
    const { l, sbi, cat, month } = setup()
    const card = l.addAccount({ name: 'HDFC card', kind: 'liability', subtype: 'card' })
    l.post({ type: 'expense', amount: rs(3000), accountId: card.id, categoryAccountId: cat('shopping'), date: D })
    expect(l.balance(card.id)).toBe(rs(3000))
    l.post({ type: 'transfer', amount: rs(3000), fromId: sbi.id, toId: card.id, date: D })
    expect(l.balance(card.id)).toBe(0)
    expect(month().expense).toBe(rs(3000))
  })

  // T16 (multi-currency) is Phase 2: the MVP keeps one currency per book.

  it('T17 snapshot restore reproduces every balance and audit row', () => {
    const { l, cash, cat } = setup()
    const r = l.ensurePerson('Ramesh')
    l.post({ type: 'lend', amount: rs(2000), personId: r.id, accountId: cash.id, date: D })
    l.post({ type: 'expense', amount: rs(120), accountId: cash.id, categoryAccountId: cat('groceries'), date: D })
    const copy = Ledger.fromSnapshot(JSON.parse(JSON.stringify(l.toSnapshot())))
    for (const a of l.accounts.values()) expect(copy.balance(a.id)).toBe(l.balance(a.id))
    expect(copy.audit).toEqual(l.audit)
    expect(copy.personBalance(r.id)).toEqual(l.personBalance(r.id))
  })

  it('rejects non-integer and non-positive amounts', () => {
    const { l, cash, cat } = setup()
    expect(() => l.post({ type: 'expense', amount: 10.5, accountId: cash.id, categoryAccountId: cat('fuel'), date: D })).toThrow(LedgerError)
    expect(() => l.post({ type: 'expense', amount: 0, accountId: cash.id, categoryAccountId: cat('fuel'), date: D })).toThrow(LedgerError)
  })
})

describe('properties', () => {
  it('for any valid sequence: every txn balances, and net worth = opening + income − expense', () => {
    const op = fc.record({
      kind: fc.constantFrom('expense', 'income', 'transfer', 'lend', 'borrow', 'repay_in', 'repay_out', 'void'),
      amount: fc.integer({ min: 1, max: 5_000_000 }),
      person: fc.constantFrom('A', 'B', 'C'),
      pick: fc.nat(),
    })
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        const { l, cash, sbi, cat } = setup()
        const opening = l.netWorth()
        for (const o of ops) {
          const p = l.ensurePerson(o.person)
          const acc = o.pick % 2 ? cash.id : sbi.id
          const base = { amount: o.amount, date: D }
          try {
            if (o.kind === 'expense') l.post({ ...base, type: 'expense', accountId: acc, categoryAccountId: cat('food') })
            else if (o.kind === 'income') l.post({ ...base, type: 'income', accountId: acc, categoryAccountId: cat('salary') })
            else if (o.kind === 'transfer') l.post({ ...base, type: 'transfer', fromId: cash.id, toId: sbi.id })
            else if (o.kind === 'lend') l.post({ ...base, type: 'lend', personId: p.id, accountId: acc })
            else if (o.kind === 'borrow') l.post({ ...base, type: 'borrow', personId: p.id, accountId: acc })
            else if (o.kind === 'repay_in') l.post({ ...base, type: 'repay_in', personId: p.id, accountId: acc, excessAs: 'payable' })
            else if (o.kind === 'repay_out') l.post({ ...base, type: 'repay_out', personId: p.id, accountId: acc, excessAs: 'receivable' })
            else {
              const posted = l.posted().filter((t) => t.type !== 'opening')
              if (posted.length) l.void(posted[o.pick % posted.length].id)
            }
          } catch (e) {
            if (!(e instanceof LedgerError)) throw e
          }
        }
        for (const t of l.txns.values()) expect(t.lines.reduce((s, x) => s + x.amount, 0)).toBe(0)
        const tot = l.totals('0000-01-01', '9999-12-31')
        expect(l.netWorth()).toBe(opening + tot.income - tot.expense)
        for (const p of l.people.values()) {
          const b = l.personBalance(p.id)
          expect(b.receivable).toBeGreaterThanOrEqual(0)
          expect(b.payable).toBeGreaterThanOrEqual(0)
        }
      }),
      { numRuns: 300 },
    )
  })
})
