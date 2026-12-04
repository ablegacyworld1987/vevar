import Dexie, { type Table } from 'dexie'
import { Ledger } from '../ledger/ledger'
import type { LedgerSnapshot } from '../ledger/types'
import {
  decryptBytes,
  encryptBytes,
  decryptJSON,
  deriveKey,
  encryptJSON,
  fromBase64,
  generateDataKey,
  makeRecoveryCode,
  normaliseRecoveryCode,
  randomBytes,
  toBase64,
  unwrapKey,
  wrapKey,
  PBKDF2_ITERATIONS,
  type Wrapped,
} from './crypto'

/** One encrypted row. Only the id and kind are stored in the clear. */
interface RecordRow {
  id: string
  kind: RecordKind
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

type RecordKind = 'account' | 'person' | 'txn' | 'audit' | 'message' | 'settings' | 'budgets' | 'recurring' | 'goal'

interface MetaRow {
  key: string
  value: unknown
}

/** A receipt photo, encrypted. Kept apart from the records so unlocking never has to decrypt photos. */
interface ReceiptRow {
  id: string
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

class VevarDB extends Dexie {
  declare records: Table<RecordRow, string>
  declare meta: Table<MetaRow, string>
  declare receipts: Table<ReceiptRow, string>
  constructor(name: string) {
    super(name)
    this.version(1).stores({ records: 'id, kind', meta: 'key' })
    this.version(2).stores({ records: 'id, kind', meta: 'key', receipts: 'id' })
  }
}

/** Receipt photos are always stored as JPEG (they are shrunk on the phone first). */
const RECEIPT_TYPE = 'image/jpeg'

interface KeyMeta {
  salt: Uint8Array<ArrayBuffer>
  iterations: number
  wrapped: Wrapped
}

export interface Settings {
  lang: 'en' | 'hi' | 'gu'
  theme: 'auto' | 'light' | 'dark'
  currency: string
  /** Badges the person has already been told about. */
  seenBadges?: string[]
  /** The user's own UPI ID and name, added to WhatsApp reminders as a pay link. */
  upiId?: string
  upiName?: string
  /** The backup reminder is hidden until this date (YYYY-MM-DD) after "Later". */
  backupSnoozedUntil?: string
}

export const DEFAULT_SETTINGS: Settings = { lang: 'en', theme: 'auto', currency: 'INR' }

/** Chat messages are stored encrypted like everything else. */
export interface StoredMessage {
  id: string
  at: string
  role: 'user' | 'app'
  [k: string]: unknown
}

export interface Loaded {
  ledger: Ledger
  messages: StoredMessage[]
  settings: Settings
}

interface BackupFile {
  format: 'vevar-backup'
  version: 1
  createdAt: string
  salt: string
  iterations: number
  iv: string
  data: string
}

interface BackupPayload {
  snapshot: LedgerSnapshot
  messages: StoredMessage[]
  settings: Settings
  /** Receipt photos, decrypted, as base64. Older backups have none. */
  receipts?: { id: string; data: string }[]
  /** When the backup file was made (from the file, not the encrypted part). */
  createdAt?: string
}

export class Vault {
  private db: VevarDB
  private key: CryptoKey | null = null
  /** id -> JSON last written, so only changed rows are re-encrypted. */
  private written = new Map<string, string>()
  private iterations: number

  constructor(dbName = 'vevar', iterations = PBKDF2_ITERATIONS) {
    this.db = new VevarDB(dbName)
    this.iterations = iterations
  }

  get unlocked() {
    return this.key !== null
  }

  async isSetUp(): Promise<boolean> {
    return (await this.db.meta.get('pinKey')) !== undefined
  }

  /** Creates a new encrypted book. Returns the recovery code, which is shown to the user once. */
  async setup(pin: string, settings: Settings): Promise<{ recoveryCode: string; loaded: Loaded }> {
    const dk = await generateDataKey()
    const recoveryCode = makeRecoveryCode()
    await this.storeWrapped('pinKey', dk, pin)
    await this.storeWrapped('recoveryKey', dk, normaliseRecoveryCode(recoveryCode))
    this.key = await this.reimport(dk)
    const ledger = Ledger.create()
    await this.save(ledger, [], settings)
    void navigator.storage?.persist?.()
    return { recoveryCode, loaded: { ledger, messages: [], settings } }
  }

  /** Throws 'wrong_pin' when the PIN does not unlock the key. */
  async unlock(pin: string): Promise<Loaded> {
    this.key = await this.unwrapFrom('pinKey', pin)
    return this.load()
  }

  /** Unlocks with the recovery code and sets a new PIN. */
  async recover(code: string, newPin: string): Promise<Loaded> {
    const dk = await this.unwrapFrom('recoveryKey', normaliseRecoveryCode(code), true)
    await this.storeWrapped('pinKey', dk, newPin)
    this.key = await this.reimport(dk)
    return this.load()
  }

