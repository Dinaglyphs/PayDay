import React, { createContext, useContext, useId, useState } from 'react'
import { CATEGORIES } from './lib/payday'

export const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)

const PATHS = {
  now: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
  payday: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /></>,
  progress: <path d="M4 18l5-6 4 3 7-9" />,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  pen: <path d="M4 20h4L19 9l-4-4L4 16v4z" />,
}
export const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>{PATHS[name]}</svg>
)

/** Amount box. Keeps exactly what is being typed, and reports a number. */
export function Money({ value, onChange, label, width = 124, huge, id, invalid, describedBy }) {
  const { symbol } = useApp()
  const [draft, setDraft] = useState(null)
  const shown = value == null || value === '' ? '' : Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/(,\d{3})\.00$/, '$1')
  const text = draft ?? shown
  const fit = text.length > 8 ? { fontSize: huge ? (text.length > 11 ? 24 : 30) : 14 } : undefined
  return (
    <label className={`field${huge ? ' huge' : ''}`} style={{ width: huge ? undefined : width }}>
      <span className="num sym" aria-hidden="true">{symbol}</span>
      <input
        id={id} className="num" type="text" inputMode="decimal" aria-label={label} autoComplete="off" style={fit} value={text}
        aria-invalid={invalid || undefined} aria-describedby={describedBy}
        onFocus={e => { setDraft(shown.replace(/,/g, '')); const el = e.target; requestAnimationFrame(() => el.select()) }}
        onBlur={() => setDraft(null)}
        onKeyDown={e => e.key === 'Enter' && e.target.blur()}
        onChange={e => {
          // Pasted "£45.50" or "45.50 GBP" keeps only the figure. A minus sign is still refused.
          const v = e.target.value.replace(/[^\d.-]/g, '')
          if (!/^\d{0,10}\.?\d{0,2}$/.test(v)) return
          setDraft(v); onChange(v === '' || v === '.' ? 0 : parseFloat(v))
        }}
      />
      {huge && <span className="acc"><Icon name="pen" /></span>}
    </label>
  )
}

export function Seg({ options, value, onChange }) {
  return <div className="seg">{options.map(([k, label]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{label}</button>)}</div>
}
export function NavRow({ label, value, onClick }) {
  return <button className="row" onClick={onClick}><span>{label}</span><span>{value}<Icon name="next" size={16} /></span></button>
}
export function Totals({ rows }) {
  return <div className="list">{rows.map(([label, value]) => <div className="item" key={label}><span className="small">{label}</span><span className="num strong">{value}</span></div>)}</div>
}
export const Bar = ({ value, color, thin }) => <div className={`bar${thin ? ' thin' : ''}`}><i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></div>

export function CategorySelect({ value, onChange, label = 'Category' }) {
  const options = CATEGORIES.includes(value) || !value ? CATEGORIES : [value, ...CATEGORIES]
  return <select className="txt" aria-label={label} value={value} onChange={e => onChange(e.target.value)}>{options.map(c => <option key={c}>{c}</option>)}</select>
}

/** Name + amount form, with an optional extra choice such as a category. */
export function AddForm({ title, button, amountLabel, onAdd, choice }) {
  const { symbol } = useApp()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState(null)
  const [picked, setPicked] = useState(null)
  const [err, setErr] = useState({})
  const extra = picked ?? choice?.guess(name)
  const id = useId()
  // Errors sit under the fields they're about, and focus goes to the first one to fix.
  return (
    <form className="card stack s10" noValidate onSubmit={e => {
      e.preventDefault()
      const bad = { ...(!name.trim() && { name: 'Give it a name, like Gym.' }), ...(!(amount > 0) && { amount: `Enter an amount above ${symbol}0.` }) }
      setErr(bad)
      if (bad.name) return document.getElementById(id)?.focus()
      if (bad.amount) return document.getElementById(`${id}-amount`)?.focus()
      onAdd(name.trim(), amount, extra)
      setName(''); setAmount(null); setPicked(null)
    }}>
      <label className="strong small" htmlFor={id}>{title}</label>
      <div className="line" style={{ gap: 8 }}>
        <input id={id} className="txt grow" placeholder="Name" value={name} maxLength={60} aria-invalid={err.name ? true : undefined} aria-describedby={err.name ? `${id}-name-err` : undefined}
          onChange={e => { setName(e.target.value); if (err.name) setErr(x => ({ ...x, name: null })) }} />
        <Money id={`${id}-amount`} value={amount} label={amountLabel} invalid={!!err.amount} describedBy={err.amount ? `${id}-amount-err` : undefined}
          onChange={v => { setAmount(v); if (err.amount && v > 0) setErr(x => ({ ...x, amount: null })) }} />
      </div>
      {(err.name || err.amount) && (
        <p className="bad small">
          {err.name && <span id={`${id}-name-err`}>{err.name} </span>}
          {err.amount && <span id={`${id}-amount-err`}>{err.amount}</span>}
        </p>
      )}
      {choice && name.trim() !== '' && choice.render(extra, setPicked)}
      <button className="sec">{button}</button>
    </form>
  )
}

export const niceDate = (iso, opts = { day: 'numeric', month: 'long' }) => iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', opts) : ''
export const fullDate = iso => niceDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })
