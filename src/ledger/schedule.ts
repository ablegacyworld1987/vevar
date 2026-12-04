/** Date maths for repeating entries. All dates are ISO YYYY-MM-DD, treated as plain calendar days. */

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface Schedule {
  freq: Frequency
  /** Day of month 1–31 (monthly, yearly) or weekday 0–6 with 0 = Sunday (weekly). Unused for daily. */
  day: number
  /** Month 1–12, yearly only. */
  month?: number
}

const pad = (n: number) => String(n).padStart(2, '0')
const parts = (d: string) => d.split('-').map(Number) as [number, number, number]

export function addDays(d: string, n: number): string {
  const [y, m, dd] = parts(d)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

export function weekday(d: string): number {
  const [y, m, dd] = parts(d)
  return new Date(Date.UTC(y, m - 1, dd)).getUTCDay()
}

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** The given day in a month, moved back to the month's last day if it has fewer days (31 → 28 in February). */
function inMonth(y: number, m: number, day: number): string {
  // normalise month overflow first (m may be 13)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const yy = first.getUTCFullYear()
  const mm = first.getUTCMonth() + 1
  return `${yy}-${pad(mm)}-${pad(Math.min(day, lastDay(yy, mm)))}`
}

/** The first date on or after `from` that the schedule falls on. */
export function firstOnOrAfter(s: Schedule, from: string): string {
  const [y, m] = parts(from)
  switch (s.freq) {
    case 'daily':
      return from
    case 'weekly':
      return addDays(from, (s.day - weekday(from) + 7) % 7)
    case 'monthly': {
      const c = inMonth(y, m, s.day)
      return c >= from ? c : inMonth(y, m + 1, s.day)
    }
    case 'yearly': {
      const c = inMonth(y, s.month ?? m, s.day)
      return c >= from ? c : inMonth(y + 1, s.month ?? m, s.day)
    }
  }
}

/** The occurrence after `d`, where `d` is itself an occurrence. */
export function nextAfter(s: Schedule, d: string): string {
  return firstOnOrAfter(s, addDays(d, 1))
}

/** The schedule that repeats on `start`'s own date (e.g. monthly on the 15th when started on the 15th). */
export function scheduleFrom(freq: Frequency, start: string, day?: number): Schedule {
  const [, m, dd] = parts(start)
  if (freq === 'weekly') return { freq, day: day ?? weekday(start) }
  if (freq === 'yearly') return { freq, day: day ?? dd, month: m }
  return { freq, day: day ?? dd }
}
