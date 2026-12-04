import {
  ACCOUNT_WORDS,
  CATEGORY_WORDS,
  CURRENCY_WORDS,
  FROM_MARKERS,
  GU_ROMAN_VERBS,
  HONORIFICS,
  GU_SUFFIXES,
  INCOME_CATEGORIES,
  MONTHS,
  MULTIPLIERS,
  NOT_NAMES,
  SUBJECT_MARKERS,
  TO_MARKERS,
  WORDS,
  RECURRING,
  EVERY,
  WEEKDAYS,
  DAY_BEFORE,
  DAY_AFTER,
  DAY_TRAILERS,
  SPLIT_GENERIC,
  SPLIT_JOIN,
  SPLIT_ME,
  SPLIT_PAID,
  SPLIT_WAYS,
} from './lexicon'
import { firstOnOrAfter, type Frequency } from '../ledger/schedule'

export type DraftType = 'expense' | 'income' | 'transfer' | 'lend' | 'borrow' | 'repay_in' | 'repay_out'
export type Lang = 'en' | 'hi' | 'gu'

export interface AccountHint {
  subtype?: 'cash' | 'upi' | 'card' | 'bank'
  /** Name of one of the user's accounts, when the sentence names it. */
  name?: string
}

export interface Draft {
  type?: DraftType
  /** Minor units (paise). */
  amount: number
  date: string
  category?: string
  person?: string
  account?: AccountHint
  from?: AccountHint
  to?: AccountHint
  /** For a transfer into a savings goal: the goal's name. */
  goal?: string
  memo: string
}

export type AskReason = 'loan_or_payment' | 'what_type' | 'received_from_person'

export type Period = 'today' | 'week' | 'month' | 'last_month' | 'year'
export type Query =
  | { q: 'spend'; period: Period; category?: string }
  | { q: 'income'; period: Period }
  | { q: 'owes_me' }
  | { q: 'i_owe' }
  | { q: 'person'; name: string }
  | { q: 'balance' }
  | { q: 'budget' }

export type ParseResult =
  | { kind: 'txns'; lang: Lang; drafts: Draft[]; ask?: { reason: AskReason; options: DraftType[] } }
  | { kind: 'undo'; lang: Lang }
  | { kind: 'edit_amount'; lang: Lang; amount: number }
  | { kind: 'query'; lang: Lang; query: Query }
  /** Sets (amount > 0) or removes (0) a monthly budget; no category means the overall budget. */
  | { kind: 'set_budget'; lang: Lang; amount: number; category?: string }
  /** A repeating entry. `day` is the day of month, or the weekday (0 = Sunday) when weekly. */
  | { kind: 'set_recurring'; lang: Lang; draft: Draft; freq: Frequency; day?: number }
  /** Asked for a repeat, but the entry itself was not a clear expense, income or transfer. */
  | { kind: 'recurring_unclear'; lang: Lang }
  /** Send someone a reminder on WhatsApp. `person` is a known person's name, if one was named. */
  | { kind: 'remind'; lang: Lang; person?: string }
  /** Set (date) or ask about (no date) a person's due date. */
  | { kind: 'set_due'; lang: Lang; person: string; date?: string }
  /** "What's due?": list what's coming up. */
  | { kind: 'due_list'; lang: Lang }
  /** A new savings goal. No name means the user still has to say what it is for. */
  | { kind: 'goal_new'; lang: Lang; name?: string; target: number; deadline?: string }
  /** Money into (out: false) or out of (out: true) an existing goal. */
  | { kind: 'goal_move'; lang: Lang; goal: string; amount: number; out: boolean; account?: AccountHint; date: string; memo: string }
  /** How goals stand; one goal if named. */
  | { kind: 'goal_list'; lang: Lang; goal?: string }
  /**
   * A bill shared with friends. `people` are the friends (not you), each with a share if the message gave one.
   * `paidBy` is the friend who paid, when it wasn't you.
   */
  | {
      kind: 'split'
      lang: Lang
      amount: number
      date: string
      category?: string
      people: { name: string; share?: number }[]
      paidBy?: string
      account?: AccountHint
      memo: string
    }
  /** A split without names to put it against. */
  | { kind: 'split_unclear'; lang: Lang }
  | { kind: 'unknown'; lang: Lang }

export interface ParseContext {
  /** ISO date YYYY-MM-DD */
  today: string
  people: { name: string; aliases: string[]; receivable: number; payable: number }[]
  goals?: { name: string }[]
  accounts: { name: string; subtype?: string }[]
}

// ---------------------------------------------------------------- helpers

const DEVANAGARI_DIGITS = '०१२३४५६७८९'
const GUJARATI_DIGITS = '૦૧૨૩૪૫૬૭૮૯'

export function detectLang(text: string): Lang {
  if (/[઀-૿]/u.test(text)) return 'gu'
  if (/[ऀ-ॿ]/u.test(text)) return 'hi'
  return 'en'
}

function normalise(text: string): string {
  let s = text
  for (let i = 0; i < 10; i++) {
    s = s.replaceAll(DEVANAGARI_DIGITS[i], String(i)).replaceAll(GUJARATI_DIGITS[i], String(i))
  }
  s = s.replace(/(\d),(?=\d)/g, '$1') // 2,000 -> 2000 ; 1,00,000 -> 100000
  s = s.replaceAll('₹', ' ₹ ')
  s = s.replace(/(\d)([^\d\s.,/])/gu, '$1 $2').replace(/([^\d\s.,/₹])(\d)/gu, '$1 $2')
  return s.trim()
}

