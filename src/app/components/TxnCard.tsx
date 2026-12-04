import type { Txn } from '../../ledger/types'
import type { Ledger } from '../../ledger/ledger'
import { useApp } from '../state'
import { t, type Lang } from '../../i18n'
import { dateLabel, money } from '../format'
import { categoryName, todayISO } from '../engine'

export function txnAmount(txn: Txn): number {
  return txn.lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0)
}

/** Which way money moved, for colour and sign. */
export function txnTone(txn: Txn): 'out' | 'in' | 'lent' | 'neutral' {
  switch (txn.type) {
    case 'expense':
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

export function TxnCard({ txn, onClick }: { txn: Txn; onClick?: () => void }) {
  const { ledger, lang } = useApp()
  const tone = txnTone(txn)
  const notCounted = ['transfer', 'lend', 'borrow', 'repay_in', 'repay_out', 'opening'].includes(txn.type)
  const sub = [txn.recurringId ? `↻ ${t(lang, 'txn.repeating')}` : t(lang, `type.${txn.type}`), moneyAccountName(ledger, txn), dateLabel(txn.date, lang, todayISO())]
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
      </span>
      <span className="txn-amount num">
        {SIGN[tone]}
        {money(txnAmount(txn), lang)}
      </span>
    </Tag>
  )
}
