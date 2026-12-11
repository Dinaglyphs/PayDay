import { describe, it, expect } from 'vitest'
import { toPence, cycleSummary, debtPaidFromHistory, currentDebtBalance, periodTotals } from './money'

const cycle = {
  totalIncome: 2500,
  bills: [
    { status: 'sorted', budgeted: 820, actual: 820 },
    { status: 'sorted', budgeted: 45.5, actual: 47.99 },
    { status: 'pending', budgeted: 60, actual: 60 },
    { status: 'skipped', budgeted: 30, actual: 30 },
    { status: 'untouched', budgeted: 12.5, actual: 12.5 },
  ],
  debtPayments: [{ debtId: 'card', amountPaid: 150 }, { debtId: 'loan', amountPaid: 200.1 }],
}

describe('toPence', () => {
  it('handles decimals without float drift', () => {
    expect(toPence(0.1) + toPence(0.2)).toBe(30)
    expect(toPence('47.99')).toBe(4799)
  })
  it('treats junk and empty as zero', () => {
    expect(toPence('')).toBe(0)
    expect(toPence(undefined)).toBe(0)
    expect(toPence('abc')).toBe(0)
  })
})

describe('cycleSummary', () => {
  const s = cycleSummary(cycle)
  it('confirmed out includes sorted bills AND debt payments', () => {
    expect(s.billsSorted).toBe(867.99)
    expect(s.debtPaid).toBe(350.1)
    expect(s.confirmedOut).toBe(1218.09)
  })
  it('remaining subtracts pending bills', () => {
    expect(s.pending).toBe(60)
    expect(s.remaining).toBe(1221.91)
  })
  it('unallocated also subtracts skipped bills', () => {
    expect(s.skipped).toBe(30)
    expect(s.unallocated).toBe(1191.91)
  })
  it('balance is income minus confirmed out', () => {
    expect(s.balance).toBe(1281.91)
  })
  it('untouched bills are tracked but not subtracted from unallocated', () => {
    expect(s.untouched).toBe(12.5)
  })
  it('safe to spend also sets aside untouched bills', () => {
    expect(s.safeToSpend).toBe(1179.41)
  })
  it('works for an empty cycle', () => {
    expect(cycleSummary({})).toMatchObject({ income: 0, confirmedOut: 0, remaining: 0 })
  })
  it('falls back to paycheck + other income', () => {
    expect(cycleSummary({ paycheck: '1999.99', otherIncome: 0.01 }).income).toBe(2000)
  })
})

describe('debts', () => {
  const closed = [cycle, { debtPayments: [{ debtId: 'card', amountPaid: 100 }] }]
  const active = { debtPayments: [{ debtId: 'card', amountPaid: 25.25 }] }
  it('sums payments across closed cycles and the active session', () => {
    expect(debtPaidFromHistory('card', closed, active)).toBe(275.25)
    expect(debtPaidFromHistory('loan', closed, null)).toBe(200.1)
    expect(debtPaidFromHistory('none', closed, active)).toBe(0)
  })
  it('current balance is the settings value', () => {
    expect(currentDebtBalance({ startingBalance: 1200, originalBalance: 1500 }, 300)).toBe(1200)
  })
  it('a debt is cleared once payments exceed the original', () => {
    expect(currentDebtBalance({ startingBalance: 50, originalBalance: 500 }, 500.01)).toBe(0)
  })
})

describe('periodTotals', () => {
  it('totals income and spending including debt payments', () => {
    const t = periodTotals([cycle, cycle])
    expect(t.income).toBe(5000)
    expect(t.confirmedOut).toBe(2436.18)
    expect(t.averageBalance).toBe(1281.91)
  })
  it('handles no cycles', () => {
    expect(periodTotals([])).toEqual({ income: 0, confirmedOut: 0, debtPaid: 0, averageBalance: 0 })
  })
})
