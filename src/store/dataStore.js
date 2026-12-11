import { supabase } from '../lib/supabase'

// Every database call goes through run(). Supabase reports problems in the
// result instead of throwing, and an ignored error on load looks exactly like
// an empty account, which would send someone back to setup and overwrite them.
async function run(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message || 'Database error')
  return data
}

async function getUid() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user?.id) throw new Error('You are signed out')
  return session.user.id
}

// Supabase returns at most 1,000 rows per call, so long histories need pages.
const PAGE = 1000
async function all(table, uid, order) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select('*').eq('user_id', uid)
    for (const [col, ascending] of order) q = q.order(col, { ascending })
    const page = await run(q.range(from, from + PAGE - 1))
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

// ── Load ─────────────────────────────────────────────────────────────────────
export async function loadData() {
  const uid = await getUid()
  const [prefRows, tBills, tDebts, cycleRows, bills, payments, snapshots, slips] = await Promise.all([
    all('preferences', uid, [['key', true]]),
    all('template_bills', uid, [['sort_order', true], ['id', true]]),
    all('template_debts', uid, [['id', true]]),
    all('cycles', uid, [['created_at', false], ['id', true]]),
    all('cycle_bills', uid, [['sort_order', true], ['id', true]]),
    all('cycle_debt_payments', uid, [['id', true]]),
    all('cycle_debt_snapshots', uid, [['id', true]]),
    all('payslips', uid, [['uploaded_at', false], ['id', true]]),
  ])

  const preferences = {}
  for (const row of prefRows) {
    try { preferences[row.key] = JSON.parse(row.value) } catch { preferences[row.key] = row.value }
  }

  const template = tBills.length || tDebts.length || preferences.setupDone ? {
    bills: tBills.map(b => ({ id: b.id, name: b.name, budgeted: b.budgeted, category: b.category })),
    debts: tDebts.map(d => ({
      id: d.id, name: d.name, type: d.type,
      startingBalance: d.starting_balance, originalBalance: d.original_balance || d.starting_balance,
    })),
  } : null

  const build = row => ({
    id: row.id, date: row.date, paycheck: row.paycheck, otherIncome: row.other_income, totalIncome: row.total_income,
    status: row.status, closedAt: row.closed_at,
    bills: bills.filter(b => b.cycle_id === row.id).map(b => ({ id: b.id, name: b.name, category: b.category, budgeted: b.budgeted, actual: b.actual, status: b.status })),
    debtPayments: payments.filter(p => p.cycle_id === row.id).map(p => ({ debtId: p.debt_id, debtName: p.debt_name, amountPaid: p.amount_paid })),
    debtSnapshots: snapshots.filter(s => s.cycle_id === row.id).map(s => ({ id: s.debt_id, name: s.name, balance: s.balance })),
  })
  const active = cycleRows.find(c => c.is_active === 1)

  return {
    preferences, template,
    cycles: cycleRows.filter(c => c.is_active !== 1).map(build),
    activeSession: active ? build(active) : null,
    payslips: slips.map(p => ({ id: p.id, month: p.month, year: p.year, filename: p.filename, originalName: p.original_name, uploadedAt: p.uploaded_at })),
  }
}

// ── Save ─────────────────────────────────────────────────────────────────────
// Rows are written first and removed rows deleted after, so a connection that
// drops half way can leave something extra behind but never lose anything.
const idsGone = (prev = [], next = []) => { const keep = new Set(next.map(x => x.id)); return prev.filter(x => !keep.has(x.id)).map(x => x.id) }
async function put(table, rows, onConflict = 'id') {
  if (rows.length) await run(supabase.from(table).upsert(rows, { onConflict }))
}
async function drop(table, uid, ids) {
  if (ids.length) await run(supabase.from(table).delete().eq('user_id', uid).in('id', ids))
}

