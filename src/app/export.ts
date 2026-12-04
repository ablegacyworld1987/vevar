/** The Excel export: every entry plus month, category, people, account, goal and budget sheets. */
import type { Ledger } from '../ledger/ledger'
import type { Txn } from '../ledger/types'
import { t, type Lang } from '../i18n'
import { budgetName, categoryName, describeSchedule, goalStatuses, joinNames, recurringTitle } from './engine'
import { moneyAccountName, txnAmount, txnTitle } from './components/TxnCard'
import { showPhone } from './whatsapp'
import type { Cell, Sheet } from './xlsx'

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }

/** Sum of an entry's lines on accounts of one kind, signed so spending and income come out positive. */
function kindTotal(ledger: Ledger, t: Txn, kind: 'expense' | 'income'): number {
  let s = 0
  for (const l of t.lines) if (ledger.accounts.get(l.accountId)?.kind === kind) s += l.amount
  return kind === 'income' ? -s : s
}

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.split('-').map(Number)
  const end = to.slice(0, 7)
  for (let guard = 0; guard < 600; guard++) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    if (key > end) break
    out.push(key)
    m++
    if (m > 12) (m = 1), y++
  }
  return out
}

export interface ExportRange {
  from: string
  to: string
}

/** The sheets of the export. With a range, entries, months and categories are limited to it. */
export function workbook(ledger: Ledger, lang: Lang, today: string, range?: ExportRange): Sheet[] {
  const L = (k: string, v?: Record<string, string | number>) => t(lang, k, v)
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString(LOCALE[lang], { month: 'short', year: 'numeric' })
  const txns = ledger.posted().filter((x) => !range || (x.date >= range.from && x.date <= range.to))
  const person = (id: string) => ledger.people.get(id)?.name ?? ''
  const catOf = (x: Txn) => {
    if (x.split) return categoryName(ledger, x.split.categoryAccountId, lang)
    const a = x.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && (a.kind === 'expense' || a.kind === 'income'))
    return a ? categoryName(ledger, a.id, lang) : ''
  }

  // 1. every entry
  let spent = 0
  let earned = 0
  const entryRows: Cell[][] = txns.map((x) => {
    const sp = kindTotal(ledger, x, 'expense')
    const inc = kindTotal(ledger, x, 'income')
    spent += sp
    earned += inc
    return [
      { date: x.date },
      x.split ? L('type.split') : L(`type.${x.type}`),
      txnTitle(ledger, x, lang),
      catOf(x),
      sp ? { money: sp } : null,
      inc ? { money: inc } : null,
      { money: x.split && !x.split.paidBy ? x.split.total : txnAmount(x) },
      moneyAccountName(ledger, x) || (x.split?.paidBy ? L('split.paidBy', { name: person(x.split.paidBy) }) : ''),
      joinNames(ledger.txnPeople(x).map(person), lang),
      x.memo,
      x.recurringId ? '↻' : '',
      x.receiptId ? '📎' : '',
    ]
  })
  const sheets: Sheet[] = [
    {
      name: L('xl.entries'),
      header: [L('rep.date'), L('xl.type'), L('rep.item'), L('rep.category'), L('rep.spent'), L('rep.income'), L('rep.amount'), L('xl.account'), L('xl.people'), L('xl.note'), L('xl.repeating'), L('xl.receipt')],
      rows: entryRows,
      widths: [13, 18, 24, 18, 13, 13, 13, 16, 18, 36, 6, 6],
      footer: [L('rep.total'), null, null, null, { money: spent }, { money: earned }],
    },
  ]

  // 2. month by month, and 3. categories by month
  const first = txns.find((x) => x.type !== 'opening')?.date ?? txns[0]?.date
  if (first) {
    const months = monthsBetween(range?.from ?? first, range ? (range.to < today ? range.to : today) : today)
    const rows: Cell[][] = []
    const byCat = new Map<string, Map<string, number>>()
    for (const m of months) {
      const [y, mm] = m.split('-').map(Number)
      const tot = ledger.totals(`${m}-01`, new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10))
      rows.push([monthLabel(m), { money: tot.income }, { money: tot.expense }, { money: tot.income - tot.expense }, tot.income > 0 ? { pct: Math.round(((tot.income - tot.expense) / tot.income) * 100) } : null])
      for (const [id, amt] of tot.byCategory) {
        if (ledger.accounts.get(id)?.kind !== 'expense' || !amt) continue
        if (!byCat.has(id)) byCat.set(id, new Map())
        byCat.get(id)!.set(m, amt)
      }
    }
    const sum = (i: number) => rows.reduce((s, r) => s + ((r[i] as { money: number }).money ?? 0), 0)
    sheets.push({
      name: L('xl.months'),
      header: [L('reports.month'), L('rep.income'), L('rep.spent'), L('rep.saved'), L('xl.rate')],
      rows,
      widths: [14, 15, 15, 15, 10],
      footer: [L('rep.total'), { money: sum(1) }, { money: sum(2) }, { money: sum(1) - sum(2) }],
    })
    const cats = [...byCat.entries()].map(([id, per]) => ({ id, per, total: [...per.values()].reduce((s, v) => s + v, 0) })).sort((a, b) => b.total - a.total)
    if (cats.length)
      sheets.push({
        name: L('xl.categories'),
        header: [L('rep.category'), ...months.map(monthLabel), L('rep.total')],
        rows: cats.map((c) => [categoryName(ledger, c.id, lang), ...months.map((m) => (c.per.get(m) ? { money: c.per.get(m)! } : null)), { money: c.total }]),
        widths: [20, ...months.map(() => 13), 14],
        footer: [L('rep.total'), ...months.map((m) => ({ money: cats.reduce((s, c) => s + (c.per.get(m) ?? 0), 0) })), { money: cats.reduce((s, c) => s + c.total, 0) }],
      })
  }

  // 4. people
  const people = [...ledger.people.values()].map((p) => ({ p, b: ledger.personBalance(p.id) }))
  if (people.length)
    sheets.push({
      name: L('xl.peopleSheet'),
      header: [L('xl.name'), L('wa.phone'), L('dash.owedToYou'), L('dash.youOwe'), L('xl.net'), L('due.date')],
      rows: people
        .sort((a, b) => b.b.net - a.b.net)
        .map(({ p, b }) => [p.name, p.phone ? showPhone(p.phone) : '', b.receivable ? { money: b.receivable } : null, b.payable ? { money: b.payable } : null, { money: b.net }, p.due ? { date: p.due } : null]),
      widths: [20, 18, 14, 14, 14, 13],
    })

  // 5. accounts
  const accounts = ledger.moneyAccounts()
  sheets.push({
    name: L('xl.accounts'),
    header: [L('xl.account'), L('xl.type'), L('xl.balance')],
    rows: [
      ...accounts.map((a): Cell[] => [a.name, L(`sub.${a.subtype ?? 'bank'}`), { money: a.kind === 'liability' ? -ledger.balance(a.id) : ledger.balance(a.id) }]),
      ...[...ledger.goals.values()].map((g): Cell[] => [g.name, L('xl.goal'), { money: ledger.goalSaved(g.id) }]),
    ],
    widths: [22, 16, 15],
  })

  // 6. goals
  const goals = goalStatuses(ledger, today)
  if (goals.length)
    sheets.push({
      name: L('goals.title'),
      header: [L('goals.name'), L('goals.target'), L('xl.saved'), L('xl.left'), '%', L('goals.deadline'), L('xl.perMonthNeeded')],
      rows: goals.map((g): Cell[] => [g.name, { money: g.target }, { money: g.saved }, { money: g.left }, { pct: g.pct }, g.deadline ? { date: g.deadline } : null, g.perMonth ? { money: g.perMonth } : null]),
      widths: [20, 14, 14, 14, 8, 13, 16],
    })

  // 7. budgets this month
  const budgets = ledger.budgetStatus(today)
  if (budgets.length)
    sheets.push({
      name: L('xl.budgets'),
      header: [L('xl.budget'), L('xl.limit'), L('xl.spentThisMonth'), L('xl.left'), '%'],
      rows: budgets.map((b): Cell[] => [budgetName(ledger, b.key, lang), { money: b.limit }, { money: b.spent }, { money: b.left }, { pct: b.pct }]),
      widths: [20, 14, 16, 14, 8],
    })

  // 8. repeating entries
  const rec = [...ledger.recurring.values()]
  if (rec.length)
    sheets.push({
      name: L('xl.repeatingSheet'),
      header: [L('rep.item'), L('rep.amount'), L('xl.when'), L('xl.next'), L('xl.active')],
      rows: rec.map((r): Cell[] => [recurringTitle(ledger, r, lang), { money: r.intent.amount }, describeSchedule(r, lang), { date: r.next }, r.active ? '✓' : '—']),
      widths: [28, 14, 26, 13, 8],
    })

  return sheets
}
