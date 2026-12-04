import { describe, expect, it } from 'vitest'
import { Ledger, LedgerError } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { available, goalStatus, respond, runRecurring, undo, type ChatMsg, type InfoMsg, type TxnMsg } from './engine'

const TODAY = '2026-12-04'

function chat() {
  const ledger = Ledger.create()
  const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
  ledger.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-12-01' })
  const history: ChatMsg[] = []
  const say = (text: string, day = TODAY) => {
    const turn = respond(ledger, history, text, 'en', day)
    history.push(...turn.messages)
    return turn.messages.map((m) => (m.role === 'app' && m.kind === 'info' ? (m as InfoMsg).text : m.role === 'app' ? m.kind : ''))
  }
  return { ledger, cash, say, history }
}

describe('goals in the ledger', () => {
  it('keeps goal money apart from spending money, and survives a snapshot', () => {
    const { ledger, cash } = chat()
    const g = ledger.addGoal('Goa trip', 5_000_000, '2027-03-31')
    ledger.post({ type: 'transfer', amount: 1_200_000, fromId: cash.id, toId: g.accountId, date: TODAY })
    expect(ledger.goalSaved(g.id)).toBe(1_200_000)
    expect(available(ledger)).toBe(10_000_000 - 1_200_000)
    expect(ledger.netWorth()).toBe(10_000_000)
    expect(ledger.moneyAccounts().some((a) => a.id === g.accountId)).toBe(false)
    expect(ledger.totals('2026-12-01', '2026-12-31').expense).toBe(0)
    const back = Ledger.fromSnapshot(JSON.parse(JSON.stringify(ledger.toSnapshot())))
    expect(back.goalSaved(back.findGoal('goa TRIP')!.id)).toBe(1_200_000)
  })

  it('refuses bad goals, and deleting one that still has money', () => {
    const { ledger, cash } = chat()
    expect(() => ledger.addGoal('', 100)).toThrow(LedgerError)
    expect(() => ledger.addGoal('Bike', 0)).toThrow(LedgerError)
    const g = ledger.addGoal('Bike', 8_000_000)
    expect(() => ledger.addGoal('bike', 100)).toThrow(LedgerError)
    ledger.post({ type: 'transfer', amount: 100_000, fromId: cash.id, toId: g.accountId, date: TODAY })
    expect(() => ledger.removeGoal(g.id)).toThrow('Take the money out')
    ledger.post({ type: 'transfer', amount: 100_000, fromId: g.accountId, toId: cash.id, date: TODAY })
    ledger.removeGoal(g.id)
    expect(ledger.goals.size).toBe(0)
    ledger.updateGoal(ledger.addGoal('Phone', 100).id, { name: 'New phone', target: 3_000_000, deadline: '2027-06-30' })
    expect(ledger.findGoal('new phone')).toMatchObject({ target: 3_000_000, deadline: '2027-06-30' })
  })

  it('works out how much to save each month', () => {
    const { ledger } = chat()
    const g = ledger.addGoal('Goa trip', 5_000_000, '2027-03-31')
    expect(goalStatus(ledger, g.id, TODAY)).toMatchObject({ pct: 0, left: 5_000_000, perMonth: 1_250_000, late: false })
    expect(goalStatus(ledger, g.id, '2027-04-02')).toMatchObject({ late: true, perMonth: undefined })
  })
})

