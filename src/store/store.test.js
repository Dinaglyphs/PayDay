import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createFakeSupabase } from '../lib/fakeSupabase'
import { createSync } from './sync'

const holder = vi.hoisted(() => ({ client: null }))
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_, k) => holder.client[k] }) }))
const { loadData, saveChanges } = await import('./dataStore')

const empty = { preferences: {}, template: null, cycles: [], activeSession: null, payslips: [] }
const full = {
  ...empty,
  preferences: { currency: 'NGN', setupDone: true, debtPlan: { d1: 50 } },
  template: {
    bills: [{ id: 'b1', name: 'Rent', budgeted: 820, category: 'Housing' }, { id: 'b2', name: 'Gym', budgeted: 30, category: 'Personal' }],
    debts: [{ id: 'd1', name: 'Card', type: 'Credit card', startingBalance: 500, originalBalance: 900 }],
  },
  activeSession: {
    id: 's1', date: '2026-12-11', paycheck: 2500, otherIncome: 0, totalIncome: 2500,
    bills: [{ id: 'x~b1', name: 'Rent', category: 'Housing', budgeted: 820, actual: 820, status: 'sorted' }, { id: 'x~b2', name: 'Gym', category: 'Personal', budgeted: 30, actual: 30, status: 'untouched' }],
    debtPayments: [{ debtId: 'd1', debtName: 'Card', amountPaid: 50 }], debtSnapshots: [{ id: 'd1', name: 'Card', balance: 500 }],
  },
}
beforeEach(() => { holder.client = createFakeSupabase(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('loading', () => {
  it('a failed load is an error, never an empty account', async () => {
    await saveChanges(empty, full)
    for (const t of ['preferences', 'template_bills', 'cycles', 'cycle_bills']) {
      holder.client.control.fail = table => table === t
      await expect(loadData()).rejects.toThrow('Failed to fetch')
    }
  })
  it('comes back exactly as saved', async () => {
    await saveChanges(empty, full)
    const d = await loadData()
    expect(d.preferences).toEqual(full.preferences)
    expect(d.template).toEqual(full.template)
    expect(d.activeSession).toMatchObject(full.activeSession)
  })
  it('reads past the 1,000 row limit', async () => {
    const cycles = Array.from({ length: 60 }, (_, c) => ({ id: `c${c}`, date: '2026-01-01', totalIncome: 1, bills: Array.from({ length: 20 }, (_, b) => ({ id: `c${c}b${b}`, name: 'x', status: 'sorted' })) }))
    await saveChanges(empty, { ...empty, cycles })
    const d = await loadData()
    expect(d.cycles.every(c => c.bills.length === 20)).toBe(true)
  })
})

describe('saving', () => {
  it('removes deleted bills but keeps the rest', async () => {
    await saveChanges(empty, full)
    const next = { ...full, template: { ...full.template, bills: [full.template.bills[0]] }, activeSession: { ...full.activeSession, bills: [full.activeSession.bills[0]], debtPayments: [] } }
    await saveChanges(full, next)
    const d = await loadData()
    expect(d.template.bills.map(b => b.id)).toEqual(['b1'])
    expect(d.activeSession.bills).toHaveLength(1)
    expect(d.activeSession.debtPayments).toEqual([])
  })
  it('a save that fails half way loses no regular bills', async () => {
    await saveChanges(empty, full)
    holder.client.control.fail = (t, op) => t === 'template_bills' && op === 'upsert'
    await expect(saveChanges(full, { ...full, template: { ...full.template, bills: [...full.template.bills] } })).rejects.toThrow()
    holder.client.control.fail = null
    expect((await loadData()).template.bills).toHaveLength(2)
  })
  it('closing one payday and starting the next leaves one open', async () => {
    await saveChanges(empty, full)
    const closed = { ...full.activeSession, closedAt: '2027-01-11T09:00:00Z' }
    const next = { ...full, cycles: [closed], activeSession: { ...full.activeSession, id: 's2', bills: [] } }
    await saveChanges(full, next)
    const d = await loadData()
    expect(d.activeSession.id).toBe('s2')
    expect(d.cycles.map(c => c.id)).toEqual(['s1'])
    expect(d.cycles[0].bills).toHaveLength(2)
    await saveChanges(next, { ...next, cycles: [] })
    expect((await loadData()).cycles).toEqual([])
  })
})

describe('sync', () => {
  it('bundles fast edits, never overlaps, and keeps the last one', async () => {
    let busy = 0, most = 0; const seen = []
    const sync = createSync({ delay: 0, save: async (_, n) => { most = Math.max(most, ++busy); await new Promise(r => setTimeout(r, 5)); busy--; seen.push(n.v) } })
    sync.reset({ v: 0 }); sync.set({ v: 1 })
    const p = sync.flush(); sync.set({ v: 2 }); sync.set({ v: 3 }); await p
    expect(seen).toEqual([1, 3]); expect(most).toBe(1); expect(sync.dirty()).toBe(false)
  })
  it('keeps unsaved work after a failure and saves it on retry', async () => {
    let down = true; const states = []
    const sync = createSync({ retry: 1e6, onStatus: s => states.push(s), save: async () => { if (down) throw new Error('offline') } })
    sync.reset({}); sync.set({ a: 1 })
    expect(await sync.flush()).toBe(false); expect(sync.dirty()).toBe(true)
    down = false
    expect(await sync.flush()).toBe(true); expect(states.at(-1)).toBe('saved')
    sync.reset({})
  })
})
