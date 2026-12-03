import type { Lang } from '../i18n'

const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }
const cache = new Map<string, Intl.NumberFormat>()

/** Formats minor units as money with Indian digit grouping: ₹1,00,000. */
export function money(minor: number, lang: Lang = 'en', currency = 'INR'): string {
  const key = `${lang}:${currency}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(LOCALES[lang], { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 })
    cache.set(key, f)
  }
  return f.format(minor / 100)
}

/** Parses a typed amount ("1,500.50") into minor units, or null. */
export function parseAmount(s: string): number | null {
  const v = Number(s.replace(/[,\s₹]/g, ''))
  if (!Number.isFinite(v) || v <= 0) return null
  return Math.round(v * 100)
}

export function dateLabel(iso: string, lang: Lang, today: string): string {
  if (iso === today) return lang === 'hi' ? 'आज' : lang === 'gu' ? 'આજે' : 'Today'
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'short', year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })
}
