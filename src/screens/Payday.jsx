import React, { useState } from 'react'
import { useApp, Money, Seg, Bar, Totals, AddForm, CategorySelect, niceDate } from '../ui'
import { usePayday } from '../usePayday'
import { useSettle } from '../useSettle'
import { morph } from '../motion'
import { Hero } from './Now'
import { toPence, fromPence } from '../lib/money'
import { addMonth, draftBills, guessCategory, isDecided, leftovers, templateBillFor } from '../lib/payday'

const STATUS = { untouched: 'Not decided yet', sorted: 'Paid', pending: 'Paying later', skipped: 'Skipped, money kept aside' }
const top = () => document.querySelector('main')?.scrollTo(0, 0)
const same = (a, b) => toPence(a) === toPence(b)

function Income({ p }) {
  const { fmt, setPrefs } = useApp()
  const last = p.cycles[0]
  const [pay, setPay] = useState((p.session || last)?.paycheck || null)
  const [other, setOther] = useState(p.session?.otherIncome || 0)
  const [next, setNext] = useState(p.session ? p.nextPayday : addMonth(p.today))
  const [carry, setCarry] = useState([])
  const left = p.session ? [] : leftovers(last)
  const total = fromPence(toPence(pay) + toPence(other))
  const first = p.session?.date || p.today

  function submit() {
    if (p.session) {
      p.editSession(s => ({ ...s, paycheck: pay || 0, otherIncome: other || 0, totalIncome: total }))
      setPrefs({ nextPayday: next })
      p.setFlow({ step: 'plan' })
    } else {
      const from = niceDate(last?.date, { day: 'numeric', month: 'short' })
      p.begin({
        paycheck: pay || 0, otherIncome: other || 0, next,
        carried: left.filter(b => carry.includes(b.id)).map(b => ({ ...b, name: / \(from .+\)$/.test(b.name) ? b.name : `${b.name} (from ${from})` })),
      })
    }
    top()
  }

  return (
    <div className="stack">
      <h2 className="big">What came in?</h2>
      {!p.session && last && <p className="mute">Filled in from last payday. Change it if this one is different.</p>}
      <div className="card stack">
        <div className="line"><span className="mid">Pay</span><Money value={pay} onChange={setPay} label="Pay" width={180} /></div>
        <div className="line"><span className="mid">Other income</span><Money value={other} onChange={setOther} label="Other income" width={180} /></div>
        <label className="line"><span className="mid">Next payday</span><input className="txt" type="date" style={{ width: 180 }} min={first} value={next} onChange={e => setNext(e.target.value)} /></label>
        <div className="line" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}><strong>Total in</strong><span className="num strong" style={{ fontSize: 20 }}>{fmt(total)}</span></div>
      </div>
      {left.length > 0 && (
        <section className="tight">
          <h2 className="label">Left unpaid last payday</h2>
          <p className="mute small">Add any you still owe. If you kept the money for it, count that in Other income.</p>
          {left.map(b => {
            const on = carry.includes(b.id)
            return (
              <div className="item" key={b.id}>
                <span className="grow">{b.name}</span><span className="num strong">{fmt(b.actual)}</span>
                <button className="pill" aria-pressed={on} aria-label={`Add ${b.name}`} onClick={() => setCarry(on ? carry.filter(x => x !== b.id) : [...carry, b.id])}>{on ? 'Added' : 'Add'}</button>
              </div>
            )
          })}
        </section>
      )}
      {next <= first && <p className="bad small">Choose a next payday after {niceDate(first)}.</p>}
      <button className="pri" disabled={total <= 0 || !(next > first)} onClick={submit}>{p.session ? 'See the plan' : 'Draft my plan'}</button>
    </div>
  )
}

const why = (n, fmt) => n.kind === 'skipped' ? 'You left it out the last 2 times.'
  : n.kind === 'steady' ? `You paid ${fmt(n.high)} the last ${n.times} times, not your usual ${fmt(n.other)}.`
    : `It's been between ${fmt(n.low)} and ${fmt(n.high)} lately. This uses the highest, to be safe.`

