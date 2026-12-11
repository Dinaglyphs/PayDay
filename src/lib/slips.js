// Payslips live in this browser only (IndexedDB). They are never uploaded.
const open = () => new Promise((ok, bad) => {
  const r = indexedDB.open('payday-payslips', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('slips', { keyPath: 'id' }).createIndex('owner', 'owner')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => bad(r.error)
})
async function tx(mode, work) {
  const db = await open()
  try {
    return await new Promise((ok, bad) => {
      const t = db.transaction('slips', mode)
      const req = work(t.objectStore('slips'))
      t.oncomplete = () => ok(req?.result)
      t.onerror = t.onabort = () => bad(t.error)
    })
  } finally { db.close() }
}
export const listSlips = owner => tx('readonly', s => s.index('owner').getAll(owner))
export const addSlip = slip => tx('readwrite', s => s.put(slip))
export const removeSlip = id => tx('readwrite', s => s.delete(id))
export async function clearSlips(owner) { for (const s of await listSlips(owner)) await removeSlip(s.id) }

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
