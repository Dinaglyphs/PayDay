import React, { useState } from 'react'
import { useApp, Money, Seg, NavRow, AddForm, CategorySelect } from '../ui'
import { supabase } from '../lib/supabase'
import { deleteAccount, deleteCloudSlip } from '../store/dataStore'
import { clearSlips } from '../lib/slips'
import { currencyName, searchCurrencies, symbolOf } from '../lib/currency'
import { DEBT_TYPES, guessCategory, templateBillFor, usualDebtPayment } from '../lib/payday'
import { toPence } from '../lib/money'
import { usePayday } from '../usePayday'

const Group = ({ title, children }) => <section className="stack s8"><h2 className="label">{title}</h2>{children}</section>

export function Settings() {
  const { data, prefs, setPrefs, code, symbol, go, say, user, signOut } = useApp()
  const { session, nextPayday } = usePayday()
  const [step, setStep] = useState('idle')   // idle → ask → busy

  async function everything() {
    try { (await import('../lib/exportXlsx')).exportEverything(data, symbol) } catch (e) { console.error(e); say("That file couldn't be made. Try again") }
  }
  async function newPassword() {
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: window.location.origin })
    say(error ? "The email didn't send. Try again in a minute" : 'Check your email for a link to set a new password')
  }
  async function remove() {
    setStep('busy')
    try {
      for (const s of data.payslips || []) await deleteCloudSlip(s)   // the files aren't covered by delete_account
      await deleteAccount()
      await clearSlips(user.id)
    } catch (e) { console.error(e); say("Your account wasn't fully deleted. Try again"); setStep('ask') }
  }

  return (
    <div className="stack s20">
      <Group title="Money">
        <div className="list">
          <NavRow label="Currency" value={symbol === code ? code : `${code} ${symbol}`} onClick={() => go('currency')} />
          <NavRow label="Regular bills" value={data.template.bills.length} onClick={() => go('bills')} />
          <NavRow label="Debts" value={data.template.debts.length} onClick={() => go('debts')} />
          {session && (
            <label className="item" style={{ padding: '4px 0' }}>
              <span>Next payday</span>
              <input className="txt" style={{ width: 170 }} type="date" min={session.date} value={nextPayday} onChange={e => e.target.value > session.date && setPrefs({ nextPayday: e.target.value })} />
            </label>
          )}
        </div>
      </Group>
      <Group title="Appearance"><Seg options={[['light', 'Light'], ['dark', 'Dark']]} value={prefs.theme === 'dark' ? 'dark' : 'light'} onChange={theme => setPrefs({ theme })} /></Group>
      <Group title="Your data">
        <div className="list">
          <NavRow label="Payslips" onClick={() => go('payslips')} />
          <NavRow label="Download everything (Excel)" onClick={everything} />
        </div>
      </Group>
      <Group title="Account">
        <div className="list">
          <NavRow label="Change password" onClick={newPassword} />
          <NavRow label="About PayDay" onClick={() => go('about')} />
          <NavRow label="Sign out" onClick={signOut} />
          <button className="row bad" onClick={() => setStep(step === 'ask' ? 'idle' : 'ask')} disabled={step === 'busy'}><span>Delete account</span></button>
          {step !== 'idle' && (
            <div className="stack s10" style={{ padding: '4px 0 16px' }}>
              <p className="mute small">This erases your bills, debts, history and payslips for good. It can't be undone, so download your data first if you might want it.</p>
              <div className="pills">
                <button className="pill bad" disabled={step === 'busy'} onClick={remove}>{step === 'busy' ? 'Deleting' : 'Delete everything'}</button>
                <button className="pill" disabled={step === 'busy'} onClick={() => setStep('idle')}>Keep my account</button>
              </div>
            </div>
          )}
        </div>
      </Group>
    </div>
  )
}

