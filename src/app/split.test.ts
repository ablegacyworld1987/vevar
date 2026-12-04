import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { equalParts, intentOf, resplit, respond, type ChatMsg, type InfoMsg } from './engine'

const TODAY = '2026-12-04'
const ctx = { today: TODAY, people: [] as { name: string; aliases: string[]; receivable: number; payable: number }[], accounts: [] }

describe('parsing shared bills', () => {
  it.each([
    ['dinner 2400 split with Ramesh and Suresh', 240_000, ['Ramesh', 'Suresh'], undefined, 'food'],
    ['split 900 for pizza with Amit', 90_000, ['Amit'], undefined, 'food'],
    ['movie 1500 split between Neha, Ravi and Asha', 150_000, ['Neha', 'Ravi', 'Asha'], undefined, 'entertainment'],
    ['Ramesh and I split lunch 600', 60_000, ['Ramesh'], undefined, 'food'],
    ['Ramesh paid 1200 for dinner split with me', 120_000, ['Ramesh'], 'Ramesh', 'food'],
    ['taxi 800 paid by Suresh, split with me and Amit', 80_000, ['Suresh', 'Amit'], 'Suresh', 'transport'],
    ['dinner 2400 Ramesh aur Suresh ke saath baanta', 240_000, ['Ramesh', 'Suresh'], undefined, 'food'],
    ['खाना 2400 रमेश और सुरेश के साथ बाँटा', 240_000, ['रमेश', 'सुरेश'], undefined, 'food'],
    ['જમણ 2400 રમેશ અને સુરેશ સાથે વહેંચ્યું', 240_000, ['રમેશ', 'સુરેશ'], undefined, 'food'],
    ['dinner 2,400 split 3 ways with Ramesh and Suresh', 240_000, ['Ramesh', 'Suresh'], undefined, 'food'],
  ])('%s', (text, amount, people, paidBy, category) => {
    const r = parse(text, ctx)
    expect(r.kind).toBe('split')
    if (r.kind !== 'split') return
    expect(r.amount).toBe(amount)
    expect(r.people.map((p) => p.name)).toEqual(people)
    expect(r.paidBy).toBe(paidBy)
    expect(r.category).toBe(category)
  })

  it('reads a share given after a name', () => {
    const r = parse('dinner 3000 split with Amit 1000 and Neha 500', ctx)
    expect(r).toMatchObject({ kind: 'split', amount: 300_000, people: [{ name: 'Amit', share: 100_000 }, { name: 'Neha', share: 50_000 }] })
  })

  it('a number after the names is the bill when there is no other', () => {
    const r = parse('dinner with Ramesh 2400 split', ctx)
    expect(r).toMatchObject({ kind: 'split', amount: 240_000, people: [{ name: 'Ramesh' }] })
    if (r.kind === 'split') expect(r.people[0].share).toBeUndefined()
  })

  it('finds people the user already has', () => {
    const r = parse('split petrol 1000 with ramesh', { ...ctx, people: [{ name: 'Ramesh', aliases: [], receivable: 0, payable: 0 }] })
    expect(r).toMatchObject({ kind: 'split', people: [{ name: 'Ramesh' }], category: 'fuel' })
  })

  it('asks for names when it has none', () => {
    expect(parse('split 2400 with friends', ctx).kind).toBe('split_unclear')
    expect(parse('split 2400 4 ways', ctx).kind).toBe('split_unclear')
  })

  it('leaves other messages alone', () => {
    expect(parse('petrol 500', ctx).kind).toBe('txns')
    expect(parse('Lent 2000 to Ramesh', ctx).kind).toBe('txns')
  })
})

