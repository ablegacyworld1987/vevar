import { describe, expect, it } from 'vitest'
import { parse, type ParseContext } from './parse'

const ctx: ParseContext = {
  today: '2026-12-03',
  people: [
    { name: 'Ramesh', aliases: ['Rameshbhai', 'રમેશ', 'रमेश'], receivable: 200000, payable: 0 },
    { name: 'Mahesh', aliases: [], receivable: 0, payable: 100000 },
  ],
  accounts: [
    { name: 'Cash', subtype: 'cash' },
    { name: 'SBI', subtype: 'bank' },
    { name: 'GPay', subtype: 'upi' },
  ],
}

const one = (text: string, c: ParseContext = ctx) => {
  const r = parse(text, c)
  if (r.kind !== 'txns') throw new Error(`expected txns for "${text}", got ${JSON.stringify(r)}`)
  return { draft: r.drafts[0], ask: r.ask, all: r.drafts, lang: r.lang }
}

describe('blueprint chat examples', () => {
  it('Today spent ₹500 on petrol', () => {
    const { draft, ask } = one('Today spent ₹500 on petrol')
    expect(draft).toMatchObject({ type: 'expense', amount: 50000, category: 'fuel', date: '2026-12-03' })
    expect(ask).toBeUndefined()
  })

  it('T18: Paid ₹2,000 to Ramesh is a loan to Ramesh', () => {
    const { draft, ask } = one('Paid ₹2,000 to Ramesh')
    expect(draft).toMatchObject({ type: 'lend', amount: 200000, person: 'Ramesh' })
    expect(ask).toBeUndefined()
  })

  it('giving to someone you owe pays them back', () => {
    // you owe Mahesh ₹1,000
    expect(one('Gave 500 to Mahesh').draft).toMatchObject({ type: 'repay_out', amount: 50000, person: 'Mahesh' })
  })

  it('a name and an amount with no verb still asks', () => {
    const { draft, ask } = one('7500 Jignesh Chhabhaya')
    expect(draft.type).toBeUndefined()
    expect(ask?.reason).toBe('loan_or_payment')
  })

  it('Borrowed ₹1,000 from Mahesh', () => {
    expect(one('Borrowed ₹1,000 from Mahesh').draft).toMatchObject({ type: 'borrow', amount: 100000, person: 'Mahesh' })
  })

  it('Ramesh returned ₹500', () => {
    expect(one('Ramesh returned ₹500').draft).toMatchObject({ type: 'repay_in', amount: 50000, person: 'Ramesh' })
  })

  it('Returned 300 to Mahesh is a repayment you made', () => {
    expect(one('Returned 300 to Mahesh').draft).toMatchObject({ type: 'repay_out', person: 'Mahesh' })
  })

  it('Received salary ₹30,000', () => {
    expect(one('Received salary ₹30,000').draft).toMatchObject({ type: 'income', amount: 3000000, category: 'salary' })
  })

  it('Paid house rent ₹8,000', () => {
    expect(one('Paid house rent ₹8,000').draft).toMatchObject({ type: 'expense', amount: 800000, category: 'rent' })
  })

  it('Moved 5000 from SBI to GPay', () => {
    const { draft } = one('Moved 5000 from SBI to GPay')
    expect(draft).toMatchObject({ type: 'transfer', amount: 500000 })
    expect(draft.from?.name).toBe('SBI')
    expect(draft.to?.name).toBe('GPay')
  })

  it('Withdrew 2000 from ATM is bank to cash', () => {
    const { draft } = one('Withdrew 2000 from ATM')
    expect(draft).toMatchObject({ type: 'transfer', amount: 200000 })
    expect(draft.to?.subtype).toBe('cash')
  })
})

