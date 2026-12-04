import { Ledger, LedgerError } from '../ledger/ledger'
import type { Account, Intent, Txn } from '../ledger/types'
import { parse, type AccountHint, type Draft, type DraftType, type ParseContext, type Period, type Query } from '../parser/parse'
import { CATEGORY_NAMES, t, type Lang } from '../i18n'
import { dateLabel, money } from './format'
import { scheduleFrom } from '../ledger/schedule'
import type { Recurring, RecurringIntent } from '../ledger/types'
import { CURRENCY_WORDS, DAY_AFTER, DAY_BEFORE, DAY_TRAILERS, EVERY, RECURRING, WEEKDAYS } from '../parser/lexicon'

// ---------------------------------------------------------------- chat message shapes

interface Base {
  id: string
  at: string
}
export type UserMsg = Base & { role: 'user'; text: string }
export type TxnMsg = Base & { role: 'app'; kind: 'txn'; txnIds: string[]; undone?: boolean }
export type AskMsg = Base & {
  role: 'app'
  kind: 'ask'
  reason: string
  options: string[]
  drafts: Draft[]
  /** For overpayments: the intent waiting for an answer. */
  intent?: Intent
  vars: Record<string, string>
  resolved?: string
}
export type AnswerMsg = Base & { role: 'app'; kind: 'answer'; text: string; rows?: { label: string; amount: number }[]; txnIds?: string[] }
/**
 * `wa` is a person id: the bubble then offers to open WhatsApp with a reminder to them.
 * `digest` marks a due-date reminder, so the same one is not shown twice.
 */
export type InfoMsg = Base & { role: 'app'; kind: 'info'; text: string; wa?: string; digest?: string }
export type BadgeMsg = Base & { role: 'app'; kind: 'badge'; badge: string }
export type ChatMsg = UserMsg | TxnMsg | AskMsg | AnswerMsg | InfoMsg | BadgeMsg

const uid = () => crypto.randomUUID()
const stamp = () => new Date().toISOString()

export function todayISO(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

// ---------------------------------------------------------------- resolving drafts

export function parseContext(ledger: Ledger, today: string): ParseContext {
  return {
    today,
    people: [...ledger.people.values()].map((p) => {
      const b = ledger.personBalance(p.id)
      return { name: p.name, aliases: p.aliases, receivable: b.receivable, payable: b.payable }
    }),
    accounts: ledger.moneyAccounts().map((a) => ({ name: a.name, subtype: a.subtype })),
    goals: [...ledger.goals.values()].map((g) => ({ name: g.name })),
  }
}

/** The money account last used with this category, if any. */
function recentFor(ledger: Ledger, categoryAccountId: string): Account | undefined {
  const recent = ledger
    .posted()
    .reverse()
    .find((t) => t.lines.some((l) => l.accountId === categoryAccountId))
  const acc = recent?.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && (a.kind === 'asset' || a.kind === 'liability'))
  return acc && !acc.archived ? acc : undefined
}

function bySubtype(ledger: Ledger, ...subtypes: string[]): Account {
  const money = ledger.moneyAccounts()
  for (const s of subtypes) {
    const a = money.find((x) => x.subtype === s)
    if (a) return a
  }
  return money[0]
}

function resolveAccount(ledger: Ledger, hint: AccountHint | undefined, fallback: () => Account): Account {
  const money = ledger.moneyAccounts()
  if (hint?.name) {
    const byName = money.find((a) => a.name.toLowerCase() === hint.name!.toLowerCase())
    if (byName) return byName
  }
  if (hint?.subtype) {
    const bySub = money.find((a) => a.subtype === hint.subtype)
    if (bySub) return bySub
  }
  return fallback()
}

export class NeedPerson extends Error {}

export function draftToIntent(ledger: Ledger, d: Draft, type: DraftType): Intent {
  const base = { amount: d.amount, date: d.date, memo: d.memo }
  switch (type) {
    case 'expense': {
      const cat = ledger.categoryAccount(d.category && !isIncomeCat(d.category) ? d.category : 'other')
      return { ...base, type, categoryAccountId: cat.id, accountId: resolveAccount(ledger, d.account, () => recentFor(ledger, cat.id) ?? bySubtype(ledger, 'cash')).id }
    }
    case 'income': {
      const cat = ledger.categoryAccount(d.category && isIncomeCat(d.category) ? d.category : 'other_income')
      const fallback = () => recentFor(ledger, cat.id) ?? bySubtype(ledger, 'bank', 'upi', 'cash')
      return { ...base, type, categoryAccountId: cat.id, accountId: resolveAccount(ledger, d.account, fallback).id }
    }
    case 'transfer': {
      const goal = d.goal ? ledger.findGoal(d.goal) : undefined
      if (goal) {
        const from = resolveAccount(ledger, d.from ?? d.account, () => bySubtype(ledger, 'bank', 'upi', 'cash'))
        return { ...base, type, fromId: from.id, toId: goal.accountId }
      }
      const money = ledger.moneyAccounts()
      const to = resolveAccount(ledger, d.to, () => money.find((a) => a.subtype === 'cash') ?? money[0])
      const from = resolveAccount(ledger, d.from, () => money.find((a) => a.id !== to.id && a.subtype !== 'cash') ?? money.find((a) => a.id !== to.id) ?? to)
      return { ...base, type, fromId: from.id, toId: to.id }
    }
    case 'lend':
    case 'borrow':
    case 'repay_in':
    case 'repay_out': {
      if (!d.person) throw new NeedPerson()
      const p = ledger.ensurePerson(d.person)
      return { ...base, type, personId: p.id, accountId: resolveAccount(ledger, d.account, () => bySubtype(ledger, 'cash')).id }
    }
  }
}

const INCOME_CATS = new Set(['salary', 'business', 'interest', 'gift_in', 'other_income'])
const isIncomeCat = (c: string) => INCOME_CATS.has(c)

// ---------------------------------------------------------------- the conversation

export interface Turn {
  /** Messages to append (the user's own message is added by the caller). */
  messages: ChatMsg[]
  /** Whether the ledger changed and must be saved. */
  changed: boolean
}

/** Posts several intents as a unit: if one fails, the ones already posted are voided. */
function postAll(ledger: Ledger, intents: Intent[]): Txn[] {
  const done: Txn[] = []
  try {
    for (const i of intents) done.push(ledger.post(i))
    return done
  } catch (e) {
    for (const t of done) {
      ledger.txns.delete(t.id)
      ledger.audit = ledger.audit.filter((a) => a.txnId !== t.id)
    }
    throw e
  }
}

function postWithChecks(ledger: Ledger, intents: Intent[], lang: Lang, drafts: Draft[]): Turn {
  try {
    const txns = postAll(ledger, intents)
    return { changed: true, messages: [{ id: uid(), at: stamp(), role: 'app', kind: 'txn', txnIds: txns.map((x) => x.id) }] }
  } catch (e) {
    if (e instanceof LedgerError && e.code === 'overpayment' && intents.length === 1) {
      const i = intents[0] as Extract<Intent, { type: 'repay_in' | 'repay_out' }>
      const name = ledger.people.get(i.personId)?.name ?? ''
      const vars = { name, owed: money(Number(e.data?.owed), lang), excess: money(Number(e.data?.excess), lang) }
      return {
        changed: false,
        messages: [
          {
            id: uid(),
            at: stamp(),
            role: 'app',
            kind: 'ask',
            reason: i.type === 'repay_in' ? 'overpay_in' : 'overpay_out',
            options: i.type === 'repay_in' ? ['payable', 'gift_in'] : ['receivable', 'gift_out'],
            drafts,
            intent: i,
            vars,
          },
        ],
      }
    }
    const msg = e instanceof Error ? e.message : String(e)
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg }))] }
  }
}

const info = (text: string): InfoMsg => ({ id: uid(), at: stamp(), role: 'app', kind: 'info', text })

// ---------------------------------------------------------------- reminders

/** "remind Ramesh": says where things stand and, if money is pending either way, offers WhatsApp. */
export function remind(ledger: Ledger, name: string | undefined, lang: Lang): Turn {
  const p = name ? ledger.findPerson(name) : undefined
  if (!p) return { changed: false, messages: [info(t(lang, 'wa.who'))] }
  const net = ledger.personBalance(p.id).net
  if (net === 0) return { changed: false, messages: [info(t(lang, 'wa.settled', { name: p.name }))] }
  return { changed: false, messages: [{ ...info(personLine(ledger, p.id, lang)), wa: p.id }] }
}

// ---------------------------------------------------------------- shared bills

/** `total` cut into `n` whole-paise parts; any paise left over go to the first parts. */
export function equalParts(total: number, n: number): number[] {
  const base = Math.floor(total / n)
  const rem = total - base * n
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0))
}

/** Whether a split's shares are the equal split of its total (you are one of the people). */
export function isEqualSplit(total: number, shares: number[]): boolean {
  const parts = equalParts(total, shares.length + 1)
  return shares.every((x) => x === parts[parts.length - 1] || x === parts[0])
}

/** A changed amount: an equal split is split equally again; for anything else only the amount changes. */
export function resplit(intent: Intent, amount: number): Intent {
  if (intent.type !== 'split' || !isEqualSplit(intent.amount, intent.shares.map((x) => x.amount))) return { ...intent, amount }
  const parts = equalParts(amount, intent.shares.length + 1)
  // you are parts[0], so any leftover paise stay with you
  return { ...intent, amount, shares: intent.shares.map((x, i) => ({ ...x, amount: parts[i + 1] })) }
}

/** "A and B", "A, B and C", in the reply language. */
export function joinNames(names: string[], lang: Lang): string {
  if (names.length < 2) return names.join('')
  const and = { en: ' and ', hi: ' और ', gu: ' અને ' }[lang]
  return `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`
}

type ParsedSplit = Extract<ReturnType<typeof parse>, { kind: 'split' }>