function tokenize(s: string): string[] {
  const raw = s.split(/[\s,;:!?()"“”]+/u).filter(Boolean)
  const out: string[] = []
  for (let t of raw) {
    if (!/^\d+\.\d+$/.test(t)) t = t.replace(/\.+$/, '')
    if (!t) continue
    // Gujarati joins postpositions to the name: રમેશને -> રમેશ ને
    const suf = /[઀-૿]/u.test(t) ? GU_SUFFIXES.find((x) => t.endsWith(x) && t.length > x.length + 1) : undefined
    if (suf && !isKeyword(t.toLowerCase())) out.push(t.slice(0, -suf.length), suf)
    else out.push(t)
  }
  return out
}

const KEYWORDS = new Set<string>()
for (const list of [...Object.values(WORDS), ...Object.values(CATEGORY_WORDS), ...Object.values(ACCOUNT_WORDS), ...Object.values(RECURRING), CURRENCY_WORDS, Object.keys(WEEKDAYS), DAY_AFTER])
  for (const phrase of list) for (const w of phrase.split(' ')) KEYWORDS.add(w)
for (const k of Object.keys(MULTIPLIERS)) KEYWORDS.add(k)
for (const k of Object.keys(MONTHS)) KEYWORDS.add(k)
for (const k of [...TO_MARKERS, ...FROM_MARKERS, ...SUBJECT_MARKERS, 'to', 'from', 'into', 'back', 'me', 'mein', 'में', 'માં', 'on', 'for', 'loan'])
  KEYWORDS.add(k)

function isKeyword(w: string) {
  return KEYWORDS.has(w) || NOT_NAMES.has(w)
}

/** Index of the first occurrence of a phrase in the token list, or -1. */
function find(low: string[], phrase: string): number {
  const p = phrase.split(' ')
  outer: for (let i = 0; i + p.length <= low.length; i++) {
    for (let j = 0; j < p.length; j++) if (low[i + j] !== p[j]) continue outer
    return i
  }
  return -1
}

function findAny(low: string[], phrases: string[]): number {
  let best = -1
  for (const ph of phrases) {
    const i = find(low, ph)
    if (i >= 0 && (best < 0 || i < best)) best = i
  }
  return best
}

const hasAny = (low: string[], phrases: string[]) => findAny(low, phrases) >= 0

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Returns the date and the indexes of tokens used to state it. */
function findDate(low: string[], today: string): { date: string; used: Set<number> } {
  const used = new Set<number>()
  const y0 = Number(today.slice(0, 4))
  const clamp = (y: number, m: number, d: number) => {
    let iso = `${y}-${pad(m)}-${pad(d)}`
    if (iso > today) iso = `${y - 1}-${pad(m)}-${pad(d)}`
    return iso
  }
  for (let i = 0; i < low.length; i++) {
    const t = low[i]
    const slash = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(t)
    if (slash) {
      used.add(i)
      const y = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : y0
      const iso = slash[3] ? `${y}-${pad(Number(slash[2]))}-${pad(Number(slash[1]))}` : clamp(y, Number(slash[2]), Number(slash[1]))
      return { date: iso, used }
    }
    const mon = MONTHS[t]
    if (mon) {
      const before = /^\d{1,2}$/.test(low[i - 1] ?? '') ? i - 1 : -1
      const after = /^\d{1,2}$/.test(low[i + 1] ?? '') ? i + 1 : -1
      const di = before >= 0 ? before : after
      if (di >= 0) {
        used.add(i).add(di)
        return { date: clamp(y0, mon, Number(low[di])), used }
      }
    }
  }
  const dbi = findAny(low, WORDS.dayBefore)
  if (dbi >= 0) return { date: addDays(today, -2), used }
  const yi = findAny(low, WORDS.yesterday)
  if (yi >= 0) {
    used.add(yi)
    return { date: addDays(today, -1), used }
  }
  return { date: today, used }
}

/**
 * A due date, which is in the future (unlike entry dates, which are in the past):
 * "15 Dec", "15/12", "15th", "15 tarikh", "tomorrow". A month date more than a month ago means next year.
 */
function findDueDate(low: string[], today: string): { date?: string; used: Set<number> } {
  const used = new Set<number>()
  const y0 = Number(today.slice(0, 4))
  const isDay = (s: string | undefined) => !!s && /^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 31
  const ahead = (m: number, d: number) => {
    const iso = `${y0}-${pad(m)}-${pad(d)}`
    return iso < addDays(today, -31) ? `${y0 + 1}-${pad(m)}-${pad(d)}` : iso
  }
  for (let i = 0; i < low.length; i++) {
    const slash = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(low[i])
    if (slash) {
      used.add(i)
      const [d, m] = [Number(slash[1]), Number(slash[2])]
      if (slash[3]) return { date: `${slash[3].length === 2 ? `20${slash[3]}` : slash[3]}-${pad(m)}-${pad(d)}`, used }
      return { date: ahead(m, d), used }
    }
    const mon = MONTHS[low[i]]
    if (mon) {
      const di = isDay(low[i - 1]) ? i - 1 : isDay(low[i + 1]) ? i + 1 : -1
      if (di >= 0) {
        used.add(i).add(di)
        return { date: ahead(mon, Number(low[di])), used }
      }
    }
    // a day of the month: the next time it comes round
    if (isDay(low[i]) && DAY_AFTER.includes(low[i + 1] ?? '')) {
      used.add(i).add(i + 1)
      return { date: firstOnOrAfter({ freq: 'monthly', day: Number(low[i]) }, today), used }
    }
    if (DAY_BEFORE.includes(low[i]) && isDay(low[i + 1])) {
      used.add(i).add(i + 1)
      return { date: firstOnOrAfter({ freq: 'monthly', day: Number(low[i + 1]) }, today), used }
    }
  }
  const tm = findAny(low, WORDS.tomorrow)
  if (tm >= 0) {
    used.add(tm)
    return { date: addDays(today, 1), used }
  }
  const td = findAny(low, WORDS.today)
  if (td >= 0) {
    used.add(td)
    return { date: today, used }
  }
  return { used }
}

const MONTH_UNITS = ['month', 'months', 'mahine', 'mahina', 'mahino', 'महीने', 'महीना', 'महीनों', 'મહિના', 'મહિનામાં', 'mahinama']
const GOAL_FILLER = new Set([
  'for', 'a', 'an', 'my', 'to', 'by', 'of', 'the', 'in', 'i', 'want', 'need', 'set', 'create', 'make', 'start', 'before', 'within',
  'ke', 'liye', 'lie', 'ka', 'ki', 'ko', 'hai', 'he', 'me', 'mein', 'karna', 'karne', 'mate', 'maate', 'che', 'chhe',
  'के', 'लिए', 'का', 'की', 'को', 'है', 'में', 'करना', 'માટે', 'છે', 'માં', 'કરવા',
  'up', 'some', 'money', 'paise', 'paisa', 'पैसे', 'પૈસા',
])

/** The longest known goal name in the message. */
function findGoalName(low: string[], ctx: ParseContext): string | undefined {
  let best: { name: string; len: number } | undefined
  for (const g of ctx.goals ?? []) {
    const parts = g.name.toLowerCase().split(/\s+/)
    if (find(low, parts.join(' ')) >= 0 && (!best || parts.length > best.len)) best = { name: g.name, len: parts.length }
  }
  return best?.name
}

/** A goal's deadline: a date ("by 15 March"), a month alone ("by March" = its last day) or "in 6 months". */
function findGoalDeadline(low: string[], today: string): { deadline?: string; used: Set<number> } {
  const due = findDueDate(low, today)
  if (due.date && due.date !== today) return { deadline: due.date, used: due.used }
  const used = new Set<number>()
  const [y, m] = today.split('-').map(Number)
  const monthEnd = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10)
  for (let i = 0; i < low.length; i++) {
    const mon = MONTHS[low[i]]
    if (mon && !/^\d/.test(low[i - 1] ?? '') && !/^\d{1,2}$/.test(low[i + 1] ?? '')) {
      used.add(i)
      const yy = /^20\d\d$/.test(low[i + 1] ?? '') ? (used.add(i + 1), Number(low[i + 1])) : mon < m ? y + 1 : y
      return { deadline: monthEnd(yy, mon), used }
    }
    if (/^\d{1,2}$/.test(low[i]) && MONTH_UNITS.includes(low[i + 1] ?? '')) {
      used.add(i).add(i + 1)
      return { deadline: monthEnd(y, m + Number(low[i])), used }
    }
  }
  return { used }
}

/**
 * Savings goals: "save 50000 for Goa trip by March", "saved 2000 for Goa trip", "took 1000 from Goa trip", "goals?".
 * Money words with a known goal's name move money; goal words with an amount and a new name create a goal.
 */
function parseGoal(text: string, low: string[], orig: string[], ctx: ParseContext, lang: Lang): ParseResult | undefined {
  const known = findGoalName(low, ctx)
  const isGoalTalk = hasAny(low, WORDS.goal)
  if (!known && !isGoalTalk) return undefined
  const { date, used: dateUsed } = findDate(low, ctx.today)
  if (known) {
    const amounts = findAmounts(low, dateUsed)
    const out = hasAny(low, WORDS.goalOut)
    if (amounts.length && (out || hasAny(low, WORDS.goalIn) || isGoalTalk)) {
      const acc = findAccounts(low, ctx)[0]?.hint
      return { kind: 'goal_move', lang, goal: known, amount: amounts[0], out, account: acc, date, memo: text.trim() }
    }
    if (!amounts.length) return { kind: 'goal_list', lang, goal: known }
    return undefined
  }
  // "transfer 5000 to savings account" names an account, not a goal
  if (findAccounts(low, ctx).length && !hasAny(low, ['goal', 'goals'])) return undefined
  const { deadline, used } = findGoalDeadline(low, ctx.today)
  const amounts = findAmounts(low, used)
  if (!amounts.length) return text.trim().endsWith('?') || low.length <= 3 ? { kind: 'goal_list', lang } : undefined
  // the name is what is left once the amount, the date and the goal words are taken out
  const skip = new Set(used)
  low.forEach((w, i) => {
    if (/^[\d.,₹]+[kKlL]?$/.test(w) || MULTIPLIERS[w] || CURRENCY_WORDS.includes(w) || GOAL_FILLER.has(w) || MONTH_UNITS.includes(w)) skip.add(i)
  })
  for (const phrase of [...WORDS.goal, ...WORDS.goalIn, ...WORDS.due]) {
    const parts = phrase.split(' ')
    const i = find(low, phrase)
    if (i >= 0) for (let j = 0; j < parts.length; j++) skip.add(i + j)
  }
  const name = orig.filter((_, i) => !skip.has(i)).join(' ').trim()
  return { kind: 'goal_new', lang, name: name ? name.charAt(0).toUpperCase() + name.slice(1) : undefined, target: Math.max(...amounts), deadline }
}

/** All amounts in the sentence, in minor units, in order. */
function findAmounts(low: string[], skip: Set<number>): number[] {
  const out: number[] = []
  for (let i = 0; i < low.length; i++) {
    if (skip.has(i) || !/^\d+(\.\d+)?$/.test(low[i])) continue
    let v = Number(low[i])
    const mult = MULTIPLIERS[low[i + 1] ?? '']
    if (mult) v *= mult
    out.push(Math.round(v * 100))
  }
  return out
}

/** Edit distance where swapping two neighbouring letters counts as one change. */
export function typoDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  return d[a.length][b.length]
}