describe('Hindi, Gujarati and Hinglish', () => {
  it('Gujarati: કાલે દૂધ માટે ૧૨૦ (yesterday, milk, 120)', () => {
    const { draft, lang } = one('કાલે દૂધ માટે ૧૨૦')
    expect(lang).toBe('gu')
    expect(draft).toMatchObject({ type: 'expense', amount: 12000, category: 'groceries', date: '2026-12-02' })
  })

  it('Hindi: सब्जी 200 और दूध 60 gives two entries', () => {
    const { all } = one('सब्जी 200 और दूध 60')
    expect(all.map((d) => d.amount)).toEqual([20000, 6000])
    expect(all.every((d) => d.type === 'expense' && d.category === 'groceries')).toBe(true)
  })

  it('Hinglish: petrol 500', () => {
    expect(one('petrol 500').draft).toMatchObject({ type: 'expense', category: 'fuel', amount: 50000 })
  })

  it('Hinglish: Ramesh ko 2000 udhar diya', () => {
    expect(one('Ramesh ko 2000 udhar diya').draft).toMatchObject({ type: 'lend', person: 'Ramesh', amount: 200000 })
  })

  it('Hinglish: Ramesh ne 500 wapas diye', () => {
    expect(one('Ramesh ne 500 wapas diye').draft).toMatchObject({ type: 'repay_in', person: 'Ramesh' })
  })

  it('Hindi script: रमेश ने 500 वापस दिए', () => {
    expect(one('रमेश ने 500 वापस दिए').draft).toMatchObject({ type: 'repay_in', person: 'Ramesh' })
  })

  it('Gujarati with joined postposition: રમેશને 1000 ઉધાર આપ્યા', () => {
    expect(one('રમેશને 1000 ઉધાર આપ્યા').draft).toMatchObject({ type: 'lend', person: 'Ramesh', amount: 100000 })
  })

  it('romanised Gujarati: Ramesh ne 1000 udhar aapya is a loan to Ramesh', () => {
    expect(one('Ramesh ne 1000 udhar aapya').draft).toMatchObject({ type: 'lend', person: 'Ramesh' })
  })

  it('romanised Gujarati: Mahesh pase thi 1000 udhar lidha', () => {
    expect(one('Mahesh pase thi 1000 udhar lidha').draft).toMatchObject({ type: 'borrow', person: 'Mahesh', amount: 100000 })
  })

  it('Hindi example question with oblique case: इस महीने खाने पर कितना खर्च हुआ?', () => {
    expect(parse('इस महीने खाने पर कितना खर्च हुआ?', ctx)).toMatchObject({ kind: 'query', query: { q: 'spend', category: 'food' } })
  })

  it('Mahesh se 1000 udhar liya', () => {
    expect(one('Mahesh se 1000 udhar liya').draft).toMatchObject({ type: 'borrow', person: 'Mahesh' })
  })

  it('new person is picked up: Lent 700 to Suresh', () => {
    expect(one('Lent 700 to Suresh').draft).toMatchObject({ type: 'lend', person: 'Suresh', amount: 70000 })
  })
})

describe('numbers and dates', () => {
  it('1.5k, 2 lakh, ₹1,00,000', () => {
    expect(one('spent 1.5k on shopping').draft.amount).toBe(150000)
    expect(one('salary 2 lakh').draft.amount).toBe(20000000)
    expect(one('rent ₹1,00,000').draft.amount).toBe(10000000)
  })

  it('paise are kept: 99.50', () => {
    expect(one('tea 99.50').draft.amount).toBe(9950)
  })

  it('explicit dates: 5 dec, 28/11, and a future date rolls back a year', () => {
    expect(one('petrol 500 on 5 nov').draft.date).toBe('2026-11-05')
    expect(one('petrol 500 on 28/11').draft.date).toBe('2026-11-28')
    expect(one('petrol 500 on 25 dec').draft.date).toBe('2025-12-25')
  })

  it('bare amount asks what it was', () => {
    expect(one('500').ask?.reason).toBe('what_type')
  })

  it('received from someone who owes nothing asks', () => {
    expect(one('Received 1000 from Mahesh').ask?.reason).toBe('received_from_person')
  })

  it('received from someone who owes you is a repayment', () => {
    expect(one('Received 1000 from Ramesh').draft.type).toBe('repay_in')
  })
})

