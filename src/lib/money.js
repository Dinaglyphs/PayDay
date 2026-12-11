// PayDay money engine — the ONLY place cycle and debt totals are calculated.
// Every screen, export and PDF must use these functions so numbers never drift.
// Internally all maths runs in integer pence to avoid floating-point errors
// (0.1 + 0.2 !== 0.3); results are returned in pounds for display.

export const toPence = v => Math.round((parseFloat(v) || 0) * 100)
export const fromPence = p => p / 100

const sumPence = (items, pick) => items.reduce((s, x) => s + toPence(pick(x)), 0)
// What a bill is expected to cost this time: the edited amount if there is one.
const expected = b => b.actual ?? b.budgeted
const billsWith = (bills, status) => bills.filter(b => b.status === status)

/**
 * Full summary of one pay cycle (closed cycle or active session).
 * - confirmedOut = sorted bills (actual amount) + debt payments
 * - pending      = pending bills at this payday's amount ("in motion")
 * - remaining    = income − confirmedOut − pending
 * - unallocated  = remaining − skipped bills (skipped money still owed)
 * - balance      = income − confirmedOut (what was actually left after paying)
 * - safeToSpend  = unallocated − untouched bills (money with no job yet)
 */
export function cycleSummary(cycle = {}) {
  const bills = cycle.bills || []
  const payments = cycle.debtPayments || []

  const income = cycle.totalIncome != null
    ? toPence(cycle.totalIncome)
    : toPence(cycle.paycheck) + toPence(cycle.otherIncome)
  const billsSorted = sumPence(billsWith(bills, 'sorted'), b => b.actual)
  const pending = sumPence(billsWith(bills, 'pending'), expected)
  const skipped = sumPence(billsWith(bills, 'skipped'), expected)
  const untouched = sumPence(billsWith(bills, 'untouched'), expected)
  const debtPaid = sumPence(payments, p => p.amountPaid)

  const confirmedOut = billsSorted + debtPaid
  const remaining = income - confirmedOut - pending
  const unallocated = remaining - skipped
  const balance = income - confirmedOut
  const safeToSpend = unallocated - untouched

  return {
    income: fromPence(income),
    billsSorted: fromPence(billsSorted),
    debtPaid: fromPence(debtPaid),
    confirmedOut: fromPence(confirmedOut),
    pending: fromPence(pending),
    skipped: fromPence(skipped),
    untouched: fromPence(untouched),
    remaining: fromPence(remaining),
    unallocated: fromPence(unallocated),
    balance: fromPence(balance),
    safeToSpend: fromPence(safeToSpend),
  }
}

/** Total paid towards one debt across closed cycles and the active session. */
export function debtPaidFromHistory(debtId, cycles = [], activeSession = null) {
  const all = [...cycles, ...(activeSession ? [activeSession] : [])]
  const pence = all.reduce(
    (s, c) => s + sumPence((c.debtPayments || []).filter(p => p.debtId === debtId), p => p.amountPaid),
    0
  )
  return fromPence(pence)
}

/**
 * Current balance of a debt. The Settings value is the source of truth,
 * unless recorded payments exceed the original balance — then it's cleared.
 */
export function currentDebtBalance(debt, paid) {
  const original = toPence(debt.originalBalance ?? debt.startingBalance)
  if (toPence(paid) > original) return 0
  return fromPence(toPence(debt.startingBalance))
}

/** Totals for a set of closed cycles (e.g. one year). */
export function periodTotals(cycles = []) {
  const sums = cycles.map(cycleSummary)
  const total = key => fromPence(sums.reduce((s, x) => s + toPence(x[key]), 0))
  return {
    income: total('income'),
    confirmedOut: total('confirmedOut'),
    debtPaid: total('debtPaid'),
    averageBalance: sums.length ? fromPence(Math.round(sums.reduce((s, x) => s + toPence(x.balance), 0) / sums.length)) : 0,
  }
}