/** Records a shared bill: your part as spending, the friends' parts as money they owe you (or yours as money you owe the payer). */
export function splitBill(ledger: Ledger, r: ParsedSplit, lang: Lang): Turn {
  const friends: { id: string; share?: number }[] = []
  for (const x of r.people) {
    const p = ledger.ensurePerson(x.name)
    if (!friends.some((f) => f.id === p.id)) friends.push({ id: p.id, share: x.share })
  }
  const payer = r.paidBy ? ledger.ensurePerson(r.paidBy) : undefined
  const given = friends.reduce((s, f) => s + (f.share ?? 0), 0)
  if (given > r.amount) return { changed: false, messages: [info(t(lang, 'split.tooMuch', { shares: money(given, lang), total: money(r.amount, lang) }))] }
  // whoever has no share named splits what is left equally, you included; leftover paise go to whoever paid
  const open = friends.filter((f) => f.share === undefined)
  const parts = equalParts(r.amount - given, open.length + 1)
  const payerOpen = payer ? open.findIndex((f) => f.id === payer.id) : -1
  const order = payerOpen >= 0 ? [open[payerOpen], undefined, ...open.filter((_, i) => i !== payerOpen)] : [undefined, ...open]
  order.forEach((f, i) => {
    if (f) f.share = parts[i]
  })
  const shares = friends.filter((f) => f.share! > 0).map((f) => ({ personId: f.id, amount: f.share! }))
  const cat = ledger.categoryAccount(r.category ?? 'other')
  const base = { type: 'split' as const, amount: r.amount, categoryAccountId: cat.id, shares, date: r.date, memo: r.memo }
  const intent: Intent = payer
    ? { ...base, paidBy: payer.id }
    : { ...base, accountId: resolveAccount(ledger, r.account, () => recentFor(ledger, cat.id) ?? bySubtype(ledger, 'cash')).id }
  const turn = postWithChecks(ledger, [intent], lang, [])
  if (!turn.changed) return turn
  const mine = r.amount - shares.reduce((s, x) => s + x.amount, 0)
  const vars = { total: money(r.amount, lang), n: friends.length + 1, mine: money(mine, lang), name: payer?.name ?? '' }
  turn.messages.push(info(t(lang, payer ? 'split.donePaid' : 'split.done', vars)))
  return turn
}

// ---------------------------------------------------------------- savings goals

type ParsedGoalNew = Extract<ReturnType<typeof parse>, { kind: 'goal_new' }>
type ParsedGoalMove = Extract<ReturnType<typeof parse>, { kind: 'goal_move' }>

/** Months of saving left before the deadline, counting this one: 4 from 4 Dec to 31 Mar. At least 1. */
function monthsLeft(today: string, deadline: string): number {
  return Math.max(1, Math.ceil(daysBetween(today, deadline) / 30.44))
}

export interface GoalStatus {
  id: string
  name: string
  target: number
  saved: number
  left: number
  /** 0–100, rounded down. */
  pct: number
  deadline?: string
  /** To save each month to make the deadline (rounded up to a rupee); undefined when done or no deadline. */
  perMonth?: number
  late: boolean
}

export function goalStatus(ledger: Ledger, goalId: string, today = todayISO()): GoalStatus {
  const g = ledger.goals.get(goalId)!
  const saved = ledger.goalSaved(g.id)
  const left = Math.max(0, g.target - saved)
  const late = !!g.deadline && g.deadline < today && left > 0
  const perMonth = g.deadline && left > 0 && !late ? Math.ceil(left / monthsLeft(today, g.deadline) / 100) * 100 : undefined
  return { id: g.id, name: g.name, target: g.target, saved, left, pct: Math.min(100, Math.floor((saved / g.target) * 100)), deadline: g.deadline, perMonth, late }
}

/** All goals, unfinished first, then by how close they are. */
export function goalStatuses(ledger: Ledger, today = todayISO()): GoalStatus[] {
  return [...ledger.goals.values()].map((g) => goalStatus(ledger, g.id, today)).sort((a, b) => Number(a.left === 0) - Number(b.left === 0) || b.pct - a.pct)
}

function goalLine(s: GoalStatus, lang: Lang, today: string): string {
  if (s.left === 0) return t(lang, 'goal.done', { name: s.name, amount: money(s.target, lang) })
  const base = t(lang, 'goal.progress', { name: s.name, saved: money(s.saved, lang), target: money(s.target, lang), pct: s.pct, left: money(s.left, lang) })
  if (s.late) return `${base} ${t(lang, 'goal.late', { date: dateLabel(s.deadline!, lang, today) })}`
  if (s.perMonth) return `${base} ${t(lang, 'goal.perMonth', { amount: money(s.perMonth, lang), date: dateLabel(s.deadline!, lang, today) })}`
  return base
}

function goalNew(ledger: Ledger, r: ParsedGoalNew, lang: Lang, today: string): Turn {
  if (!r.name) return { changed: false, messages: [info(t(lang, 'goal.needName'))] }
  if (ledger.findGoal(r.name)) return { changed: false, messages: [info(t(lang, 'goal.exists', { name: r.name }))] }
  const g = ledger.addGoal(r.name, r.target, r.deadline && r.deadline > today ? r.deadline : undefined)
  const s = goalStatus(ledger, g.id, today)
  const vars = { name: g.name, amount: money(g.target, lang) }
  const head = s.perMonth
    ? t(lang, 'goal.createdBy', { ...vars, date: dateLabel(s.deadline!, lang, today), perMonth: money(s.perMonth, lang) })
    : t(lang, 'goal.created', vars)
  return { changed: true, messages: [info(`${head} ${t(lang, 'goal.howToAdd', { name: g.name })}`)] }
}

const MILESTONES = [25, 50, 75, 100]