describe('shared bills in the ledger', () => {
  function chat() {
    const ledger = Ledger.create()
    const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
    ledger.post({ type: 'opening', amount: 1_000_000, accountId: cash.id, date: '2026-12-01' })
    const history: ChatMsg[] = []
    const say = (text: string) => {
      const turn = respond(ledger, history, text, 'en', TODAY)
      history.push(...turn.messages)
      return turn
    }
    const person = (name: string) => ledger.findPerson(name)!
    return { ledger, cash, say, person }
  }

  it('you paid: your share is spending, friends owe you theirs', () => {
    const { ledger, cash, say, person } = chat()
    const turn = say('dinner 2400 split with Ramesh and Suresh')
    expect(turn.changed).toBe(true)
    expect((turn.messages[1] as InfoMsg).text).toBe('Split ₹2,400 between 3 people. Your share is ₹800.')
    expect(ledger.balance(cash.id)).toBe(1_000_000 - 240_000)
    expect(ledger.personBalance(person('Ramesh').id).net).toBe(80_000)
    expect(ledger.personBalance(person('Suresh').id).net).toBe(80_000)
    const tot = ledger.totals('2026-12-01', TODAY)
    expect(tot.expense).toBe(80_000)
  })

  it('a friend paid: your share is spending and you owe them', () => {
    const { ledger, cash, say, person } = chat()
    say('Ramesh paid 1200 for dinner split with me')
    expect(ledger.balance(cash.id)).toBe(1_000_000)
    expect(ledger.personBalance(person('Ramesh').id).net).toBe(-60_000)
    expect(ledger.totals('2026-12-01', TODAY).expense).toBe(60_000)
  })

  it('a friend paid for three: only your share is owed to them', () => {
    const { ledger, say, person } = chat()
    say('taxi 900 paid by Suresh, split with me and Amit')
    expect(ledger.personBalance(person('Suresh').id).net).toBe(-30_000)
    expect(ledger.personBalance(person('Amit').id).net).toBe(0)
  })

  it('named shares are kept; the rest is split between those left', () => {
    const { ledger, say, person } = chat()
    say('dinner 3000 split with Amit 1000 and Neha')
    expect(ledger.personBalance(person('Amit').id).net).toBe(100_000)
    expect(ledger.personBalance(person('Neha').id).net).toBe(100_000)
    expect(ledger.totals('2026-12-01', TODAY).expense).toBe(100_000)
  })

  it('odd paise stay with whoever paid', () => {
    expect(equalParts(100_000, 3)).toEqual([33_334, 33_333, 33_333])
    const { ledger, say, person } = chat()
    say('lunch 1000 split with Cy and Bo')
    expect(ledger.personBalance(person('Bo').id).net).toBe(33_333)
    expect(ledger.totals('2026-12-01', TODAY).expense).toBe(33_334)
  })

  it('refuses shares bigger than the bill', () => {
    const { ledger, say } = chat()
    const turn = say('dinner 1000 split with Amit 800 and Neha 500')
    expect(turn.changed).toBe(false)
    expect((turn.messages[0] as InfoMsg).text).toContain('more than the bill')
    expect(ledger.posted().filter((x) => x.type === 'split')).toHaveLength(0)
  })

  it('friends settle up with ordinary repayments', () => {
    const { ledger, say, person } = chat()
    say('dinner 2400 split with Ramesh and Suresh')
    say('Ramesh returned 800')
    expect(ledger.personBalance(person('Ramesh').id).net).toBe(0)
    expect(ledger.txnPeople(ledger.posted().find((x) => x.type === 'split')!)).toHaveLength(2)
  })

  it('cannot delete a split someone has already paid back', () => {
    const { ledger, say } = chat()
    say('dinner 2400 split with Ramesh and Suresh')
    say('Ramesh returned 800')
    const split = ledger.posted().find((x) => x.type === 'split')!
    expect(() => ledger.void(split.id)).toThrow(/repayments/)
  })

  it('undo removes it; editing the amount splits equally again', () => {
    const { ledger, say, person } = chat()
    say('dinner 2400 split with Ramesh and Suresh')
    say('make it 3000')
    expect(ledger.personBalance(person('Ramesh').id).net).toBe(100_000)
    expect(ledger.totals('2026-12-01', TODAY).expense).toBe(100_000)
    say('undo')
    expect(ledger.personBalance(person('Ramesh').id).net).toBe(0)
    expect(ledger.totals('2026-12-01', TODAY).expense).toBe(0)
  })

  it('an uneven split keeps its shares when the amount changes', () => {
    const { ledger, say } = chat()
    say('dinner 3000 split with Amit 1000 and Neha 500')
    const t = ledger.posted().find((x) => x.type === 'split')!
    const next = resplit(intentOf(ledger, t), 400_000)
    expect(next).toMatchObject({ amount: 400_000, shares: [{ amount: 100_000 }, { amount: 50_000 }] })
  })

  it('survives a snapshot and an edit', () => {
    const { ledger, say } = chat()
    say('dinner 2400 split with Ramesh and Suresh')
    const back = Ledger.fromSnapshot(JSON.parse(JSON.stringify(ledger.toSnapshot())))
    const t = back.posted().find((x) => x.type === 'split')!
    expect(t.split?.shares).toHaveLength(2)
    const i = intentOf(back, t)
    const t2 = back.edit(t.id, { ...i, date: '2026-12-02' })
    expect(t2.split?.total).toBe(240_000)
    expect(back.txnPeople(t2)).toEqual(back.txnPeople(t))
  })

  it('replies in Hindi and Gujarati', () => {
    const { say } = chat()
    expect((say('खाना 2400 रमेश और सुरेश के साथ बाँटा').messages[1] as InfoMsg).text).toBe('₹2,400 को 3 लोगों में बाँटा। आपका हिस्सा ₹800 है।')
    expect((say('split 2400 with friends').messages[0] as InfoMsg).text).toContain('Who did you split it with?')
  })
})
