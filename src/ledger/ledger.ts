import type { Account, AccountKind, AccountSubtype, AuditEntry, Goal, Intent, Line, LedgerSnapshot, Minor, Person, Recurring, RecurringIntent, Txn } from './types'
import { firstOnOrAfter, nextAfter, type Schedule } from './schedule'

export class LedgerError extends Error {
  code: string
  data?: Record<string, number | string>
  constructor(code: string, message: string, data?: Record<string, number | string>) {
    super(message)
    this.code = code
    this.data = data
  }
}

export interface CategoryDef {
  key: string
  kind: 'income' | 'expense'
  name: string
}

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  { key: 'fuel', kind: 'expense', name: 'Fuel' },
  { key: 'food', kind: 'expense', name: 'Food & dining' },
  { key: 'groceries', kind: 'expense', name: 'Groceries' },
  { key: 'rent', kind: 'expense', name: 'Rent' },
  { key: 'transport', kind: 'expense', name: 'Transport' },
  { key: 'bills', kind: 'expense', name: 'Bills & recharge' },
  { key: 'shopping', kind: 'expense', name: 'Shopping' },
  { key: 'health', kind: 'expense', name: 'Health' },
  { key: 'education', kind: 'expense', name: 'Education' },
  { key: 'entertainment', kind: 'expense', name: 'Entertainment' },
  { key: 'family', kind: 'expense', name: 'Family & gifts' },
  { key: 'other', kind: 'expense', name: 'Other expense' },
  { key: 'bad_debt', kind: 'expense', name: 'Written off' },
  { key: 'salary', kind: 'income', name: 'Salary' },
  { key: 'business', kind: 'income', name: 'Business' },
  { key: 'interest', kind: 'income', name: 'Interest' },
  { key: 'gift_in', kind: 'income', name: 'Gifts received' },
  { key: 'other_income', kind: 'income', name: 'Other income' },
]

const BALANCE_KINDS: AccountKind[] = ['asset', 'liability', 'receivable', 'payable']

export interface LoanLot {
  txnId: string
  date: string
  principal: Minor
  outstanding: Minor
}

export interface Totals {
  income: Minor
  expense: Minor
  /** accountId -> amount (positive) */
  byCategory: Map<string, Minor>
}

const uid = () => crypto.randomUUID()
const now = () => new Date().toISOString()

export interface BudgetLine {
  key: string
  limit: Minor
  spent: Minor
  left: Minor
  /** Share of the limit used, rounded, can pass 100. */
  pct: number
}

export class Ledger {
  accounts = new Map<string, Account>()
  people = new Map<string, Person>()
  txns = new Map<string, Txn>()
  audit: AuditEntry[] = []
  /** Monthly spending limits: expense category key (e.g. 'food') or 'total' → minor units. */
  budgets = new Map<string, Minor>()
  /** Repeating entries, by id. */
  recurring = new Map<string, Recurring>()
  goals = new Map<string, Goal>()

  /** A fresh book with default categories, an equity account and a Cash account. */
  static create(): Ledger {
    const l = new Ledger()
    for (const c of DEFAULT_CATEGORIES) l.addAccount({ name: c.name, kind: c.kind, category: c.key })
    l.addAccount({ name: 'Opening balances', kind: 'equity', category: 'opening' })
    l.addAccount({ name: 'Cash', kind: 'asset', subtype: 'cash' })
    return l
  }

  static fromSnapshot(s: LedgerSnapshot): Ledger {
    const l = new Ledger()
    for (const a of s.accounts) l.accounts.set(a.id, { ...a })
    for (const p of s.people) l.people.set(p.id, { ...p, aliases: [...p.aliases] })
    for (const t of s.txns) l.txns.set(t.id, { ...t, lines: t.lines.map((x) => ({ ...x })) })
    l.audit = s.audit.map((a) => ({ ...a }))
    for (const [k, v] of Object.entries(s.budgets ?? {})) l.budgets.set(k, v)
    for (const r of s.recurring ?? []) l.recurring.set(r.id, { ...r, intent: { ...r.intent } })
    for (const g of s.goals ?? []) l.goals.set(g.id, { ...g })
    return l
  }

  toSnapshot(): LedgerSnapshot {
    return {
      version: 1,
      accounts: [...this.accounts.values()],
      people: [...this.people.values()],
      goals: [...this.goals.values()],
      txns: [...this.txns.values()],
      audit: [...this.audit],
      budgets: Object.fromEntries(this.budgets),
      recurring: [...this.recurring.values()],
    }
  }

