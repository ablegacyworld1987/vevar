import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../state'
import { shrinkPhoto } from '../photo'
import { t } from '../../i18n'
import type { Vault } from '../../storage/vault'

/** An object URL for a stored receipt; null while loading, '' if it is gone. Revoked on unmount. */
export function useReceiptUrl(vault: Vault, id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    let live = true
    let made = ''
    void vault
      .getReceipt(id)
      .then((blob) => {
        if (!live) return
        made = blob ? URL.createObjectURL(blob) : ''
        setUrl(made)
      })
      .catch(() => live && setUrl(''))
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
      setUrl(null)
    }
  }, [vault, id])
  return id ? url : ''
}

/** Shrinks and encrypts a picked photo. Returns the stored receipt's id. */
export async function storePhoto(vault: Vault, file: Blob): Promise<string> {
  return vault.putReceipt(await shrinkPhoto(file))
}

/** A button that opens the camera or gallery and hands back the picked photo. */
export function PhotoPicker(props: { onPick: (file: File) => void; className?: string; label: string; children: ReactNode; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={props.className} aria-label={props.label} title={props.label} disabled={props.disabled} onClick={() => input.current?.click()}>
        {props.children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // picking the same photo again still fires
          if (f) props.onPick(f)
        }}
      />
    </>
  )
}

/** Full-screen view of a receipt. Tap anywhere or press Escape to close. */
export function ReceiptViewer({ url, onClose }: { url: string; onClose: () => void }) {
  const { lang } = useApp()
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="receipt-viewer" role="dialog" aria-modal="true" aria-label={t(lang, 'receipt.title')} onClick={onClose}>
      <img src={url} alt={t(lang, 'receipt.title')} />
      <button className="receipt-close" aria-label={t(lang, 'receipt.close')} onClick={onClose}>
        ✕
      </button>
    </div>,
    document.body,
  )
}

/** The receipt part of an entry's edit sheet: add, view, replace or remove its photo. Changes apply at once. */
export function ReceiptSection({ txnId, receiptId }: { txnId: string; receiptId?: string }) {
  const { vault, ledger, lang, apply } = useApp()
  const url = useReceiptUrl(vault, receiptId)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)

  const set = async (file: File | null) => {
    setBusy(true)
    setErr('')
    try {
      const id = file ? await storePhoto(vault, file) : undefined
      let prev: string | undefined
      apply(() => {
        prev = ledger.setReceipt(txnId, id)
        return { changed: true }
      })
      if (prev && prev !== id) await vault.deleteReceipt(prev)
    } catch {
      setErr(t(lang, 'receipt.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="receipt-section">
      <span className="field-label">{t(lang, 'receipt.title')}</span>
      {receiptId ? (
        <div className="receipt-row">
          {url ? (
            <button className="receipt-thumb" onClick={() => setOpen(true)} aria-label={t(lang, 'receipt.view')}>
              <img src={url} alt="" />
            </button>
          ) : (
            <span className="receipt-thumb empty muted small">{url === '' ? t(lang, 'receipt.missing') : '…'}</span>
          )}
          <PhotoPicker className="link" label={t(lang, 'receipt.replace')} onPick={(f) => void set(f)} disabled={busy}>
            {t(lang, 'receipt.replace')}
          </PhotoPicker>
          <button className="link danger-link" onClick={() => void set(null)} disabled={busy}>
            {t(lang, 'receipt.remove')}
          </button>
        </div>
      ) : (
        <PhotoPicker className="receipt-add" label={t(lang, 'receipt.add')} onPick={(f) => void set(f)} disabled={busy}>
          📷 {busy ? t(lang, 'receipt.saving') : t(lang, 'receipt.add')}
        </PhotoPicker>
      )}
      {!receiptId && !busy && <span className="muted small">{t(lang, 'receipt.private')}</span>}
      {err && <p className="error">{err}</p>}
      {open && url && <ReceiptViewer url={url} onClose={() => setOpen(false)} />}
    </div>
  )
}
