// @vitest-environment jsdom
// Focus, inline errors, pasted amounts and the safe-to-spend roll.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React, { act, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppContext, AddForm, Money } from '../ui'
import { makeMoney } from '../lib/currency'
import Now, { Hero } from './Now'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const today = new Date().toISOString().slice(0, 10)
const template = { bills: [{ id: 'rent', name: 'Rent', budgeted: 900, category: 'Housing' }, { id: 'tax', name: 'Council tax', budgeted: 150, category: 'Housing' }], debts: [] }
const start = () => ({
  template, cycles: [], payslips: [], preferences: { flow: { cycleId: 's1', step: 'done' } },
  activeSession: {
    id: 's1', date: today, status: 'open', paycheck: 2000, otherIncome: 0, totalIncome: 2000, debtSnapshots: [], debtPayments: [],
    bills: template.bills.map(b => ({ id: `s1~${b.id}`, name: b.name, category: b.category, budgeted: b.budgeted, actual: b.budgeted, status: 'pending' })),
  },
})

let root, box, data, undo
function Harness({ initial, children }) {
  const ref = useRef(initial)
  const [d, setD] = useState(initial)
  const update = change => { ref.current = { ...ref.current, ...change(ref.current) }; data = ref.current; setD(ref.current) }
  const app = { data: d, prefs: d.preferences, update, setPrefs: () => {}, say: (t, u) => { undo = u }, go: () => {}, ...makeMoney('GBP') }
  return <AppContext.Provider value={app}><main>{children}</main></AppContext.Provider>
}
const show = (initial, el) => { data = initial; act(() => root.render(<Harness initial={initial}>{el}</Harness>)) }
const wait = ms => act(() => { vi.advanceTimersByTime(ms) })
const label = () => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  box = document.createElement('div'); document.body.append(box); root = createRoot(box)
  Element.prototype.scrollTo ||= () => {}
  undo = null
})
afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('focus after Mark paid', () => {
  it('moves to the next row, then to "Nothing left", then back to a row on Undo', () => {
    show(start(), <Now />)
    wait(1000)
    const first = box.querySelector('[aria-label="Mark Rent as paid"]')
    first.focus()
    act(() => first.click())
    expect(label()).toBe('Mark Council tax as paid')
    const firstUndo = undo
    wait(1000)
    act(() => document.activeElement.click())
    expect(document.activeElement.textContent).toBe('Nothing left to pay this payday.')
    act(() => firstUndo())
    expect(label()).toBe('Mark Rent as paid')
  })

  it('leaves focus alone when the tap did not focus the button (Safari, touch)', () => {
    show(start(), <Now />)
    wait(1000)
    act(() => box.querySelector('[aria-label="Mark Rent as paid"]').click())
    expect(document.activeElement).toBe(document.body)
  })
})

describe('add-a-bill errors sit beside the field', () => {
  const form = () => {
    const added = []
    show(start(), <AddForm title="Add a one-off bill" button="Add" amountLabel="Amount" onAdd={(...a) => added.push(a)} />)
    return added
  }
  const submit = () => act(() => box.querySelector('form').requestSubmit())
  const type = (el, v) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

  it('names the missing name first and puts focus on it', () => {
    const added = form()
    submit()
    const name = box.querySelector('input[placeholder="Name"]')
    expect(document.activeElement).toBe(name)
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(name.getAttribute('aria-describedby')).textContent).toBe('Give it a name, like Gym. ')
    expect(added).toEqual([])
  })

  it('says £0.00 is too little, beside the amount, and clears once fixed', () => {
    const added = form()
    type(box.querySelector('input[placeholder="Name"]'), 'Gym')
    type(box.querySelector('[aria-label="Amount"]'), '0')
    submit()
    const amount = box.querySelector('[aria-label="Amount"]')
    expect(document.activeElement).toBe(amount)
    expect(document.getElementById(amount.getAttribute('aria-describedby')).textContent).toBe('Enter an amount above £0.')
    type(amount, '30')
    expect(amount.hasAttribute('aria-invalid')).toBe(false)
    submit()
    expect(added).toEqual([['Gym', 30, undefined]])
  })
})

describe('amount box', () => {
  it('keeps the figure from a pasted "£1,234,567.89" and refuses a minus', () => {
    const got = []
    show(start(), <Money value={null} onChange={v => got.push(v)} label="Amount" />)
    const input = box.querySelector('input')
    const type = v => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })
    type('£1,234,567.89'); type('-50'); type('45.50 GBP')
    expect(got).toEqual([1234567.89, 45.5])
  })
})

describe('safe to spend', () => {
  const p = safe => ({ money: { safe, daily: 10, days: 30, gone: 0, shouldHaveLeft: 0 }, nextPayday: today })
  const shown = () => box.querySelector('.hero .num').textContent

  it('shows the real figure on first show, never counting up from zero', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    show(start(), <Hero p={p(870)} />)
    expect(shown()).toBe('£870.00')
    expect(box.querySelector('.hero .sr-only').textContent).toBe('£870.00')
  })

  it('rolls to a new figure, and screen readers only get the final one', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    show(start(), <Hero p={p(870)} />)
    act(() => root.render(<Harness initial={start()}><Hero p={p(770)} /></Harness>))
    wait(100)
    const mid = Number(shown().replace(/[£,]/g, ''))
    expect(mid).toBeLessThan(870); expect(mid).toBeGreaterThan(770)
    expect(box.querySelector('.hero .sr-only').textContent).toBe('£770.00')
    wait(500)
    expect(shown()).toBe('£770.00')
  })

  it('jumps straight there with reduced motion on', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    show(start(), <Hero p={p(870)} />)
    act(() => root.render(<Harness initial={start()}><Hero p={p(770)} /></Harness>))
    expect(shown()).toBe('£770.00')
  })
})
