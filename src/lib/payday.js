// Rules for running a payday. Pure functions: no React, no database.
// Totals always come from money.js.
import { toPence, fromPence, cycleSummary } from './money'

export const CATEGORIES = ['Housing', 'Utilities', 'Debt repayment', 'Transport', 'Food & living', 'Savings', 'Personal', 'Other']
export const DEBT_TYPES = ['Credit card', 'Loan', 'Overdraft', 'Personal']

const RULES = [
  [/rent|mortgage|council tax/, 'Housing'],
  [/water|electric|energy|\bgas\b|broadband|internet|phone|mobile|utility|tv licence/, 'Utilities'],
  [/loan|credit|\bcard\b|debt|klarna/, 'Debt repayment'],
  [/train|\bbus\b|fuel|petrol|transport|travel|\bcar\b|tube|rail/, 'Transport'],
  [/food|grocer|supermarket|coffee|lunch|dinner/, 'Food & living'],
  [/\bajo\b|saving|pension|\bisa\b/, 'Savings'],
  [/gym|netflix|spotify|amazon|subscription|streaming/, 'Personal'],
]
export const guessCategory = name => (RULES.find(([re]) => re.test(name.toLowerCase())) || [null, 'Other'])[1]

// ── Dates (plain YYYY-MM-DD strings, so time zones can't shift a day) ────────
const pad = n => String(n).padStart(2, '0')
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
const monthDay = (y, m, day) => `${y}-${pad(m)}-${pad(Math.min(day, new Date(y, m, 0).getDate()))}`
export function addMonth(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return m === 12 ? monthDay(y + 1, 1, d) : monthDay(y, m + 1, d)
}
/** First time a "day of the month" comes round on or after a date. */
export function nextDue(fromIso, day) {
  if (!day) return null
  const [y, m] = fromIso.split('-').map(Number)
  const here = monthDay(y, m, day)
  if (here >= fromIso) return here
  return m === 12 ? monthDay(y + 1, 1, day) : monthDay(y, m + 1, day)
}

// ── Bills ────────────────────────────────────────────────────────────────────
// The regular bill's id is kept inside the session bill's id ("<uuid>~<template id>").
// The database has no column for it, and matching on name breaks when a bill is renamed.
export function templateBillFor(bill, template) {
  const bills = template?.bills || []
  const tid = bill.templateId || String(bill.id).split('~')[1]
  if (tid) return bills.find(b => b.id === tid) || null
  return bills.find(b => b.name === bill.name) || null
}

export const isDecided = b => b.status !== 'untouched'
export const isUnpaid = b => b.status !== 'sorted'

export function startSession({ template, paycheck, otherIncome, date, newId, cycles = [] }) {
  const draft = new Map(draftBills(template, cycles).map(d => [d.bill.id, d.amount]))
  return {
    id: newId(), date, status: 'open',
    paycheck, otherIncome, totalIncome: fromPence(toPence(paycheck) + toPence(otherIncome)),
    bills: (template.bills || []).map(b => ({
      id: `${newId()}~${b.id}`, name: b.name, category: b.category,
      budgeted: b.budgeted, actual: draft.get(b.id), status: 'untouched',
    })),
    debtSnapshots: (template.debts || []).map(d => ({ id: d.id, name: d.name, balance: d.startingBalance })),
    debtPayments: [],
  }
}

/** Bills left unpaid when the last payday closed. The person decides whether to bring them over. */
export function leftovers(lastCycle) {
  return (lastCycle?.bills || []).filter(b => isUnpaid(b) && toPence(b.actual ?? b.budgeted) > 0)
}

// ── Autopilot ────────────────────────────────────────────────────────────────
/**
 * Suggest an amount for each regular bill from what really happened lately.
 * Only speaks up when the last few paydays disagree with the usual amount, and
 * never overrides a usual amount the person has changed since.
 */
export function draftBills(template, cycles) {
  const recent = sortCycles(cycles).slice(0, 3)
  return (template?.bills || []).map(bill => {
    const past = recent.map(c => c.bills.find(b => templateBillFor(b, template)?.id === bill.id)).filter(Boolean)
    const usual = bill.budgeted, plain = { bill, amount: usual, note: null }
    if (past.length < 2 || toPence(past[0].budgeted) !== toPence(usual)) return plain
    const leftOut = b => b.status === 'skipped' || toPence(b.actual) === 0
    if (leftOut(past[0]) && leftOut(past[1])) return { ...plain, note: { kind: 'skipped', other: 0 } }
    const paid = past.filter(b => b.status === 'sorted' && toPence(b.actual) > 0).map(b => b.actual)
    if (paid.length < 2) return plain
    const low = Math.min(...paid), high = Math.max(...paid)
    if (toPence(high) === toPence(usual)) return plain
    return { bill, amount: high, note: { kind: toPence(low) === toPence(high) ? 'steady' : 'varies', other: usual, low, high, times: paid.length } }
  })
}

export const sortCycles = cycles => [...(cycles || [])].sort((a, b) =>
  (b.date || '').localeCompare(a.date || '') || (b.closedAt || '').localeCompare(a.closedAt || ''))

// ── Debts ────────────────────────────────────────────────────────────────────
export const paidOnDebt = (session, debtId) =>
  (session?.debtPayments || []).find(p => p.debtId === debtId)?.amountPaid || 0

