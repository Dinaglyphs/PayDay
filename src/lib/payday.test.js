import { describe, it, expect } from 'vitest'
import * as P from './payday'
import { cycleSummary } from './money'

let n = 0
const newId = () => `id${++n}`
const template = {
  bills: [{ id: 'rent', name: 'Rent', budgeted: 800, category: 'Housing' }, { id: 'phone', name: 'Phone', budgeted: 15, category: 'Utilities' }],
  debts: [{ id: 'card', name: 'Card', startingBalance: 100, originalBalance: 400 }],
}
const start = () => P.startSession({ template, paycheck: 2000, otherIncome: 0.5, date: '2026-12-11', newId })

describe('bills', () => {
  it('a session bill finds its regular bill after a rename', () => {
    const s = start()
    const renamed = { ...template, bills: template.bills.map(b => b.id === 'phone' ? { ...b, name: 'Mobile' } : b) }
    expect(P.templateBillFor(s.bills[1], renamed).name).toBe('Mobile')
  })
  it('older sessions still match by name, one-offs match nothing', () => {
    expect(P.templateBillFor({ id: 'old-uuid', name: 'Rent' }, template).id).toBe('rent')
    expect(P.templateBillFor({ id: 'x', name: 'Car repair' }, template)).toBe(null)
  })
  it('changing a bill that is not paid yet moves safe to spend', () => {
    const s = start()
    expect(cycleSummary(s).safeToSpend).toBe(1185.5)
    s.bills[1] = { ...s.bills[1], actual: 25 }
    for (const status of ['untouched', 'pending', 'skipped', 'sorted']) {
      s.bills[1] = { ...s.bills[1], status }
      expect(cycleSummary(s).safeToSpend).toBe(1175.5)
    }
  })
  it('leftovers are the unpaid bills with a cost', () => {
    expect(P.leftovers({ bills: [{ status: 'sorted', actual: 5 }, { status: 'skipped', actual: 30 }, { status: 'pending', actual: 0 }] })).toHaveLength(1)
  })
})

describe('debts', () => {
  it('paying, changing and undoing ends where it began', () => {
    const at0 = { template, session: start() }
    const a = P.setDebtPaid(at0, 'card', 60)
    expect(a.template.debts[0].startingBalance).toBe(40)
    expect(a.session.debtSnapshots[0].balance).toBe(40)
    const b = P.setDebtPaid(a, 'card', 20)
    expect(b.template.debts[0].startingBalance).toBe(80)
    const c = P.setDebtPaid(b, 'card', 0)
    expect(c.template.debts[0].startingBalance).toBe(100)
    expect(c.session.debtPayments).toEqual([])
  })
  it('never pays more than is owed', () => {
    const a = P.setDebtPaid({ template, session: start() }, 'card', 500)
    expect(a.session.debtPayments[0].amountPaid).toBe(100)
    expect(P.setDebtPaid(a, 'card', 0).template.debts[0].startingBalance).toBe(100)
  })
  it('a planned payment is the usual one until it is paid', () => {
    const args = { template, session: start(), cycles: [], plan: { card: 30 } }
    expect(P.plannedDebtPayments(args)[0].planned).toBe(30)
    expect(P.plannedDebtPayments({ ...args, overrides: { card: 0 } })[0].planned).toBe(0)
    expect(P.plannedDebtPayments({ ...args, plan: {} })[0].planned).toBe(0)
    const paid = P.setDebtPaid(args, 'card', 30)
    expect(P.plannedDebtPayments({ ...args, ...paid })[0]).toMatchObject({ paid: 30, planned: 0 })
  })
})

describe('spendable', () => {
  const session = { date: '2026-12-11', totalIncome: 310, bills: [] }
  it('the daily figure does not climb as the month runs out', () => {
    const day = today => P.spendable({ session, nextPayday: '2027-01-11', today })
    expect(day('2026-12-11')).toMatchObject({ days: 31, daily: 10, shouldHaveLeft: 310 })
    expect(day('2027-01-01')).toMatchObject({ daily: 10, shouldHaveLeft: 100 })
    expect(day('2027-03-01')).toMatchObject({ daily: 10, shouldHaveLeft: 0 })
  })
  it('handles being short and a next payday in the past', () => {
    expect(P.spendable({ session, plannedDebt: 400, nextPayday: '2026-12-01', today: '2026-12-11' })).toMatchObject({ safe: -90, daily: 0, days: 1 })
  })
})

