import React, { useState } from 'react'
import { useApp, niceDate } from '../ui'
import { usePayday } from '../usePayday'
import { useSettle } from '../useSettle'
import { priceRises } from '../lib/payday'
import { cycleSummary } from '../lib/money'

export function Hero({ p }) {
  const { fmt } = useApp()
  const { safe, daily, days, gone, shouldHaveLeft } = p.money
  const text = fmt(Math.abs(safe))
  return (
    <div className="hero">
      <span className="mute">{safe < 0 ? 'Short this payday by' : `Safe to spend until ${niceDate(p.nextPayday)}`}</span>
      <span className={`num${text.length > 9 ? ' long' : ''}`}>{text}</span>
      <span className="mute">
        {safe < 0 ? 'Lower a bill or a debt payment to close the gap.' : `About ${fmt(daily)} a day for ${days} ${days === 1 ? 'day' : 'days'}.`}
        {safe > 0 && gone > 0 && ` On that pace you'd have ${fmt(shouldHaveLeft)} of it left today.`}
      </span>
    </div>
  )
}

function PriceRise({ p }) {
  const { fmt, prefs, setPrefs, say } = useApp()
  const [open, setOpen] = useState(false)
  const hidden = prefs.hiddenRises || []
  const key = r => `${p.session.id}:${r.name}`
  const r = priceRises(p.session, p.cycles).find(x => !hidden.includes(key(x)))
  if (!r) return null
  const message = `Hi, my price has gone from ${fmt(r.from)} to ${fmt(r.to)}. Please explain the increase and tell me what you can offer me to stay.`
  const copy = () => navigator.clipboard.writeText(message).then(() => say('Message copied'), () => say("Couldn't copy it. Select the text instead"))
  return (
    <div className="warn stack s8">
      <strong>{r.name} went up {fmt(r.rise)}</strong>
      <span className="small">It was {fmt(r.from)} last payday and is {fmt(r.to)} now.</span>
      {open && <blockquote>{message}</blockquote>}
      <div className="pills">
        <button className="pill solid" onClick={open ? copy : () => setOpen(true)}>{open ? 'Copy message' : 'Draft a message'}</button>
        <button className="pill" onClick={() => { setOpen(false); setPrefs({ hiddenRises: [...hidden, key(r)].slice(-40) }) }}>Dismiss</button>
      </div>
    </div>
  )
}

function NothingOpen({ last }) {
  const { fmt, go } = useApp()
  return (
    <div className="stack">
      <div className="card stack s10">
        <h2 className="big">Been paid?</h2>
        <p className="mute">Put in what came in and your plan is drafted for you. Check it, and see what's yours to spend.</p>
        <button className="pri" onClick={() => go('payday')}>Plan this payday</button>
      </div>
      {last && (
        <div className="list">
          <button className="row" onClick={() => go('past', last.id)}><span>Last payday, {niceDate(last.date)}</span><span className="num strong">{fmt(cycleSummary(last).balance)} left</span></button>
        </div>
      )}
    </div>
  )
}

export default function Now() {
  const { fmt, go, say } = useApp()
  const p = usePayday()
  const rows = p.session ? [...p.session.bills.map(b => b.id + b.status), ...p.debts.map(d => d.debt.id + d.planned)].join() : ''
  // When a row goes, the next one moves up under the finger, so it waits a moment before it counts.
  const settle = useSettle(rows)
  if (!p.session) return <NothingOpen last={p.cycles[0]} />

  const toPay = [
    ...p.session.bills.filter(b => b.status === 'untouched' || b.status === 'pending').map(b => ({
      id: b.id, name: b.name, amount: b.actual, due: p.dueOf(b),
      pay: () => { p.setBill(b.id, { status: 'sorted' }); say(`${b.name} marked as paid`, () => p.setBill(b.id, { status: b.status })) },
    })),
    ...p.debts.filter(d => d.planned > 0).map(d => ({
      id: d.debt.id, name: d.debt.name, amount: d.planned, debt: true,
      pay: () => { p.payDebt(d.debt.id, d.planned); say(`${d.debt.name} payment recorded`, () => p.payDebt(d.debt.id, 0)) },
    })),
  ].filter(x => x.amount > 0).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))
  const when = x => x.debt ? 'Debt payment' : !x.due ? null : x.due < p.today ? `Was due ${niceDate(x.due)}` : x.due === p.today ? 'Due today' : `Due ${niceDate(x.due)}`

  return (
    <div className="stack s20">
      <Hero p={p} />
      {p.step !== 'done' ? (
        <div className="card stack s10">
          <strong>Your payday isn't finished</strong>
          <p className="mute small">Anything you haven't checked yet is set aside at its usual cost.</p>
          <button className="pri" onClick={() => go('payday')}>Continue</button>
        </div>
      ) : p.today >= p.nextPayday && (
        <div className="card stack s10">
          <strong>It's payday again</strong>
          <p className="mute small">Close this one, then plan the next.</p>
          <button className="pri" onClick={() => go('payday')}>Go to payday</button>
        </div>
      )}
      <PriceRise p={p} />
      <section className="tight" {...settle}>
        <h2 className="label">Still to pay</h2>
        {toPay.map(x => (
          <div className="item" key={x.id}>
            <div className="grow">
              <div className="mid">{x.name}</div>
              {when(x) && <div className={`tiny ${x.due < p.today ? 'bad' : 'mute'}`}>{when(x)}</div>}
            </div>
            <span className="num strong">{fmt(x.amount)}</span>
            <button className="pill" onClick={x.pay} aria-label={`Mark ${x.name} as paid`}>Mark paid</button>
          </div>
        ))}
        {!toPay.length && <p className="mute" style={{ padding: '10px 0' }}>Nothing left to pay this payday.</p>}
      </section>
    </div>
  )
}
