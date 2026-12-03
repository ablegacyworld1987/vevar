import { useState } from 'react'
import { DEFAULT_SETTINGS, type Loaded, type Vault } from '../../storage/vault'
import { LANG_NAMES, t, type Lang } from '../../i18n'
import { parseAmount } from '../format'
import { todayISO } from '../engine'

function PinInput(props: { value: string; onChange: (v: string) => void; autoFocus?: boolean; label: string }) {
  return (
    <input
      className="pin"
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={12}
      aria-label={props.label}
      autoFocus={props.autoFocus}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value.replace(/\D/g, ''))}
    />
  )
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden>
        V
      </div>
      <span>Vevar</span>
    </div>
  )
}

export function Setup(props: { vault: Vault; onDone: (l: Loaded) => void }) {
  const [lang, setLang] = useState<Lang>(() => {
    const n = navigator.language.toLowerCase()
    return n.startsWith('gu') ? 'gu' : n.startsWith('hi') ? 'hi' : 'en'
  })
  const [step, setStep] = useState<'lang' | 'pin' | 'again' | 'code' | 'start'>('lang')
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [cash, setCash] = useState('')
  const [bankName, setBankName] = useState('')
  const [bank, setBank] = useState('')

  const create = async () => {
    if (again !== pin) {
      setErr(t(lang, 'setup.pinMismatch'))
      setAgain('')
      return
    }
    setBusy(true)
    const res = await props.vault.setup(pin, { ...DEFAULT_SETTINGS, lang })
    setBusy(false)
    setCode(res.recoveryCode)
    setLoaded(res.loaded)
    setStep('code')
  }

  const finish = async () => {
    if (!loaded) return
    const l = loaded.ledger
    const date = todayISO()
    const c = parseAmount(cash)
    const cashAcc = l.moneyAccounts().find((a) => a.subtype === 'cash')!
    if (c) l.post({ type: 'opening', amount: c, accountId: cashAcc.id, date })
    const b = parseAmount(bank)
    if (bankName.trim() || b) {
      const acc = l.addAccount({ name: bankName.trim() || 'Bank', kind: 'asset', subtype: 'bank' })
      if (b) l.post({ type: 'opening', amount: b, accountId: acc.id, date })
    }
    await props.vault.save(l, [], loaded.settings)
    props.onDone(loaded)
  }

  return (
    <main className="gate">
      <Brand />
      {step === 'lang' && (
        <section className="gate-card">
          <h1>{t(lang, 'setup.title')}</h1>
          <p className="muted">{t(lang, 'setup.tagline')}</p>
          <h2>{t(lang, 'setup.lang')}</h2>
          <div className="choice-list">
            {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
              <button key={l} className={`choice ${l === lang ? 'on' : ''}`} onClick={() => setLang(l)}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
          <button className="primary wide" onClick={() => setStep('pin')}>
            {t(lang, 'setup.next')}
          </button>
        </section>
      )}
      {step === 'pin' && (
        <section className="gate-card">
          <h2>{t(lang, 'setup.pin')}</h2>
          <PinInput value={pin} onChange={setPin} autoFocus label={t(lang, 'setup.pin')} />
          {pin.length > 0 && pin.length < 6 && <p className="muted">{t(lang, 'setup.pinShort')}</p>}
          <button className="primary wide" disabled={pin.length < 6} onClick={() => setStep('again')}>
            {t(lang, 'setup.next')}
          </button>
        </section>
      )}
      {step === 'again' && (
        <section className="gate-card">
          <h2>{t(lang, 'setup.pinAgain')}</h2>
          <PinInput value={again} onChange={(v) => (setAgain(v), setErr(''))} autoFocus label={t(lang, 'setup.pinAgain')} />
          {err && <p className="error">{err}</p>}
          <button className="primary wide" disabled={again.length < 6 || busy} onClick={create}>
            {busy ? '…' : t(lang, 'setup.next')}
          </button>
        </section>
      )}
      {step === 'code' && (
        <section className="gate-card">
          <h2>{t(lang, 'setup.recoveryTitle')}</h2>
          <p className="muted">{t(lang, 'setup.recoveryBody')}</p>
          <code className="recovery">{code}</code>
          <button className="primary wide" onClick={() => setStep('start')}>
            {t(lang, 'setup.saved')}
          </button>
        </section>
      )}
      {step === 'start' && (
        <section className="gate-card">
          <h2>{t(lang, 'setup.starting')}</h2>
          <label className="field">
            <span>{t(lang, 'setup.startingHelp')}</span>
            <input inputMode="decimal" placeholder="₹ 0" value={cash} onChange={(e) => setCash(e.target.value)} />
          </label>
          <div className="row2">
            <label className="field">
              <span>{t(lang, 'sub.bank')}</span>
              <input placeholder="SBI" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            </label>
            <label className="field">
              <span>₹</span>
              <input inputMode="decimal" placeholder="0" value={bank} onChange={(e) => setBank(e.target.value)} />
            </label>
          </div>
          <button className="primary wide" onClick={finish}>
            {t(lang, 'setup.finish')}
          </button>
        </section>
      )}
    </main>
  )
}

export function Lock(props: { vault: Vault; lang: Lang; onUnlock: (l: Loaded) => void }) {
  const { lang } = props
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'pin' | 'recover'>('pin')
  const [code, setCode] = useState('')
  const [newPin, setNewPin] = useState('')

  const unlock = async () => {
    setBusy(true)
    setErr('')
    try {
      props.onUnlock(await props.vault.unlock(pin))
    } catch {
      setErr(t(lang, 'lock.wrong'))
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  const recover = async () => {
    setBusy(true)
    setErr('')
    try {
      props.onUnlock(await props.vault.recover(code, newPin))
    } catch {
      setErr(t(lang, 'lock.wrongCode'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <Brand />
      {mode === 'pin' ? (
        <form
          className="gate-card"
          onSubmit={(e) => {
            e.preventDefault()
            void unlock()
          }}
        >
          <h2>{t(lang, 'lock.title')}</h2>
          <PinInput value={pin} onChange={setPin} autoFocus label={t(lang, 'lock.title')} />
          {err && <p className="error">{err}</p>}
          <button className="primary wide" disabled={pin.length < 4 || busy}>
            {busy ? t(lang, 'lock.working') : t(lang, 'lock.unlock')}
          </button>
          <button type="button" className="link" onClick={() => (setMode('recover'), setErr(''))}>
            {t(lang, 'lock.forgot')}
          </button>
        </form>
      ) : (
        <section className="gate-card">
          <h2>{t(lang, 'lock.forgot')}</h2>
          <label className="field">
            <span>{t(lang, 'lock.code')}</span>
            <input value={code} autoCapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} />
          </label>
          <label className="field">
            <span>{t(lang, 'set.newPin')}</span>
            <PinInput value={newPin} onChange={setNewPin} label={t(lang, 'set.newPin')} />
          </label>
          {err && <p className="error">{err}</p>}
          <button className="primary wide" disabled={busy || newPin.length < 6 || code.length < 20} onClick={recover}>
            {busy ? t(lang, 'lock.working') : t(lang, 'lock.reset')}
          </button>
          <button className="link" onClick={() => (setMode('pin'), setErr(''))}>
            {t(lang, 'lock.back')}
          </button>
        </section>
      )}
    </main>
  )
}
