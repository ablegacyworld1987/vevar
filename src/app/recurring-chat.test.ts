import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { describeSchedule, respond, runRecurring, type ChatMsg, type InfoMsg } from './engine'

const TODAY = '2026-12-03' // a Thursday
const ctx = { today: TODAY, people: [], accounts: [] }

describe('parsing repeating entries', () => {
  it.each([
    ['rent 15000 every month on 1st', 'monthly', 1, 'expense', 'rent', 1_500_000],
    ['Rent 15000 monthly', 'monthly', undefined, 'expense', 'rent', 1_500_000],
    ['netflix 199 every month on the 5th', 'monthly', 5, 'expense', undefined, 19_900],
    ['salary 50000 every month on 1st', 'monthly', 1, 'income', 'salary', 5_000_000],
    ['gym 1000 monthly on 10', 'monthly', 10, 'expense', undefined, 100_000],
    ['milk 60 daily', 'daily', undefined, 'expense', 'groceries', 6_000],
    ['maid 2000 har mahine 7 tarikh ko', 'monthly', 7, 'expense', undefined, 200_000],
    ['हर महीने 1 तारीख को किराया 15000', 'monthly', 1, 'expense', 'rent', 1_500_000],
    ['दूध 60 रोज़', 'daily', undefined, 'expense', 'groceries', 6_000],
    ['દર મહિને 1 તારીખે ભાડું 15000', 'monthly', 1, 'expense', 'rent', 1_500_000],
    ['vegetables 300 every sunday', 'weekly', 0, 'expense', 'groceries', 30_000],
    ['insurance 12000 yearly', 'yearly', undefined, 'expense', undefined, 1_200_000],
  ])('%s', (text, freq, day, type, category, amount) => {
    const r = parse(text, ctx)
    expect(r).toMatchObject({ kind: 'set_recurring', freq, day })
    if (r.kind !== 'set_recurring') return
    expect(r.draft).toMatchObject({ type, amount, date: TODAY })
    if (category) expect(r.draft.category).toBe(category)
  })

  it('a monthly loan to a person is not something it can repeat', () => {
    expect(parse('give Ramesh 500 every month', ctx).kind).toBe('recurring_unclear')
  })

  it.each(['how much did I spend this month?', 'food budget 5000 a month', 'petrol 500', 'is mahine kitna kharch hua'])('%s is not a repeat', (text) => {
    expect(parse(text, ctx).kind).not.toMatch(/recurring/)
  })
})

describe('repeating entries in chat', () => {
  function chat() {
    const ledger = Ledger.create()
    const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
    ledger.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-12-01' })
    const history: ChatMsg[] = []
    const say = (text: string, today = TODAY) => {
      const turn = respond(ledger, history, text, 'en', today)
      history.push(...turn.messages)
      return turn.messages.map((m) => (m.role === 'app' && m.kind === 'info' ? (m as InfoMsg).text : m.role === 'app' ? m.kind : ''))
    }
    return { ledger, cash, say }
  }

  it('starting on a later day waits; it posts when that day comes', () => {
    const { ledger, say } = chat()
    expect(say('rent 15000 every month on 5th')).toEqual([
      '↻ Rent 15,000 will repeat every month on the 5th. Next: 5 Dec. Pause or stop it in Ledger → Repeating.'.replace('15,000', '₹15,000'),
    ])
    expect(runRecurring(ledger, 'en', '2026-12-04').messages).toEqual([])
    const turn = runRecurring(ledger, 'en', '2026-12-05')
    expect(turn.changed).toBe(true)
    expect((turn.messages[0] as InfoMsg).text).toBe('↻ Added a repeating entry that came due:')
    expect(ledger.posted().filter((x) => x.recurringId)).toHaveLength(1)
    expect(runRecurring(ledger, 'en', '2026-12-05').changed).toBe(false)
  })

  it('without a day it starts today and posts today', () => {
    const { ledger, say } = chat()
    expect(say('gym 1000 monthly')).toEqual(['txn', expect.stringContaining('every month on the 3rd. Next: 3 Jan 2027')])
    expect(ledger.posted().filter((x) => x.recurringId && x.date === TODAY)).toHaveLength(1)
  })

  it('catches up after the app was closed for months', () => {
    const { ledger, say } = chat()
    say('rent 15000 every month on 5th')
    const turn = runRecurring(ledger, 'en', '2027-03-10')
    expect((turn.messages[0] as InfoMsg).text).toBe('↻ Added 4 repeating entries that came due:')
  })

  it('budget warnings apply to entries added automatically', () => {
    const { ledger, say } = chat()
    say('rent budget 10000')
    say('rent 15000 every month on 5th')
    const texts = runRecurring(ledger, 'en', '2026-12-05').messages.map((m) => (m as InfoMsg).text)
    expect(texts[2]).toContain('Rent budget crossed')
  })

  it('describes schedules in every language', () => {
    expect(describeSchedule({ freq: 'weekly', day: 1 }, 'en')).toBe('every Monday')
    expect(describeSchedule({ freq: 'monthly', day: 22 }, 'en')).toBe('every month on the 22nd')
    expect(describeSchedule({ freq: 'monthly', day: 12 }, 'en')).toBe('every month on the 12th')
    expect(describeSchedule({ freq: 'monthly', day: 1 }, 'hi')).toBe('हर महीने 1 तारीख को')
    expect(describeSchedule({ freq: 'weekly', day: 1 }, 'gu')).toBe('દર સોમવાર')
    expect(describeSchedule({ freq: 'yearly', day: 15, month: 8 }, 'en')).toBe('every year on 15 August')
  })
})