  async changePin(oldPin: string, newPin: string): Promise<void> {
    const dk = await this.unwrapFrom('pinKey', oldPin, true)
    await this.storeWrapped('pinKey', dk, newPin)
  }

  lock() {
    this.key = null
    this.written.clear()
  }

  private async storeWrapped(slot: 'pinKey' | 'recoveryKey', dk: CryptoKey, secret: string) {
    const salt = randomBytes(16)
    const kek = await deriveKey(secret, salt, this.iterations)
    const value: KeyMeta = { salt, iterations: this.iterations, wrapped: await wrapKey(dk, kek) }
    await this.db.meta.put({ key: slot, value })
  }

  private async unwrapFrom(slot: 'pinKey' | 'recoveryKey', secret: string, extractable = false): Promise<CryptoKey> {
    const row = await this.db.meta.get(slot)
    if (!row) throw new Error('not_set_up')
    const m = row.value as KeyMeta
    const kek = await deriveKey(secret, m.salt, m.iterations)
    try {
      return await unwrapKey(m.wrapped, kek, extractable)
    } catch {
      throw new Error(slot === 'pinKey' ? 'wrong_pin' : 'wrong_code')
    }
  }

  /** Keeps only a non-extractable copy of the data key in memory. */
  private async reimport(dk: CryptoKey): Promise<CryptoKey> {
    const raw = await crypto.subtle.exportKey('raw', dk)
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
  }

  private mustKey(): CryptoKey {
    if (!this.key) throw new Error('locked')
    return this.key
  }

  private async load(): Promise<Loaded> {
    const key = this.mustKey()
    const rows = await this.db.records.toArray()
    const snap: LedgerSnapshot = { version: 1, accounts: [], people: [], txns: [], audit: [], recurring: [] }
    const messages: StoredMessage[] = []
    let settings = DEFAULT_SETTINGS
    for (const r of rows) {
      const v = await decryptJSON<unknown>(key, { iv: r.iv, data: r.data })
      this.written.set(r.id, JSON.stringify(v))
      if (r.kind === 'account') snap.accounts.push(v as LedgerSnapshot['accounts'][number])
      else if (r.kind === 'person') snap.people.push(v as LedgerSnapshot['people'][number])
      else if (r.kind === 'txn') snap.txns.push(v as LedgerSnapshot['txns'][number])
      else if (r.kind === 'audit') snap.audit.push(v as LedgerSnapshot['audit'][number])
      else if (r.kind === 'message') messages.push(v as StoredMessage)
      else if (r.kind === 'settings') settings = { ...DEFAULT_SETTINGS, ...(v as Settings) }
      else if (r.kind === 'budgets') snap.budgets = v as Record<string, number>
      else if (r.kind === 'recurring') (snap.recurring ??= []).push(v as NonNullable<LedgerSnapshot['recurring']>[number])
      else if (r.kind === 'goal') (snap.goals ??= []).push(v as NonNullable<LedgerSnapshot['goals']>[number])
    }
    // Many entries share a millisecond, so keep the order they were saved in.
    const order = (a: { at: string; seq?: unknown }, b: { at: string; seq?: unknown }) =>
      a.at.localeCompare(b.at) || Number(a.seq ?? 0) - Number(b.seq ?? 0)
    snap.audit.sort(order)
    messages.sort(order)
    for (const m of messages) delete m.seq
    for (const a of snap.audit) delete (a as { seq?: number }).seq
    return { ledger: Ledger.fromSnapshot(snap), messages, settings }
  }

  /** Writes every changed row in one IndexedDB transaction. */
  async save(ledger: Ledger, messages: StoredMessage[], settings: Settings): Promise<void> {
    const key = this.mustKey()
    const s = ledger.toSnapshot()
    const items: { id: string; kind: RecordKind; value: unknown }[] = [
      ...s.accounts.map((v) => ({ id: `a:${v.id}`, kind: 'account' as const, value: v })),
      ...s.people.map((v) => ({ id: `p:${v.id}`, kind: 'person' as const, value: v })),
      ...s.txns.map((v) => ({ id: `t:${v.id}`, kind: 'txn' as const, value: v })),
      ...(s.recurring ?? []).map((v) => ({ id: `r:${v.id}`, kind: 'recurring' as const, value: v })),
      ...(s.goals ?? []).map((v) => ({ id: `g:${v.id}`, kind: 'goal' as const, value: v })),
      ...s.audit.map((v, seq) => ({ id: `u:${v.id}`, kind: 'audit' as const, value: { ...v, seq } })),
      ...messages.map((v, seq) => ({ id: `m:${v.id}`, kind: 'message' as const, value: { ...v, seq } })),
      { id: 'settings', kind: 'settings', value: settings },
      { id: 'budgets', kind: 'budgets', value: s.budgets ?? {} },
    ]
    const rows: RecordRow[] = []
    const fresh = new Map<string, string>()
    for (const it of items) {
      const json = JSON.stringify(it.value)
      fresh.set(it.id, json)
      if (this.written.get(it.id) === json) continue
      const w = await encryptJSON(key, it.value)
      rows.push({ id: it.id, kind: it.kind, iv: w.iv, data: w.data })
    }
    const gone = [...this.written.keys()].filter((id) => !fresh.has(id))
    if (!rows.length && !gone.length) return
    await this.db.transaction('rw', this.db.records, async () => {
      if (rows.length) await this.db.records.bulkPut(rows)
      if (gone.length) await this.db.records.bulkDelete(gone)
    })
    this.written = fresh
  }

