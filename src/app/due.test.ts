import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { dueDigest, respond, upcoming, type AnswerMsg, type ChatMsg, type InfoMsg } from './engine'

const TODAY = '2026-12-04' // a Friday

function chat(today = TODAY) {
  const ledger = Ledger.create()
  const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
  ledger.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-12-01' })
  const history: ChatMsg[] = []
  const say = (text: string, day = today) => {
    const turn = respond(ledger, history, text, 'en', day)
    history.push(...turn.messages)
    return turn.messages as (InfoMsg & AnswerMsg)[]
  }
  const digest = (day: string) => {
    const turn = dueDigest(ledger, 'en', history, day)
    history.push(...turn.messages)
    return (turn.messages as InfoMsg[]).map((m) => m.text)
  }
  return { ledger, say, digest }
}

describe('parsing due dates', () => {
  const ctx = { today: TODAY, people: [{ name: 'Ramesh', aliases: [], receivable: 200_000, payable: 0 }], accounts: [] }
  it.each([
    ['Ramesh due 15 Dec', '2026-12-15'],
    ['Ramesh will return by 20 december', '2026-12-20'],
    ['Ramesh 15 tarikh tak dega', '2026-12-15'],
    ['Ramesh 2 tarikh tak dega', '2027-01-02'], // the 2nd has passed this month
    ['ramesh due 10 jan', '2027-01-10'],
    ['Ramesh due 1 dec', '2026-12-01'], // a few days ago: overdue, not next year
    ['Ramesh due 15/1', '2027-01-15'],
    ['Ramesh kal tak dega', '2026-12-05'],
    ['Ramesh 20 તારીખ સુધી આપશે', '2026-12-20'],
  ])('%s', (text, date) => {
    expect(parse(text, ctx)).toMatchObject({ kind: 'set_due', person: 'Ramesh', date })
  })

  it.each(["what's due?", 'upcoming', 'due'])('%s lists what is due', (text) => {
    expect(parse(text, ctx).kind).toBe('due_list')
  })

  it.each(['Lent 500 to Ramesh', 'office tak auto 50', 'petrol 500', 'Ramesh returned 500 on 3 dec'])('%s is still an entry', (text) => {
    expect(parse(text, ctx).kind).toBe('txns')
  })
})

describe('due dates in chat', () => {
  it('sets a due date, reminds the day before, on the day and when late, and clears once settled', () => {
    const { ledger, say, digest } = chat()
    say('Lent 2000 to Ramesh')
    expect(say('Ramesh due 10 Dec')[0].text).toBe('📅 Ramesh owes you ₹2,000, due 10 Dec. I’ll remind you the day before and on the day.')
    expect(digest('2026-12-08')).toEqual([])
    expect(digest('2026-12-09')).toEqual(['⏰ Ramesh owes you ₹2,000. Due 10 Dec (tomorrow).'])
    expect(digest('2026-12-09')).toEqual([]) // once only
    expect(digest('2026-12-10')).toEqual(['⏰ Ramesh owes you ₹2,000. Due today.'])
    expect(digest('2026-12-11')).toEqual(['⏰ Ramesh owes you ₹2,000. Due 10 Dec (1 day late).'])
    expect(digest('2026-12-15')).toEqual([]) // again a week later, not every day
    expect(digest('2026-12-17')).toEqual(['⏰ Ramesh owes you ₹2,000. Due 10 Dec (7 days late).'])
    say('Ramesh returned 500', '2026-12-17')
    expect(ledger.findPerson('Ramesh')!.due).toBe('2026-12-10')
    say('Ramesh returned 1500', '2026-12-17')
    expect(ledger.findPerson('Ramesh')!.due).toBeUndefined()
    expect(digest('2026-12-24')).toEqual([])
  })

  it('reminders for money you owe, with a WhatsApp button', () => {
    const { ledger, say } = chat()
    say('borrowed 500 from Mahesh')
    expect(say('Mahesh due tomorrow')[0].text).toContain('You owe Mahesh ₹500, due 5 Dec')
    const turn = dueDigest(ledger, 'en', [], TODAY)
    expect(turn.messages[0]).toMatchObject({ text: '⏰ You owe Mahesh ₹500. Due 5 Dec (tomorrow).', wa: ledger.findPerson('Mahesh')!.id })
  })

  it('warns 3 days before an EMI or other repeating entry, once', () => {
    const { say, digest } = chat()
    say('home loan emi 15000 every month on 10th')
    expect(digest('2026-12-06')).toEqual([])
    expect(digest('2026-12-07')).toEqual([expect.stringMatching(/^⏰ Coming up: .+ ₹15,000 on 10 Dec \(in 3 days\)\. It will be added automatically on the day\.$/)])
    expect(digest('2026-12-08')).toEqual([])
  })

  it('answers what is due, and handles settled or unknown people', () => {
    const { say } = chat()
    expect(say("what's due?")[0].text).toContain('Nothing due in the next 30 days')
    say('Lent 2000 to Ramesh')
    say('Ramesh due 20 Dec')
    say('rent 15000 every month on 10th')
    const [list] = say("what's due?")
    expect(list.text).toBe('Coming up in the next 30 days:')
    expect(list.rows!.map((r) => r.label)).toEqual(['10 Dec · Rent', '20 Dec · Ramesh owes you'])
    expect(say('Ramesh due?')[0].text).toBe('⏰ Ramesh owes you ₹2,000. Due 20 Dec (in 16 days).')
    say('Ramesh returned 2000')
    expect(say('Ramesh due 25 Dec')[0].text).toBe('All settled with Ramesh, so nothing is due.')
  })

  it('upcoming leaves out paused repeats and settled people', () => {
    const { ledger, say } = chat()
    say('rent 15000 every month on 10th')
    const r = [...ledger.recurring.values()][0]
    ledger.setRecurringActive(r.id, false, TODAY)
    expect(upcoming(ledger, TODAY)).toEqual([])
  })
})

describe('naming repeating entries', () => {
  it.each([
    ['home loan emi 15000 every month on 5th', 'Home loan EMI'],
    ['rent 15000 every month on 1st', 'Rent'],
    ['netflix 199 monthly', 'Netflix'],
    ['हर महीने 1 तारीख को किराया 15000', 'किराया'],
    ['દર મહિને 1 તારીખે ભાડું 15000', 'ભાડું'],
    ['15000 every month', undefined],
  ])('%s', async (memo, want) => {
    const { recurringName } = await import('./engine')
    expect(recurringName(memo)).toBe(want)
  })
})