/** Category words long enough to match with a typo ("patrol", "grocries", "medicin"). */
const FUZZY_WORDS: { word: string; key: string }[] = Object.entries(CATEGORY_WORDS).flatMap(([key, words]) =>
  words.filter((w) => !w.includes(' ') && w.length >= 5 && /^[a-z]+$/.test(w)).map((word) => ({ word, key })),
)

/** The category a message is about; `skip` are words already taken (a person's name), never matched loosely. */
function findCategory(low: string[], skip: ReadonlySet<string> = new Set()): string | undefined {
  let best: { key: string; i: number } | undefined
  for (const [key, words] of Object.entries(CATEGORY_WORDS)) {
    const i = findAny(low, words)
    if (i >= 0 && (!best || i < best.i)) best = { key, i }
  }
  if (best) return best.key
  // nothing exact: allow one slip of the finger (two in long words)
  for (const w of low) {
    if (w.length < 5 || !/^[a-z]+$/.test(w) || isKeyword(w) || skip.has(w)) continue
    let hit: { key: string; d: number } | undefined
    for (const f of FUZZY_WORDS) {
      if (Math.abs(f.word.length - w.length) > 2) continue
      const d = typoDistance(w, f.word)
      if (d <= (w.length >= 8 ? 2 : 1) && (!hit || d < hit.d)) hit = { key: f.key, d }
    }
    if (hit) return hit.key
  }
  return undefined
}