describe('debt-free date', () => {
  it('waits for the slowest debt instead of averaging them', () => {
    const debts = [{ balance: 2180, payment: 150 }, { balance: 3960, payment: 220 }, { balance: 640, payment: 80 }]
    expect(P.monthsToClear(debts)).toBe(18)            // 6,780 / 450 would claim 16
    expect(P.monthsToClear(debts, 100)).toBeLessThan(18)
  })
  it('is honest when there is no end date', () => {
    expect(P.monthsToClear([{ balance: 100, payment: 0 }])).toBe(null)
    expect(P.monthsToClear([{ balance: 100, payment: 0 }], 25)).toBe(4)
    expect(P.monthsToClear([])).toBe(0)
  })
  it('suggests extra amounts that fit the currency', () => {
    expect(P.extraSteps(450)).toEqual([40, 100, 200])
    expect(P.extraSteps(150000)).toEqual([15000, 40000, 75000])
    expect(P.extraSteps(0)).toEqual([])
  })
})

describe('dates and alerts', () => {
  it('month ends and year ends', () => {
    expect(P.addMonth('2027-01-31')).toBe('2027-02-28')
    expect(P.addMonth('2026-12-11')).toBe('2027-01-11')
    expect(P.nextDue('2026-12-11', 1)).toBe('2027-01-01')
    expect(P.nextDue('2026-12-11', 14)).toBe('2026-12-14')
    expect(P.nextDue('2027-02-01', 31)).toBe('2027-02-28')
  })
  it('flags a phone bill rise but not extra savings', () => {
    const last = { date: '2026-11-11', bills: [{ name: 'Phone', status: 'sorted', actual: 15 }, { name: 'Ajo', status: 'sorted', actual: 50 }] }
    const now = { bills: [{ id: 1, name: 'Phone', category: 'Utilities', actual: 18 }, { id: 2, name: 'Ajo', category: 'Savings', actual: 80 }] }
    expect(P.priceRises(now, [last])).toEqual([{ id: 1, name: 'Phone', from: 15, to: 18, rise: 3 }])
  })
  it('guesses categories', () => {
    expect(P.guessCategory('Council tax')).toBe('Housing')
    expect(P.guessCategory('Mobile phone')).toBe('Utilities')
    expect(P.guessCategory('Barber')).toBe('Other')
  })
})

describe('autopilot', () => {
  const template = { bills: [{ id: 't', name: 'Power', budgeted: 50 }], debts: [] }
  const past = (...list) => list.map(([actual, status = 'sorted', budgeted = 50], i) => ({ date: `2026-0${9 - i}-01`, bills: [{ id: `x${i}~t`, name: 'Old name', budgeted, actual, status }] }))
  const one = cycles => P.draftBills(template, cycles)[0]
  it('says nothing without a pattern', () => {
    expect(one([])).toMatchObject({ amount: 50, note: null })
    expect(one(past([60]))).toMatchObject({ amount: 50, note: null })
    expect(one(past([50], [50], [50]))).toMatchObject({ amount: 50, note: null })
    expect(one(past([60], [60, 'pending']))).toMatchObject({ amount: 50, note: null })
  })
  it('uses what was really paid, and the highest when it varies', () => {
    expect(one(past([60], [60]))).toMatchObject({ amount: 60, note: { kind: 'steady', other: 50, times: 2 } })
    expect(one(past([41], [62], [55]))).toMatchObject({ amount: 62, note: { kind: 'varies', low: 41, high: 62 } })
  })
  it('keeps money aside for a skipped bill unless told otherwise', () => {
    expect(one(past([50, 'skipped'], [50, 'skipped']))).toMatchObject({ amount: 50, note: { kind: 'skipped', other: 0 } })
    expect(one(past([0, 'pending'], [50, 'skipped']))).toMatchObject({ amount: 50, note: { kind: 'skipped', other: 0 } })
  })
  it("never overrides a usual amount that was changed since", () => {
    expect(one(past([40, 'sorted', 40], [40, 'sorted', 40]))).toMatchObject({ amount: 50, note: null })
  })
  it('a new payday starts on the drafted amount', () => {
    const s = P.startSession({ template, paycheck: 100, otherIncome: 0, date: '2026-12-11', newId: () => 'n', cycles: past([60], [60]) })
    expect(s.bills[0]).toMatchObject({ budgeted: 50, actual: 60, status: 'untouched' })
  })
})