/** Usual payment: what the person set, else what they paid last time, else nothing. */
export function usualDebtPayment(debtId, plan = {}, cycles = []) {
  if (plan[debtId] != null) return plan[debtId]
  const last = sortCycles(cycles).find(c => paidOnDebt(c, debtId) > 0)
  return last ? paidOnDebt(last, debtId) : 0
}

/**
 * Set the total paid on a debt this payday. Balance, snapshot and payment move
 * together, and a payment can never be more than is owed, so undo is exact.
 */
export function setDebtPaid({ template, session }, debtId, amount) {
  const debt = template.debts.find(d => d.id === debtId)
  if (!debt) return { template, session }
  const before = toPence(paidOnDebt(session, debtId))
  const opening = toPence(debt.startingBalance) + before
  const paid = Math.min(Math.max(0, toPence(amount)), opening)
  const balance = fromPence(opening - paid)
  const others = (session.debtPayments || []).filter(p => p.debtId !== debtId)
  const snaps = session.debtSnapshots || []
  return {
    template: { ...template, debts: template.debts.map(d => d.id === debtId ? { ...d, startingBalance: balance } : d) },
    session: {
      ...session,
      debtPayments: paid > 0 ? [...others, { debtId, debtName: debt.name, amountPaid: fromPence(paid) }] : others,
      debtSnapshots: snaps.some(s => s.id === debtId)
        ? snaps.map(s => s.id === debtId ? { ...s, balance } : s)
        : [...snaps, { id: debtId, name: debt.name, balance }],
    },
  }
}

/** Debt payments still to make this payday, capped at what is owed. */
export function plannedDebtPayments({ template, session, cycles, plan, overrides = {} }) {
  return (template.debts || []).map(d => {
    const paid = paidOnDebt(session, d.id)
    const usual = overrides[d.id] ?? usualDebtPayment(d.id, plan, cycles)
    return { debt: d, paid, planned: paid > 0 ? 0 : fromPence(Math.min(toPence(usual), toPence(d.startingBalance))) }
  })
}

// ── The main number ──────────────────────────────────────────────────────────
/**
 * safe  = income less everything paid, planned, postponed or skipped.
 * daily = safe spread over the WHOLE payday. The app doesn't see day-to-day
 *         spending, so dividing by the days left would make the daily figure
 *         climb as the month runs out, which is exactly backwards.
 * shouldHaveLeft = what a steady spender would have left this morning.
 */
export function spendable({ session, plannedDebt = 0, nextPayday, today }) {
  const safe = fromPence(toPence(cycleSummary(session).safeToSpend) - toPence(plannedDebt))
  const days = Math.max(1, daysBetween(session.date, nextPayday) || 1)
  const gone = Math.min(days, Math.max(0, daysBetween(session.date, today)))
  const dailyP = safe > 0 ? Math.floor(toPence(safe) / days) : 0
  return { safe, days, gone, daily: fromPence(dailyP), shouldHaveLeft: safe > 0 ? fromPence(toPence(safe) - dailyP * gone) : 0 }
}

// ── Debt-free date ───────────────────────────────────────────────────────────
/**
 * Months until every debt is clear, paying each one its own amount. The extra
 * goes to whichever debt would finish last. Payments freed up by a cleared debt
 * are NOT assumed to roll over. Interest is ignored. null = never at this pace.
 */
export function monthsToClear(debts, extra = 0) {
  const list = debts.map(d => ({ bal: toPence(d.balance), pay: toPence(d.payment) })).filter(d => d.bal > 0)
  if (!list.length) return 0
  const left = d => d.pay > 0 ? d.bal / d.pay : Infinity
  for (let month = 1; month <= 1200; month++) {
    let pot = toPence(extra)
    while (pot > 0) {
      const slowest = list.filter(d => d.bal > 0).sort((a, b) => left(b) - left(a))[0]
      if (!slowest) break
      const use = Math.min(pot, slowest.bal)
      slowest.bal -= use
      pot -= use
    }
    list.forEach(d => { d.bal = Math.max(0, d.bal - d.pay) })
    if (list.every(d => d.bal === 0)) return month
  }
  return null
}

/** Round "what if" amounts that suit the size of the payments (works for £ and ₦ alike). */
export function extraSteps(monthly) {
  if (!(monthly > 0)) return []
  const nice = v => { const m = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map(k => k * m).reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a) }
  return [...new Set([0.1, 0.25, 0.5].map(k => nice(monthly * k)))].filter(v => v >= 1)
}

// ── Price rises ──────────────────────────────────────────────────────────────
const CONTRACTS = ['Utilities', 'Personal', 'Transport', 'Housing']
/** Bills that cost more than last payday. Savings, debts and food go up by choice, so they're left out. */
export function priceRises(session, cycles) {
  const last = sortCycles(cycles)[0]
  if (!session || !last) return []
  return session.bills
    .filter(b => CONTRACTS.includes(b.category))
    .map(b => {
      const was = last.bills.find(x => x.name === b.name && x.status === 'sorted')
      return was && { id: b.id, name: b.name, from: was.actual, to: b.actual, rise: fromPence(toPence(b.actual) - toPence(was.actual)) }
    })
    .filter(r => r && r.rise > 0 && r.from > 0)
    .sort((a, b) => b.rise - a.rise)
}
