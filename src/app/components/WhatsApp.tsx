import { useState } from 'react'
import { useApp } from '../state'
import { normalisePhone, showPhone, whatsappLink } from '../whatsapp'
import { t } from '../../i18n'

const WA_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path
      fill="currentColor"
      d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"
    />
  </svg>
)

/** Opens WhatsApp with a reminder (or a note, if you owe them) already written. Hidden when settled. */
export function WhatsAppButton({ personId, compact }: { personId: string; compact?: boolean }) {
  const { ledger, lang } = useApp()
  const href = whatsappLink(ledger, personId, lang)
  if (!href) return null
  const label = t(lang, ledger.personBalance(personId).net > 0 ? 'wa.remind' : 'wa.message')
  return (
    <a className={`wa-btn ${compact ? 'compact' : ''}`} href={href} target="_blank" rel="noopener noreferrer">
      {WA_ICON}
      {label}
    </a>
  )
}

/** The person's WhatsApp number. Optional; saved when the field loses focus. */
export function PhoneField({ personId }: { personId: string }) {
  const { ledger, lang, apply } = useApp()
  const saved = ledger.people.get(personId)?.phone
  const [v, setV] = useState(saved ? showPhone(saved) : '')
  const [bad, setBad] = useState(false)
  const save = () => {
    const raw = v.trim()
    const phone = raw ? normalisePhone(raw) : undefined
    if (phone === null) return setBad(true)
    setBad(false)
    if (phone) setV(showPhone(phone))
    if (phone === saved) return
    apply(() => {
      ledger.setPersonPhone(personId, phone)
      return { changed: true }
    })
  }
  return (
    <label className="field">
      <span>{t(lang, 'wa.phone')}</span>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="off"
        placeholder="98765 43210"
        value={v}
        aria-invalid={bad}
        onChange={(e) => {
          setV(e.target.value)
          setBad(false)
        }}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <span className={bad ? 'error small' : 'muted small'}>{bad ? t(lang, 'wa.phoneBad') : t(lang, 'wa.phoneHint')}</span>
    </label>
  )
}
