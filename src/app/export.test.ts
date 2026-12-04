import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Ledger } from '../ledger/ledger'
import { respond, type ChatMsg } from './engine'
import { workbook } from './export'
import { colName, crc32, excelDate, sheetNames, xlsx, zip } from './xlsx'

/** Reads a stored zip back: file names and contents, checking each CRC. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dec = new TextDecoder()
  const out = new Map<string, string>()
  let at = 0
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true)
    const size = view.getUint32(at + 18, true)
    const nameLen = view.getUint16(at + 26, true)
    const name = dec.decode(bytes.subarray(at + 30, at + 30 + nameLen))
    const data = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size)
    expect(crc32(data)).toBe(crc)
    out.set(name, dec.decode(data))
    at += 30 + nameLen + size
  }
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50)
  expect(view.getUint16(bytes.length - 22 + 10, true)).toBe(out.size)
  return out
}

describe('xlsx writer', () => {
  it('helpers', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(colName)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA'])
    expect(excelDate('1900-03-01')).toBe(61)
    expect(excelDate('2000-01-01')).toBe(36526)
    expect(sheetNames(['Entries', 'a/b:c*?', 'entries', 'x'.repeat(40)])).toEqual(['Entries', 'a b c', 'entries 2', 'x'.repeat(31)])
  })

  it('zips files that read back with the right checksums', () => {
    const files = unzip(zip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'b/ç.xml', data: new TextEncoder().encode('<x/>') }]))
    expect([...files.entries()]).toEqual([
      ['a.txt', 'hello'],
      ['b/ç.xml', '<x/>'],
    ])
  })

  it('writes cells as numbers, dates and escaped text', () => {
    const files = unzip(
      xlsx([{ name: 'S', header: ['A', 'B', 'C', 'D'], rows: [[{ date: '2026-12-04' }, { money: 123456 }, 'Tom & "Jerry" <3', 'दूध\u0007']], footer: ['Total', { money: 123456 }] }]),
    )
    const sheet = files.get('xl/worksheets/sheet1.xml')!
    expect(sheet).toContain(`<c r="A2" s="3"><v>${excelDate('2026-12-04')}</v></c>`)
    expect(sheet).toContain('<c r="B2" s="2"><v>1234.56</v></c>')
    expect(sheet).toContain('Tom &amp; &quot;Jerry&quot; &lt;3')
    expect(sheet).toContain('>दूध</t>')
    expect(sheet).toContain('<c r="B3" s="5"><v>1234.56</v></c>')
    expect(sheet).toContain('<autoFilter ref="A1:D2"/>')
    expect(files.get('xl/workbook.xml')).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'S'!$A$1:$D$2</definedName>`)
    expect([...files.keys()]).toContain('[Content_Types].xml')
  })
})

describe('Excel export', () => {
  function book() {
    const l = Ledger.create()
    const cash = l.moneyAccounts().find((a) => a.subtype === 'cash')!
    l.post({ type: 'opening', amount: 5_000_000, accountId: cash.id, date: '2026-11-01' })
    const history: ChatMsg[] = []
    const say = (text: string, today: string) => history.push(...respond(l, history, text, 'en', today).messages)
    say('petrol 1000', '2026-11-05')
    say('salary 30000', '2026-12-01')
    say('dinner 2400 split with Ramesh and Suresh', '2026-12-02')
    say('Lent 2000 to Mahesh', '2026-12-03')
    say('food budget 5000', '2026-12-03')
    say('save 50000 for Goa trip by march', '2026-12-03')
    say('saved 5000 for goa trip', '2026-12-03')
    say('rent 15000 every month on 5th', '2026-12-03')
    return l
  }

  it('has a sheet for each part, with totals that match the reports', () => {
    const l = book()
    const sheets = workbook(l, 'en', '2026-12-04')
    expect(sheets.map((s) => s.name)).toEqual(['Entries', 'By month', 'Categories by month', 'People', 'Accounts', 'Savings goals', 'Budgets', 'Repeating'])
    const entries = sheets[0]
    expect(entries.rows).toHaveLength(6)
    // spending counts only your share of the split; income is the salary
    expect(entries.footer).toEqual(['Total', null, null, null, { money: 100_000 + 80_000 }, { money: 3_000_000 }])
    const split = entries.rows.find((r) => r[1] === 'Split bill')!
    expect(split.slice(2, 9)).toEqual(['Food & dining', 'Food & dining', { money: 80_000 }, null, { money: 240_000 }, 'Cash', 'Ramesh and Suresh'])
    const months = sheets[1]
    expect(months.rows.map((r) => r[0])).toEqual(['Nov 2026', 'Dec 2026'])
    expect(months.footer).toEqual(['Total', { money: 3_000_000 }, { money: 180_000 }, { money: 2_820_000 }])
    expect(sheets[2].rows.map((r) => r[0])).toEqual(['Fuel', 'Food & dining'])
    expect(sheets[3].rows.map((r) => r[0])).toEqual(['Mahesh', 'Ramesh', 'Suresh'])
    expect(sheets[4].rows.at(-1)).toEqual(['Goa trip', 'Savings goal', { money: 500_000 }])
  })

  it('a period export keeps only that period, in the chosen language', () => {
    const l = book()
    const sheets = workbook(l, 'hi', '2026-12-04', { from: '2026-11-01', to: '2026-11-30' })
    expect(sheets[0].name).toBe('सारी एंट्री')
    expect(sheets[0].rows).toHaveLength(2)
    expect(sheets[1].rows).toHaveLength(1)
  })

  it('makes a file spreadsheet apps can open', () => {
    const bytes = xlsx(workbook(book(), 'en', '2026-12-04'))
    const files = unzip(bytes)
    expect(files.size).toBe(5 + 8)
    // set XLSX_OUT to write the file out and open it with a real spreadsheet reader
    if (process.env.XLSX_OUT) writeFileSync(process.env.XLSX_OUT, bytes)
  })
})