interface PersonHit {
  name: string
  index: number
  role: 'to' | 'from' | 'subject' | 'none'
  known: boolean
}

function findPerson(low: string[], orig: string[], ctx: ParseContext): PersonHit | undefined {
  const roleAt = (i: number, len: number): PersonHit['role'] => {
    const prev = low[i - 1]
    const next = low[i + len]
    if (prev === 'to' || prev === 'into' || TO_MARKERS.includes(next ?? '')) return 'to'
    if (prev === 'from' || FROM_MARKERS.includes(next ?? '')) return 'from'
    if (next === 'ne' && hasAny(low, GU_ROMAN_VERBS)) return 'to'
    if (SUBJECT_MARKERS.includes(next ?? '')) return 'subject'
    return 'none'
  }
  // 1. people the user already has
  for (const p of ctx.people) {
    for (const n of [p.name, ...p.aliases]) {
      const parts = n.toLowerCase().split(/\s+/)
      const i = find(low, parts.join(' '))
      if (i >= 0) return { name: p.name, index: i, role: roleAt(i, parts.length), known: true }
    }
  }
  // ...or by first name alone, when only one of them has it: "Jignesh" for "Jignesh Chhabhaya"
  const firsts = new Map<string, string[]>()
  for (const p of ctx.people) {
    const f = p.name.toLowerCase().split(/\s+/)[0]
    if (f.length > 1 && p.name.includes(' ')) firsts.set(f, [...(firsts.get(f) ?? []), p.name])
  }
  for (const [f, names] of firsts) {
    const i = low.indexOf(f)
    if (i < 0 || names.length !== 1) continue
    const len = HONORIFICS.includes(low[i + 1] ?? '') ? 2 : 1
    return { name: names[0], index: i, role: roleAt(i, len), known: true }
  }
  // 2. a new name, found by the words around it
  const candidate = (i: number) => {
    const w = low[i]
    return w !== undefined && !/\d/.test(w) && !isKeyword(w) && w.length > 1
  }
  const title = (i: number) => orig[i].charAt(0).toUpperCase() + orig[i].slice(1)
  const titles = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => title(from + k)).join(' ')
  for (let i = 0; i < low.length; i++) {
    if ((low[i] === 'to' || low[i] === 'from') && candidate(i + 1)) {
      // "to Jignesh Chhabhaya": a capitalised surname, or a "bhai", belongs to the name
      let end = i + 1
      if (candidate(end + 1) && (/^[A-Z]/.test(orig[end + 1]) || HONORIFICS.includes(low[end + 1]))) end++
      else if (HONORIFICS.includes(low[end + 1] ?? '')) end++
      return { name: titles(i + 1, end), index: i + 1, role: roleAt(i + 1, end - i), known: false }
    }
  }
  for (let i = 1; i < low.length; i++) {
    const marker = [...TO_MARKERS, ...FROM_MARKERS, ...SUBJECT_MARKERS].includes(low[i])
    if (!marker) continue
    // "Jignesh bhai ne", "Jignesh Chhabhaya ne": up to two words before the marker make the name
    let end = i - 1
    if (HONORIFICS.includes(low[end]) && candidate(end - 1)) {
      const start = end - 1
      return { name: titles(start, end), index: start, role: roleAt(start, end - start + 1), known: false }
    }
    if (!candidate(end)) continue
    const start = candidate(end - 1) && !HONORIFICS.includes(low[end - 1]) ? end - 1 : end
    return { name: titles(start, end), index: start, role: roleAt(start, end - start + 1), known: false }
  }
  // "Ramesh returned 500", "Mahesh paid back 300"
  const ri = findAny(low, WORDS.returned)
  if (ri > 0 && candidate(ri - 1)) return { name: title(ri - 1), index: ri - 1, role: 'subject', known: false }
  // "Paid back Ramesh 500", "repaid Mahesh"
  if (ri >= 0) {
    const len = WORDS.returned.find((p) => find(low, p) === ri)?.split(' ').length ?? 1
    if (candidate(ri + len)) return { name: title(ri + len), index: ri + len, role: 'to', known: false }
  }
  // "Lent Ramesh 2000", "borrowed 1000 Mahesh" — a lone capitalised word
  for (let i = 0; i < orig.length; i++) {
    if (/^[A-Z][a-z]+$/.test(orig[i]) && candidate(i) && i > 0) return { name: orig[i], index: i, role: 'none', known: false }
  }
  return undefined
}

interface AccountMention {
  hint: AccountHint
  index: number
  side?: 'from' | 'to'
}

