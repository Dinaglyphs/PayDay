// A small stand-in for Supabase, kept in memory (or localStorage in demo mode).
// Used by the tests and by `VITE_DEMO=1 npx vite`. Never part of a normal build.
export function createFakeSupabase({ storageKey = null, seed = {}, uid = 'demo-user' } = {}) {
  const saved = storageKey && localStorage.getItem(storageKey)
  const db = saved ? JSON.parse(saved) : structuredClone(seed)
  const commit = () => storageKey && localStorage.setItem(storageKey, JSON.stringify(db))
  const control = { fail: null, log: [], db }   // control.fail = (table, op) => true makes a call fail
  const session = { user: { id: uid, email: 'demo@example.com' } }
  const listeners = new Set()

  function from(table) {
    db[table] ||= []
    let op = 'select', payload, conflict = ['id'], range = null, max = Infinity
    const filters = [], orders = []
    const run = () => {
      control.log.push(`${op} ${table}`)
      if (control.fail?.(table, op)) return { data: null, error: { message: 'Failed to fetch' } }
      const hit = r => filters.every(f => f(r))
      if (op === 'select') {
        const out = db[table].filter(hit)
        for (const [k, asc] of [...orders].reverse()) out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1))
        return { data: structuredClone(range ? out.slice(range[0], range[1] + 1) : out.slice(0, Math.min(max, 1000))), error: null }
      }
      if (op === 'delete') db[table] = db[table].filter(r => !hit(r))
      if (op === 'update') db[table] = db[table].map(r => hit(r) ? { ...r, ...payload } : r)
      if (op === 'upsert') for (const row of [].concat(payload)) {
        const i = db[table].findIndex(r => conflict.every(k => r[k] === row[k]))
        if (i >= 0) db[table][i] = { ...db[table][i], ...row }
        else db[table].push({ created_at: new Date().toISOString(), ...structuredClone(row) })
      }
      commit()
      return { data: null, error: null }
    }
    const q = {
      select: () => q,
      upsert: (rows, o) => { op = 'upsert'; payload = rows; conflict = (o?.onConflict || 'id').split(','); return q },
      update: v => { op = 'update'; payload = v; return q },
      delete: () => { op = 'delete'; return q },
      eq: (k, v) => { filters.push(r => r[k] === v); return q },
      in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
      not: (k, _in, text) => { const v = text.slice(1, -1).split(',').map(s => s.replace(/"/g, '')); filters.push(r => !v.includes(r[k])); return q },
      order: (k, o) => { orders.push([k, o?.ascending !== false]); return q },
      range: (a, b) => { range = [a, b]; return q },
      limit: n => { max = n; return q },
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    }
    return q
  }

  return {
    control, from,
    rpc: async () => { for (const t of Object.keys(db)) db[t] = []; commit(); return { error: null } },
    storage: { from: () => ({ download: async () => ({ data: new Blob(['demo']), error: null }), remove: async () => ({ error: null }) }) },
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: cb => { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } } },
      signOut: async o => { if (o?.scope !== 'others') listeners.forEach(cb => cb('SIGNED_OUT', null)); return { error: null } },
      resetPasswordForEmail: async () => ({ error: null }),
      signInWithPassword: async a => { control.lastSignIn = a; listeners.forEach(cb => cb('SIGNED_IN', session)); return { error: null } },
      signUp: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
  }
}
