import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { answerAsk, respond, type AskMsg, type ChatMsg, type TxnMsg } from './engine'

const TODAY = '2026-12-03'

function chat() {
  const ledger = Ledger.create()
  const sbi = ledger.addAccount({ name: 'SBI', kind: 'asset', subtype: 'bank' })
  const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
  ledger.post({ type: 'opening', amount: 1_000_000, accountId: cash.id, date: '2026-12-01' })
  const history: ChatMsg[] = []
  const say = (text: string) => {
    const turn = respond(ledger, history, text, 'en', TODAY)
    history.push(...turn.messages)
    return turn.messages[turn.messages.length - 1]
  }
  const pick = (m: ChatMsg | undefined, option: string) => {
    const turn = answerAsk(ledger, m as AskMsg, option, 'en')
    history.push(...turn.messages)
    return turn.messages[turn.messages.length - 1]
  }
  return { ledger, history, say, pick, cash, sbi }
}

describe('conversation engine', () => {
  it('posts a clear expense straight away, from cash', () => {
    const { ledger, say, cash } = chat()
    const m = say('petrol 500') as TxnMsg
    expect(m.kind).toBe('txn')
    expect(ledger.balance(cash.id)).toBe(1_000_000 - 50_000)
  })

  it('salary goes to the bank by default', () => {
    const { ledger, say, sbi } = chat()
    say('Received salary 30000')
    expect(ledger.balance(sbi.id)).toBe(3_000_000)
  })

  it('a name with no verb asks loan vs payment, then posts the chosen loan', () => {
    const { ledger, say, pick } = chat()
    const ask = say('2000 Ramesh') as AskMsg
    expect(ask.kind).toBe('ask')
    expect(ledger.posted()).toHaveLength(1) // only the opening balance
    pick(ask, 'lend')
    const r = ledger.findPerson('Ramesh')!
    expect(ledger.personBalance(r.id).receivable).toBe(200_000)
  })

  it('everyday Gujarati lending posts straight away and keeps one person', () => {
    const { ledger, say } = chat()
    expect(say('7500 jignesh chhabhaya ne aapya').kind).toBe('txn')
    expect(say('jignesh ne 2000 aapya').kind).toBe('txn')
    expect(say('jignesh pase thi 1500 lidha').kind).toBe('txn')
    expect([...ledger.people.values()].map((p) => p.name)).toEqual(['Jignesh Chhabhaya'])
    const j = ledger.findPerson('Jignesh Chhabhaya')!
    // 7,500 + 2,000 lent, 1,500 paid back
    expect(ledger.personBalance(j.id)).toMatchObject({ receivable: 800_000, payable: 0 })
  })

  it('over-repayment asks what the extra is', () => {
    const { ledger, say, pick } = chat()
    say('Lent 2000 to Ramesh')
    const ask = say('Ramesh returned 2500') as AskMsg
    expect(ask.reason).toBe('overpay_in')
    pick(ask, 'payable')
    const r = ledger.findPerson('Ramesh')!
    expect(ledger.personBalance(r.id)).toEqual({ receivable: 0, payable: 50_000, net: -50_000 })
  })

  it('undo removes the last entry; change it to N edits it', () => {
    const { ledger, say, cash } = chat()
    say('tea 50')
    say('undo')
    expect(ledger.balance(cash.id)).toBe(1_000_000)
    say('petrol 500')
    say('change it to 450')
    expect(ledger.balance(cash.id)).toBe(1_000_000 - 45_000)
    say('change it to 400')
    expect(ledger.balance(cash.id)).toBe(1_000_000 - 40_000)
    say('undo')
    expect(ledger.balance(cash.id)).toBe(1_000_000)
  })

  it('answers questions from the ledger', () => {
    const { say } = chat()
    say('Lent 2000 to Ramesh')
    say('food 300')
    say('lunch 200')
    expect(say('Who owes me money?')).toMatchObject({ kind: 'answer', rows: [{ label: 'Ramesh', amount: 200_000 }] })
    const a = say('How much did I spend on food this month?')
    expect(a).toMatchObject({ kind: 'answer' })
    expect((a as { text: string }).text).toContain('500')
  })

  it('two items in one message post together', () => {
    const { ledger, say } = chat()
    const m = say('सब्जी 200 और दूध 60') as TxnMsg
    expect(m.txnIds).toHaveLength(2)
    expect(ledger.totals('2026-12-01', '2026-12-31').expense).toBe(26_000)
  })
})