describe('parsing goal messages', () => {
  const ctx = { today: TODAY, people: [], accounts: [{ name: 'Savings', subtype: 'bank' }], goals: [{ name: 'Goa trip' }] }
  it.each([
    ['save 50000 for new bike by march', { kind: 'goal_new', name: 'New bike', target: 5_000_000, deadline: '2027-03-31' }],
    ['goal laptop 80000', { kind: 'goal_new', name: 'Laptop', target: 8_000_000 }],
    ['save 1 lakh for wedding in 10 months', { kind: 'goal_new', name: 'Wedding', target: 10_000_000, deadline: '2027-10-31' }],
    ['iPhone ke liye 70000 bachana hai', { kind: 'goal_new', name: 'IPhone', target: 7_000_000 }],
    ['बाइक के लिए 60000 बचाना है', { kind: 'goal_new', name: 'बाइक', target: 6_000_000 }],
    ['save 5000', { kind: 'goal_new', name: undefined, target: 500_000 }],
    ['saved 2000 for goa trip', { kind: 'goal_move', goal: 'Goa trip', amount: 200_000, out: false }],
    ['put 1500 in Goa trip from savings', { kind: 'goal_move', goal: 'Goa trip', amount: 150_000, out: false, account: { name: 'Savings' } }],
    ['goa trip 3000 jama', { kind: 'goal_move', goal: 'Goa trip', amount: 300_000, out: false }],
    ['took 1000 from goa trip', { kind: 'goal_move', goal: 'Goa trip', amount: 100_000, out: true }],
    ['goa trip se 500 nikale', { kind: 'goal_move', goal: 'Goa trip', amount: 50_000, out: true }],
    ['goals?', { kind: 'goal_list' }],
    ['goa trip?', { kind: 'goal_list', goal: 'Goa trip' }],
  ])('%s', (text, want) => {
    expect(parse(text, ctx)).toMatchObject(want)
  })

  it.each(['transfer 5000 to savings', 'petrol 500', 'goa trip hotel 3000 by card'])('%s is not a goal message', (text) => {
    expect(parse(text, ctx).kind).toMatch(/txns|unknown/)
  })

  it('"save 5000 every month for Goa trip" repeats a transfer into the goal', () => {
    expect(parse('save 5000 every month for goa trip on 1st', ctx)).toMatchObject({
      kind: 'set_recurring',
      freq: 'monthly',
      day: 1,
      draft: { type: 'transfer', amount: 500_000, goal: 'Goa trip' },
    })
  })
})

describe('goals in chat', () => {
  it('creates, fills with cheers, warns when taking too much, and undoes', () => {
    const { ledger, say, history } = chat()
    expect(say('save 50000 for Goa trip by march')).toEqual([
      '🎯 New goal: Goa trip, ₹50,000 by 31 Mar 2027. That’s about ₹12,500 a month. Add money with “saved 2000 for Goa trip”.',
    ])
    expect(say('saved 10000 for goa trip')).toEqual(['txn', '🎯 Goa trip: ₹10,000 of ₹50,000 (20%). ₹40,000 to go. Save ₹10,000 a month to make it by 31 Mar 2027.'])
    expect(say('saved 3000 for goa trip')[1]).toMatch(/^👏 A quarter of the way! 🎯 Goa trip: ₹13,000/)
    expect(say('saved 12000 for goa trip')[1]).toMatch(/^💪 Halfway there!/)
    expect(say('took 30000 from goa trip')).toEqual(['Goa trip only has ₹25,000 saved.'])
    say('saved 25000 for goa trip')
    expect(say('goa trip?')).toEqual(['🎉 Goal reached! Goa trip: ₹50,000 saved.'])
    const last = [...history].reverse().find((m): m is TxnMsg => m.role === 'app' && m.kind === 'txn')!
    undo(ledger, last, 'en')
    expect(ledger.goalSaved(ledger.findGoal('Goa trip')!.id)).toBe(2_500_000)
    expect(say('save 1000')).toEqual(['What are you saving for? Try “save 50000 for Goa trip by March”.'])
    expect(say('goal goa trip 9000')[1]).toContain('₹34,000') // known goal + amount = add money
  })

  it('lists goals, or says how to start', () => {
    const { say } = chat()
    expect(say('goals?')[0]).toContain('No savings goals yet')
    say('goal bike 80000')
    say('goal laptop 50000')
    say('saved 40000 for laptop')
    expect(say('goals?')).toEqual(['🎯 Laptop: ₹40,000 of ₹50,000 (80%). ₹10,000 to go.', '🎯 Bike: ₹0 of ₹80,000 (0%). ₹80,000 to go.'])
  })

  it('saves into a goal every month on its own', () => {
    const { ledger, say } = chat()
    say('goal goa trip 50000')
    say('save 5000 every month for goa trip on 5th')
    runRecurring(ledger, 'en', '2027-01-06')
    expect(ledger.goalSaved(ledger.findGoal('Goa trip')!.id)).toBe(1_000_000) // 5 Dec and 5 Jan
  })
})