function goalMove(ledger: Ledger, r: ParsedGoalMove, lang: Lang, today: string): Turn {
  const g = ledger.findGoal(r.goal)
  if (!g) return { changed: false, messages: [info(t(lang, 'goal.needName'))] }
  const before = goalStatus(ledger, g.id, today)
  if (r.out && r.amount > before.saved)
    return { changed: false, messages: [info(t(lang, 'goal.notEnough', { name: g.name, saved: money(before.saved, lang) }))] }
  const other = resolveAccount(ledger, r.account, () => bySubtype(ledger, 'bank', 'upi', 'cash'))
  let txn: Txn
  try {
    txn = ledger.post({
      type: 'transfer',
      amount: r.amount,
      date: r.date,
      memo: r.memo,
      fromId: r.out ? g.accountId : other.id,
      toId: r.out ? other.id : g.accountId,
    })
  } catch (e) {
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg: (e as Error).message }))] }
  }
  const after = goalStatus(ledger, g.id, today)
  const crossed = r.out ? undefined : MILESTONES.filter((m) => before.pct < m && after.pct >= m).pop()
  const cheer = crossed === 100 ? '' : crossed ? `${t(lang, `goal.m${crossed}`)} ` : ''
  return {
    changed: true,
    messages: [{ id: uid(), at: stamp(), role: 'app', kind: 'txn', txnIds: [txn.id] }, info(`${cheer}${goalLine(after, lang, today)}`)],
  }
}

function goalList(ledger: Ledger, name: string | undefined, lang: Lang, today: string): Turn {
  const g = name ? ledger.findGoal(name) : undefined
  if (g) return { changed: false, messages: [info(goalLine(goalStatus(ledger, g.id, today), lang, today))] }
  const all = goalStatuses(ledger, today)
  if (!all.length) return { changed: false, messages: [info(t(lang, 'goal.none'))] }
  return { changed: false, messages: all.map((s) => info(goalLine(s, lang, today))) }
}

// ---------------------------------------------------------------- due dates

/** One thing coming up: money due between you and a person, or a repeating entry such as an EMI, rent or a bill. */
export interface DueItem {
  /** Stable id of this occurrence. */
  key: string
  date: string
  /** Days from today; negative when overdue. */
  days: number
  amount: number
  /** collect: they owe you. pay: you owe them. repeat: a repeating entry. */
  kind: 'collect' | 'pay' | 'repeat'
  personId?: string
  recurringId?: string
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5)
}