  // ---------- accounts & people ----------

  addAccount(a: { name: string; kind: AccountKind; subtype?: AccountSubtype; category?: string; personId?: string }): Account {
    const acc: Account = { id: uid(), ...a }
    this.accounts.set(acc.id, acc)
    return acc
  }

  categoryAccount(key: string): Account {
    for (const a of this.accounts.values()) if (a.category === key) return a
    throw new LedgerError('no_category', `Unknown category ${key}`)
  }

  equityAccount(): Account {
    return this.categoryAccount('opening')
  }

  /** Accounts money is spent from or paid into: cash, bank, UPI, wallets, cards. Not savings-goal pots. */
  moneyAccounts(): Account[] {
    return [...this.accounts.values()].filter((a) => (a.kind === 'asset' || a.kind === 'liability') && a.subtype !== 'goal' && !a.archived)
  }

  // ---------- savings goals ----------

  addGoal(name: string, target: Minor, deadline?: string): Goal {
    const n = name.trim()
    if (!n) throw new LedgerError('invalid_goal', 'A goal needs a name')
    if (!Number.isInteger(target) || target <= 0) throw new LedgerError('invalid_goal', 'A goal needs an amount')
    if (this.findGoal(n)) throw new LedgerError('goal_exists', 'There is already a goal with this name')
    const acc = this.addAccount({ name: n, kind: 'asset', subtype: 'goal' })
    const g: Goal = { id: uid(), name: n, target, accountId: acc.id, createdAt: now(), ...(deadline ? { deadline } : {}) }
    this.goals.set(g.id, g)
    return g
  }

  findGoal(name: string): Goal | undefined {
    const n = name.trim().toLowerCase()
    for (const g of this.goals.values()) if (g.name.toLowerCase() === n) return g
    return undefined
  }

  goalSaved(goalId: string): Minor {
    const g = this.goals.get(goalId)
    return g ? this.balance(g.accountId) : 0
  }

  updateGoal(goalId: string, change: { name?: string; target?: Minor; deadline?: string | null }): Goal {
    const g = this.goals.get(goalId)
    if (!g) throw new LedgerError('no_goal', 'Unknown goal')
    if (change.target !== undefined) {
      if (!Number.isInteger(change.target) || change.target <= 0) throw new LedgerError('invalid_goal', 'A goal needs an amount')
      g.target = change.target
    }
    if (change.name !== undefined) {
      const n = change.name.trim()
      const other = this.findGoal(n)
      if (!n || (other && other.id !== g.id)) throw new LedgerError('invalid_goal', 'Choose another name')
      g.name = n
      this.accounts.get(g.accountId)!.name = n
    }
    if (change.deadline === null) delete g.deadline
    else if (change.deadline) g.deadline = change.deadline
    return g
  }

  /** Deletes a goal. Its money must be taken out first, so nothing is lost; its past entries stay in the history. */
  removeGoal(goalId: string): void {
    const g = this.goals.get(goalId)
    if (!g) return
    if (this.goalSaved(goalId) !== 0) throw new LedgerError('goal_not_empty', 'Take the money out of this goal first')
    this.accounts.get(g.accountId)!.archived = true
    this.goals.delete(goalId)
  }

  findPerson(name: string): Person | undefined {
    const n = name.trim().toLowerCase()
    for (const p of this.people.values()) {
      if (p.name.toLowerCase() === n || p.aliases.some((x) => x.toLowerCase() === n)) return p
    }
    return undefined
  }

  /** Finds a person by name or alias, creating them (with receivable and payable accounts) on first use. */
  ensurePerson(name: string): Person {
    const found = this.findPerson(name)
    if (found) return found
    const p: Person = { id: uid(), name: name.trim(), aliases: [] }
    this.people.set(p.id, p)
    this.addAccount({ name: `${p.name} owes you`, kind: 'receivable', personId: p.id })
    this.addAccount({ name: `You owe ${p.name}`, kind: 'payable', personId: p.id })
    return p
  }

  /** Sets or (with undefined) clears a person's WhatsApp number. Expects digits with country code. */
  setPersonPhone(personId: string, phone: string | undefined): void {
    const p = this.people.get(personId)
    if (!p) throw new LedgerError('no_person', 'Unknown person')
    if (phone) p.phone = phone
    else delete p.phone
  }

