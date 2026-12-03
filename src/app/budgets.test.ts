import { describe, expect, it } from 'vitest'
import { Ledger, LedgerError } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { respond, type ChatMsg, type InfoMsg } from './engine'

const TODAY = '2026-12-15'
const ctx = { today: TODAY, people: [], accounts: [] }

function chat() {
  const ledger = Ledger.create()
  const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
  ledger.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-12-01' })
  const history: ChatMsg[] = []
  /** Sends a message and returns the texts of every reply. */
  const say = (text: string) => {
    const turn = respond(ledger, history, text, 'en', TODAY)
    history.push(...turn.messages)
    return turn.messages.map((m) => (m.role === 'app' && (m.kind === 'info' || m.kind === 'answer') ? (m as InfoMsg).text : m.role === 'app' ? m.kind : ''))
  }
  return { ledger, cash, say }
}

describe('budgets in the ledger', () => {
  it('tracks spending against this month only, and survives a snapshot', () => {
    const { ledger, cash } = chat()
    ledger.setBudget('food', 500_000)
    ledger.setBudget('total', 2_000_000)
    const food = ledger.categoryAccount('food').id
    ledger.post({ type: 'expense', amount: 100_000, accountId: cash.id, categoryAccountId: food, date: '2026-12-02' })
    ledger.post({ type: 'expense', amount: 900_000, accountId: cash.id, categoryAccountId: food, date: '2026-11-20' }) // last month
    ledger.post({ type: 'expense', amount: 50_000, accountId: cash.id, categoryAccountId: ledger.categoryAccount('fuel').id, date: '2026-12-03' })
    const st = ledger.budgetStatus(TODAY)
    expect(st.map((b) => b.key)).toEqual(['total', 'food'])
    expect(st[0]).toMatchObject({ limit: 2_000_000, spent: 150_000, left: 1_850_000, pct: 8 })
    expect(st[1]).toMatchObject({ limit: 500_000, spent: 100_000, pct: 20 })
    const back = Ledger.fromSnapshot(JSON.parse(JSON.stringify(ledger.toSnapshot())))
    expect(back.budgetStatus(TODAY)).toEqual(st)
  })

  it('removes a budget at 0 and refuses income categories', () => {
    const { ledger } = chat()
    ledger.setBudget('fuel', 300_000)
    ledger.setBudget('fuel', 0)
    expect(ledger.budgets.size).toBe(0)
    expect(() => ledger.setBudget('salary', 100)).toThrow(LedgerError)
  })

  it('old books without budgets still load', () => {
    const snap = Ledger.create().toSnapshot()
    delete snap.budgets
    expect(Ledger.fromSnapshot(snap).budgets.size).toBe(0)
  })
})

describe('budget messages', () => {
  it.each([
    ['food budget 5000', { amount: 500_000, category: 'food' }],
    ['budget 30000', { amount: 3_000_000, category: undefined }],
    ['petrol budget 3k', { amount: 300_000, category: 'fuel' }],
    ['खाने का बजट 4000', { amount: 400_000, category: 'food' }],
    ['જમવાનું બજેટ 4000', { amount: 400_000, category: 'food' }],
    ['remove fuel budget', { amount: 0, category: 'fuel' }],
  ])('%s', (text, want) => {
    expect(parse(text, ctx)).toMatchObject({ kind: 'set_budget', ...want })
  })

  it.each(['budget?', 'how much budget left', 'बजट कितना बचा?'])('%s is a question', (text) => {
    expect(parse(text, ctx)).toMatchObject({ kind: 'query', query: { q: 'budget' } })
  })
})

describe('budgets in chat', () => {
  it('sets a budget and reports what is already used', () => {
    const { say } = chat()
    say('food 1000')
    expect(say('food budget 5000')).toEqual(['Food & dining budget: ₹5,000 a month. Used so far this month: ₹1,000 (20%).'])
  })

  it('warns once at 80% and once when crossing the limit', () => {
    const { say } = chat()
    say('food budget 5000')
    expect(say('food 3000')).toEqual(['txn'])
    expect(say('food 1200')).toEqual(['txn', 'Food & dining: ₹4,200 of ₹5,000 used (84%). ₹800 left this month.'])
    expect(say('food 100')).toEqual(['txn']) // already warned at 80%
    expect(say('food 900')).toEqual(['txn', '⚠️ Food & dining budget crossed: ₹5,200 of ₹5,000 (104%).'])
    expect(say('food 50')).toEqual(['txn']) // already over
  })

  it('the overall budget counts every category', () => {
    const { say } = chat()
    say('budget 10000')
    say('petrol 5000')
    expect(say('groceries 3500')).toEqual(['txn', 'Overall: ₹8,500 of ₹10,000 used (85%). ₹1,500 left this month.'])
  })

  it('a backdated expense in an earlier month does not trigger a warning', () => {
    const { say } = chat()
    say('food budget 1000')
    expect(say('food 5000 on 3 november')).toEqual(['txn'])
  })

  it('answers how budgets stand', () => {
    const { say } = chat()
    expect(say('budget?')[0]).toContain('No budgets yet')
    say('food budget 5000')
    say('food 1000')
    expect(say('budget?')).toEqual(['Budgets this month, left to spend:'])
  })
})