/** Everything due within `within` days, plus anything owed that is already overdue, soonest first. */
export function upcoming(ledger: Ledger, today = todayISO(), within = 30): DueItem[] {
  const out: DueItem[] = []
  for (const p of ledger.people.values()) {
    if (!p.due) continue
    const net = ledger.personBalance(p.id).net
    const days = daysBetween(today, p.due)
    if (!net || days > within) continue
    out.push({ key: `due:${p.id}:${p.due}`, date: p.due, days, amount: Math.abs(net), kind: net > 0 ? 'collect' : 'pay', personId: p.id })
  }
  for (const r of ledger.recurring.values()) {
    const days = daysBetween(today, r.next)
    if (!r.active || days < 0 || days > within) continue
    out.push({ key: `rec:${r.id}:${r.next}`, date: r.next, days, amount: r.intent.amount, kind: 'repeat', recurringId: r.id })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

/** Who or what an item is about: "Ramesh owes you", "You owe Mahesh", or the repeating entry's name. */
export function dueTitle(ledger: Ledger, it: DueItem, lang: Lang): string {
  if (it.kind === 'repeat') {
    const r = ledger.recurring.get(it.recurringId!)
    return r ? recurringTitle(ledger, r, lang) : ''
  }
  const name = ledger.people.get(it.personId!)?.name ?? ''
  return t(lang, it.kind === 'collect' ? 'due.collect' : 'due.pay', { name })
}

/** "today", "tomorrow", "in 3 days", "3 days late". */
export function dueWhen(days: number, lang: Lang): string {
  if (days === 0) return t(lang, 'due.today')
  if (days === 1) return t(lang, 'due.tomorrow')
  if (days > 1) return t(lang, 'due.inDays', { n: days })
  return t(lang, days === -1 ? 'due.late1' : 'due.late', { n: -days })
}

function dueText(ledger: Ledger, it: DueItem, lang: Lang, today: string): string {
  const vars = { title: dueTitle(ledger, it, lang), amount: money(it.amount, lang), date: dateLabel(it.date, lang, today), when: dueWhen(it.days, lang) }
  return t(lang, it.kind === 'repeat' ? 'due.msgRepeat' : it.days === 0 ? 'due.msgToday' : 'due.msg', vars)
}

/**
 * Reminders to show in chat when the app opens: money due tomorrow, today or overdue (again each week it stays overdue),
 * and repeating entries coming up in the next 3 days. Each one is shown once.
 */
export function dueDigest(ledger: Ledger, lang: Lang, history: ChatMsg[], today = todayISO()): Turn {
  const seen = new Set(history.flatMap((m) => (m.role === 'app' && m.kind === 'info' && m.digest ? [m.digest] : [])))
  const messages: ChatMsg[] = []
  for (const it of upcoming(ledger, today, 3)) {
    let stage: string
    if (it.kind === 'repeat') {
      if (it.days < 1) continue
      stage = 'soon'
    } else {
      if (it.days > 1) continue
      stage = it.days === 1 ? 'soon' : it.days === 0 ? 'today' : `late${Math.floor(-it.days / 7)}`
    }
    const digest = `${it.key}:${stage}`
    if (seen.has(digest)) continue
    messages.push({ ...info(dueText(ledger, it, lang, today)), digest, ...(it.kind === 'collect' || it.kind === 'pay' ? { wa: it.personId } : {}) })
  }
  return { changed: false, messages }
}

/** "Ramesh due 15 Dec" sets the date; "Ramesh due?" says what it is. */
export function setDue(ledger: Ledger, name: string, date: string | undefined, lang: Lang, today = todayISO()): Turn {
  const p = ledger.findPerson(name)
  if (!p) return { changed: false, messages: [info(t(lang, 'wa.who'))] }
  const net = ledger.personBalance(p.id).net
  if (!net) return { changed: false, messages: [info(t(lang, 'due.settled', { name: p.name }))] }
  const vars = { name: p.name, amount: money(Math.abs(net), lang) }
  if (!date) {
    if (!p.due) return { changed: false, messages: [info(t(lang, 'due.none', vars))] }
    const it = upcoming(ledger, today, 100_000).find((x) => x.personId === p.id)!
    return { changed: false, messages: [{ ...info(dueText(ledger, it, lang, today)), wa: p.id }] }
  }
  ledger.setPersonDue(p.id, date)
  return { changed: true, messages: [info(t(lang, net > 0 ? 'due.setCollect' : 'due.setPay', { ...vars, date: dateLabel(date, lang, today) }))] }
}

/** "What's due?": the next 30 days. */
export function dueList(ledger: Ledger, lang: Lang, today = todayISO()): Turn {
  const items = upcoming(ledger, today, 30)
  if (!items.length) return { changed: false, messages: [info(t(lang, 'due.nothing'))] }
  return {
    changed: false,
    messages: [
      {
        id: uid(),
        at: stamp(),
        role: 'app',
        kind: 'answer',
        text: t(lang, 'due.listTitle'),
        rows: items.map((it) => ({ label: `${dateLabel(it.date, lang, today)} · ${dueTitle(ledger, it, lang)}${it.days < 0 ? ` (${dueWhen(it.days, lang)})` : ''}`, amount: it.amount })),
      },
    ],
  }
}

// ---------------------------------------------------------------- budgets

export function budgetName(ledger: Ledger, key: string, lang: Lang): string {
  return key === 'total' ? t(lang, 'budget.total') : categoryName(ledger, ledger.categoryAccount(key).id, lang)
}

function spentByBudget(ledger: Ledger, today: string): Map<string, number> {
  return new Map(ledger.budgetStatus(today).map((b) => [b.key, b.spent]))
}

/** Warnings for budgets that this change pushed past 80% or past 100% of their limit. */
function budgetAlerts(ledger: Ledger, before: Map<string, number>, lang: Lang, today: string): InfoMsg[] {
  const out: InfoMsg[] = []
  for (const b of ledger.budgetStatus(today)) {
    const was = before.get(b.key) ?? 0
    const vars = {
      cat: budgetName(ledger, b.key, lang),
      spent: money(b.spent, lang),
      limit: money(b.limit, lang),
      left: money(b.left, lang),
      pct: String(b.pct),
    }
    if (was < b.limit && b.spent >= b.limit) out.push(info(t(lang, 'budget.over', vars)))
    else if (was < b.limit * 0.8 && b.spent >= b.limit * 0.8 && b.spent < b.limit) out.push(info(t(lang, 'budget.near', vars)))
  }
  return out
}

/** Runs a change and adds budget warnings if it moved this month's spending past a threshold. */
function withBudgetAlerts(ledger: Ledger, lang: Lang, today: string, fn: () => Turn): Turn {
  const before = spentByBudget(ledger, today)
  const turn = fn()
  if (turn.changed && ledger.budgets.size) turn.messages.push(...budgetAlerts(ledger, before, lang, today))
  return turn
}

function setBudget(ledger: Ledger, key: string, amount: number, lang: Lang, today: string): Turn {
  try {
    ledger.setBudget(key, amount)
  } catch (e) {
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg: (e as Error).message }))] }
  }
  const cat = budgetName(ledger, key, lang)
  if (amount <= 0) return { changed: true, messages: [info(t(lang, 'budget.removed', { cat }))] }
  const b = ledger.budgetStatus(today).find((x) => x.key === key)!
  return {
    changed: true,
    messages: [info(t(lang, 'budget.set', { cat, limit: money(b.limit, lang), spent: money(b.spent, lang), pct: String(b.pct) }))],
  }
}