/** The whole payday, filled in from what's usual and what really happened lately. */
function Plan({ p }) {
  const { fmt } = useApp()
  const { bills } = p.session
  const notes = draftBills(p.template, p.cycles).filter(d => d.note)
    .map(d => ({ ...d, mine: bills.find(b => templateBillFor(b, p.template)?.id === d.bill.id && !isDecided(b)) })).filter(d => d.mine)
  const flagged = new Set(notes.map(d => d.mine.id))
  const rest = bills.filter(b => !flagged.has(b.id))
  const debts = p.debts.filter(d => d.paid || d.planned)
  const to = step => { p.setFlow({ step }); top() }
  return (
    <div className="stack">
      <h2 className="big">Your plan is drafted</h2>
      <Hero p={p} />
      {notes.length > 0 && (
        <section className="stack s10">
          <h2 className="label">Worth a look</h2>
          {notes.map(({ bill, amount, note, mine }) => (
            <div className="card stack s10" key={bill.id}>
              <div className="line"><strong>{bill.name}</strong><span className="num strong">{fmt(mine.actual)}</span></div>
              <p className="mute small">{why(note, fmt)}</p>
              <Seg options={[['draft', note.kind === 'skipped' ? `Keep ${fmt(amount)}` : `Use ${fmt(amount)}`], ['other', note.kind === 'skipped' ? 'Leave it out' : `Use ${fmt(note.other)}`]]}
                value={same(mine.actual, amount) ? 'draft' : same(mine.actual, note.other) ? 'other' : null}
                onChange={k => p.setBill(mine.id, { actual: k === 'draft' ? amount : note.other })} />
            </div>
          ))}
        </section>
      )}
      {rest.length + debts.length > 0 && (
        <section className="tight">
          <h2 className="label">{notes.length ? 'Everything else' : 'Set aside'}</h2>
          {rest.map(b => <div className="item" key={b.id}><span className="grow">{b.name}</span><span className="num strong">{fmt(b.actual)}</span></div>)}
          {debts.map(d => <div className="item" key={d.debt.id}><div className="grow"><div>{d.debt.name}</div><div className="mute tiny">Debt payment</div></div><span className="num strong">{fmt(d.paid || d.planned)}</span></div>)}
        </section>
      )}
      <button className="pri" onClick={() => { p.agree(); top() }}>Looks right</button>
      <button className="sec" onClick={() => to('bills')}>Check each bill</button>
      <button className="qui" onClick={() => to('income')}>Back to income</button>
    </div>
  )
}

/** Change what a bill costs. If "Every payday" was chosen, the regular bill follows. */
function changeAmount(p, bill, regular, v) {
  const every = regular && !same(bill.actual, bill.budgeted) && same(regular.budgeted, bill.actual)
  p.setBill(bill.id, { actual: v })
  if (every) p.setTemplateBill(regular.id, { budgeted: v })
}

