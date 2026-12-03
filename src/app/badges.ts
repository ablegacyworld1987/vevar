import type { Ledger } from '../ledger/ledger'
import type { Txn } from '../ledger/types'
import { todayISO } from './engine'

/**
 * Achievement badges. Everything is worked out from the ledger on this phone:
 * nothing is stored except which badges the person has already been told about.
 */

export type BadgeId =
  | 'first_entry'
  | 'streak_3'
  | 'streak_7'
  | 'streak_30'
  | 'entries_100'
  | 'safe_keeper'
  | 'all_square'
  | 'saver'
  | 'trimmed'
  | 'multilingual'

export const BADGE_ICONS: Record<BadgeId, string> = {
  first_entry: '✍️',
  streak_3: '🔥',
  streak_7: '📅',
  streak_30: '🏆',
  entries_100: '💯',
  safe_keeper: '🔐',
  all_square: '🤝',
  saver: '🪙',
  trimmed: '✂️',
  multilingual: '🗣️',
}

export interface Badge {
  id: BadgeId
  icon: string
  earned: boolean
  /** Progress towards the badge, for the ones that count up. */
  have: number
  need: number
}

export interface BadgeInput {
  ledger: Ledger
  /** Texts the person typed or spoke in chat. */
  userTexts: string[]
  backedUp: boolean
  today?: string
}

/** Entries the person logged themselves (not opening balances), as they stand now. */
function entries(ledger: Ledger): Txn[] {
  return ledger.posted().filter((x) => x.type !== 'opening')
}

const dayOf = (iso: string) => todayISO(new Date(iso))
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Days in a row with at least one entry logged: the run still going, and the longest ever. */
export function streaks(ledger: Ledger, today = todayISO()): { current: number; best: number } {
  const days = [...new Set(entries(ledger).map((x) => dayOf(x.createdAt)))].sort()
  let best = 0
  let run = 0
  let prev = ''
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  // The current streak survives until the end of today, so a run ending yesterday still counts.
  const current = prev === today || prev === addDays(today, -1) ? run : 0
  return { current, best }
}

const monthStart = (day: string) => `${day.slice(0, 7)}-01`
function nextMonth(start: string): string {
  const [y, m] = start.split('-').map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
}
const monthEnd = (start: string) => addDays(nextMonth(start), -1)

/** Income and spending for each finished month since the first entry, oldest first. */
function finishedMonths(ledger: Ledger, today: string): { income: number; expense: number }[] {
  const list = entries(ledger)
  if (!list.length) return []
  const first = monthStart(list.map((x) => x.date).sort()[0])
  const current = monthStart(today)
  const out: { income: number; expense: number }[] = []
  for (let m = first; m < current; m = nextMonth(m)) {
    const t = ledger.totals(m, monthEnd(m))
    out.push({ income: t.income, expense: t.expense })
  }
  return out
}

function scripts(texts: string[]): number {
  const found = new Set<string>()
  for (const s of texts) {
    if (/[a-z]/i.test(s)) found.add('latin')
    if (/[ऀ-ॿ]/.test(s)) found.add('devanagari')
    if (/[઀-૿]/.test(s)) found.add('gujarati')
  }
  return found.size
}

/** A loan (either way) that has been paid back in full. */
function settledPeople(ledger: Ledger): number {
  let n = 0
  for (const p of ledger.people.values()) {
    const hadLoan = ledger.posted().some((x) => x.personId === p.id && (x.type === 'lend' || x.type === 'borrow'))
    const b = ledger.personBalance(p.id)
    if (hadLoan && b.receivable === 0 && b.payable === 0) n++
  }
  return n
}

export function badges(input: BadgeInput): Badge[] {
  const { ledger, userTexts, backedUp } = input
  const today = input.today ?? todayISO()
  const count = entries(ledger).length
  const { best } = streaks(ledger, today)
  const months = finishedMonths(ledger, today)
  const saver = months.some((m) => m.income > 0 && m.income > m.expense) ? 1 : 0
  const trimmed = months.some((m, i) => i > 0 && m.expense > 0 && m.expense < months[i - 1].expense) ? 1 : 0

  const b = (id: BadgeId, have: number, need: number): Badge => ({
    id,
    icon: BADGE_ICONS[id],
    have: Math.min(have, need),
    need,
    earned: have >= need,
  })
  return [
    b('first_entry', count, 1),
    b('streak_3', best, 3),
    b('streak_7', best, 7),
    b('streak_30', best, 30),
    b('entries_100', count, 100),
    b('safe_keeper', backedUp ? 1 : 0, 1),
    b('all_square', settledPeople(ledger), 1),
    b('saver', saver, 1),
    b('trimmed', trimmed, 1),
    b('multilingual', scripts(userTexts), 2),
  ]
}
