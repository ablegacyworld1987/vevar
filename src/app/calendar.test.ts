import { describe, expect, it } from 'vitest'
import { googleCalendarLink, icsFile, rrule } from './calendar'

describe('calendar export', () => {
  it('writes an all-day event with two alarms', () => {
    const ics = icsFile({ uid: 'due-1', title: 'Ramesh owes you ₹2,000', date: '2026-12-31', details: 'Vevar' }, new Date('2026-12-04T10:00:00Z'))
    const lines = ics.split('\r\n')
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231')
    expect(lines).toContain('DTEND;VALUE=DATE:20270101')
    expect(lines).toContain('SUMMARY:Ramesh owes you ₹2\\,000') // commas escaped
    expect(lines).toContain('DTSTAMP:20261204T100000Z')
    expect(lines.filter((l) => l.startsWith('TRIGGER:'))).toEqual(['TRIGGER:-PT15H', 'TRIGGER:PT9H'])
    expect(lines.some((l) => l.startsWith('RRULE'))).toBe(false)
  })

  it('repeats EMIs and bills on their schedule', () => {
    expect(rrule({ freq: 'monthly', day: 5 })).toBe('FREQ=MONTHLY;BYMONTHDAY=5')
    expect(rrule({ freq: 'monthly', day: 31 })).toBe('FREQ=MONTHLY;BYMONTHDAY=-1')
    expect(rrule({ freq: 'weekly', day: 0 })).toBe('FREQ=WEEKLY;BYDAY=SU')
    expect(rrule({ freq: 'yearly', day: 15, month: 8 })).toBe('FREQ=YEARLY;BYMONTH=8;BYMONTHDAY=15')
    expect(icsFile({ uid: 'r', title: 'EMI', date: '2026-12-05', repeat: { freq: 'monthly', day: 5 } })).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=5\r\n')
  })

  it('fills in Google Calendar', () => {
    const url = new URL(googleCalendarLink({ uid: 'r', title: 'Rent ₹15,000', date: '2026-12-10', repeat: { freq: 'monthly', day: 10 } }))
    expect(url.host).toBe('calendar.google.com')
    expect(Object.fromEntries(url.searchParams)).toEqual({ action: 'TEMPLATE', text: 'Rent ₹15,000', dates: '20261210/20261211', recur: 'RRULE:FREQ=MONTHLY;BYMONTHDAY=10' })
  })
})
