// @vitest-environment jsdom
// A quick second tap must never decide something the person has not seen yet.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React, { act, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppContext } from '../ui'
import { makeMoney } from '../lib/currency'
import Payday from './Payday'
import Now from './Now'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const today = new Date().toISOString().slice(0, 10)
const template = {
  bills: [
    { id: 'rent', name: 'Rent', budgeted: 900, category: 'Housing' },
    { id: 'tax', name: 'Council tax', budgeted: 150, category: 'Housing' },
    { id: 'energy', name: 'Energy', budgeted: 80, category: 'Utilities' },
  ],
  debts: [],
}
const session = step => ({
  id: 's1', date: today, status: 'open', paycheck: 2000, otherIncome: 0, totalIncome: 2000,
  bills: template.bills.map(b => ({ id: `s1~${b.id}`, name: b.name, category: b.category, budgeted: b.budgeted, actual: b.budgeted, status: step === 'done' ? 'pending' : 'untouched' })),
  debtSnapshots: [], debtPayments: [],
})
const start = step => ({ template, cycles: [], payslips: [], activeSession: session(step), preferences: { flow: { cycleId: 's1', step } } })

let root, box, data
function Harness({ initial, Screen }) {
  const ref = useRef(initial)
  const [d, setD] = useState(initial)
  const update = change => { ref.current = { ...ref.current, ...change(ref.current) }; data = ref.current; setD(ref.current) }
  const app = { data: d, prefs: d.preferences, update, setPrefs: p => update(x => ({ preferences: { ...x.preferences, ...p } })), say: () => {}, go: () => {}, ...makeMoney('GBP') }
  return <AppContext.Provider value={app}><main><Screen /></main></AppContext.Provider>
}
const show = (initial, Screen) => { data = initial; act(() => root.render(<Harness initial={initial} Screen={Screen} />)) }
const status = name => data.activeSession.bills.find(b => b.name === name).status
const button = text => [...box.querySelectorAll('button')].find(b => b.textContent.startsWith(text) || b.getAttribute('aria-label') === text)
// What a finger hits: whatever button is now in the same place, so look it up again each time.
const tap = (find) => act(() => { find()?.click() })
const wait = ms => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
  box = document.createElement('div'); document.body.append(box); root = createRoot(box)
  Element.prototype.scrollTo ||= () => {}
})
afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers() })

describe('one bill at a time', () => {
  for (const [label, result] of [['Paid', 'sorted'], ['Pay it later', 'pending'], ['Skip this time', 'skipped']]) {
    it(`a double tap on "${label}" decides only the bill on screen`, () => {
      show(start('bills'), Payday)
      wait(1000)
      tap(() => button(label))
      tap(() => button(label))
      expect(status('Rent')).toBe(result)
      expect(status('Council tax')).toBe('untouched')
    })
  }

  it('deliberate taps, once each bill is on screen, still work', () => {
    show(start('bills'), Payday)
    wait(1000)
    tap(() => button('Paid'))
    wait(600)
    expect(box.textContent).toContain('Council tax')
    tap(() => button('Pay it later'))
    wait(600)
    tap(() => button('Skip this time'))
    expect([status('Rent'), status('Council tax'), status('Energy')]).toEqual(['sorted', 'pending', 'skipped'])
  })

  it('holding Enter down does not run through the bills', () => {
    show(start('bills'), Payday)
    wait(1000)
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    act(() => { button('Paid').dispatchEvent(held) })
    expect(held.defaultPrevented).toBe(true)
  })
})

describe('buttons that move to a new step', () => {
  it('a double tap on "Check each bill" does not also mark the first bill', () => {
    show(start('plan'), Payday)
    wait(1000)
    tap(() => button('Check each bill'))
    tap(() => button('Paid'))
    expect(status('Rent')).toBe('untouched')
  })

  it('a double tap on "Close and start the next" closes once and starts nothing', () => {
    show(start('done'), Payday)
    wait(1000)
    tap(() => button('Been paid again?'))
    wait(1000)
    tap(() => button('Close and start the next'))
    tap(() => button('Draft my plan'))
    expect(data.cycles).toHaveLength(1)
    expect(data.activeSession).toBeNull()
  })
})

describe('still to pay, on the Now screen', () => {
  it('a double tap on "Mark paid" marks only that row', () => {
    show(start('done'), Now)
    wait(1000)
    tap(() => box.querySelector('button.pill'))
    tap(() => box.querySelector('button.pill'))
    expect(data.activeSession.bills.filter(b => b.status === 'sorted').map(b => b.name)).toEqual(['Rent'])
  })
})
