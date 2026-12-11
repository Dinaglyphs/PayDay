import { describe, it, expect, vi } from 'vitest'

const saved = []
vi.mock('./slips', () => ({ saveBlob: (blob, name) => saved.push({ blob, name }) }))
const { exportPdf } = await import('./exportPdf')
const { buildEverything } = await import('./exportXlsx')
const { makeMoney, searchCurrencies } = await import('./currency')

const cycle = {
  id: 'c', date: '2026-11-11', paycheck: 250000, otherIncome: 0, totalIncome: 250000,
  bills: [{ name: 'Ẹ̀kọ́ fees – term 1 🎓', category: 'Other', budgeted: 100, actual: 120, status: 'sorted' }],
  debtPayments: [{ debtId: 'd', debtName: 'Card', amountPaid: 50 }], debtSnapshots: [{ id: 'd', name: 'Card', balance: 10 }],
}

describe('exports', () => {
  it('makes a PDF for naira, cedi and names with accents or emoji', async () => {
    for (const [symbol, code] of [['£', 'GBP'], ['€', 'EUR'], ['₦', 'NGN'], ['GH₵', 'GHS']]) await exportPdf(cycle, symbol, code)
    expect(saved).toHaveLength(4)
    expect(saved[2].blob.size).toBeGreaterThan(1000)
    expect(saved[0].name).toBe('PayDay-2026-11-11.pdf')
  })
  it('puts everything in one workbook, with or without an open payday', () => {
    const data = { template: { bills: [{ name: 'Rent', category: 'Housing', budgeted: 1 }], debts: [] }, cycles: [cycle], activeSession: null }
    expect(buildEverything(data).SheetNames).toEqual(['Paydays', 'Bills', 'Debt payments', 'Regular bills', 'Debts'])
    expect(buildEverything({ ...data, activeSession: { ...cycle, id: 'a' } }).Sheets.Paydays.A3.v).toBe('2026-11-11')
  })
})

describe('currency', () => {
  it('formats with the local symbol and survives a bad code', () => {
    expect(makeMoney('NGN').fmt(1234.5)).toBe('₦1,234.50')
    expect(makeMoney('KES').fmt(5)).toContain('KSh')
    expect(makeMoney('GBP').fmt(-3)).toBe('−£3.00')
    expect(makeMoney('nonsense').fmt(1)).toBe('£1.00')
  })
  it('finds a currency by name or code and always lists the current one', () => {
    expect(searchCurrencies('naira', 'GBP')).toEqual(['NGN'])
    expect(searchCurrencies('', 'PLN')[0]).toBe('PLN')
  })
})
