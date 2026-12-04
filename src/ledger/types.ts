import type { Schedule } from './schedule'
/** Amounts are integers in minor units (paise, cents). Never floats. */
export type Minor = number

export type AccountKind =
  | 'asset' // cash, bank, upi, wallet
  | 'liability' // credit card
  | 'income'
  | 'expense'
  | 'receivable' // someone owes you
  | 'payable' // you owe someone
  | 'equity' // opening balances

/** 'goal' is the pot holding money set aside for a savings goal; it is not a spending account. */
export type AccountSubtype = 'cash' | 'bank' | 'upi' | 'wallet' | 'card' | 'goal'

export interface Account {
  id: string
  name: string
  kind: AccountKind
  subtype?: AccountSubtype
  personId?: string
  /** Category key for income/expense accounts, e.g. "fuel". */
  category?: string
  archived?: boolean
}

export interface Person {
  id: string
  name: string
  aliases: string[]
  /** WhatsApp number as digits with country code, e.g. 919876543210. Optional. */
  phone?: string
  /** When the money between you is due back (ISO date). Cleared automatically once you are settled. */
  due?: string
}

export type TxnType =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'lend'
  | 'borrow'
  | 'repay_in'
  | 'repay_out'
  | 'writeoff'
  | 'opening'
  | 'split'

/** Debit = positive, credit = negative. Lines of one transaction sum to zero. */
export interface Line {
  accountId: string
  amount: Minor
}

export interface Txn {
  id: string
  type: TxnType
  /** ISO date YYYY-MM-DD */
  date: string
  memo: string
  lines: Line[]
  status: 'posted' | 'voided'
  version: number
  /** Id of the transaction this one replaced (edits). */
  supersedes?: string
  personId?: string
  createdAt: string
  /** Set when the entry was posted by a repeating rule. */
  recurringId?: string
  /** Id of a receipt photo in the vault. A photo is an attachment, not money, so it can change without a new version. */
  receiptId?: string
  /** A bill shared with friends: who shared it and who paid. */
  split?: SplitInfo
}

/** One friend's part of a shared bill. Your own part is what is left of the total. */
export interface SplitShare {
  personId: string
  amount: Minor
}

export interface SplitInfo {
  /** The whole bill. */
  total: Minor
  categoryAccountId: string
  /** Everyone's share except yours. */
  shares: SplitShare[]
  /** Set when a friend paid the bill; otherwise you paid it from one of your accounts. */
  paidBy?: string
}

export interface AuditEntry {
  id: string
  txnId: string
  action: 'create' | 'edit' | 'void' | 'restore' | 'receipt'
  at: string
}

/** What the user means, before it becomes journal lines. */
export type Intent =
  | { type: 'expense'; amount: Minor; accountId: string; categoryAccountId: string; date: string; memo?: string }
  | { type: 'income'; amount: Minor; accountId: string; categoryAccountId: string; date: string; memo?: string }
  | { type: 'transfer'; amount: Minor; fromId: string; toId: string; date: string; memo?: string }
  | { type: 'lend'; amount: Minor; personId: string; accountId: string; date: string; memo?: string }
  | { type: 'borrow'; amount: Minor; personId: string; accountId: string; date: string; memo?: string }
  | {
      type: 'repay_in'
      amount: Minor
      personId: string
      accountId: string
      date: string
      memo?: string
      /** How to book any amount above what the person owes. */
      excessAs?: 'payable' | 'income'
    }
  | {
      type: 'repay_out'
      amount: Minor
      personId: string
      accountId: string
      date: string
      memo?: string
      excessAs?: 'receivable' | 'expense'
    }
  | { type: 'writeoff'; amount: Minor; personId: string; date: string; memo?: string }
  | { type: 'opening'; amount: Minor; accountId: string; date: string; memo?: string }
  /**
   * A bill shared with friends. `amount` is the whole bill; `shares` are the friends' parts and yours is the rest.
   * You paid it from `accountId`, or the friend `paidBy` paid it and you now owe them your part.
   */
  | {
      type: 'split'
      amount: Minor
      categoryAccountId: string
      shares: SplitShare[]
      date: string
      memo?: string
      accountId?: string
      paidBy?: string
    }

export interface LedgerSnapshot {
  version: 1
  accounts: Account[]
  people: Person[]
  txns: Txn[]
  audit: AuditEntry[]
  /** Monthly spending limits in minor units, by expense category key, plus 'total'. */
  budgets?: Record<string, Minor>
  recurring?: Recurring[]
  goals?: Goal[]
}

/** What a repeating rule posts each time: an expense, income or transfer, without its date. */
export type RecurringIntent =
  | Omit<Extract<Intent, { type: 'expense' }>, 'date'>
  | Omit<Extract<Intent, { type: 'income' }>, 'date'>
  | Omit<Extract<Intent, { type: 'transfer' }>, 'date'>

export interface Recurring extends Schedule {
  id: string
  intent: RecurringIntent
  /** Next date to post on, YYYY-MM-DD. */
  next: string
  active: boolean
  createdAt: string
}

/** A savings goal. The money saved sits in its own asset account (subtype 'goal'), moved there by transfers. */
export interface Goal {
  id: string
  name: string
  target: Minor
  /** Optional date to reach it by (YYYY-MM-DD). */
  deadline?: string
  accountId: string
  createdAt: string
}