/** Which way money went with a person, from the verb and the word after the name; undefined when it can't be told. */
function moneyDirection(low: string[], role: PersonHit['role']): 'out' | 'in' | undefined {
  const gives = hasAny(low, WORDS.give)
  const takes = hasAny(low, WORDS.take)
  if (gives === takes) return undefined
  if (gives) return role === 'subject' ? 'in' : role === 'from' ? undefined : 'out'
  return role === 'subject' ? 'out' : role === 'to' ? undefined : 'in'
}

function findAccounts(low: string[], ctx: ParseContext): AccountMention[] {
  const out: AccountMention[] = []
  const taken = new Set<number>()
  const side = (i: number, len: number): AccountMention['side'] => {
    const prev = low[i - 1]
    const next = low[i + len]
    if (prev === 'from' || FROM_MARKERS.includes(next ?? '')) return 'from'
    if (prev === 'to' || prev === 'into' || ['me', 'mein', 'में', 'માં'].includes(next ?? '')) return 'to'
    return undefined
  }
  for (const a of ctx.accounts) {
    const parts = a.name.toLowerCase().split(/\s+/)
    const i = find(low, parts.join(' '))
    if (i >= 0 && !taken.has(i)) {
      taken.add(i)
      out.push({ hint: { name: a.name, subtype: a.subtype as AccountHint['subtype'] }, index: i, side: side(i, parts.length) })
    }
  }
  for (const [subtype, words] of Object.entries(ACCOUNT_WORDS) as [NonNullable<AccountHint['subtype']>, string[]][]) {
    for (const w of words) {
      const i = find(low, w)
      if (i >= 0 && !taken.has(i)) {
        taken.add(i)
        out.push({ hint: { subtype }, index: i, side: side(i, w.split(' ').length) })
      }
    }
  }
  return out.sort((a, b) => a.index - b.index)
}

function findPeriod(low: string[]): Period {
  if (hasAny(low, ['today', 'aaj', 'आज', 'આજે'])) return 'today'
  if (hasAny(low, ['last month', 'pichle mahine', 'pichhle mahine', 'पिछले महीने', 'ગયા મહિને'])) return 'last_month'
  if (hasAny(low, ['week', 'hafte', 'hafta', 'हफ्ते', 'सप्ताह', 'અઠવાડિયે', 'અઠવાડિયા'])) return 'week'
  if (hasAny(low, ['year', 'saal', 'sal', 'साल', 'વર્ષ', 'વર્ષે'])) return 'year'
  return 'month'
}

function parseQuery(low: string[], orig: string[], ctx: ParseContext): Query {
  if (hasAny(low, ['owes me', 'owe me', 'who owes', 'lena', 'lene', 'milna', 'लेना', 'लेने', 'मिलना', 'લેવાના'])) return { q: 'owes_me' }
  if (hasAny(low, ['i owe', 'do i owe', 'dena', 'dene', 'देना', 'देने', 'આપવાના'])) return { q: 'i_owe' }
  const p = findPerson(low, orig, ctx)
  if (p?.known) return { q: 'person', name: p.name }
  if (hasAny(low, ['earn', 'earned', 'income', 'kamaya', 'kamai', 'कमाया', 'कमाई', 'કમાણી', 'કમાયા'])) return { q: 'income', period: findPeriod(low) }
  const category = findCategory(low)
  if (!category && hasAny(low, ['balance', 'how much money', 'kitne paise', 'कितने पैसे', 'કેટલા પૈસા'])) return { q: 'balance' }
  if (category && INCOME_CATEGORIES.has(category)) return { q: 'income', period: findPeriod(low) }
  return { q: 'spend', period: findPeriod(low), category }
}

// ---------------------------------------------------------------- main