function OneBill({ p, idx, setIdx, finish }) {
  const { fmt } = useApp()
  const bill = p.session.bills[idx]
  const regular = templateBillFor(bill, p.template)
  const changed = regular && !same(bill.actual, bill.budgeted)
  const every = changed && same(regular.budgeted, bill.actual)
  const due = p.dueOf(bill)
  // The decided card slides away and the next one fades in (see bill-card in index.css).
  const decide = status => morph(() => {
    p.setBill(bill.id, { status })
    if (idx + 1 < p.session.bills.length) setIdx(idx + 1); else finish()
    top()
  })
  return (
    <>
      <div className="card stack s10" style={{ padding: '20px 22px', viewTransitionName: 'bill-card' }}>
        <div className="line small"><span className="strong acc">{regular ? bill.category : 'One-off'}</span><span className="mute">{due ? `Due ${niceDate(due)}` : STATUS[bill.status]}</span></div>
        <h2 style={{ fontSize: 26, fontWeight: 600, overflowWrap: 'anywhere' }}>{bill.name}</h2>
        <span className="mute small">Amount this payday (tap to change)</span>
        <Money key={bill.id} huge value={bill.actual} onChange={v => changeAmount(p, bill, regular, v)} label={`${bill.name}, amount this payday`} />
        <span className="mute small">{!regular ? 'This payday only' : changed ? `Usually ${fmt(bill.budgeted)}` : 'Your usual amount. Not due this time? Make it 0.'}</span>
        {changed && (
          <div className="stack s8" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <span className="strong small">Use this new amount</span>
            <Seg options={[['once', 'Just this payday'], ['every', 'Every payday']]} value={every ? 'every' : 'once'}
              onChange={k => p.setTemplateBill(regular.id, { budgeted: k === 'every' ? bill.actual : bill.budgeted })} />
          </div>
        )}
      </div>
      <button className="pri" onClick={() => decide('sorted')}>Paid {fmt(bill.actual)}</button>
      <div className="two">
        <button className="sec" onClick={() => decide('pending')}>Pay it later</button>
        <button className="sec" onClick={() => decide('skipped')}>Skip this time</button>
      </div>
      <div className="line">
        <button className="qui" onClick={() => { if (idx) setIdx(idx - 1); else p.setFlow({ step: 'plan' }); top() }}>Back</button>
        <span className="mute small">{p.money.safe < 0 ? `Short by ${fmt(-p.money.safe)}` : `Safe to spend ${fmt(p.money.safe)}`}</span>
      </div>
    </>
  )
}

function AllBills({ p, open, finish }) {
  const { say } = useApp()
  const dropBill = id => p.editSession(s => ({ ...s, bills: s.bills.filter(b => b.id !== id) }))
  return (
    <>
      {p.session.bills.length > 0 && (
        <div className="list">
          {p.session.bills.map((b, i) => (
            <div className="item" key={b.id}>
              <button className="plain grow" onClick={() => open(i)}><span className="mid">{b.name}</span><span className={`tiny ${b.status === 'sorted' ? 'good' : 'mute'}`}>{STATUS[b.status]}</span></button>
              <Money value={b.actual} label={`${b.name} amount`} onChange={v => changeAmount(p, b, templateBillFor(b, p.template), v)} />
            </div>
          ))}
        </div>
      )}
      <AddForm
        title="Add a one-off bill" button="Add to this payday" amountLabel="One-off bill amount"
        choice={{ guess: guessCategory, render: (v, set) => <CategorySelect value={v} onChange={set} /> }}
        onAdd={(name, amount, category) => {
          const id = crypto.randomUUID()
          p.editSession(s => ({ ...s, bills: [...s.bills, { id, name, category, budgeted: amount, actual: amount, status: 'untouched' }] }))
          say(`${name} added`, () => dropBill(id))
        }}
      />
      <button className="pri" onClick={finish}>{p.template.debts.length ? 'Next: debts' : 'See the result'}</button>
    </>
  )
}

function DebtStep({ p }) {
  const { fmt } = useApp()
  const to = step => { p.setFlow({ step }); top() }
  return (
    <div className="stack">
      <h2 className="big">Paying off debts</h2>
      <p className="mute">Set what you'll pay, then mark it once the money has gone. Until then it's set aside.</p>
      <div className="list">
        {p.debts.map(({ debt, paid, planned }) => {
          const amount = paid || planned
          const after = fromPence(Math.max(0, toPence(debt.startingBalance) - toPence(planned)))
          return (
            <div className="item" key={debt.id}>
              <div className="grow"><div className="mid">{debt.name}</div><div className="mute tiny">{fmt(after)} left after this</div></div>
              <Money value={amount} label={`${debt.name} payment`} width={112} onChange={v => paid ? p.payDebt(debt.id, v) : p.planDebt(debt.id, v)} />
              <button className={`pill${paid ? ' solid' : ''}`} aria-pressed={paid > 0} disabled={!amount} aria-label={`${debt.name} paid`}
                onClick={() => { p.planDebt(debt.id, amount); p.payDebt(debt.id, paid ? 0 : amount) }}>Paid</button>
            </div>
          )
        })}
      </div>
      <button className="pri" onClick={() => to('done')}>See the result</button>
      <button className="qui" onClick={() => to('bills')}>Back to bills</button>
    </div>
  )
}

