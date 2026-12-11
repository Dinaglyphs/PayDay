import React, { useState } from 'react'
import { useApp, Bar, NavRow, Totals, niceDate, fullDate } from '../ui'
import { usePayday } from '../usePayday'
import { cycleSummary, periodTotals, toPence, fromPence } from '../lib/money'
import { extraSteps, monthsToClear, sortCycles, usualDebtPayment } from '../lib/payday'

const leftText = (fmt, n) => n < 0 ? `${fmt(-n)} short` : `${fmt(n)} left`
const monthsFromNow = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }

function DebtFree({ debts }) {
  const { fmt, short, go } = useApp()
  const [extra, setExtra] = useState(0)
  const owed = fromPence(debts.reduce((t, d) => t + toPence(d.balance), 0))
  const monthly = fromPence(debts.reduce((t, d) => t + toPence(d.payment), 0))
  const base = monthsToClear(debts)
  const months = monthsToClear(debts, extra)
  const unplanned = debts.filter(d => d.balance > 0 && !d.payment)
  const steps = extraSteps(monthly)
  const pick = steps.includes(extra) ? extra : 0

  if (!owed) return <div className="tight"><span className="mute small">Nothing owed</span><span className="num figure acc">Debt-free</span></div>
  return (
    <>
      <div className="tight">
        <span className="mute small">{months === null ? 'Debt-free date' : pick ? `Paying ${short(pick)} more, you're debt-free by` : "At this pace you're debt-free by"}</span>
        <span className="num figure acc">{months === null ? 'Not set yet' : monthsFromNow(months)}</span>
        <span className="mute small">{fmt(owed)} owed, paying {fmt(monthly)} a payday</span>
      </div>
      {unplanned.length > 0 && (
        <div className="card stack s10">
          <span>Say how much you pay towards {unplanned.map(d => d.name).join(', ')} to get a date.</span>
          <button className="sec" onClick={() => go('debts')}>Set payments</button>
        </div>
      )}
      {steps.length > 0 && months !== null && (
        <div className="card stack s10">
          <strong className="small">What if I paid a little more?</strong>
          <div className="pills">{[0, ...steps].map(v => <button key={v} className="pill" aria-pressed={pick === v} onClick={() => setExtra(v)}>{v ? `+${short(v)}` : 'As now'}</button>)}</div>
          <span className="mute small">
            {pick > 0 && base !== null && (base > months ? `That's ${base - months} ${base - months === 1 ? 'month' : 'months'} sooner. ` : "That isn't enough to move the date. ")}
            {pick > 0 && 'The extra goes to whichever debt would finish last. '}
            Assumes one payday a month and no interest, so a debt that charges interest will take longer.
          </span>
        </div>
      )}
    </>
  )
}

export function Progress() {
  const { fmt, go, prefs } = useApp()
  const { template, cycles } = usePayday()
  const [all, setAll] = useState(false)
  const debts = template.debts.map(d => ({ ...d, balance: d.startingBalance, payment: usualDebtPayment(d.id, prefs.debtPlan, cycles) }))
  const shown = all ? cycles : cycles.slice(0, 6)

  return (
    <div className="stack s20">
      {debts.length > 0 && <DebtFree debts={debts} />}
      <section className="stack">
        <div className="line"><h2 className="label">Debts</h2><button className="qui acc" onClick={() => go('debts')}>{debts.length ? 'Edit' : 'Add a debt'}</button></div>
        {debts.map(d => {
          const done = d.originalBalance > 0 ? Math.max(0, Math.round((1 - d.balance / d.originalBalance) * 100)) : 0
          return (
            <div className="stack s8" key={d.id}>
              <div className="line"><span className="mid grow">{d.name}</span><span className="num strong">{fmt(d.balance)}</span></div>
              <Bar value={done} />
              <span className="mute tiny">{done}% paid off{d.payment > 0 && `, usually ${fmt(d.payment)} a payday`}</span>
            </div>
          )
        })}
        {!debts.length && <p className="mute">No debts added.</p>}
      </section>
      <section className="tight">
        <h2 className="label">Past paydays</h2>
        {shown.map(c => <NavRow key={c.id} label={fullDate(c.date)} value={<span className="num strong">{leftText(fmt, cycleSummary(c).balance)}</span>} onClick={() => go('past', c.id)} />)}
        {!cycles.length && <p className="mute" style={{ padding: '10px 0' }}>Your first one shows up here once you close it.</p>}
        {cycles.length > 6 && !all && <button className="qui acc" onClick={() => setAll(true)}>Show all {cycles.length}</button>}
      </section>
      <div className="list">
        <NavRow label="Your year" onClick={() => go('year')} />
        <NavRow label="Payslips" onClick={() => go('payslips')} />
      </div>
    </div>
  )
}

const STATUS = { sorted: 'Paid', pending: 'Not paid', skipped: 'Skipped', untouched: 'Not decided' }