function parseOne(text: string, ctx: ParseContext, dateOverride?: string): ParseResult {
  const lang = detectLang(text)
  const orig = tokenize(normalise(text))
  const low = orig.map((t) => t.toLowerCase())
  if (!low.length) return { kind: 'unknown', lang }

  const joined = low.join(' ')
  // commands
  if (WORDS.undo.includes(joined) || low[0] === 'undo') return { kind: 'undo', lang }

  const { date, used } = findDate(low, ctx.today)
  const amounts = findAmounts(low, used)

  // budgets: "food budget 5000", "budget 30000", "remove fuel budget", "budget?"
  if (hasAny(low, WORDS.budget)) {
    const found = findCategory(low)
    const category = found && !INCOME_CATEGORIES.has(found) ? found : undefined
    if (hasAny(low, WORDS.remove)) return { kind: 'set_budget', lang, amount: 0, category }
    if (amounts.length && !text.trim().endsWith('?')) return { kind: 'set_budget', lang, amount: amounts[0], category }
    return { kind: 'query', lang, query: { q: 'budget' } }
  }

  const goal = parseGoal(text, low, orig, ctx, lang)
  if (goal) return goal

  // due dates: "Ramesh due 15 Dec", "Ramesh 15 tarikh tak dega", "what's due?"
  if (hasAny(low, WORDS.due)) {
    const due = findDueDate(low, ctx.today)
    if (!findAmounts(low, due.used).length) {
      const hit = findPerson(low, orig, ctx)
      if (hit?.known) return { kind: 'set_due', lang, person: hit.name, date: due.date }
      if (!due.date) return { kind: 'due_list', lang }
    }
  }

  // "remind Ramesh", "Ramesh ko yaad dilao", "whatsapp Ramesh"
  if (hasAny(low, WORDS.remind) && !amounts.length) {
    const hit = findPerson(low, orig, ctx)
    return { kind: 'remind', lang, person: hit?.known ? hit.name : undefined }
  }

  const changeAt = findAny(low, WORDS.change)
  const looksLikeEdit =
    amounts.length > 0 &&
    changeAt >= 0 &&
    !findCategory(low) &&
    !hasAny(low, [...WORDS.lend, ...WORDS.borrow, ...WORDS.returned, ...WORDS.income]) &&
    (changeAt === 0 || /^\d+(\.\d+)?$/.test(low[0]))
  if (looksLikeEdit) return { kind: 'edit_amount', lang, amount: amounts[amounts.length - 1] }

  // questions
  const isQuestion = text.trim().endsWith('?') || findAny(low, WORDS.question) === 0 || (findAny(low, WORDS.question) >= 0 && !amounts.length)
  if (isQuestion) return { kind: 'query', lang, query: parseQuery(low, orig, ctx) }

  if (!amounts.length) return { kind: 'unknown', lang }
  const amount = amounts[0]
  const person = findPerson(low, orig, ctx)
  const category = findCategory(low, new Set(person?.name.toLowerCase().split(/\s+/)))
  const accounts = findAccounts(low, ctx)
  const ctxPerson = person ? ctx.people.find((p) => p.name === person.name) : undefined
  const base: Draft = { amount, date: dateOverride ?? date, memo: text.trim() }
  const single = accounts.find((a) => a.side !== 'to')?.hint ?? accounts[0]?.hint
  const txn = (d: Partial<Draft>, ask?: { reason: AskReason; options: DraftType[] }): ParseResult => ({
    kind: 'txns',
    lang,
    drafts: [{ ...base, account: single, ...d }],
    ask,
  })

  // loans
  if (hasAny(low, WORDS.borrow)) return txn({ type: 'borrow', person: person?.name })
  if (hasAny(low, WORDS.lend)) return txn({ type: 'lend', person: person?.name })

  const ri = findAny(low, WORDS.returned)
  if (ri >= 0 && person) {
    let dir: DraftType
    if (person.role === 'to') dir = 'repay_out'
    else if (person.role === 'subject' || person.role === 'from') dir = 'repay_in'
    else dir = person.index < ri ? 'repay_in' : 'repay_out'
    return txn({ type: dir, person: person.name })
  }

  // transfers between own accounts
  if (hasAny(low, WORDS.withdraw)) {
    const from = accounts.find((a) => a.hint.subtype !== 'cash')?.hint ?? { subtype: 'bank' as const }
    return txn({ type: 'transfer', from, to: { subtype: 'cash' }, account: undefined })
  }
  if (hasAny(low, WORDS.deposit) && !person) {
    const to = accounts.find((a) => a.hint.subtype !== 'cash')?.hint ?? { subtype: 'bank' as const }
    return txn({ type: 'transfer', from: { subtype: 'cash' }, to, account: undefined })
  }
  if ((hasAny(low, WORDS.transfer) || (accounts.length >= 2 && !category && !person)) && accounts.length >= 1) {
    const from = accounts.find((a) => a.side === 'from')?.hint ?? (accounts.length >= 2 ? accounts[0].hint : undefined)
    const to = accounts.find((a) => a.side === 'to' && a.hint !== from)?.hint ?? accounts.find((a) => a.hint !== from)?.hint
    return txn({ type: 'transfer', from, to, account: undefined })
  }

  // income
  const incomeCategory = category && INCOME_CATEGORIES.has(category) ? category : undefined
  if (hasAny(low, WORDS.income) || incomeCategory) {
    if (person && !incomeCategory) {
      if (ctxPerson && ctxPerson.receivable > 0) return txn({ type: 'repay_in', person: person.name })
      return txn({ person: person.name }, { reason: 'received_from_person', options: ['repay_in', 'borrow', 'income'] })
    }
    return txn({ type: 'income', category: incomeCategory ?? 'other_income' })
  }

  // money to or from a person: the verb gives the direction; what is already owed says loan or paying back
  if (person && !category) {
    const dir = moneyDirection(low, person.role)
    if (dir) {
      const owed = (dir === 'out' ? ctxPerson?.payable : ctxPerson?.receivable) ?? 0
      const [repay, loan]: DraftType[] = dir === 'out' ? ['repay_out', 'lend'] : ['repay_in', 'borrow']
      if (owed <= 0) return txn({ type: loan, person: person.name })
      if (amount <= owed) return txn({ type: repay, person: person.name })
      // more than was owed: settle it, and the rest is a new loan the other way
      return {
        kind: 'txns',
        lang,
        drafts: [
          { ...base, account: single, type: repay, person: person.name, amount: owed },
          { ...base, account: single, type: loan, person: person.name, amount: amount - owed },
        ],
      }
    }
    // no verb to go by ("7500 Jignesh"): ask
    const options: DraftType[] = ctxPerson && ctxPerson.payable > 0 ? ['repay_out', 'lend', 'expense'] : ['lend', 'repay_out', 'expense']
    return txn({ person: person.name }, { reason: 'loan_or_payment', options })
  }

  if (category) return txn({ type: 'expense', category, person: person?.name })
  if (hasAny(low, WORDS.expense)) return txn({ type: 'expense', category: 'other' })
  return txn({}, { reason: 'what_type', options: ['expense', 'income'] })
}

// ---------------------------------------------------------------- shared bills

/** Every index where the phrase starts. */
function findAll(low: string[], phrase: string): number[] {
  const out: number[] = []
  const p = phrase.split(' ')
  outer: for (let i = 0; i + p.length <= low.length; i++) {
    for (let j = 0; j < p.length; j++) if (low[i + j] !== p[j]) continue outer
    out.push(i)
  }
  return out
}

const isNum = (w: string | undefined) => !!w && /^\d+(\.\d+)?$/.test(w)

/**
 * "dinner 2400 split with Ramesh and Suresh", "pizza 900 split with Amit 300 Neha 200",
 * "Ramesh paid 1200 for movie, split with me", "Ramesh and I split lunch 600",
 * "खाना 2400 रमेश और सुरेश के साथ बाँटा", "જમણ 2400 રમેશ અને સુરેશ સાથે વહેંચ્યું".
 */
