// Saves changes one at a time, in order. Edits made while a save is running are
// bundled into the next one. A failed save is kept and retried, never dropped.
export function createSync({ save, onStatus = () => {}, delay = 500, retry = 8000 }) {
  let saved = null, latest = null, timer = null, running = null
  const dirty = () => latest !== saved
  const schedule = ms => { clearTimeout(timer); timer = setTimeout(flush, ms) }

  function flush() {
    clearTimeout(timer)
    if (running) return running
    if (!dirty()) return Promise.resolve(true)
    running = (async () => {
      let ok = true
      onStatus('saving')
      while (dirty() && ok) {
        const next = latest
        try { await save(saved, next); saved = next } catch (e) { console.error('Save failed:', e); ok = false }
      }
      running = null
      onStatus(ok ? 'saved' : 'error')
      if (!ok) schedule(retry)
      return ok
    })()
    return running
  }
  return {
    reset(data) { clearTimeout(timer); saved = latest = data },
    set(data) { latest = data; if (!running) schedule(delay) },
    flush, dirty,
  }
}
