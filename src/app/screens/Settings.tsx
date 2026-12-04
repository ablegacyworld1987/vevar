import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state'
import { LANG_NAMES, t, type Lang } from '../../i18n'
import { dateLabel, money, parseAmount } from '../format'
import { categoryName, todayISO } from '../engine'
import { Vault, type StoredMessage } from '../../storage/vault'
import type { AccountSubtype } from '../../ledger/types'
import { txnAmount, txnTitle } from '../components/TxnCard'
import { UpiSettings } from '../components/WhatsApp'
import { download } from '../download'
import { workbook } from '../export'
import { xlsx, XLSX_TYPE } from '../xlsx'


export function Settings() {
  const { ledger, lang, settings, setSettings, apply, vault, messages, replaceAll, lock, checkBadges } = useApp()
  const [name, setName] = useState('')
  const [subtype, setSubtype] = useState<AccountSubtype>('bank')
  const [opening, setOpening] = useState('')
  const [pw, setPw] = useState('')
  const [restorePw, setRestorePw] = useState('')
  const [note, setNote] = useState('')
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    void vault.lastBackupAt().then(setLastBackup)
  }, [vault])
  const [oldPin, setOldPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const setLang = (l: Lang) => {
    localStorage.setItem('vevar.lang', l)
    setSettings({ ...settings, lang: l })
  }

  const addAccount = () => {
    if (!name.trim()) return
    apply(() => {
      const acc = ledger.addAccount({ name: name.trim(), kind: subtype === 'card' ? 'liability' : 'asset', subtype })
      const amt = parseAmount(opening)
      if (amt) ledger.post({ type: 'opening', amount: amt, accountId: acc.id, date: todayISO() })
      return { changed: true }
    })
    setName('')
    setOpening('')
  }

  const exportBackup = async () => {
    if (pw.length < 6) return setNote(t(lang, 'setup.pinShort'))
    const blob = await vault.exportBackup(ledger, messages as unknown as StoredMessage[], settings, pw)
    download(`vevar-backup-${todayISO()}.vbk`, blob)
    setLastBackup(await vault.lastBackupAt())
    // a fresh backup also clears any "Later" on the reminder
    if (settings.backupSnoozedUntil) setSettings({ ...settings, backupSnoozedUntil: undefined })
    setPw('')
    setNote('✓')
    checkBadges()
  }

  const restore = async (file: File) => {
    try {
      const payload = await Vault.readBackup(await file.text(), restorePw)
      const n = payload.snapshot.txns.filter((x) => x.status === 'posted').length
      if (!confirm(t(lang, 'set.restoreConfirm', { n }))) return
      replaceAll(await vault.replaceWith(payload))
      setLastBackup(await vault.lastBackupAt())
      setNote(t(lang, 'set.restored'))
    } catch (e) {
      setNote((e as Error).message === 'wrong_password' ? t(lang, 'lock.wrong') : (e as Error).message)
    } finally {
      setRestorePw('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replaceAll('"', '""')}"`
    const rows = [['date', 'type', 'amount', 'title', 'account', 'person', 'note'].join(',')]
    for (const x of ledger.posted()) {
      const acc = x.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && (a.kind === 'asset' || a.kind === 'liability'))
      const cat = x.lines.map((l) => ledger.accounts.get(l.accountId)).find((a) => a && (a.kind === 'expense' || a.kind === 'income'))
      rows.push(
        [
          x.date,
          x.type,
          (txnAmount(x) / 100).toFixed(2),
          esc(cat ? categoryName(ledger, cat.id, 'en') : txnTitle(ledger, x, 'en')),
          esc(acc?.name ?? ''),
          esc(ledger.txnPeople(x).map((id) => ledger.people.get(id)?.name ?? '').join('; ')),
          esc(x.memo),
        ].join(','),
      )
    }
    download(`vevar-${todayISO()}.csv`, new Blob([rows.join('\n')], { type: 'text/csv' }))
  }

  const exportXlsx = () => {
    const bytes = xlsx(workbook(ledger, lang, todayISO()))
    download(`vevar-${todayISO()}.xlsx`, new Blob([bytes as BlobPart], { type: XLSX_TYPE }))
  }

  const exportJson = () => download(`vevar-${todayISO()}.json`, new Blob([JSON.stringify(ledger.toSnapshot(), null, 2)], { type: 'application/json' }))

  const changePin = async () => {
    try {
      await vault.changePin(oldPin, newPin)
      setNote(t(lang, 'set.pinChanged'))
    } catch {
      setNote(t(lang, 'lock.wrong'))
    }
    setOldPin('')
    setNewPin('')
  }

  const wipe = async () => {
    if (prompt(t(lang, 'set.deleteConfirm')) !== 'DELETE') return
    await vault.destroy()
    localStorage.removeItem('vevar.lang')
    location.reload()
  }

  return (
    <div className="page settings">
      {note && (
        <div className="banner" role="status">
          <span>{note}</span>
          <button className="link" onClick={() => setNote('')}>
            ✕
          </button>
        </div>
      )}
      <section className="card">
        <span className="label">{t(lang, 'set.language')}</span>
        <div className="chips">
          {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
            <button key={l} className={`chip ${l === lang ? 'on' : ''}`} onClick={() => setLang(l)}>
              {LANG_NAMES[l]}
            </button>
          ))}
        </div>
        <span className="label">{t(lang, 'set.theme')}</span>
        <div className="chips">
          {(['auto', 'light', 'dark'] as const).map((th) => (
            <button key={th} className={`chip ${settings.theme === th ? 'on' : ''}`} onClick={() => setSettings({ ...settings, theme: th })}>
              {t(lang, `set.theme.${th}`)}
            </button>
          ))}
        </div>
      </section>

      <UpiSettings />

      <section className="card">
        <span className="label">{t(lang, 'set.accounts')}</span>
        <ul className="list compact">
          {ledger.moneyAccounts().map((a) => (
            <li key={a.id} className="list-row static">
              <span className="grow">
                {a.name} <span className="muted small">{t(lang, `sub.${a.subtype ?? 'bank'}`)}</span>
              </span>
              <span className="num">{money(ledger.balance(a.id), lang)}</span>
            </li>
          ))}
        </ul>
        <div className="row3">
          <input placeholder={t(lang, 'set.accountName')} value={name} onChange={(e) => setName(e.target.value)} aria-label={t(lang, 'set.accountName')} />
          <select value={subtype} onChange={(e) => setSubtype(e.target.value as AccountSubtype)} aria-label={t(lang, 'set.accountType')}>
            {(['bank', 'upi', 'wallet', 'cash', 'card'] as AccountSubtype[]).map((s) => (
              <option key={s} value={s}>
                {t(lang, `sub.${s}`)}
              </option>
            ))}
          </select>
          <input inputMode="decimal" placeholder={t(lang, 'set.opening')} value={opening} onChange={(e) => setOpening(e.target.value)} aria-label={t(lang, 'set.opening')} />
        </div>
        <button className="secondary" onClick={addAccount} disabled={!name.trim()}>
          {t(lang, 'set.addAccount')}
        </button>
      </section>

      <section className="card" id="backup">
        <span className="label">{t(lang, 'set.backup')}</span>
        <p className="muted small">{t(lang, 'set.backupHelp')}</p>
        {lastBackup !== undefined && (
          <p className={`small last-backup ${lastBackup ? 'muted' : 'warn-text'}`}>
            {lastBackup ? t(lang, 'bk.last', { date: dateLabel(todayISO(new Date(lastBackup)), lang, todayISO()) }) : t(lang, 'bk.lastNever')}
          </p>
        )}
        <div className="row2">
          <input id="backup-password" type="password" placeholder={t(lang, 'set.backupPassword')} value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t(lang, 'set.backupPassword')} />
          <button className="primary" onClick={exportBackup}>
            {t(lang, 'set.exportBackup')}
          </button>
        </div>
        <div className="row2">
          <input type="password" placeholder={t(lang, 'set.backupPassword')} value={restorePw} onChange={(e) => setRestorePw(e.target.value)} aria-label={t(lang, 'set.backupPassword')} />
          <button className="secondary" disabled={!restorePw} onClick={() => fileRef.current?.click()}>
            {t(lang, 'set.restore')}
          </button>
        </div>
        <input ref={fileRef} type="file" accept=".vbk,application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
      </section>

      <section className="card">
        <span className="label">{t(lang, 'set.export')}</span>
        <div className="chips">
          <button className="chip" onClick={exportXlsx}>
            📊 {t(lang, 'xl.download')}
          </button>
          <button className="chip" onClick={exportCsv}>
            {t(lang, 'set.csv')}
          </button>
          <button className="chip" onClick={exportJson}>
            {t(lang, 'set.json')}
          </button>
        </div>
      </section>

      <section className="card">
        <span className="label">{t(lang, 'set.security')}</span>
        <div className="row3">
          <input type="password" inputMode="numeric" placeholder={t(lang, 'set.oldPin')} value={oldPin} onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))} />
          <input type="password" inputMode="numeric" placeholder={t(lang, 'set.newPin')} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
          <button className="secondary" disabled={oldPin.length < 4 || newPin.length < 6} onClick={changePin}>
            {t(lang, 'set.changePin')}
          </button>
        </div>
        <button className="secondary" onClick={lock}>
          {t(lang, 'set.lock')}
        </button>
      </section>

      <section className="card">
        <span className="label">{t(lang, 'set.privacy')}</span>
        <p className="muted small">{t(lang, 'set.privacyText')}</p>
        <button className="danger" onClick={wipe}>
          {t(lang, 'set.deleteAll')}
        </button>
      </section>
    </div>
  )
}
