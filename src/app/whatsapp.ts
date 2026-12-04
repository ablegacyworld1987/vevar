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

/** Where the user gets paid: their UPI ID, an optional name, and the address of Vevar's pay page. */
export interface PayTo {
  upiId: string
  name?: string
  /** Absolute URL of pay.html, next to the app. */
  page: string
}

/** A UPI ID like name@okaxis or 9876543210@ybl. */
export function validUpi(id: string): boolean {
  return /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(id.trim())
}

/**
 * A web link to Vevar's pay page, which opens the payer's UPI app with the amount filled in.
 * (WhatsApp only makes web links tappable, not upi:// links.) The details go after '#', so they never reach a server.
 */
export function payLink(pay: PayTo, amount: number, lang: Lang): string {
  const q = new URLSearchParams({ pa: pay.upiId.trim(), am: (amount / 100).toFixed(2), l: lang })
  if (pay.name?.trim()) q.set('pn', pay.name.trim())
  return `${pay.page}#${q.toString()}`
}

/** The pay page's address, next to the running app (works on GitHub Pages under /vevar/ and locally). */
export function payPage(): string {
  return new URL('pay.html', document.baseURI).href
}

/**
 * The message for a person: a polite reminder if they owe you (with a UPI pay link if `pay` is given),
 * a note if you owe them, null if settled.
 */
export function reminderText(ledger: Ledger, personId: string, lang: Lang, pay?: PayTo): string | null {
  const p = ledger.people.get(personId)
  if (!p) return null
  const net = ledger.personBalance(personId).net
  if (net === 0) return null
  const vars = { name: p.name, amount: money(Math.abs(net), lang) }
  if (net < 0) return t(lang, 'wa.youOwe', vars)
  const text = t(lang, 'wa.theyOwe', vars)
  if (!pay || !validUpi(pay.upiId)) return text
  return `${text}

${t(lang, 'wa.pay', { link: payLink(pay, net, lang), upi: pay.upiId.trim() })}`
}

/** A wa.me link that opens WhatsApp with the message written: to the person's number if known, else WhatsApp asks whom to send it to. */
export function whatsappLink(ledger: Ledger, personId: string, lang: Lang, pay?: PayTo): string | null {
  const text = reminderText(ledger, personId, lang, pay)
  if (!text) return null
  const phone = ledger.people.get(personId)?.phone ?? ''
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}
