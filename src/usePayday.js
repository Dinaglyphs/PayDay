import { useMemo } from 'react'
import { useApp } from './ui'
import { cycleSummary, toPence, fromPence } from './lib/money'
import * as P from './lib/payday'

/** Everything the screens need to know about the open payday, and every way to change it. */
export function usePayday() {
  const { data, prefs, update } = useApp()
  const { activeSession: session, template } = data
  const today = P.isoDay(new Date())
  const cycles = useMemo(() => P.sortCycles(data.cycles), [data.cycles])
  const flow = session && prefs.flow?.cycleId === session.id ? prefs.flow : null
  // A payday begun before this version has no saved step, so work it out.
  const step = !session ? 'income' : flow?.step || (session.bills.some(b => !P.isDecided(b)) ? 'bills' : 'done')

  const debts = session ? P.plannedDebtPayments({ template, session, cycles, plan: prefs.debtPlan, overrides: flow?.debts }) : []
  const plannedDebt = fromPence(debts.reduce((t, d) => t + toPence(d.planned), 0))
  const start = session?.date || today
  const nextPayday = prefs.nextPayday > start ? prefs.nextPayday : P.addMonth(start)

  const editSession = fn => update(d => ({ activeSession: fn(d.activeSession) }))
  const setFlow = change => update(d => {
    const cycleId = d.activeSession.id
    const old = d.preferences.flow?.cycleId === cycleId ? d.preferences.flow : { cycleId }
    return { preferences: { ...d.preferences, flow: { ...old, ...change } } }
  })

  return {
    session, template, cycles, today, step, debts, plannedDebt, nextPayday, setFlow, editSession,
    summary: session && cycleSummary(session),
    money: session && P.spendable({ session, plannedDebt, nextPayday, today }),
    dueOf: bill => P.nextDue(session.date, prefs.billDue?.[P.templateBillFor(bill, template)?.id]),
    setBill: (id, change) => editSession(s => ({ ...s, bills: s.bills.map(b => b.id === id ? { ...b, ...change } : b) })),
    setTemplateBill: (id, change) => update(d => ({ template: { ...d.template, bills: d.template.bills.map(b => b.id === id ? { ...b, ...change } : b) } })),
    payDebt: (id, amount) => update(d => {
      const r = P.setDebtPaid({ template: d.template, session: d.activeSession }, id, amount)
      return { template: r.template, activeSession: r.session }
    }),
    planDebt: (id, amount) => setFlow({ debts: { ...flow?.debts, [id]: amount } }),
    begin: ({ paycheck, otherIncome, next, carried }) => update(d => {
      const s = P.startSession({ template: d.template, paycheck, otherIncome, date: today, cycles: d.cycles, newId: () => crypto.randomUUID() })
      s.bills.push(...carried.map(b => ({ id: crypto.randomUUID(), name: b.name, category: b.category, budgeted: b.actual, actual: b.actual, status: 'untouched' })))
      return { activeSession: s, preferences: { ...d.preferences, nextPayday: next, flow: { cycleId: s.id, step: 'plan' } } }
    }),
    // Agreeing the plan means every bill still undecided is one to pay later.
    agree: () => update(d => ({
      activeSession: { ...d.activeSession, bills: d.activeSession.bills.map(b => P.isDecided(b) ? b : { ...b, status: 'pending' }) },
      preferences: { ...d.preferences, flow: { ...d.preferences.flow, cycleId: d.activeSession.id, step: 'done' } },
    })),
    close: () => update(d => ({
      cycles: [{ ...d.activeSession, status: 'closed', closedAt: new Date().toISOString() }, ...(d.cycles || [])],
      activeSession: null, preferences: { ...d.preferences, flow: null },
    })),
  }
}
