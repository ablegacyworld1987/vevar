import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { parse } from '../parser/parse'
import { normalisePhone, payLink, reminderText, showPhone, validUpi, whatsappLink } from './whatsapp'
import { respond, type ChatMsg, type InfoMsg } from './engine'

const TODAY = '2026-12-04'

function setup() {
  const ledger = Ledger.create()
  const cash = ledger.moneyAccounts().find((a) => a.subtype === 'cash')!
  ledger.post({ type: 'opening', amount: 10_000_000, accountId: cash.id, date: '2026-12-01' })
  const history: ChatMsg[] = []
  const say = (text: string) => {
    const turn = respond(ledger, history, text, 'en', TODAY)
    history.push(...turn.messages)
    return turn.messages as InfoMsg[]
  }
  return { ledger, say }
}

describe('phone numbers', () => {
  it.each([
    ['98765 43210', '919876543210'],
    ['+91 98765-43210', '919876543210'],
    ['09876543210', '919876543210'],
    ['919876543210', '919876543210'],
    ['+1 415 555 0100', '14155550100'],
    ['0091 98765 43210', '919876543210'],
    ['12345', null],
    ['1234567890', null], // not an Indian mobile, no country code
    ['hello', null],
  ])('%s', (raw, want) => {
    expect(normalisePhone(raw)).toBe(want)
  })

  it('shows Indian numbers grouped', () => {
    expect(showPhone('919876543210')).toBe('+91 98765 43210')
    expect(showPhone('14155550100')).toBe('+14155550100')
  })
})

describe('WhatsApp reminders', () => {
  it('writes a reminder when they owe you, a note when you owe them, nothing when settled', () => {
    const { ledger, say } = setup()
    say('Lent 2000 to Ramesh')
    say('borrowed 500 from Mahesh')
    const r = ledger.findPerson('Ramesh')!
    const m = ledger.findPerson('Mahesh')!
    expect(reminderText(ledger, r.id, 'en')).toBe('Hi Ramesh, a friendly reminder: ₹2,000 is pending from you. Please send it when you can. Thank you 🙏')
    expect(reminderText(ledger, m.id, 'en')).toContain('I owe you ₹500')
    expect(reminderText(ledger, r.id, 'hi')).toContain('₹2,000')
    say('Ramesh returned 2000')
    expect(reminderText(ledger, r.id, 'en')).toBeNull()
    expect(whatsappLink(ledger, r.id, 'en')).toBeNull()
  })

  it('links to the saved number, or lets WhatsApp ask whom to send to', () => {
    const { ledger, say } = setup()
    say('Lent 2000 to Ramesh')
    const r = ledger.findPerson('Ramesh')!
    expect(whatsappLink(ledger, r.id, 'en')).toMatch(/^https:\/\/wa\.me\/\?text=Hi%20Ramesh/)
    ledger.setPersonPhone(r.id, '919876543210')
    expect(whatsappLink(ledger, r.id, 'en')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/)
    const back = Ledger.fromSnapshot(JSON.parse(JSON.stringify(ledger.toSnapshot())))
    expect(back.findPerson('Ramesh')!.phone).toBe('919876543210')
    ledger.setPersonPhone(r.id, undefined)
    expect('phone' in ledger.findPerson('Ramesh')!).toBe(false)
  })
})

describe('remind in chat', () => {
  const ctx = { today: TODAY, people: [{ name: 'Ramesh', aliases: [], receivable: 200_000, payable: 0 }], accounts: [] }
  it.each(['remind Ramesh', 'Ramesh ko yaad dilao', 'रमेश को याद दिलाओ', 'whatsapp ramesh', 'send reminder to Ramesh'])('%s', (text) => {
    const r = parse(text, ctx)
    expect(r.kind).toBe('remind')
    if (text.includes('रमेश')) return // Devanagari name for a person saved in English letters is not matched
    expect(r).toMatchObject({ person: 'Ramesh' })
  })

  it('replies with a WhatsApp button, or says why not', () => {
    const { ledger, say } = setup()
    expect(say('remind Ramesh')[0].text).toContain('Whom should I remind')
    say('Lent 2000 to Ramesh')
    const [m] = say('remind Ramesh')
    expect(m.text).toBe('Ramesh owes you ₹2,000')
    expect(m.wa).toBe(ledger.findPerson('Ramesh')!.id)
    say('Ramesh returned 2000')
    const [done] = say('remind Ramesh')
    expect(done.text).toBe('All settled with Ramesh. Nothing to remind.')
    expect(done.wa).toBeUndefined()
  })

  it('an amount still means an entry, not a reminder', () => {
    expect(parse('whatsapp recharge 299', ctx).kind).not.toBe('remind')
  })
})

describe('UPI pay links', () => {
  const pay = { upiId: 'asha@okaxis', name: 'Asha Patel', page: 'https://example.github.io/vevar/pay.html' }

  it.each([
    ['asha@okaxis', true],
    ['9876543210@ybl', true],
    ['asha.p-1_x@paytm', true],
    ['asha', false],
    ['@okaxis', false],
    ['asha@', false],
    ['a sha@okaxis', false],
  ])('%s is a UPI ID: %s', (id, ok) => {
    expect(validUpi(id)).toBe(ok)
  })

  it('puts the details after # so they never reach a server', () => {
    const link = payLink(pay, 200_050, 'hi')
    const url = new URL(link)
    expect(url.origin + url.pathname).toBe(pay.page)
    expect(url.search).toBe('')
    const q = new URLSearchParams(url.hash.slice(1))
    expect(Object.fromEntries(q)).toEqual({ pa: 'asha@okaxis', am: '2000.50', l: 'hi', pn: 'Asha Patel' })
  })

  it('adds the pay link only to reminders for money owed to you', () => {
    const { ledger, say } = setup()
    say('Lent 2000 to Ramesh')
    say('borrowed 500 from Mahesh')
    const r = ledger.findPerson('Ramesh')!
    const text = reminderText(ledger, r.id, 'en', pay)!
    expect(text).toContain('Pay by UPI: https://example.github.io/vevar/pay.html#pa=asha%40okaxis&am=2000.00&l=en&pn=Asha+Patel')
    expect(text).toContain('UPI ID: asha@okaxis')
    expect(reminderText(ledger, ledger.findPerson('Mahesh')!.id, 'en', pay)).not.toContain('UPI')
    expect(reminderText(ledger, r.id, 'en', { ...pay, upiId: 'nonsense' })).not.toContain('UPI')
    expect(decodeURIComponent(whatsappLink(ledger, r.id, 'en', pay)!)).toContain('pay.html#pa=asha')
  })
})