describe('commands and questions', () => {
  it('undo', () => {
    expect(parse('undo', ctx).kind).toBe('undo')
    expect(parse('हटाओ', ctx).kind).toBe('undo')
  })

  it('change it to 450', () => {
    expect(parse('change it to 450', ctx)).toMatchObject({ kind: 'edit_amount', amount: 45000 })
  })

  it('how much did I spend on food this month?', () => {
    expect(parse('How much did I spend on food this month?', ctx)).toMatchObject({
      kind: 'query',
      query: { q: 'spend', period: 'month', category: 'food' },
    })
  })

  it('who owes me money?', () => {
    expect(parse('Who owes me money?', ctx)).toMatchObject({ kind: 'query', query: { q: 'owes_me' } })
  })

  it('Ramesh balance?', () => {
    expect(parse('How much does Ramesh owe?', ctx)).toMatchObject({ kind: 'query', query: { q: 'person', name: 'Ramesh' } })
  })

  it('Hindi question: इस महीने खाने पर कितना खर्च हुआ?', () => {
    expect(parse('इस महीने खाना पर कितना खर्च हुआ?', ctx)).toMatchObject({ kind: 'query', query: { q: 'spend', category: 'food' } })
  })
})

describe('everyday chat with people and typos', () => {
  it('Gujarati, Hindi and English "gave" is a loan to a new person, full name kept', () => {
    for (const text of ['7500 jignesh chhabhaya ne aapya', 'jignesh chhabhaya ne 7500 aapya', 'Jignesh Chhabhaya ko 7500 diye', 'gave 7500 to Jignesh Chhabhaya'])
      expect(one(text).draft, text).toMatchObject({ type: 'lend', amount: 750000, person: 'Jignesh Chhabhaya' })
    expect(one('jignesh bhai ne 500 aapi').draft).toMatchObject({ type: 'lend', person: 'Jignesh Bhai' })
  })

  it('"took from" is borrowing, or being paid back by someone who owes you', () => {
    expect(one('jignesh pase thi 2000 lidha').draft).toMatchObject({ type: 'borrow', amount: 200000, person: 'Jignesh' })
    expect(one('Suresh se 2000 liye').draft).toMatchObject({ type: 'borrow', person: 'Suresh' })
    // Ramesh owes ₹2,000
    expect(one('ramesh pasethi 500 lidha').draft).toMatchObject({ type: 'repay_in', amount: 50000, person: 'Ramesh' })
  })

  it('Hindi "ne" means the person did it', () => {
    // Ramesh gave you money: he was paying back
    expect(one('Ramesh ne 500 diye').draft).toMatchObject({ type: 'repay_in', person: 'Ramesh' })
    expect(one('Suresh ne 500 diye').draft).toMatchObject({ type: 'borrow', person: 'Suresh' })
  })

  it('giving more than you owe settles it and lends the rest', () => {
    // you owe Mahesh ₹1,000
    const { all } = one('Mahesh ne 3000 aapya')
    expect(all).toMatchObject([
      { type: 'repay_out', amount: 100000, person: 'Mahesh' },
      { type: 'lend', amount: 200000, person: 'Mahesh' },
    ])
  })

  it('a saved full name is found by its first name', () => {
    const c: ParseContext = { ...ctx, people: [...ctx.people, { name: 'Jignesh Chhabhaya', aliases: [], receivable: 0, payable: 0 }] }
    expect(one('jignesh ne 500 aapya', c).draft).toMatchObject({ type: 'lend', person: 'Jignesh Chhabhaya' })
  })

  it('category words with a typo', () => {
    for (const text of ['500 patrol', 'patrol 500', 'pertol 300', 'disel 2000', '500 ma patrol puravyu'])
      expect(one(text).draft, text).toMatchObject({ type: 'expense', category: 'fuel' })
    expect(one('groceris 800').draft).toMatchObject({ type: 'expense', category: 'groceries' })
  })

  it('a person whose name looks like a word is not taken as a typo', () => {
    // "Petra" is one letter from nothing, but a name next to "ne" is always a person
    expect(one('Petra ne 500 aapya').draft).toMatchObject({ type: 'lend', person: 'Petra' })
  })
})