  /** Sets or (with undefined) clears when the money between you and a person is due. */
  setPersonDue(personId: string, date: string | undefined): void {
    const p = this.people.get(personId)
    if (!p) throw new LedgerError('no_person', 'Unknown person')
    if (date) p.due = date
    else delete p.due
  }

  /** Once nothing is owed either way, a due date has nothing left to be about. */
  private clearDueIfSettled(personId: string | undefined) {
    const p = personId ? this.people.get(personId) : undefined
    if (p?.due && this.personBalance(p.id).net === 0) delete p.due
  }

  personAccount(personId: string, kind: 'receivable' | 'payable'): Account {
    for (const a of this.accounts.values()) if (a.personId === personId && a.kind === kind) return a
    throw new LedgerError('no_person', 'Unknown person')
  }

  // ---------- posting ----------

  /** Turns an intent into balanced journal lines. Throws LedgerError when the intent is not valid. */
  linesFor(intent: Intent): Line[] {
    const amt = intent.amount
    if (!Number.isInteger(amt) || amt <= 0) throw new LedgerError('bad_amount', 'Amount must be a positive whole number of minor units')
    switch (intent.type) {
      case 'expense':
        return [
          { accountId: intent.categoryAccountId, amount: amt },
          { accountId: intent.accountId, amount: -amt },
        ]
      case 'income':
        return [
          { accountId: intent.accountId, amount: amt },
          { accountId: intent.categoryAccountId, amount: -amt },
        ]
      case 'transfer':
        if (intent.fromId === intent.toId) throw new LedgerError('same_account', 'Cannot transfer to the same account')
        return [
          { accountId: intent.toId, amount: amt },
          { accountId: intent.fromId, amount: -amt },
        ]
      case 'lend':
        return [
          { accountId: this.personAccount(intent.personId, 'receivable').id, amount: amt },
          { accountId: intent.accountId, amount: -amt },
        ]
      case 'borrow':
        return [
          { accountId: intent.accountId, amount: amt },
          { accountId: this.personAccount(intent.personId, 'payable').id, amount: -amt },
        ]
      case 'repay_in': {
        const owed = this.personBalance(intent.personId).receivable
        const applied = Math.min(owed, amt)
        const excess = amt - applied
        const lines: Line[] = [{ accountId: intent.accountId, amount: amt }]
        if (applied > 0) lines.push({ accountId: this.personAccount(intent.personId, 'receivable').id, amount: -applied })
        if (excess > 0) {
          if (!intent.excessAs) throw new LedgerError('overpayment', 'Repayment is more than what is owed', { owed, excess })
          const to =
            intent.excessAs === 'payable' ? this.personAccount(intent.personId, 'payable') : this.categoryAccount('gift_in')
          lines.push({ accountId: to.id, amount: -excess })
        }
        return lines
      }
      case 'repay_out': {
        const owe = this.personBalance(intent.personId).payable
        const applied = Math.min(owe, amt)
        const excess = amt - applied
        const lines: Line[] = [{ accountId: intent.accountId, amount: -amt }]
        if (applied > 0) lines.push({ accountId: this.personAccount(intent.personId, 'payable').id, amount: applied })
        if (excess > 0) {
          if (!intent.excessAs) throw new LedgerError('overpayment', 'Repayment is more than what you owe', { owed: owe, excess })
          const to =
            intent.excessAs === 'receivable' ? this.personAccount(intent.personId, 'receivable') : this.categoryAccount('family')
          lines.push({ accountId: to.id, amount: excess })
        }
        return lines
      }
      case 'writeoff': {
        const owed = this.personBalance(intent.personId).receivable
        if (amt > owed) throw new LedgerError('writeoff_too_big', 'Cannot write off more than is owed', { owed })
        return [
          { accountId: this.categoryAccount('bad_debt').id, amount: amt },
          { accountId: this.personAccount(intent.personId, 'receivable').id, amount: -amt },
        ]
      }
      case 'split': {
        const mine = this.myShare(intent)
        const lines: Line[] = []
        if (intent.paidBy) {
          if (mine === 0) throw new LedgerError('split_nothing', 'Your share is zero, so there is nothing to record')
          lines.push({ accountId: intent.categoryAccountId, amount: mine })
          lines.push({ accountId: this.personAccount(intent.paidBy, 'payable').id, amount: -mine })
          return lines
        }
        if (!intent.accountId) throw new LedgerError('no_account', 'Say which account paid the bill')
        if (mine > 0) lines.push({ accountId: intent.categoryAccountId, amount: mine })
        for (const sh of intent.shares) lines.push({ accountId: this.personAccount(sh.personId, 'receivable').id, amount: sh.amount })
        lines.push({ accountId: intent.accountId, amount: -amt })
        return lines
      }
      case 'opening': {
        const acc = this.mustAccount(intent.accountId)
        const sign = acc.kind === 'liability' ? -1 : 1
        return [
          { accountId: acc.id, amount: sign * amt },
          { accountId: this.equityAccount().id, amount: -sign * amt },
        ]
      }
    }
  }

