import { useState } from 'react'
import { useApp } from '../state'
import { intentOf, latestVersion } from '../engine'
import { CATEGORY_NAMES, t } from '../../i18n'
import { money, parseAmount } from '../format'
import { txnTitle } from './TxnCard'
import { ReceiptSection } from './Receipt'
import type { Intent } from '../../ledger/types'

/** Edit or delete one entry. Edits post a new version; the old one stays in the history. */
export function EditSheet({ txnId, onClose }: { txnId: string; onClose: () => void }) {
  const { ledger, lang, apply } = useApp()
  const txn = latestVersion(ledger, txnId) ?? ledger.txns.get(txnId)
  const [err, setErr] = useState('')
  const intent = txn ? intentOf(ledger, txn) : null
  const [amount, setAmount] = useState(intent ? String(intent.amount / 100) : '')
  const [date, setDate] = useState(intent?.date ?? '')
  const [category, setCategory] = useState(intent && 'categoryAccountId' in intent ? intent.categoryAccountId : '')
  const [account, setAccount] = useState(intent && 'accountId' in intent ? intent.accountId : '')
  const [from, setFrom] = useState(intent && 'fromId' in intent ? intent.fromId : '')
  const [to, setTo] = useState(intent && 'toId' in intent ? intent.toId : '')
  if (!txn || !intent) return null

  const money_accounts = ledger.moneyAccounts()
  // a transfer can also go into or out of a savings goal
  const transfer_accounts = [...money_accounts, ...[...ledger.goals.values()].map((g) => ledger.accounts.get(g.accountId)!)]
  const catKind = txn.type === 'income' ? 'income' : 'expense'
  const cats = [...ledger.accounts.values()].filter((a) => a.kind === catKind && a.category !== 'bad_debt')
  const versions = (() => {
    let n = 1
    let cur = txn
    while (cur.supersedes) {
      const prev = ledger.txns.get(cur.supersedes)
      if (!prev) break
      n++
      cur = prev
    }
    return n
  })()

  const save = () => {
    const amt = parseAmount(amount)
    if (!amt) return setErr(t(lang, 'edit.amount'))
    const next = { ...intent, amount: amt, date } as Intent
    if ('categoryAccountId' in next) next.categoryAccountId = category
    if ('accountId' in next && account) next.accountId = account
    if (next.type === 'transfer') {
      next.fromId = from
      next.toId = to
    }
    try {
      apply(() => {
        ledger.edit(txn.id, next)
        return { changed: true }
      })
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const remove = () => {
    try {
      apply(() => {
        ledger.void(txn.id)
        return { changed: true }
      })
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t(lang, 'edit.title')} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{txnTitle(ledger, txn, lang)}</h2>
          <span className="muted">{t(lang, `type.${txn.type}`)}</span>
        </header>
        <label className="field">
          <span>{t(lang, 'edit.amount')}</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="field">
          <span>{t(lang, 'edit.date')}</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {(txn.type === 'expense' || txn.type === 'income') && (
          <label className="field">
            <span>{t(lang, 'edit.category')}</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {(c.category && CATEGORY_NAMES[c.category]?.[lang]) || c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {txn.type === 'transfer' ? (
          <div className="row2">
            <label className="field">
              <span>{t(lang, 'edit.from')}</span>
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                {transfer_accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t(lang, 'edit.to')}</span>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {transfer_accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          'accountId' in intent && (
            <label className="field">
              <span>{t(lang, 'edit.account')}</span>
              <select value={account} onChange={(e) => setAccount(e.target.value)}>
                {money_accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {money(ledger.balance(a.id), lang)}
                  </option>
                ))}
              </select>
            </label>
          )
        )}
        <ReceiptSection txnId={txn.id} receiptId={txn.receiptId} />
        {txn.memo && <p className="muted small">“{txn.memo}”</p>}
        <p className="muted small">
          {t(lang, 'edit.note')}
          {versions > 1 ? ` (v${versions})` : ''}
        </p>
        {err && <p className="error">{err}</p>}
        <div className="sheet-actions">
          <button className="danger" onClick={remove}>
            {t(lang, 'edit.delete')}
          </button>
          <span className="spacer" />
          <button onClick={onClose}>{t(lang, 'edit.cancel')}</button>
          <button className="primary" onClick={save}>
            {t(lang, 'edit.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
