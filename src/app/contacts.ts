/**
 * Picking people from the phone's contact list (Android Chrome's Contact Picker).
 * The phone shows its own picker; only the contacts the user taps reach the app, and they stay on the device.
 */
import type { Ledger } from '../ledger/ledger'
import type { Person } from '../ledger/types'
import { normalisePhone, showPhone } from './whatsapp'

export interface PickedContact {
  name: string
  /** WhatsApp-ready digits with country code, if the contact has a usable number. */
  phone?: string
}

interface ContactsManager {
  select(props: ('name' | 'tel')[], opts?: { multiple?: boolean }): Promise<{ name?: string[]; tel?: string[] }[]>
}

function manager(): ContactsManager | undefined {
  const nav = navigator as Navigator & { contacts?: ContactsManager }
  return typeof navigator !== 'undefined' && 'ContactsManager' in globalThis && nav.contacts ? nav.contacts : undefined
}

/** Whether this browser can open the phone's contact list (Android Chrome can; iPhone and desktop browsers can't). */
export function contactsSupported(): boolean {
  return !!manager()
}

/** A contact as the app wants it: a tidy name and the first number that works for WhatsApp. */
export function toPicked(c: { name?: string[]; tel?: string[] }): PickedContact | null {
  const name = (c.name ?? []).map((n) => n.replace(/\s+/g, ' ').trim()).find(Boolean)
  const phone = (c.tel ?? []).map((x) => normalisePhone(x)).find((x): x is string => !!x)
  if (!name && !phone) return null
  return { name: name ?? showPhone(phone!), ...(phone ? { phone } : {}) }
}

/** Opens the phone's contact picker. Resolves to the picked contacts; empty if the user closed it. */
export async function pickContacts(multiple: boolean): Promise<PickedContact[]> {
  const m = manager()
  if (!m) return []
  try {
    const raw = await m.select(['name', 'tel'], { multiple })
    return raw.map(toPicked).filter((x): x is PickedContact => !!x)
  } catch {
    return []
  }
}

/**
 * The person for a picked contact, creating them if needed, with the contact's number saved for WhatsApp.
 * Matches an existing person by number, then by full name, then by first name ("Ramesh" for contact "Ramesh Patel").
 */
export function addContact(ledger: Ledger, c: PickedContact): Person {
  const people = [...ledger.people.values()]
  const first = c.name.split(' ')[0].toLowerCase()
  const byFirst = c.name.includes(' ') ? people.filter((p) => p.name.toLowerCase() === first && (!p.phone || p.phone === c.phone)) : []
  const found =
    (c.phone ? people.find((p) => p.phone === c.phone) : undefined) ?? ledger.findPerson(c.name) ?? (byFirst.length === 1 ? byFirst[0] : undefined)
  const p = found ?? ledger.ensurePerson(c.name)
  // the full name from the contact list then finds them too
  if (found && c.name.toLowerCase() !== p.name.toLowerCase() && !p.aliases.some((a) => a.toLowerCase() === c.name.toLowerCase())) p.aliases.push(c.name)
  if (c.phone && p.phone !== c.phone) ledger.setPersonPhone(p.id, c.phone)
  return p
}