// ---------------------------------------------------------------- repeating entries

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${s}`
}

/** "every month on the 5th", "हर महीने 5 तारीख को", "દર સોમવારે"… */
export function describeSchedule(r: Pick<Recurring, 'freq' | 'day' | 'month'>, lang: Lang): string {
  const loc = LOCALE[lang]
  switch (r.freq) {
    case 'daily':
      return t(lang, 'rec.daily')
    case 'weekly': {
      // 2026-11-29 is a Sunday
      const weekday = new Date(Date.UTC(2026, 10, 29 + r.day)).toLocaleDateString(loc, { weekday: 'long', timeZone: 'UTC' })
      return t(lang, 'rec.weekly', { weekday })
    }
    case 'monthly':
      return t(lang, 'rec.monthly', { day: lang === 'en' ? ordinal(r.day) : String(r.day) })
    case 'yearly': {
      const date = new Date(Date.UTC(2027, (r.month ?? 1) - 1, r.day)).toLocaleDateString(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' })
      return t(lang, 'rec.yearly', { date })
    }
  }
}

/** What a rule posts, e.g. "Rent" or "SBI → Cash". */
/** Words that describe the schedule or the money, not what the entry is for. */
const SCHEDULE_WORDS = new Set(
  [...Object.values(RECURRING).flat(), ...EVERY, ...DAY_BEFORE, ...DAY_AFTER, ...DAY_TRAILERS, ...Object.keys(WEEKDAYS), ...CURRENCY_WORDS, 'the', 'on', 'of', 'a', 'an']
    .flatMap((p) => p.toLowerCase().split(' ')),
)
const ACRONYMS = new Set(['emi', 'sip', 'lic', 'ppf', 'rd', 'fd', 'dth', 'sbi', 'hdfc', 'icici'])

/** What the user called a repeating entry: "home loan emi 15000 every month on 5th" → "Home loan EMI". */
export function recurringName(memo: string | undefined): string | undefined {
  if (!memo) return undefined
  const words = memo
    .split(/\s+/)
    .filter((w) => w && !/\d/.test(w) && !SCHEDULE_WORDS.has(w.toLowerCase().replace(/[.,!?]/g, '')))
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w))
  const name = words.join(' ').trim()
  if (!name || name.length > 32) return undefined
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export function recurringTitle(ledger: Ledger, r: Recurring, lang: Lang): string {
  const i = r.intent
  const named = recurringName(i.memo)
  if (named) return named
  if (i.type === 'transfer') return `${ledger.accounts.get(i.fromId)?.name ?? '?'} → ${ledger.accounts.get(i.toId)?.name ?? '?'}`
  return categoryName(ledger, i.categoryAccountId, lang)
}

function addRecurring(ledger: Ledger, r: Extract<ReturnType<typeof parse>, { kind: 'set_recurring' }>, lang: Lang, today: string): Turn {
  let rule: Recurring
  try {
    const intent = draftToIntent(ledger, r.draft, r.draft.type!)
    const { date: _date, ...rest } = intent
    rule = ledger.addRecurring(rest as RecurringIntent, scheduleFrom(r.freq, today, r.day), today)
  } catch (e) {
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg: (e as Error).message }))] }
  }
  const posted = ledger.postDue(today).filter((x) => x.recurringId === rule.id)
  const messages: ChatMsg[] = []
  if (posted.length) messages.push({ id: uid(), at: stamp(), role: 'app', kind: 'txn', txnIds: posted.map((x) => x.id) })
  messages.push(
    info(
      t(lang, 'rec.created', {
        what: recurringTitle(ledger, rule, lang),
        amount: money(rule.intent.amount, lang),
        when: describeSchedule(rule, lang),
        next: dateLabel(rule.next, lang, today),
      }),
    ),
  )
  return { changed: true, messages }
}

/** Posts repeating entries that have come due. Called when the app opens and when it comes back into view. */
export function runRecurring(ledger: Ledger, lang: Lang, today = todayISO()): Turn {
  return withBudgetAlerts(ledger, lang, today, () => {
    const posted = ledger.postDue(today)
    if (!posted.length) return { changed: false, messages: [] }
    return {
      changed: true,
      messages: [
        info(t(lang, posted.length === 1 ? 'rec.auto1' : 'rec.autoN', { n: posted.length })),
        { id: uid(), at: stamp(), role: 'app', kind: 'txn', txnIds: posted.map((x) => x.id) },
      ],
    }
  })
}

/** Handles one message typed by the user. */
export function respond(ledger: Ledger, history: ChatMsg[], text: string, lang: Lang, today = todayISO()): Turn {
  const r = parse(text, parseContext(ledger, today))
  const replyLang: Lang = r.lang === 'en' ? lang : r.lang
  if (r.kind === 'set_budget') return setBudget(ledger, r.category ?? 'total', r.amount, replyLang, today)
  if (r.kind === 'remind') return remind(ledger, r.person, replyLang)
  if (r.kind === 'set_due') return setDue(ledger, r.person, r.date, replyLang, today)
  if (r.kind === 'due_list') return dueList(ledger, replyLang, today)
  if (r.kind === 'goal_new') return goalNew(ledger, r, replyLang, today)
  if (r.kind === 'goal_move') return goalMove(ledger, r, replyLang, today)
  if (r.kind === 'goal_list') return goalList(ledger, r.goal, replyLang, today)
  if (r.kind === 'split_unclear') return { changed: false, messages: [info(t(replyLang, 'split.who'))] }
  if (r.kind === 'split') {
    const sp = r
    return withBudgetAlerts(ledger, replyLang, today, () => splitBill(ledger, sp, replyLang))
  }
  if (r.kind === 'recurring_unclear') return { changed: false, messages: [info(t(replyLang, 'rec.unclear'))] }
  if (r.kind === 'set_recurring') {
    const rec = r
    return withBudgetAlerts(ledger, replyLang, today, () => addRecurring(ledger, rec, replyLang, today))
  }
  return withBudgetAlerts(ledger, replyLang, today, () => respondTo(ledger, history, r, replyLang, today))
}

function respondTo(
  ledger: Ledger,
  history: ChatMsg[],
  r: Exclude<
    ReturnType<typeof parse>,
    { kind: 'set_budget' | 'set_recurring' | 'recurring_unclear' | 'remind' | 'set_due' | 'due_list' | 'goal_new' | 'goal_move' | 'goal_list' | 'split' | 'split_unclear' }
  >,
  replyLang: Lang,
  today: string,
): Turn {

  if (r.kind === 'undo') {
    const last = [...history].reverse().find((m): m is TxnMsg => m.role === 'app' && m.kind === 'txn' && !m.undone)
    if (!last) return { changed: false, messages: [info(t(replyLang, 'chat.nothingToUndo'))] }
    return undo(ledger, last, replyLang)
  }

  if (r.kind === 'edit_amount') {
    const last = [...history].reverse().find((m): m is TxnMsg => m.role === 'app' && m.kind === 'txn' && !m.undone)
    const txn = last && ledger.txns.get(last.txnIds[last.txnIds.length - 1])
    const live = txn && latestVersion(ledger, txn.id)
    if (!last || !live) return { changed: false, messages: [info(t(replyLang, 'chat.nothingToEdit'))] }
    try {
      const next = ledger.edit(live.id, resplit({ ...intentOf(ledger, live) }, r.amount))
      last.txnIds = last.txnIds.map((id) => (id === txn.id ? next.id : id))
      return { changed: true, messages: [info(t(replyLang, 'chat.changed', { amount: money(r.amount, replyLang) }))] }
    } catch (e) {
      return { changed: false, messages: [info(t(replyLang, 'chat.error', { msg: (e as Error).message }))] }
    }
  }

  if (r.kind === 'query') return { changed: false, messages: [answer(ledger, r.query, replyLang, today)] }

  if (r.kind === 'unknown') return { changed: false, messages: [info(t(replyLang, 'chat.didntGet'))] }

  if (r.ask) {
    const d = r.drafts[0]
    return {
      changed: false,
      messages: [
        {
          id: uid(),
          at: stamp(),
          role: 'app',
          kind: 'ask',
          reason: r.ask.reason,
          options: r.ask.options,
          drafts: r.drafts,
          vars: { name: d.person ?? '', amount: money(d.amount, replyLang) },
        },
      ],
    }
  }

  try {
    const intents = r.drafts.map((d) => draftToIntent(ledger, d, d.type!))
    return postWithChecks(ledger, intents, replyLang, r.drafts)
  } catch (e) {
    if (e instanceof NeedPerson) return { changed: false, messages: [info(t(replyLang, 'chat.needPerson'))] }
    throw e
  }
}

/** The user tapped an option on a question card. */
export function answerAsk(ledger: Ledger, ask: AskMsg, option: string, lang: Lang, today = todayISO()): Turn {
  return withBudgetAlerts(ledger, lang, today, () => answerAskInner(ledger, ask, option, lang))
}

function answerAskInner(ledger: Ledger, ask: AskMsg, option: string, lang: Lang): Turn {
  ask.resolved = option
  if (ask.intent) {
    const i = ask.intent
    const excessAs =
      i.type === 'repay_in'
        ? (option === 'payable' ? 'payable' : 'income')
        : (option === 'receivable' ? 'receivable' : 'expense')
    return postWithChecks(ledger, [{ ...i, excessAs } as Intent], lang, ask.drafts)
  }
  const type = option as DraftType
  try {
    const intents = ask.drafts.map((d) => draftToIntent(ledger, d, type))
    return postWithChecks(ledger, intents, lang, ask.drafts)
  } catch (e) {
    if (e instanceof NeedPerson) return { changed: true, messages: [info(t(lang, 'chat.needPerson'))] }
    throw e
  }
}

export function undo(ledger: Ledger, msg: TxnMsg, lang: Lang): Turn {
  try {
    for (const id of [...msg.txnIds].reverse()) {
      const live = latestVersion(ledger, id)
      if (live) ledger.void(live.id)
    }
    msg.undone = true
    return { changed: true, messages: [] }
  } catch (e) {
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg: (e as Error).message }))] }
  }
}

export function restoreMsg(ledger: Ledger, msg: TxnMsg, lang: Lang): Turn {
  try {
    for (const id of msg.txnIds) ledger.restore(id)
    msg.undone = false
    return { changed: true, messages: [] }
  } catch (e) {
    return { changed: false, messages: [info(t(lang, 'chat.error', { msg: (e as Error).message }))] }
  }
}

/** Follows the edit chain to the version that is live now. */
export function latestVersion(ledger: Ledger, id: string): Txn | undefined {
  let cur = ledger.txns.get(id)
  for (;;) {
    if (!cur) return undefined
    if (cur.status === 'posted') return cur
    const next = [...ledger.txns.values()].find((x) => x.supersedes === cur!.id)
    if (!next) return undefined
    cur = next
  }
}

/** Rebuilds the intent behind a posted transaction, so it can be edited. */
export function intentOf(ledger: Ledger, t: Txn): Intent {
  const acc = (id: string) => ledger.accounts.get(id)!
  const debit = t.lines.find((l) => l.amount > 0)!
  const credit = t.lines.find((l) => l.amount < 0)!
  const money = (pred: (a: Account) => boolean) => t.lines.map((l) => acc(l.accountId)).find(pred)!
  const isMoney = (a: Account) => a.kind === 'asset' || a.kind === 'liability'
  const amount = t.lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0)
  const base = { amount, date: t.date, memo: t.memo }
  switch (t.type) {
    case 'expense':
      return { ...base, type: 'expense', categoryAccountId: debit.accountId, accountId: credit.accountId }
    case 'income':
      return { ...base, type: 'income', accountId: debit.accountId, categoryAccountId: credit.accountId }
    case 'transfer':
      return { ...base, type: 'transfer', toId: debit.accountId, fromId: credit.accountId }
    case 'opening': {
      const a = money(isMoney)
      return { ...base, type: 'opening', accountId: a.id }
    }
    case 'writeoff':
      return { ...base, type: 'writeoff', personId: t.personId! }
    case 'lend':
    case 'borrow':
    case 'repay_in':
    case 'repay_out':
      return { ...base, type: t.type, personId: t.personId!, accountId: money(isMoney).id }
    case 'split': {
      const s = t.split!
      const shared = { ...base, type: 'split' as const, amount: s.total, categoryAccountId: s.categoryAccountId, shares: s.shares.map((x) => ({ ...x })) }
      return s.paidBy ? { ...shared, paidBy: s.paidBy } : { ...shared, accountId: money(isMoney).id }
    }
  }
}

// ---------------------------------------------------------------- questions

export function periodRange(p: Period, today: string): [string, string] {
  const [y, m] = today.split('-').map(Number)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  switch (p) {
    case 'today':
      return [today, today]
    case 'week': {
      const d = new Date(`${today}T00:00:00Z`)
      const dow = (d.getUTCDay() + 6) % 7 // Monday = 0
      return [iso(new Date(d.getTime() - dow * 864e5)), today]
    }
    case 'month':
      return [`${today.slice(0, 7)}-01`, today]
    case 'last_month': {
      const first = new Date(Date.UTC(y, m - 2, 1))
      const last = new Date(Date.UTC(y, m - 1, 0))
      return [iso(first), iso(last)]
    }
    case 'year':
      return [`${y}-01-01`, today]
  }
}

export function categoryName(ledger: Ledger, accountId: string, lang: Lang): string {
  const a = ledger.accounts.get(accountId)
  if (!a) return ''
  return (a.category && CATEGORY_NAMES[a.category]?.[lang]) || a.name
}

function answer(ledger: Ledger, q: Query, lang: Lang, today: string): AnswerMsg {
  const msg = (text: string, rows?: AnswerMsg['rows'], txnIds?: string[]): AnswerMsg => ({
    id: uid(),
    at: stamp(),
    role: 'app',
    kind: 'answer',
    text,
    rows,
    txnIds,
  })
  switch (q.q) {
    case 'spend':
    case 'income': {
      const [from, to] = periodRange(q.period, today)
      const tot = ledger.totals(from, to)
      const period = t(lang, `period.${q.period}`)
      const ids = ledger
        .posted()
        .filter((x) => x.date >= from && x.date <= to && x.type === (q.q === 'spend' ? 'expense' : 'income'))
      if (q.q === 'income') return msg(t(lang, 'q.income', { amount: money(tot.income, lang), period }), undefined, ids.map((x) => x.id))
      if (q.category) {
        const cat = ledger.categoryAccount(q.category)
        const amt = tot.byCategory.get(cat.id) ?? 0
        const these = ids.filter((x) => x.lines.some((l) => l.accountId === cat.id))
        return msg(t(lang, 'q.spendCat', { amount: money(amt, lang), period, cat: categoryName(ledger, cat.id, lang) }), undefined, these.map((x) => x.id))
      }
      const rows = [...tot.byCategory.entries()]
        .filter(([id]) => ledger.accounts.get(id)?.kind === 'expense')
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([id, amount]) => ({ label: categoryName(ledger, id, lang), amount }))
      return msg(t(lang, 'q.spend', { amount: money(tot.expense, lang), period }), rows, ids.map((x) => x.id))
    }
    case 'owes_me': {
      const rows = [...ledger.people.values()]
        .map((p) => ({ label: p.name, amount: ledger.personBalance(p.id).net }))
        .filter((r) => r.amount > 0)
        .sort((a, b) => b.amount - a.amount)
      if (!rows.length) return msg(t(lang, 'q.nobody'))
      return msg(t(lang, 'q.owesMe', { amount: money(ledger.totalOwedToYou(), lang) }), rows)
    }
    case 'i_owe': {
      const rows = [...ledger.people.values()]
        .map((p) => ({ label: p.name, amount: -ledger.personBalance(p.id).net }))
        .filter((r) => r.amount > 0)
        .sort((a, b) => b.amount - a.amount)
      if (!rows.length) return msg(t(lang, 'q.nobody'))
      return msg(t(lang, 'q.iOwe', { amount: money(ledger.totalYouOwe(), lang) }), rows)
    }
    case 'person': {
      const p = ledger.findPerson(q.name)!
      return msg(personLine(ledger, p.id, lang))
    }
    case 'budget': {
      const list = ledger.budgetStatus(today)
      if (!list.length) return msg(t(lang, 'q.budgetNone'))
      const rows = list.map((b) => ({ label: `${budgetName(ledger, b.key, lang)} · ${b.pct}%`, amount: b.left }))
      return msg(t(lang, 'q.budget'), rows)
    }
    case 'balance': {
      const rows = ledger.moneyAccounts().map((a) => ({ label: a.name, amount: a.kind === 'liability' ? -ledger.balance(a.id) : ledger.balance(a.id) }))
      const total = rows.reduce((s, r) => s + r.amount, 0)
      return msg(t(lang, 'q.balance', { amount: money(total, lang) }), rows)
    }
  }
}

export function personLine(ledger: Ledger, personId: string, lang: Lang): string {
  const p = ledger.people.get(personId)!
  const net = ledger.personBalance(personId).net
  if (net > 0) return t(lang, 'person.owesYou', { name: p.name, amount: money(net, lang) })
  if (net < 0) return t(lang, 'person.youOwe', { name: p.name, amount: money(-net, lang) })
  return t(lang, 'person.settled', { name: p.name })
}

/** Sum of cash, bank, UPI and wallet balances (credit cards not included). */
export function available(ledger: Ledger): number {
  return ledger
    .moneyAccounts()
    .filter((a) => a.kind === 'asset')
    .reduce((s, a) => s + ledger.balance(a.id), 0)
}
