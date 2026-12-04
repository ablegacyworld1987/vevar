/** The numbers behind the monthly spending report (the PDF). Everything is worked out on the phone. */
import type { Ledger } from '../ledger/ledger'
import type { Minor, Txn } from '../ledger/types'

export interface ReportCategory {
  accountId: string
  amount: Minor
  /** Share of the month's spending, rounded. */
  pct: number
  lastMonth: Minor
  /** This month's limit, if the category has a budget. */
  budget?: Minor
}

export interface ReportEntry {
  txn: Txn
  /** What counted as your spending: the whole expense, or your share of a split bill. */
  amount: Minor
}

export interface MonthReport {
  /** YYYY-MM */
  month: string
  from: string
  to: string
  /** Last day counted: the month's end, or today for the month running now. */
  through: string
  income: Minor
  expense: Minor
  saved: Minor
  lastMonth: { month: string; income: Minor; expense: Minor }
  /** Spending change against last month in %, or null when last month had none. */
  change: number | null
  categories: ReportCategory[]
  /** The overall monthly budget, if set. */
  budgetTotal?: Minor
  /** Spending for each day from the 1st to `through`. */
  days: { date: string; amount: Minor }[]
  perDay: Minor
  biggestDay?: { date: string; amount: Minor }
  entries: ReportEntry[]
  top: ReportEntry[]
  splits: { count: number; yourShare: Minor }
  /** Money into goals during the month (out taken off), and what sat in goals at the month's end. */
  goals: { movedIn: Minor; setAside: Minor }
  /** Who owed what at the month's end. */
  people: { personId: string; owedToYou: Minor; youOwe: Minor }[]
}

function monthBounds(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number)
  return [`${month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)]
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}

/** What an entry added to your spending: the sum of its spending-category lines. */
function spentIn(ledger: Ledger, t: Txn): Minor {
  let s = 0
  for (const l of t.lines) if (ledger.accounts.get(l.accountId)?.kind === 'expense') s += l.amount
  return s
}

/** An account's raw balance (debits minus credits) counting entries up to and including `date`. */
function rawAt(ledger: Ledger, accountId: string, date: string): Minor {
  let s = 0
  for (const t of ledger.txns.values()) {
    if (t.status !== 'posted' || t.date > date) continue
    for (const l of t.lines) if (l.accountId === accountId) s += l.amount
  }
  return s
}

export function monthReport(ledger: Ledger, month: string, today: string): MonthReport {
  const [from, to] = monthBounds(month)
  const through = today < to && today >= from ? today : to
  const tot = ledger.totals(from, to)
  const last = prevMonth(month)
  const [lf, lt] = monthBounds(last)
  const lastTot = ledger.totals(lf, lt)

  const budgets = new Map(ledger.budgetStatus(from).map((b) => [b.key, b.limit]))
  const categories: ReportCategory[] = [...tot.byCategory.entries()]
    .filter(([id, amt]) => ledger.accounts.get(id)?.kind === 'expense' && amt !== 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id, amount]) => {
      const key = ledger.accounts.get(id)?.category
      return {
        accountId: id,
        amount,
        pct: Math.round((amount / Math.max(tot.expense, 1)) * 100),
        lastMonth: lastTot.byCategory.get(id) ?? 0,
        ...(key && budgets.has(key) ? { budget: budgets.get(key) } : {}),
      }
    })

  const inMonth = ledger.posted().filter((t) => t.date >= from && t.date <= to)
  const entries = inMonth.map((txn) => ({ txn, amount: spentIn(ledger, txn) })).filter((e) => e.amount > 0)

  const byDay = new Map<string, Minor>()
  for (const e of entries) byDay.set(e.txn.date, (byDay.get(e.txn.date) ?? 0) + e.amount)
  const days: MonthReport['days'] = []
  for (let d = 1; ; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`
    if (date > through) break
    days.push({ date, amount: byDay.get(date) ?? 0 })
  }
  const biggest = days.reduce<MonthReport['biggestDay']>((b, d) => (d.amount > (b?.amount ?? 0) ? d : b), undefined)

  const splits = inMonth.filter((t) => t.split)
  const goalIds = new Set([...ledger.goals.values()].map((g) => g.accountId))
  let movedIn = 0
  for (const t of inMonth) for (const l of t.lines) if (goalIds.has(l.accountId)) movedIn += l.amount
  let setAside = 0
  for (const id of goalIds) setAside += rawAt(ledger, id, to)

  const people = [...ledger.people.values()]
    .map((p) => ({
      personId: p.id,
      owedToYou: rawAt(ledger, ledger.personAccount(p.id, 'receivable').id, to),
      youOwe: 0 - rawAt(ledger, ledger.personAccount(p.id, 'payable').id, to),
    }))
    .filter((x) => x.owedToYou || x.youOwe)
    .sort((a, b) => b.owedToYou - b.youOwe - (a.owedToYou - a.youOwe))

  return {
    month,
    from,
    to,
    through,
    income: tot.income,
    expense: tot.expense,
    saved: tot.income - tot.expense,
    lastMonth: { month: last, income: lastTot.income, expense: lastTot.expense },
    change: lastTot.expense > 0 ? Math.round(((tot.expense - lastTot.expense) / lastTot.expense) * 100) : null,
    categories,
    ...(budgets.has('total') ? { budgetTotal: budgets.get('total') } : {}),
    days,
    perDay: days.length ? Math.round(tot.expense / days.length) : 0,
    biggestDay: biggest,
    entries,
    top: [...entries].sort((a, b) => b.amount - a.amount).slice(0, 5),
    splits: { count: splits.length, yourShare: splits.reduce((s, t) => s + spentIn(ledger, t), 0) },
    goals: { movedIn, setAside },
    people,
  }
}
