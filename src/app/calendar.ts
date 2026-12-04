/**
 * Calendar export for due dates and repeating entries. A PWA cannot ring an alarm while it is closed,
 * but the phone's calendar can: these give the user a real reminder without any server.
 */
import type { Schedule } from '../ledger/schedule'

export interface CalEvent {
  uid: string
  title: string
  /** All-day event on this date (YYYY-MM-DD). */
  date: string
  details?: string
  /** Repeats on this schedule from `date`. */
  repeat?: Schedule
}

const WEEKDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const compact = (iso: string) => iso.replaceAll('-', '')

function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/** RFC 5545 repeat rule. A monthly day after the 28th becomes the month's last day, close to how Vevar posts it. */
export function rrule(s: Schedule): string {
  switch (s.freq) {
    case 'daily':
      return 'FREQ=DAILY'
    case 'weekly':
      return `FREQ=WEEKLY;BYDAY=${WEEKDAY[s.day]}`
    case 'monthly':
      return `FREQ=MONTHLY;BYMONTHDAY=${s.day > 28 ? -1 : s.day}`
    case 'yearly':
      return `FREQ=YEARLY;BYMONTH=${s.month ?? 1};BYMONTHDAY=${s.day}`
  }
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** An .ics file with alarms at 9 am the day before and 9 am on the day. */
export function icsFile(e: CalEvent, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const alarm = (trigger: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM']
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vevar//Due dates//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}@vevar`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(e.date)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.details ? [`DESCRIPTION:${esc(e.details)}`] : []),
    ...(e.repeat ? [`RRULE:${rrule(e.repeat)}`] : []),
    'TRANSP:TRANSPARENT',
    ...alarm('-PT15H'),
    ...alarm('PT9H'),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}

/** Opens Google Calendar with the event filled in; the user saves it there. */
export function googleCalendarLink(e: CalEvent): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${compact(e.date)}/${compact(nextDay(e.date))}` })
  if (e.details) q.set('details', e.details)
  if (e.repeat) q.set('recur', `RRULE:${rrule(e.repeat)}`)
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

/** Saves the .ics so the phone offers to add it to a calendar. */
export function downloadIcs(e: CalEvent, name: string) {
  const url = URL.createObjectURL(new Blob([icsFile(e)], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'vevar'}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