  async lastBackupAt(): Promise<string | null> {
    return ((await this.db.meta.get('lastBackupAt'))?.value as string | undefined) ?? null
  }

  // ---------- receipt photos ----------

  /** Encrypts and stores a photo. Returns its id, to put on the entry. */
  async putReceipt(photo: Blob): Promise<string> {
    const id = crypto.randomUUID()
    const w = await encryptBytes(this.mustKey(), await photo.arrayBuffer())
    await this.db.receipts.put({ id, iv: w.iv, data: w.data })
    return id
  }

  async getReceipt(id: string): Promise<Blob | null> {
    const row = await this.db.receipts.get(id)
    if (!row) return null
    return new Blob([await decryptBytes(this.mustKey(), { iv: row.iv, data: row.data })], { type: RECEIPT_TYPE })
  }

  async deleteReceipt(id: string): Promise<void> {
    await this.db.receipts.delete(id)
  }

  /** An encrypted backup file, protected by its own password. Useless without that password. Includes receipt photos. */
  async exportBackup(ledger: Ledger, messages: StoredMessage[], settings: Settings, password: string): Promise<Blob> {
    const salt = randomBytes(16)
    const k = await deriveKey(password, salt, this.iterations)
    const receipts: NonNullable<BackupPayload['receipts']> = []
    for (const row of await this.db.receipts.toArray()) {
      receipts.push({ id: row.id, data: toBase64(await decryptBytes(this.mustKey(), { iv: row.iv, data: row.data })) })
    }
    const payload: BackupPayload = { snapshot: ledger.toSnapshot(), messages, settings, receipts }
    const w = await encryptJSON(k, payload)
    const file: BackupFile = {
      format: 'vevar-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      salt: toBase64(salt),
      iterations: this.iterations,
      iv: toBase64(w.iv),
      data: toBase64(w.data),
    }
    await this.db.meta.put({ key: 'lastBackupAt', value: file.createdAt })
    return new Blob([JSON.stringify(file)], { type: 'application/json' })
  }

  /** Reads a backup file. Throws 'not_a_backup' or 'wrong_password'. Does not change anything. */
  static async readBackup(text: string, password: string): Promise<BackupPayload> {
    let file: BackupFile
    try {
      file = JSON.parse(text) as BackupFile
    } catch {
      throw new Error('not_a_backup')
    }
    if (file.format !== 'vevar-backup') throw new Error('not_a_backup')
    const k = await deriveKey(password, fromBase64(file.salt), file.iterations)
    try {
      const payload = await decryptJSON<BackupPayload>(k, { iv: fromBase64(file.iv), data: fromBase64(file.data).buffer })
      return { ...payload, createdAt: file.createdAt }
    } catch {
      throw new Error('wrong_password')
    }
  }

  /** Replaces everything in this book with a backup's contents. */
  async replaceWith(payload: BackupPayload): Promise<Loaded> {
    await this.db.records.clear()
    await this.db.receipts.clear()
    this.written.clear()
    for (const r of payload.receipts ?? []) {
      const w = await encryptBytes(this.mustKey(), fromBase64(r.data).buffer)
      await this.db.receipts.put({ id: r.id, iv: w.iv, data: w.data })
    }
    const ledger = Ledger.fromSnapshot(payload.snapshot)
    const settings = { ...DEFAULT_SETTINGS, ...payload.settings }
    await this.save(ledger, payload.messages, settings)
    // the restored book is exactly what that file holds, so it counts as backed up then
    if (payload.createdAt) await this.db.meta.put({ key: 'lastBackupAt', value: payload.createdAt })
    return { ledger, messages: payload.messages, settings }
  }

  /** Deletes the whole book from this device. */
  async destroy(): Promise<void> {
    this.lock()
    await this.db.delete()
  }
}
