import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { addContact, contactsSupported, pickContacts, toPicked } from './contacts'
import { respond, type ChatMsg } from './engine'
import { whatsappLink } from './whatsapp'

const TODAY = '2026-12-04'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reading a picked contact', () => {
  it('tidies the name and takes the first number WhatsApp can use', () => {
    expect(toPicked({ name: ['  Ramesh   Patel '], tel: ['022 2345 6789', '+91 98765-43210'] })).toEqual({ name: 'Ramesh Patel', phone: '919876543210' })
    expect(toPicked({ name: ['Asha'], tel: ['098765 43210'] })).toEqual({ name: 'Asha', phone: '919876543210' })
    expect(toPicked({ name: ['Office'], tel: [] })).toEqual({ name: 'Office' })
    expect(toPicked({ name: [], tel: ['9876543210'] })).toEqual({ name: '+91 98765 43210', phone: '919876543210' })
    expect(toPicked({})).toBeNull()
  })
})

describe('the phone contact picker', () => {
  it('is off where the browser has none', async () => {
    expect(contactsSupported()).toBe(false)
    expect(await pickContacts(true)).toEqual([])
  })

  it('returns what the user picked, and nothing if they close it', async () => {
    vi.stubGlobal('ContactsManager', class {})
    const select = vi.fn().mockResolvedValueOnce([{ name: ['Ramesh'], tel: ['9876543210'] }]).mockRejectedValueOnce(new Error('closed'))
    vi.stubGlobal('navigator', { contacts: { select } })
    expect(contactsSupported()).toBe(true)
    expect(await pickContacts(true)).toEqual([{ name: 'Ramesh', phone: '919876543210' }])
    expect(select).toHaveBeenCalledWith(['name', 'tel'], { multiple: true })
    expect(await pickContacts(false)).toEqual([])
  })
})

describe('adding a contact as a person', () => {
  it('creates the person with their WhatsApp number', () => {
    const l = Ledger.create()
    const p = addContact(l, { name: 'Ramesh Patel', phone: '919876543210' })
    expect(p).toMatchObject({ name: 'Ramesh Patel', phone: '919876543210' })
    expect(whatsappLink(l, p.id, 'en')).toBeNull() // settled: nothing to remind about yet
  })

  it('finds an existing person by number, full name or first name', () => {
    const l = Ledger.create()
    const ramesh = l.ensurePerson('Ramesh')
    expect(addContact(l, { name: 'Ramesh Patel', phone: '919876543210' }).id).toBe(ramesh.id)
    expect(ramesh.phone).toBe('919876543210')
    expect(l.findPerson('Ramesh Patel')?.id).toBe(ramesh.id)
    // same number, different name in the contact list
    expect(addContact(l, { name: 'Ramesh Bhai', phone: '919876543210' }).id).toBe(ramesh.id)
    expect(l.people.size).toBe(1)
  })

  it('does not guess between two people with the same first name', () => {
    const l = Ledger.create()
    l.ensurePerson('Amit')
    l.ensurePerson('amit')
    l.ensurePerson('Neha').phone = '919999999999'
    addContact(l, { name: 'Neha Shah', phone: '918888888888' })
    expect(l.findPerson('Neha Shah')?.id).not.toBe(l.findPerson('Neha')?.id)
  })

  it('a picked contact then works in chat and gets a WhatsApp reminder', () => {
    const l = Ledger.create()
    const cash = l.moneyAccounts().find((a) => a.subtype === 'cash')!
    l.post({ type: 'opening', amount: 1_000_000, accountId: cash.id, date: '2026-12-01' })
    const p = addContact(l, { name: 'Ramesh Patel', phone: '919876543210' })
    const history: ChatMsg[] = []
    respond(l, history, 'Lent 2000 to Ramesh Patel', 'en', TODAY)
    expect(l.personBalance(p.id).net).toBe(200_000)
    respond(l, history, 'dinner 900 split with Ramesh Patel and Asha', 'en', TODAY)
    expect(l.personBalance(p.id).net).toBe(230_000)
    expect(whatsappLink(l, p.id, 'en')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/)
  })
})