  /** Your part of a shared bill: the total less everyone else's shares. Checks the shares make sense. */
  myShare(intent: Extract<Intent, { type: 'split' }>): Minor {
    const seen = new Set<string>()
    let others = 0
    if (!intent.shares.length) throw new LedgerError('split_nobody', 'Say who you shared the bill with')
    for (const sh of intent.shares) {
      if (!this.people.has(sh.personId)) throw new LedgerError('no_person', 'Unknown person')
      if (seen.has(sh.personId)) throw new LedgerError('split_twice', 'The same person is in the split twice')
      if (!Number.isInteger(sh.amount) || sh.amount <= 0) throw new LedgerError('bad_amount', 'Each share must be more than zero')
      seen.add(sh.personId)
      others += sh.amount
    }
    if (intent.paidBy && !this.people.has(intent.paidBy)) throw new LedgerError('no_person', 'Unknown person')
    if (others > intent.amount) throw new LedgerError('split_too_much', 'The shares add up to more than the bill', { total: intent.amount, shares: others })
    return intent.amount - others
  }

  /** Everyone an entry involves: the person on a loan, or the friends on a shared bill. */
  txnPeople(t: Txn): string[] {
    if (t.personId) return [t.personId]
    if (t.split) return t.split.paidBy ? [t.split.paidBy] : t.split.shares.map((s) => s.personId)
    return []
  }

  private mustAccount(id: string): Account {
    const a = this.accounts.get(id)
    if (!a) throw new LedgerError('no_account', `Unknown account ${id}`)
    return a
  }

  private checkInvariants(lines: Line[]) {
    if (lines.length < 2) throw new LedgerError('invariant', 'A transaction needs at least two lines')
    let sum = 0
    for (const l of lines) {
      this.mustAccount(l.accountId)
      if (!Number.isInteger(l.amount) || l.amount === 0) throw new LedgerError('invariant', 'Line amounts must be non-zero integers')
      sum += l.amount
    }
    if (sum !== 0) throw new LedgerError('invariant', 'Lines must sum to zero')
  }

  post(intent: Intent, opts: { supersedes?: string; version?: number; recurringId?: string; receiptId?: string } = {}): Txn {
    const lines = this.linesFor(intent)
    this.checkInvariants(lines)
    const personId = 'personId' in intent ? intent.personId : undefined
    const t: Txn = {
      id: uid(),
      type: intent.type,
      date: intent.date,
      memo: intent.memo ?? '',
      lines,
      status: 'posted',
      version: opts.version ?? 1,
      supersedes: opts.supersedes,
      personId,
      createdAt: now(),
      ...(opts.recurringId ? { recurringId: opts.recurringId } : {}),
      ...(opts.receiptId ? { receiptId: opts.receiptId } : {}),
      ...(intent.type === 'split'
        ? {
            split: {
              total: intent.amount,
              categoryAccountId: intent.categoryAccountId,
              shares: intent.shares.map((x) => ({ ...x })),
              ...(intent.paidBy ? { paidBy: intent.paidBy } : {}),
            },
          }
        : {}),
    }
    this.txns.set(t.id, t)
    this.audit.push({ id: uid(), txnId: t.id, action: opts.supersedes ? 'edit' : 'create', at: t.createdAt })
    for (const id of this.txnPeople(t)) this.clearDueIfSettled(id)
    return t
  }

  /** Edits never overwrite: the old version is voided and a new version is posted. Atomic: if the new intent is invalid nothing changes. */
  edit(txnId: string, intent: Intent): Txn {
    const old = this.mustTxn(txnId)
    if (old.status !== 'posted') throw new LedgerError('not_posted', 'Only posted transactions can be edited')
    old.status = 'voided'
    let next: Txn | undefined
    try {
      next = this.post(intent, { supersedes: old.id, version: old.version + 1, recurringId: old.recurringId, receiptId: old.receiptId })
      this.guardPeople([...this.txnPeople(old), ...this.txnPeople(next)])
      return next
    } catch (e) {
      if (next) {
        this.txns.delete(next.id)
        this.audit = this.audit.filter((a) => a.txnId !== next?.id)
      }
      old.status = 'posted'
      throw e
    }
  }