async function saveTemplate(uid, prev, next) {
  await put('template_bills', next.bills.map((b, i) => ({
    id: b.id, user_id: uid, name: b.name, budgeted: b.budgeted ?? 0, category: b.category ?? '', sort_order: i,
  })))
  await put('template_debts', next.debts.map(d => ({
    id: d.id, user_id: uid, name: d.name, type: d.type ?? '',
    starting_balance: d.startingBalance ?? 0, original_balance: d.originalBalance ?? d.startingBalance ?? 0,
  })))
  await drop('template_bills', uid, idsGone(prev?.bills, next.bills))
  await drop('template_debts', uid, idsGone(prev?.debts, next.debts))
}

async function saveCycle(uid, prev, cycle, isActive) {
  await put('cycles', [{
    id: cycle.id, user_id: uid, date: cycle.date, paycheck: cycle.paycheck ?? 0, other_income: cycle.otherIncome ?? 0,
    total_income: cycle.totalIncome ?? 0, is_active: isActive ? 1 : 0, status: isActive ? 'open' : 'closed', closed_at: cycle.closedAt ?? null,
  }])
  await put('cycle_bills', (cycle.bills || []).map((b, i) => ({
    id: b.id, cycle_id: cycle.id, user_id: uid, name: b.name, category: b.category ?? '',
    budgeted: b.budgeted ?? 0, actual: b.actual ?? 0, status: b.status ?? 'untouched', sort_order: i,
  })))
  await drop('cycle_bills', uid, idsGone(prev?.bills, cycle.bills))

  const keepOnly = async (table, rows) => {
    await put(table, rows)
    let q = supabase.from(table).delete().eq('user_id', uid).eq('cycle_id', cycle.id)
    if (rows.length) q = q.not('id', 'in', `(${rows.map(r => `"${r.id}"`).join(',')})`)
    await run(q)
  }
  await keepOnly('cycle_debt_payments', (cycle.debtPayments || []).map((p, i) => ({
    id: `${cycle.id}-dp-${i}`, cycle_id: cycle.id, user_id: uid, debt_id: p.debtId ?? '', debt_name: p.debtName ?? '', amount_paid: p.amountPaid ?? 0,
  })))
  await keepOnly('cycle_debt_snapshots', (cycle.debtSnapshots || []).map((s, i) => ({
    id: `${cycle.id}-ds-${i}`, cycle_id: cycle.id, user_id: uid, debt_id: s.id ?? '', name: s.name ?? '', balance: s.balance ?? 0,
  })))
}

/** Write whatever changed between two versions of the data. Safe to repeat. */
export async function saveChanges(prev, next) {
  const uid = await getUid()
  if (next.template && next.template !== prev.template) await saveTemplate(uid, prev.template, next.template)

  const before = new Map([...(prev.cycles || []), prev.activeSession].filter(Boolean).map(c => [c.id, c]))
  for (const c of next.cycles || []) {
    const old = before.get(c.id)
    if (c !== old || prev.activeSession?.id === c.id) await saveCycle(uid, old, c, false)
  }
  if (next.activeSession && next.activeSession !== prev.activeSession) {
    await saveCycle(uid, before.get(next.activeSession.id), next.activeSession, true)
  }

  const now = new Set([...(next.cycles || []), next.activeSession].filter(Boolean).map(c => c.id))
  for (const id of before.keys()) {
    if (now.has(id)) continue
    for (const t of ['cycle_bills', 'cycle_debt_payments', 'cycle_debt_snapshots']) await run(supabase.from(t).delete().eq('user_id', uid).eq('cycle_id', id))
    await drop('cycles', uid, [id])
  }

  const prefs = Object.entries(next.preferences || {}).filter(([k, v]) => v !== undefined && v !== prev.preferences?.[k])
  await put('preferences', prefs.map(([key, value]) => ({ user_id: uid, key, value: JSON.stringify(value) })), 'user_id,key')
}

// ── Account and old cloud payslips ───────────────────────────────────────────
export async function deleteAccount() {
  await run(supabase.rpc('delete_account'))
  await supabase.auth.signOut()
}
export async function downloadCloudSlip(slip) {
  return run(supabase.storage.from('payslips').download(`${await getUid()}/${slip.filename}`))
}
export async function deleteCloudSlip(slip) {
  const uid = await getUid()
  await run(supabase.storage.from('payslips').remove([`${uid}/${slip.filename}`]))
  await drop('payslips', uid, [slip.id])
}