export function CurrencyList({ code, onPick }) {
  const [q, setQ] = useState('')
  const codes = searchCurrencies(q, code)
  return (
    <div className="stack">
      <input className="txt" type="search" aria-label="Search currencies" placeholder="Search by name or code" value={q} onChange={e => setQ(e.target.value)} />
      <div className="list">
        {codes.map(c => (
          <button type="button" className="row" key={c} aria-pressed={c === code} onClick={() => onPick(c)}>
            <span>{currencyName(c)}</span>
            <span style={c === code ? { color: 'var(--acc)', fontWeight: 600 } : undefined}>{c === code && 'Selected, '}{c}{symbolOf(c) !== c && ` ${symbolOf(c)}`}</span>
          </button>
        ))}
        {!codes.length && <p className="mute" style={{ padding: '16px 0' }}>No currency matches that. Try its three-letter code, like NGN.</p>}
      </div>
    </div>
  )
}

export function Currency() {
  const { code, setPrefs, say } = useApp()
  return (
    <div className="stack">
      <p className="mute small">This changes the symbol everywhere. It doesn't convert your amounts.</p>
      <CurrencyList code={code} onPick={c => { setPrefs({ currency: c }); say(`Currency set to ${currencyName(c)}`) }} />
    </div>
  )
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

function BillDetails({ bill, edit, remove }) {
  const { prefs, setPrefs } = useApp()
  const day = prefs.billDue?.[bill.id] || ''
  return (
    <div className="stack s10" style={{ width: '100%', padding: '4px 0 8px' }}>
      <input className="txt" aria-label="Bill name" value={bill.name} maxLength={60} onChange={e => edit({ name: e.target.value })} />
      <div className="two">
        <CategorySelect value={bill.category} onChange={category => edit({ category })} />
        <select className="txt" aria-label="Due day" value={day} onChange={e => setPrefs({ billDue: { ...prefs.billDue, [bill.id]: Number(e.target.value) || undefined } })}>
          <option value="">No due day</option>
          {DAYS.map(d => <option key={d} value={d}>Due day {d}</option>)}
        </select>
      </div>
      <button className="sec bad" onClick={remove}>Remove this bill</button>
    </div>
  )
}

export function RegularBills() {
  const { data, prefs, update, say } = useApp()
  const { step } = usePayday()
  const [open, setOpen] = useState(null)
  const { bills } = data.template
  const setBills = fn => update(d => ({ template: { ...d.template, bills: fn(d.template.bills) } }))
  const edit = (id, change) => setBills(list => list.map(b => b.id === id ? { ...b, ...change } : b))

  // In an open payday, a bill you haven't dealt with yet follows its regular amount.
  function setAmount(bill, v) {
    update(d => {
      const follows = b => b.status === 'untouched' && toPence(b.actual) === toPence(b.budgeted) && templateBillFor(b, d.template)?.id === bill.id
      return {
        template: { ...d.template, bills: d.template.bills.map(b => b.id === bill.id ? { ...b, budgeted: v } : b) },
        activeSession: d.activeSession && { ...d.activeSession, bills: d.activeSession.bills.map(b => follows(b) ? { ...b, budgeted: v, actual: v } : b) },
      }
    })
  }
  function remove(bill, i) {
    setBills(list => list.filter(b => b.id !== bill.id))
    say(`${bill.name} removed`, () => setBills(list => [...list.slice(0, i), bill, ...list.slice(i)]))
  }
  function add(name, amount, category) {
    const id = crypto.randomUUID()
    const now = data.activeSession && step !== 'done'
    const bill = { name, category, budgeted: amount }
    update(d => ({
      template: { ...d.template, bills: [...d.template.bills, { ...bill, id }] },
      ...(now && { activeSession: { ...d.activeSession, bills: [...d.activeSession.bills, { ...bill, id: `${crypto.randomUUID()}~${id}`, actual: amount, status: 'untouched' }] } }),
    }))
    say(data.activeSession && !now ? `${name} added, starting next payday` : `${name} added`)
  }

  return (
    <div className="stack">
      <p className="mute small">Filled in for you every payday. Tap a name to set its due day or category, or to remove it.</p>
      {bills.length > 0 && (
        <div className="list">
          {bills.map((b, i) => (
            <div key={b.id} className="item" style={{ flexWrap: 'wrap' }}>
              <button className="plain grow" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
                <span className="mid">{b.name || 'No name'}</span>
                <span className="mute tiny">{b.category}{prefs.billDue?.[b.id] && `, due day ${prefs.billDue[b.id]}`}</span>
              </button>
              <Money value={b.budgeted} onChange={v => setAmount(b, v)} label={`${b.name} usual amount`} />
              {open === b.id && <BillDetails bill={b} edit={change => edit(b.id, change)} remove={() => remove(b, i)} />}
            </div>
          ))}
        </div>
      )}
      <AddForm title="Add a regular bill" button="Add bill" amountLabel="Usual amount" onAdd={add} choice={{ guess: guessCategory, render: (v, set) => <CategorySelect value={v} onChange={set} /> }} />
    </div>
  )
}

export const guessType = name => /loan/i.test(name) ? 'Loan' : /overdraft/i.test(name) ? 'Overdraft' : 'Credit card'
const TypeSelect = ({ value, onChange }) => (
  <select className="txt" aria-label="Type of debt" value={value} onChange={e => onChange(e.target.value)}>{[...new Set([...DEBT_TYPES, value])].map(t => <option key={t}>{t}</option>)}</select>
)

export function Debts() {
  const { data, prefs, update, setPrefs, say } = useApp()
  const { debts } = data.template
  const setDebts = fn => update(d => ({ template: { ...d.template, debts: fn(d.template.debts) } }))
  const edit = (id, change) => setDebts(list => list.map(d => d.id === id ? { ...d, ...change } : d))
  function remove(debt, i) {
    setDebts(list => list.filter(x => x.id !== debt.id))
    say(`${debt.name} removed`, () => setDebts(list => [...list.slice(0, i), debt, ...list.slice(i)]))
  }
  return (
    <div className="stack">
      {debts.map((d, i) => (
        <div className="card stack s10" key={d.id}>
          <div className="two">
            <input className="txt strong" aria-label="Debt name" value={d.name} maxLength={60} onChange={e => edit(d.id, { name: e.target.value })} />
            <TypeSelect value={d.type || 'Credit card'} onChange={type => edit(d.id, { type })} />
          </div>
          <div className="line"><span className="mute">Owed now</span><Money width={156} value={d.startingBalance} label={`${d.name} owed now`} onChange={v => edit(d.id, { startingBalance: v })} /></div>
          <div className="line"><span className="mute">Usual payment</span><Money width={156} value={usualDebtPayment(d.id, prefs.debtPlan, data.cycles)} label={`${d.name} usual payment`} onChange={v => setPrefs({ debtPlan: { ...prefs.debtPlan, [d.id]: v } })} /></div>
          <button className="qui" style={{ alignSelf: 'flex-start', marginLeft: -8 }} onClick={() => remove(d, i)}>Remove</button>
        </div>
      ))}
      {!debts.length && <p className="mute">Add what you owe and PayDay works out when you'll be clear of it.</p>}
      <AddForm title="Add a debt" button="Add debt" amountLabel="Amount owed" choice={{ guess: guessType, render: (v, set) => <TypeSelect value={v} onChange={set} /> }}
        onAdd={(name, amount, type) => { setDebts(list => [...list, { id: crypto.randomUUID(), name, type, startingBalance: amount, originalBalance: amount }]); say(`${name} added`) }} />
    </div>
  )
}

export function About() {
  return (
    <div className="stack">
      <h2 className="big">Know what's yours to spend</h2>
      <p>On payday, PayDay takes what came in, sets aside your bills and debt payments, and shows you what's left until the next one.</p>
      <p className="mute">It never connects to your bank. You type the amounts, and other PayDay users can't see them. New payslips stay on your own device.</p>
      <p className="mute small">Made by Opeyemi Daniel Abatan, Dinaglyphs.</p>
    </div>
  )
}