  /** Attaches a receipt photo to an entry, replaces it, or (with undefined) removes it. Returns the id it replaced. */
  setReceipt(txnId: string, receiptId: string | undefined): string | undefined {
    const t = this.mustTxn(txnId)
    const prev = t.receiptId
    if (prev === receiptId) return prev
    if (receiptId) t.receiptId = receiptId
    else delete t.receiptId
    this.audit.push({ id: uid(), txnId, action: 'receipt', at: now() })
    return prev
  }

  void(txnId: string): void {
    const t = this.mustTxn(txnId)
    if (t.status === 'voided') return
    t.status = 'voided'
    try {
      this.guardPeople(this.txnPeople(t))
    } catch (e) {
      t.status = 'posted'
      throw e
    }
    this.audit.push({ id: uid(), txnId, action: 'void', at: now() })
    for (const id of this.txnPeople(t)) this.clearDueIfSettled(id)
  }

  /** A loan that has repayments against it cannot be removed or shrunk below what was repaid. */
  private guardPeople(ids: (string | undefined)[]) {
    for (const id of ids) {
      if (!id) continue
      const b = this.personBalance(id)
      if (b.receivable < 0 || b.payable < 0)
        throw new LedgerError('has_repayments', 'Remove the repayments for this loan first')
    }
  }

  restore(txnId: string): void {
    const t = this.mustTxn(txnId)
    if (t.status === 'posted') return
    for (const x of this.txns.values()) {
      if (x.supersedes === txnId) throw new LedgerError('superseded', 'This version was replaced by an edit')
    }
    this.checkInvariants(t.lines)
    t.status = 'posted'
    this.audit.push({ id: uid(), txnId, action: 'restore', at: now() })
    for (const id of this.txnPeople(t)) this.clearDueIfSettled(id)
  }

  private mustTxn(id: string): Txn {
    const t = this.txns.get(id)
    if (!t) throw new LedgerError('no_txn', 'Unknown transaction')
    return t
  }

  // ---------- reading ----------