function parseSplit(text: string, ctx: ParseContext): ParseResult | undefined {
  const orig = tokenize(normalise(text))
  const low = orig.map((t) => t.toLowerCase())
  const si = findAny(low, WORDS.split)
  if (si < 0 || text.trim().endsWith('?')) return undefined
  const lang = detectLang(text)
  const { date, used: dateUsed } = findDate(low, ctx.today)
  const used = new Set(dateUsed)

  // people the user already has, wherever they are named
  const known = new Map<number, { name: string; len: number }>()
  for (const p of ctx.people)
    for (const n of [p.name, ...p.aliases]) {
      const parts = n.toLowerCase().split(/\s+/)
      for (const i of findAll(low, parts.join(' '))) if (!known.has(i) || known.get(i)!.len < parts.length) known.set(i, { name: p.name, len: parts.length })
    }
  const title = (i: number) => orig[i].charAt(0).toUpperCase() + orig[i].slice(1)
  const isName = (i: number) => {
    const w = low[i]
    return w !== undefined && !/\d/.test(w) && w.length > 1 && !isKeyword(w) && !SPLIT_GENERIC.includes(w) && !SPLIT_ME.includes(w) && !SPLIT_JOIN.includes(w)
  }
  const isCapital = (i: number) => /^[A-Z][a-z]+$/.test(orig[i] ?? '') && isName(i)

  const people: { name: string; at: number; share?: number; shareAt?: number[] }[] = []
  const add = (name: string, at: number) => {
    let p = people.find((x) => x.name.toLowerCase() === name.toLowerCase())
    if (!p) people.push((p = { name, at }))
    p.at = Math.min(p.at, at)
    return p
  }
  /** An amount said right after a name is that person's share: "Amit 300". */
  const shareAfter = (p: { share?: number; shareAt?: number[] }, j: number): number => {
    if (!isNum(low[j]) || p.share !== undefined) return j
    const mult = MULTIPLIERS[low[j + 1] ?? '']
    p.share = Math.round(Number(low[j]) * (mult ?? 1) * 100)
    p.shareAt = mult ? [j, j + 1] : [j]
    return j + (mult ? 2 : 1)
  }
  const walkForward = (start: number, onlyCapital = false) => {
    let j = start
    let last: (typeof people)[number] | undefined
    while (j < low.length) {
      const w = low[j]
      if (known.has(j)) {
        last = add(known.get(j)!.name, j)
        j = shareAfter(last, j + known.get(j)!.len)
      } else if (SPLIT_JOIN.includes(w) || SPLIT_ME.includes(w) || CURRENCY_WORDS.includes(w)) j++
      else if (SPLIT_GENERIC.includes(w)) j++
      else if (onlyCapital ? isCapital(j) : isName(j)) {
        last = add(title(j), j)
        j = shareAfter(last, j + 1)
      } else break
    }
  }
  const walkBack = (start: number) => {
    for (let j = start; j >= 0; j--) {
      const w = low[j]
      const k = [...known.entries()].find(([i, v]) => i + v.len - 1 === j)
      if (k) {
        add(k[1].name, k[0])
        j = k[0]
      } else if (SPLIT_JOIN.includes(w) || SPLIT_ME.includes(w)) continue
      else if (SPLIT_GENERIC.includes(w)) continue
      else if (isName(j)) add(title(j), j)
      else break
    }
  }
  // "split 4 ways", "between 4 people": a count, not an amount
  for (let i = 0; i < low.length; i++) {
    if (isNum(low[i]) && (SPLIT_WAYS.includes(low[i + 1] ?? '') || (WORDS.splitWith.includes(low[i - 1] ?? '') && !isNum(low[i + 1] ?? '') && Number(low[i]) <= 30))) used.add(i)
  }
  for (const ph of WORDS.splitWith) for (const i of findAll(low, ph)) walkForward(i + ph.split(' ').length)
  for (const ph of WORDS.splitSaath) for (const i of findAll(low, ph)) walkBack(i - 1)
  // "Ramesh and I split lunch 600"
  if (!people.length) walkBack(si - 1)
  // "dinner 2400 split Ramesh Suresh"
  if (!people.length) walkForward(si + (WORDS.split.find((p) => find(low, p) === si)?.split(' ').length ?? 1), true)
  // known people named anywhere else count too
  for (const [i, v] of known) if (!used.has(i)) add(v.name, i)

  // who paid: "Ramesh paid", "paid by Ramesh", "Ramesh ne"
  let paidBy: string | undefined
  let paidAt = low.length
  const pb = find(low, 'paid by')
  if (pb >= 0 && (known.has(pb + 2) || isName(pb + 2))) {
    paidBy = known.get(pb + 2)?.name ?? title(pb + 2)
    paidAt = pb + 2
  }
  for (let i = 0; !paidBy && i < low.length - 1; i++) {
    if (!SPLIT_PAID.includes(low[i + 1])) continue
    const k = [...known.entries()].find(([s, v]) => s + v.len - 1 === i)
    if (k) {
      paidBy = k[1].name
      paidAt = k[0]
    } else if (isName(i) && i < si) {
      paidBy = title(i)
      paidAt = i
    } else if (SPLIT_ME.includes(low[i])) break
  }
  if (paidBy) add(paidBy, paidAt)
  people.sort((a, b) => a.at - b.at)

  // the bill is the first amount that isn't someone's share
  const shareAt = new Set(people.flatMap((p) => p.shareAt ?? []))
  let amounts = findAmounts(low, new Set([...used, ...shareAt]))
  if (!amounts.length && shareAt.size) {
    // "dinner with Ramesh 2400 split": that number was the bill, not Ramesh's share
    for (const p of people) delete p.share
    amounts = findAmounts(low, used)
  }
  if (!amounts.length) return undefined
  if (!people.length) return { kind: 'split_unclear', lang }
  const found = findCategory(low)
  const account = findAccounts(low, ctx)[0]?.hint
  return {
    kind: 'split',
    lang,
    amount: amounts[0],
    date,
    category: found && !INCOME_CATEGORIES.has(found) ? found : undefined,
    people: people.map(({ name, share }) => (share !== undefined ? { name, share } : { name })),
    ...(paidBy ? { paidBy } : {}),
    ...(account ? { account } : {}),
    memo: text.trim(),
  }
}

