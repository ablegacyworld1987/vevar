import type { Txn } from '../../ledger/types'
import type { Ledger } from '../../ledger/ledger'
import { useApp } from '../state'
import { t, type Lang } from '../../i18n'
import { dateLabel, money } from '../format'
import { categoryName, joinNames, todayISO } from '../engine'

export function txnAmount(txn: Txn): number {
  return txn.lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0)
}

/** Which way money moved, for colour and sign. */
export function txnTone(txn: Txn): 'out' | 'in' | 'lent' | 'neutral' {
  switch (txn.type) {
    case 'expense':
    case 'split':
    case 'repay_out':
    case 'writeoff':
      return 'out'
    case 'income':
    case 'repay_in':
    case 'borrow':
      return 'in'
    case 'lend':
      return 'lent'
    default:
      return 'neutral'
  }
}

export function txnTitle(ledger: Ledger, txn: Txn, lang: Lang): string {
  const acc = (kind: string[]) => txn.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && kind.includes(a.kind))
  if (txn.split) return categoryName(ledger, txn.split.categoryAccountId, lang)
  if (txn.type === 'expense' || txn.type === 'income') {
    const cat = acc(['expense', 'income'])
    return cat ? categoryName(ledger, cat.id, lang) : t(lang, `type.${txn.type}`)
  }
  if (txn.type === 'transfer') {
    const to = ledger.accounts.get(txn.lines.find((l) => l.amount > 0)!.accountId)
    const from = ledger.accounts.get(txn.lines.find((l) => l.amount < 0)!.accountId)
    return `${from?.name} → ${to?.name}`
  }
  if (txn.personId) return ledger.people.get(txn.personId)?.name ?? ''
  if (txn.type === 'opening') return acc(['asset', 'liability'])?.name ?? ''
  return t(lang, `type.${txn.type}`)
}

export function moneyAccountName(ledger: Ledger, txn: Txn): string {
  if (txn.type === 'transfer') return ''
  return txn.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && (a.kind === 'asset' || a.kind === 'liability'))?.name ?? ''
}

const SIGN = { out: '−', in: '+', lent: '−', neutral: '' }

/** Your own part of a shared bill: what counts as your spending. */
export function splitMine(txn: Txn): number {
  if (!txn.split) return 0
  return txn.split.total - txn.split.shares.reduce((s, x) => s + x.amount, 0)
}

/** "Split with Ramesh and Suresh", or "Ramesh paid". */
function splitLabel(ledger: Ledger, txn: Txn, lang: Lang): string {
  const s = txn.split!
  const name = (id: string) => ledger.people.get(id)?.name ?? ''
  if (s.paidBy) return t(lang, 'split.paidBy', { name: name(s.paidBy) })
  return t(lang, 'split.with', { names: joinNames(s.shares.map((x) => name(x.personId)), lang) })
}

export function TxnCard({ txn, onClick }: { txn: Txn; onClick?: () => void }) {
  const { ledger, lang } = useApp()
  const tone = txnTone(txn)
  const notCounted = ['transfer', 'lend', 'borrow', 'repay_in', 'repay_out', 'opening'].includes(txn.type)
  const kind = txn.split ? splitLabel(ledger, txn, lang) : txn.recurringId ? `↻ ${t(lang, 'txn.repeating')}` : t(lang, `type.${txn.type}`)
  const sub = [kind, moneyAccountName(ledger, txn), dateLabel(txn.date, lang, todayISO())]
    .filter(Boolean)
    .join(' · ')
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`txn-card tone-${tone}`} onClick={onClick}>
      <span className="txn-icon" aria-hidden>
        {tone === 'in' ? '↓' : tone === 'neutral' ? '⇄' : '↑'}
      </span>
      <span className="txn-main">
        <span className="txn-title">
          {txnTitle(ledger, txn, lang)}
          {txn.receiptId && (
            <span className="txn-clip" role="img" aria-label={t(lang, 'receipt.has')} title={t(lang, 'receipt.has')}>
              {' '}📎
            </span>
          )}
        </span>
        <span className="txn-sub">{sub}</span>
        {notCounted && txn.type !== 'opening' && <span className="txn-note">{t(lang, 'chat.notCounted')}</span>}
        {txn.split && <span className="txn-note">{t(lang, 'split.yourShare', { amount: money(splitMine(txn), lang) })}</span>}
      </span>
      <span className="txn-amount num">
        {SIGN[tone]}
        {money(txn.split && !txn.split.paidBy ? txn.split.total : txnAmount(txn), lang)}
      </span>
    </Tag>
  )
}