  posted(): Txn[] {
    return [...this.txns.values()]
      .filter((t) => t.status === 'posted')
      .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)))
  }

  /** Raw balance: sum of debits minus credits. */
  rawBalance(accountId: string): Minor {
    let s = 0
    for (const t of this.txns.values()) {
      if (t.status !== 'posted') continue
      for (const l of t.lines) if (l.accountId === accountId) s += l.amount
    }
    return s
  }

  /** Balance in the account's natural sign: assets and receivables positive, liabilities and payables positive when owed. */
  balance(accountId: string): Minor {
    const a = this.mustAccount(accountId)
    const raw = this.rawBalance(accountId)
    return a.kind === 'asset' || a.kind === 'receivable' || a.kind === 'expense' ? raw : 0 - raw
  }

  personBalance(personId: string): { receivable: Minor; payable: Minor; net: Minor } {
    const receivable = this.balance(this.personAccount(personId, 'receivable').id)
    const payable = this.balance(this.personAccount(personId, 'payable').id)
    return { receivable, payable, net: receivable - payable }
  }

  /** Total of all money and IOUs: assets + receivables − liabilities − payables. */
  netWorth(): Minor {
    let s = 0
    for (const a of this.accounts.values()) if (BALANCE_KINDS.includes(a.kind)) s += this.rawBalance(a.id)
    return s
  }

  totalOwedToYou(): Minor {
    let s = 0
    for (const p of this.people.values()) s += this.personBalance(p.id).receivable
    return s
  }

  totalYouOwe(): Minor {
    let s = 0
    for (const p of this.people.values()) s += this.personBalance(p.id).payable
    return s
  }

  /** Income and expense between two ISO dates, inclusive. Loans, repayments and transfers never appear here. */
  totals(from: string, to: string): Totals {
    const out: Totals = { income: 0, expense: 0, byCategory: new Map() }
    for (const t of this.txns.values()) {
      if (t.status !== 'posted' || t.date < from || t.date > to) continue
      for (const l of t.lines) {
        const a = this.accounts.get(l.accountId)
        if (!a) continue
        if (a.kind === 'income') {
          out.income -= l.amount
          out.byCategory.set(a.id, (out.byCategory.get(a.id) ?? 0) - l.amount)
        } else if (a.kind === 'expense') {
          out.expense += l.amount
          out.byCategory.set(a.id, (out.byCategory.get(a.id) ?? 0) + l.amount)
        }
      }
    }
    return out
  }

  // ---------- repeating entries ----------

  /** Adds a repeating rule. The first entry is due on the first scheduled day on or after `start`. */
  addRecurring(intent: RecurringIntent, schedule: Schedule, start: string): Recurring {
    // Check the intent is valid now, so a bad rule never sits waiting to fail.
    this.checkInvariants(this.linesFor({ ...intent, date: start } as Intent))
    const r: Recurring = { id: uid(), intent: { ...intent }, ...schedule, next: firstOnOrAfter(schedule, start), active: true, createdAt: now() }
    this.recurring.set(r.id, r)
    return r
  }

  removeRecurring(id: string): void {
    this.recurring.delete(id)
  }

  /** Pausing stops posting. Resuming skips anything missed while paused and starts from `today`. */
  setRecurringActive(id: string, active: boolean, today: string): void {
    const r = this.recurring.get(id)
    if (!r) throw new LedgerError('no_recurring', 'Unknown repeating entry')
    r.active = active
    if (active && r.next < today) r.next = firstOnOrAfter(r, today)
  }

  /** Posts every entry that has come due up to and including `today`, catching up on missed days. */
  postDue(today: string): Txn[] {
    const out: Txn[] = []
    for (const r of this.recurring.values()) {
      // A rule whose accounts were removed is paused rather than failing every time.
      for (let guard = 0; r.active && r.next <= today && guard < 400; guard++) {
        try {
          out.push(this.post({ ...r.intent, date: r.next } as Intent, { recurringId: r.id }))
        } catch {
          r.active = false
          break
        }
        r.next = nextAfter(r, r.next)
      }
    }
    return out
  }

  // ---------- budgets ----------

  /** Sets a monthly limit for an expense category key or 'total'. 0 or less removes it. */
  setBudget(key: string, amount: Minor): void {
    if (key !== 'total') {
      const a = this.categoryAccount(key)
      if (a.kind !== 'expense') throw new LedgerError('not_expense_category', `${key} is not a spending category`)
    }
    if (!Number.isInteger(amount)) throw new LedgerError('bad_amount', 'Budget must be a whole number of paise')
    if (amount <= 0) this.budgets.delete(key)
    else this.budgets.set(key, amount)
  }

  /** How each budget stands for the month containing `day` (YYYY-MM-DD). 'total' comes first. */
  budgetStatus(day: string): BudgetLine[] {
    const from = `${day.slice(0, 7)}-01`
    const [y, m] = from.split('-').map(Number)
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    const tot = this.totals(from, to)
    const out: BudgetLine[] = []
    for (const [key, limit] of this.budgets) {
      const spent = key === 'total' ? tot.expense : (tot.byCategory.get(this.categoryAccount(key).id) ?? 0)
      out.push({ key, limit, spent, left: limit - spent, pct: Math.round((spent / limit) * 100) })
    }
    return out.sort((a, b) => (a.key === 'total' ? -1 : b.key === 'total' ? 1 : b.pct - a.pct))
  }

  /** Loans given to a person, with repayments allocated oldest first. */
  loansGiven(personId: string): LoanLot[] {
    return this.lots(personId, 'receivable')
  }

  loansTaken(personId: string): LoanLot[] {
    return this.lots(personId, 'payable')
  }

  private lots(personId: string, kind: 'receivable' | 'payable'): LoanLot[] {
    const acc = this.personAccount(personId, kind).id
    const lots: LoanLot[] = []
    const sign = kind === 'receivable' ? 1 : -1
    for (const t of this.posted()) {
      for (const l of t.lines) {
        if (l.accountId !== acc) continue
        const v = sign * l.amount
        if (v > 0) {
          lots.push({ txnId: t.id, date: t.date, principal: v, outstanding: v })
        } else {
          let left = -v
          for (const lot of lots) {
            if (left === 0) break
            const take = Math.min(lot.outstanding, left)
            lot.outstanding -= take
            left -= take
          }
        }
      }
    }
    return lots
  }
}