export function PastPayday() {
  const { data, id, fmt, symbol, code, say, update, back } = useApp()
  const [busy, setBusy] = useState(null)
  const [asking, setAsking] = useState(false)
  const c = data.cycles.find(x => x.id === id)
  if (!c) return <p className="mute">This payday has been deleted.</p>
  const s = cycleSummary(c)
  const unpaid = fromPence(toPence(s.pending) + toPence(s.skipped) + toPence(s.untouched))

  async function save(kind) {
    setBusy(kind)
    try {
      if (kind === 'pdf') await (await import('../lib/exportPdf')).exportPdf(c, symbol, code)
      else (await import('../lib/exportXlsx')).exportXlsx(c, symbol)
    } catch (e) { console.error(e); say("That file couldn't be made. Try again") }
    setBusy(null)
  }

  return (
    <div className="stack">
      <h2 className="big">{fullDate(c.date)}</h2>
      <Totals rows={[
        ['Came in', fmt(s.income)], ['Bills paid', fmt(s.billsSorted)], ['Debts paid', fmt(s.debtPaid)],
        [s.balance < 0 ? 'Short by' : 'Left over', fmt(Math.abs(s.balance))], ...(unpaid ? [['Of that, bills not paid', fmt(unpaid)]] : []),
      ]} />
      <div className="two">
        <button className="sec" disabled={!!busy} onClick={() => save('pdf')}>{busy === 'pdf' ? 'Saving' : 'Save as PDF'}</button>
        <button className="sec" disabled={!!busy} onClick={() => save('xlsx')}>{busy === 'xlsx' ? 'Saving' : 'Save as Excel'}</button>
      </div>
      <section className="tight">
        <h2 className="label">Every bill</h2>
        {c.bills.map(b => (
          <div className="item" key={b.id}>
            <div className="grow"><div>{b.name}</div><div className="mute tiny">{STATUS[b.status]}{toPence(b.actual) !== toPence(b.budgeted) && `, usually ${fmt(b.budgeted)}`}</div></div>
            <span className="num strong">{fmt(b.actual)}</span>
          </div>
        ))}
      </section>
      {c.debtPayments.length > 0 && (
        <section className="tight">
          <h2 className="label">Debt payments</h2>
          {c.debtPayments.map((d, i) => (
            <div className="item" key={i}>
              <div className="grow"><div>{d.debtName}</div>{c.debtSnapshots.filter(x => x.id === d.debtId).map(x => <div key={x.id} className="mute tiny">{fmt(x.balance)} owed afterwards</div>)}</div>
              <span className="num strong">{fmt(d.amountPaid)}</span>
            </div>
          ))}
        </section>
      )}
      {asking ? (
        <div className="card stack s10">
          <strong>Delete this payday?</strong>
          <p className="mute small">It's removed from your history for good. What you owe on debts doesn't change.</p>
          <div className="pills">
            <button className="pill bad" onClick={() => { back(); update(d => ({ cycles: d.cycles.filter(x => x.id !== id) })) }}>Delete it</button>
            <button className="pill" onClick={() => setAsking(false)}>Keep it</button>
          </div>
        </div>
      ) : <button className="qui" onClick={() => setAsking(true)}>Delete this payday</button>}
    </div>
  )
}

export function YearView() {
  const { data, fmt } = useApp()
  const cycles = sortCycles(data.cycles)
  const years = [...new Set(cycles.map(c => c.date.slice(0, 4)))]
  const [year, setYear] = useState(years[0])
  if (!cycles.length) return <p className="mute">Close your first payday and your year starts filling in.</p>

  const list = cycles.filter(c => c.date.startsWith(year)).map(c => ({ c, left: cycleSummary(c).balance }))
  const t = periodTotals(list.map(x => x.c))
  const total = fromPence(list.reduce((s, x) => s + toPence(x.left), 0))
  const most = Math.max(...list.map(x => Math.abs(x.left)), 1)
  const other = fromPence(list.reduce((s, x) => s + toPence(x.c.otherIncome), 0))
  const byLeft = [...list].sort((a, b) => a.left - b.left)
  const skipped = {}
  list.forEach(x => x.c.bills.filter(b => b.status === 'skipped').forEach(b => { skipped[b.name] = (skipped[b.name] || 0) + 1 }))
  const topSkip = Object.entries(skipped).sort((a, b) => b[1] - a[1])[0]
  const over = list.filter(x => x.c.bills.some(b => b.status === 'sorted' && toPence(b.actual) > toPence(b.budgeted))).length
  const day = x => niceDate(x.c.date, { day: 'numeric', month: 'short' })

  return (
    <div className="stack s20">
      {years.length > 1 && <select className="txt" aria-label="Year" value={year} onChange={e => setYear(e.target.value)}>{years.map(y => <option key={y}>{y}</option>)}</select>}
      <div className="tight"><span className="mute small">Left over across {list.length} {list.length === 1 ? 'payday' : 'paydays'} in {year}</span><span className="num figure">{fmt(total)}</span></div>
      <div className="card stack">
        {list.map(x => (
          <div className="stack s8" key={x.c.id}>
            <div className="line small"><span>{day(x)}</span><span className="num strong">{leftText(fmt, x.left)}</span></div>
            <Bar value={Math.abs(x.left) / most * 100} color={x.left < 0 ? 'var(--bad)' : undefined} />
          </div>
        ))}
      </div>
      <Totals rows={[
        ['Came in', fmt(t.income)], ...(other ? [['Of that, other income', fmt(other)]] : []),
        ['Went on bills', fmt(fromPence(toPence(t.confirmedOut) - toPence(t.debtPaid)))], ['Went on debts', fmt(t.debtPaid)],
        ['Average left over', fmt(t.averageBalance)],
        ...(list.length > 1 ? [['Best payday', day(byLeft.at(-1))], ['Tightest payday', day(byLeft[0])]] : []),
        ['Paydays a bill cost more than usual', over], ...(topSkip ? [['Skipped most', `${topSkip[0]} (${topSkip[1]})`]] : []),
      ]} />
    </div>
  )
}
