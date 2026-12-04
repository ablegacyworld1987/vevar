/**
 * WhatsApp reminders without a server: the app opens WhatsApp with the message already written,
 * and the user presses send. Nothing is sent by the app itself.
 */
import type { Ledger } from '../ledger/ledger'
import { t, type Lang } from '../i18n'
import { money } from './format'

/**
 * A typed phone number as WhatsApp wants it: digits with country code, no plus.
 * Ten-digit Indian mobiles get 91 in front. Returns null if it doesn't look like a phone number.
 */
export function normalisePhone(raw: string): string | null {
  const plus = raw.trim().startsWith('+') || raw.trim().startsWith('00')
  let d = raw.replace(/\D/g, '')
  if (raw.trim().startsWith('00')) d = d.slice(2)
  if (!plus) {
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
    if (d.length === 10 && /^[6-9]/.test(d)) return '91' + d
    if (d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d[2])) return d
    return null
  }
  return d.length >= 8 && d.length <= 15 ? d : null
}

/** How a stored number is shown: +91 98765 43210 for India, +<digits> otherwise. */
export function showPhone(phone: string): string {
  if (phone.length === 12 && phone.startsWith('91')) return `+91 ${phone.slice(2, 7)} ${phone.slice(7)}`
  return `+${phone}`
}

/** The message for a person: a polite reminder if they owe you, a note if you owe them, null if settled. */
export function reminderText(ledger: Ledger, personId: string, lang: Lang): string | null {
  const p = ledger.people.get(personId)
  if (!p) return null
  const net = ledger.personBalance(personId).net
  if (net === 0) return null
  const vars = { name: p.name, amount: money(Math.abs(net), lang) }
  return t(lang, net > 0 ? 'wa.theyOwe' : 'wa.youOwe', vars)
}

/** A wa.me link that opens WhatsApp with the message written: to the person's number if known, else WhatsApp asks whom to send it to. */
export function whatsappLink(ledger: Ledger, personId: string, lang: Lang): string | null {
  const text = reminderText(ledger, personId, lang)
  if (!text) return null
  const phone = ledger.people.get(personId)?.phone ?? ''
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}
