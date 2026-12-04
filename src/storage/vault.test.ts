import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, Vault } from './vault'

const FAST = 1_000 // PBKDF2 iterations for tests only
let n = 0
const fresh = () => new Vault(`test-${++n}`, FAST)

describe('Vault', () => {
  it('sets up, saves, locks and unlocks with the PIN', async () => {
    const v = fresh()
    expect(await v.isSetUp()).toBe(false)
    const { loaded, recoveryCode } = await v.setup('123456', DEFAULT_SETTINGS)
    expect(recoveryCode).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/)
    const l = loaded.ledger
    const r = l.ensurePerson('Ramesh')
    const cash = l.moneyAccounts()[0]
    l.post({ type: 'lend', amount: 200000, personId: r.id, accountId: cash.id, date: '2026-12-03' })
    await v.save(l, [{ id: 'm1', at: '2026-12-03T10:00:00Z', role: 'user', text: 'Lent 2000 to Ramesh' }], DEFAULT_SETTINGS)
    v.lock()
    await expect(v.unlock('000000')).rejects.toThrow('wrong_pin')
    const back = await v.unlock('123456')
    const r2 = back.ledger.findPerson('Ramesh')!
    expect(back.ledger.personBalance(r2.id).receivable).toBe(200000)
    expect(back.messages).toHaveLength(1)
  })

  it('keeps chat order for messages saved in the same millisecond', async () => {
    const v = fresh()
    const { loaded } = await v.setup('123456', DEFAULT_SETTINGS)
    const at = '2026-12-03T10:00:00.000Z'
    const ids = ['z', 'a', 'm', 'b', 'y']
    await v.save(loaded.ledger, ids.map((id) => ({ id, at, role: 'user' as const })), DEFAULT_SETTINGS)
    v.lock()
    const back = await v.unlock('123456')
    expect(back.messages.map((m) => m.id)).toEqual(ids)
    expect(back.messages[0]).not.toHaveProperty('seq')
  })

  it('stores no names or amounts in readable form', async () => {
    const name = `test-${++n}`
    const v = new Vault(name, FAST)
    const { loaded } = await v.setup('123456', DEFAULT_SETTINGS)
    loaded.ledger.ensurePerson('Ramesh')
    await v.save(loaded.ledger, [{ id: 'm', at: 'x', role: 'user', text: 'petrol 500' }], DEFAULT_SETTINGS)
    const db = new Dexie(name)
    db.version(2).stores({ records: 'id, kind', meta: 'key', receipts: 'id' })
    const rows = await db.table('records').toArray()
    const dump = JSON.stringify(rows.map((r) => [r.id, r.kind, new TextDecoder().decode(r.data)]))
    expect(dump).not.toContain('Ramesh')
    expect(dump).not.toContain('petrol')
    db.close()
  })

  it('stores receipt photos encrypted, and gets them back', async () => {
    const name = `test-${++n}`
    const v = new Vault(name, FAST)
    await v.setup('123456', DEFAULT_SETTINGS)
    const photo = new Blob(['SECRET-RECEIPT-BYTES'], { type: 'image/jpeg' })
    const id = await v.putReceipt(photo)
    const db = new Dexie(name)
    db.version(2).stores({ records: 'id, kind', meta: 'key', receipts: 'id' })
    const [row] = await db.table('receipts').toArray()
    expect(new TextDecoder().decode(row.data)).not.toContain('SECRET')
    db.close()
    v.lock()
    await v.unlock('123456')
    const back = await v.getReceipt(id)
    expect(await back!.text()).toBe('SECRET-RECEIPT-BYTES')
    expect(back!.type).toBe('image/jpeg')
    await v.deleteReceipt(id)
    expect(await v.getReceipt(id)).toBeNull()
  })

  it('backups carry receipt photos to a fresh install', async () => {
    const a = fresh()
    const { loaded } = await a.setup('123456', DEFAULT_SETTINGS)
    const id = await a.putReceipt(new Blob(['PHOTO-1'], { type: 'image/jpeg' }))
    const text = await (await a.exportBackup(loaded.ledger, [], DEFAULT_SETTINGS, 'pw')).text()
    expect(text).not.toContain(btoa('PHOTO-1'))
    const b = fresh()
    await b.setup('999999', DEFAULT_SETTINGS)
    const stray = await b.putReceipt(new Blob(['OLD']))
    await b.replaceWith(await Vault.readBackup(text, 'pw'))
    expect(await (await b.getReceipt(id))!.text()).toBe('PHOTO-1')
    expect(await b.getReceipt(stray)).toBeNull()
  })

  it('recovers with the recovery code and sets a new PIN', async () => {
    const v = fresh()
    const { recoveryCode } = await v.setup('111111', DEFAULT_SETTINGS)
    v.lock()
    await expect(v.recover('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', '222222')).rejects.toThrow('wrong_code')
    await v.recover(recoveryCode.toLowerCase().replaceAll('-', ' '), '222222')
    v.lock()
    await expect(v.unlock('111111')).rejects.toThrow('wrong_pin')
    await v.unlock('222222')
  })

  it('backup file round-trips onto a fresh install and needs its password', async () => {
    const a = fresh()
    const { loaded } = await a.setup('123456', DEFAULT_SETTINGS)
    const m = loaded.ledger.ensurePerson('Mahesh')
    loaded.ledger.post({ type: 'borrow', amount: 100000, personId: m.id, accountId: loaded.ledger.moneyAccounts()[0].id, date: '2026-12-03' })
    const blob = await a.exportBackup(loaded.ledger, [], DEFAULT_SETTINGS, 'backup-pass')
    const text = await blob.text()
    expect(text).not.toContain('Mahesh')
    await expect(Vault.readBackup(text, 'nope')).rejects.toThrow('wrong_password')
    await expect(Vault.readBackup('{"x":1}', 'nope')).rejects.toThrow('not_a_backup')

    const b = fresh()
    await b.setup('999999', DEFAULT_SETTINGS)
    const restored = await b.replaceWith(await Vault.readBackup(text, 'backup-pass'))
    const m2 = restored.ledger.findPerson('Mahesh')!
    expect(restored.ledger.personBalance(m2.id).payable).toBe(100000)
    b.lock()
    const again = await b.unlock('999999')
    expect(again.ledger.personBalance(again.ledger.findPerson('Mahesh')!.id).payable).toBe(100000)
    expect(await a.lastBackupAt()).not.toBeNull()
    // the restored phone counts as backed up when that file was made
    expect(await b.lastBackupAt()).toBe(await a.lastBackupAt())
  })
})
