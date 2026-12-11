import React, { useState } from 'react'
import { useApp, Money, AddForm } from '../ui'
import { CurrencyList } from './Settings'
import { guessCategory } from '../lib/payday'

const USUAL = ['Rent or mortgage', 'Council tax', 'Energy', 'Water', 'Broadband', 'Mobile phone', 'Groceries', 'Transport', 'Savings']

export default function Setup() {
  const { update, code, setPrefs, signOut, go } = useApp()
  const [step, setStep] = useState(0)
  const [bills, setBills] = useState(() => USUAL.map(name => ({ id: crypto.randomUUID(), name, budgeted: null })))
  const [debts, setDebts] = useState([])
  const move = n => { setStep(n); window.scrollTo(0, 0) }

  function finish() {
    update(d => ({
      // Only bills with an amount are kept, so nobody has to delete the ones they don't have.
      template: { bills: bills.filter(b => b.budgeted > 0).map(b => ({ ...b, category: guessCategory(b.name) })), debts },
      preferences: { ...d.preferences, currency: code, setupDone: true, hasSeenWelcome: true },
    }))
    go('payday')
  }

  return (
    <div className="solo">
      <div className="line mute small"><span>PayDay</span><span>Step {step + 1} of 3</span></div>
      {step === 0 && <>
        <h1 className="big">What currency are you paid in?</h1>
        <CurrencyList code={code} onPick={c => setPrefs({ currency: c })} />
        <button className="pri" onClick={() => move(1)}>Next: your bills</button>
        <button className="qui" onClick={signOut}>Sign out</button>
      </>}
      {step === 1 && <>
        <h1 className="big">What do you pay every month?</h1>
        <p className="mute">Fill in the ones you have and leave the rest empty. You can change all of this later.</p>
        <div className="list">
          {bills.map(b => <div className="item" key={b.id}><span className="grow">{b.name}</span><Money value={b.budgeted} label={`${b.name} amount`} onChange={v => setBills(l => l.map(x => x.id === b.id ? { ...x, budgeted: v } : x))} /></div>)}
        </div>
        <AddForm title="Add another bill" button="Add bill" amountLabel="Bill amount" onAdd={(name, budgeted) => setBills(l => [...l, { id: crypto.randomUUID(), name, budgeted }])} />
        <button className="pri" onClick={() => move(2)}>Next: debts</button>
        <button className="qui" onClick={() => move(0)}>Back</button>
      </>}
      {step === 2 && <>
        <h1 className="big">Do you owe anything?</h1>
        <p className="mute">Cards, loans, overdrafts. Skip this if you don't.</p>
        {debts.length > 0 && <div className="list">{debts.map(d => <div className="item" key={d.id}><span className="grow">{d.name}</span><Money value={d.startingBalance} label={`${d.name} owed`} onChange={v => setDebts(l => l.map(x => x.id === d.id ? { ...x, startingBalance: v, originalBalance: v } : x))} /><button className="pill" onClick={() => setDebts(l => l.filter(x => x.id !== d.id))}>Remove</button></div>)}</div>}
        <AddForm title="Add a debt" button="Add debt" amountLabel="Amount owed" onAdd={(name, amount) => setDebts(l => [...l, { id: crypto.randomUUID(), name, type: /loan/i.test(name) ? 'Loan' : 'Credit card', startingBalance: amount, originalBalance: amount }])} />
        <button className="pri" onClick={finish}>{debts.length ? 'Finish' : 'No debts, finish'}</button>
        <button className="qui" onClick={() => move(1)}>Back</button>
      </>}
    </div>
  )
}