// ---------------------------------------------------------------- repeating entries

/** Finds "every month on the 5th"-style wording. Returns the schedule and the tokens it used. */
function findRecurrence(low: string[]): { freq: Frequency; day?: number; used: Set<number> } | undefined {
  const used = new Set<number>()
  let freq: Frequency | undefined
  let at = Infinity
  for (const [f, phrases] of Object.entries(RECURRING) as [Frequency, string[]][]) {
    for (const ph of phrases) {
      const i = find(low, ph)
      if (i >= 0 && i < at) {
        at = i
        freq = f
        used.clear()
        ph.split(' ').forEach((_, j) => used.add(i + j))
      }
    }
  }
  const isDay = (s: string | undefined) => !!s && /^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 31
  const trail = (i: number) => {
    if (DAY_TRAILERS.includes(low[i + 1] ?? '')) used.add(i + 1)
  }
  // weekday: "every monday", "on monday", "har somvar"
  for (let i = 0; i < low.length; i++) {
    const wd = WEEKDAYS[low[i]]
    if (wd === undefined) continue
    if (EVERY.includes(low[i - 1] ?? '')) {
      used.add(i - 1)
      freq ??= 'weekly'
    }
    if (!freq) return undefined
    used.add(i)
    if (low[i - 1] === 'on') used.add(i - 1)
    trail(i)
    return { freq: 'weekly', day: wd, used }
  }
  if (!freq) return undefined
  // day of month: "on 5th", "5 tarikh ko", "on the 1st", "તારીખ 5"
  for (let i = 0; i < low.length; i++) {
    if (used.has(i)) continue
    if (isDay(low[i]) && DAY_AFTER.includes(low[i + 1] ?? '')) {
      used.add(i).add(i + 1)
      if (low[i - 1] === 'on' || low[i - 1] === 'the') used.add(i - 1)
      if (low[i - 2] === 'on' && low[i - 1] === 'the') used.add(i - 2)
      trail(i + 1)
      return { freq, day: Number(low[i]), used }
    }
    if (DAY_BEFORE.includes(low[i]) && (isDay(low[i + 1]) || (low[i + 1] === 'the' && isDay(low[i + 2])))) {
      const di = low[i + 1] === 'the' ? i + 2 : i + 1
      // "on 5" only counts as a day if the message has another number for the amount
      const others = low.filter((w, j) => j !== di && /^\d+(\.\d+)?$/.test(w))
      if (low[i] === 'on' && !others.length) continue
      for (let j = i; j <= di; j++) used.add(j)
      trail(di)
      return { freq, day: Number(low[di]), used }
    }
  }
  return { freq, used }
}

function parseRecurring(text: string, ctx: ParseContext): ParseResult | undefined {
  const orig = tokenize(normalise(text))
  const low = orig.map((t) => t.toLowerCase())
  if (text.trim().endsWith('?') || hasAny(low, WORDS.budget) || findAny(low, WORDS.question) === 0) return undefined
  const rec = findRecurrence(low)
  if (!rec) return undefined
  const lang = detectLang(text)
  const rest = orig.filter((_, i) => !rec.used.has(i)).join(' ')
  const r = parseOne(rest, ctx)
  // "save 5000 every month for Goa trip": a repeating transfer into the goal
  if (r.kind === 'goal_move' && !r.out)
    return { kind: 'set_recurring', lang, draft: { type: 'transfer', amount: r.amount, date: ctx.today, goal: r.goal, from: r.account, memo: text.trim() }, freq: rec.freq, day: rec.day }
  if (r.kind !== 'txns' || r.drafts.length !== 1) return { kind: 'recurring_unclear', lang }
  // "gym 1000 monthly": an amount with no known word is most likely a bill, so default to spending.
  const d = r.ask?.reason === 'what_type' ? { ...r.drafts[0], type: 'expense' as const, category: 'other' } : r.drafts[0]
  if (r.ask && r.ask.reason !== 'what_type') return { kind: 'recurring_unclear', lang }
  if (d.type !== 'expense' && d.type !== 'income' && d.type !== 'transfer') return { kind: 'recurring_unclear', lang }
  return { kind: 'set_recurring', lang, draft: { ...d, date: ctx.today, memo: text.trim() }, freq: rec.freq, day: rec.day }
}

/** Parses one chat message. A message with several amounts joined by "and"/"aur"/"और"/"અને" becomes several drafts. */
export function parse(text: string, ctx: ParseContext): ParseResult {
  const rec = parseRecurring(text, ctx)
  if (rec) return rec
  const split = parseSplit(text, ctx)
  if (split) return split
  const norm = normalise(text)
  const parts = norm.split(/\s+(?:and|aur|और|અને|ane)\s+|[;]|,\s*/iu).filter((p) => p.trim())
  if (parts.length > 1) {
    const whole = tokenize(norm).map((t) => t.toLowerCase())
    const { date } = findDate(whole, ctx.today)
    const results = parts.map((p) => parseOne(p, ctx, date))
    if (results.every((r) => r.kind === 'txns' && !r.ask && r.drafts.every((d) => d.type === 'expense' || d.type === 'income'))) {
      return {
        kind: 'txns',
        lang: detectLang(text),
        drafts: results.flatMap((r) => (r.kind === 'txns' ? r.drafts.map((d) => ({ ...d })) : [])),
      }
    }
  }
  return parseOne(text, ctx)
}
