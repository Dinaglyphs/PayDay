import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../ui'
import { addSlip, listSlips, removeSlip, saveBlob } from '../lib/slips'
import { deleteCloudSlip, downloadCloudSlip } from '../store/dataStore'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MAX = 10 * 1024 * 1024
const newestFirst = (a, b) => b.year - a.year || b.month - a.month

export default function Payslips() {
  const { data, update, user, say } = useApp()
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [local, setLocal] = useState([])
  const [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false)
  const picker = useRef(null)
  const refresh = useCallback(() => listSlips(user.id).then(setLocal, () => say("This browser won't let PayDay store files")), [user.id, say])
  useEffect(() => { refresh() }, [refresh])
  const cloud = data.payslips || []   // added before payslips moved onto the device

  async function add(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX) return say('That file is over 10 MB. Choose a smaller one')
    try {
      await addSlip({ id: crypto.randomUUID(), owner: user.id, month, year, name: file.name, file, addedAt: new Date().toISOString() })
      navigator.storage?.persist?.()   // ask the browser not to clear it when space is low
      await refresh(); say('Payslip added')
    } catch (err) { console.error(err); say("That payslip couldn't be stored") }
  }
  async function act(work, failed) {
    setBusy(true)
    try { await work() } catch (err) { console.error(err); say(failed) }
    setBusy(false); setAsking(null)
  }

  const row = (s, open, del) => (
    <div className="item" key={s.id} style={{ flexWrap: 'wrap' }}>
      <div className="grow"><div className="mid">{MONTHS[s.month - 1]} {s.year}</div><div className="mute tiny">{s.name || s.originalName}</div></div>
      {asking === s.id
        ? <><button className="pill bad" disabled={busy} onClick={() => act(del, "That payslip wasn't deleted. Try again")}>Delete for good</button><button className="pill" onClick={() => setAsking(null)}>Keep</button></>
        : <><button className="pill" disabled={busy} onClick={() => act(open, "That payslip couldn't be opened. Try again")}>Download</button><button className="pill" onClick={() => setAsking(s.id)}>Delete</button></>}
    </div>
  )

  return (
    <div className="stack s20">
      <p className="mute">Payslips stay in this browser and are never uploaded. Clearing your browser data removes them, so keep your originals.</p>
      <div className="card stack s10">
        <strong className="small">Add a payslip</strong>
        <div className="two">
          <select className="txt" aria-label="Month" value={month} onChange={e => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          <select className="txt" aria-label="Year" value={year} onChange={e => setYear(Number(e.target.value))}>{Array.from({ length: 8 }, (_, i) => now.getFullYear() - i).map(y => <option key={y}>{y}</option>)}</select>
        </div>
        <input ref={picker} type="file" accept="application/pdf,image/*" hidden onChange={add} />
        <button className="pri" onClick={() => picker.current.click()}>Choose a file</button>
      </div>
      {local.length > 0 && <section className="tight"><h2 className="label">On this device</h2>{[...local].sort(newestFirst).map(s => row(s, () => saveBlob(s.file, s.name), async () => { await removeSlip(s.id); await refresh() }))}</section>}
      {cloud.length > 0 && (
        <section className="tight">
          <h2 className="label">Stored online from before</h2>
          <p className="mute small">Download these, then delete them if you'd rather not keep them online.</p>
          {[...cloud].sort(newestFirst).map(s => row(s,
            async () => saveBlob(await downloadCloudSlip(s), s.originalName || s.filename),
            async () => { await deleteCloudSlip(s); update(d => ({ payslips: d.payslips.filter(x => x.id !== s.id) })) }))}
        </section>
      )}
      {!local.length && !cloud.length && <p className="mute">No payslips yet.</p>}
    </div>
  )
}