function Done({ p, change }) {
  const { fmt, go } = useApp()
  const [closing, setClosing] = useState(false)
  const settle = useSettle(closing)
  const s = p.summary
  const open = p.session.bills.filter(b => !isDecided(b)).length
  const unpaid = leftovers(p.session).length
  return (
    <div className="stack" {...settle}>
      <h2 className="big">{open ? `${open} ${open === 1 ? 'bill' : 'bills'} still undecided` : 'Payday planned'}</h2>
      <Hero p={p} />
      <Totals rows={[
        ['Came in', fmt(s.income)],
        ['Bills paid', fmt(s.billsSorted)],
        ['Bills still to pay', fmt(fromPence(toPence(s.pending) + toPence(s.untouched)))],
        ...(s.skipped ? [['Skipped, kept aside', fmt(s.skipped)]] : []),
        ...(p.template.debts.length ? [['Debts paid', fmt(s.debtPaid)]] : []),
        ...(p.plannedDebt ? [['Debts still to pay', fmt(p.plannedDebt)]] : []),
      ]} />
      <button className="pri" onClick={() => go('now')}>Done</button>
      <button className="sec" onClick={change}>Change something</button>
      {closing ? (
        <div className="card stack s10">
          <strong>Close this payday?</strong>
          <p className="mute small">It moves to past paydays and can't be reopened.{unpaid > 0 && ` The next one will offer you the ${unpaid === 1 ? 'bill' : `${unpaid} bills`} you haven't paid.`}</p>
          <div className="pills">
            <button className="pill solid" onClick={() => { p.close(); top() }}>Close and start the next</button>
            <button className="pill" onClick={() => setClosing(false)}>Not yet</button>
          </div>
        </div>
      ) : <button className="qui" onClick={() => setClosing(true)}>Been paid again? Close this payday</button>}
    </div>
  )
}

export default function Payday() {
  const p = usePayday()
  const bills = p.session?.bills || []
  const n = bills.length
  const [view, setView] = useState('one')
  const [at, setAt] = useState(null)
  const idx = Math.min(at ?? Math.max(0, bills.findIndex(b => !isDecided(b))), Math.max(0, n - 1))
  const showAll = view === 'all' || !n
  const finish = () => { setAt(null); p.setFlow({ step: p.template.debts.length ? 'debts' : 'done' }); top() }
  const label = { income: 'Income', plan: 'Plan', bills: showAll ? `${n} ${n === 1 ? 'bill' : 'bills'}` : `Bill ${idx + 1} of ${n}`, debts: 'Debts', done: 'Finished' }[p.step]
  const pos = { income: 0, plan: 1, bills: 2 + idx, debts: 2 + n, done: 3 + n }[p.step]
  // A new step or a new bill: the buttons now under the finger wait a moment before they count.
  const settle = useSettle(`${p.session?.id}:${p.step}:${p.step === 'bills' ? (showAll ? 'all' : bills[idx]?.id) : ''}`)

  return (
    <div className="stack" {...settle}>
      <div className="stack s8">
        <div className="line small mute"><span>{niceDate(p.session?.date || p.today)}</span><span>{label}</span></div>
        <Bar thin value={pos / (n + 3) * 100} />
      </div>
      {p.step === 'income' && <Income key={p.session?.id || 'new'} p={p} />}
      {p.step === 'plan' && <Plan p={p} />}
      {p.step === 'bills' && (
        <>
          {n > 0 && <Seg options={[['one', 'One at a time'], ['all', 'All bills']]} value={view} onChange={setView} />}
          {showAll
            ? <AllBills p={p} finish={finish} open={i => { setAt(i); setView('one'); top() }} />
            : <OneBill p={p} idx={idx} setIdx={setAt} finish={finish} />}
        </>
      )}
      {p.step === 'debts' && <DebtStep p={p} />}
      {p.step === 'done' && <Done p={p} change={() => { setView('all'); p.setFlow({ step: 'bills' }); top() }} />}
    </div>
  )
}
