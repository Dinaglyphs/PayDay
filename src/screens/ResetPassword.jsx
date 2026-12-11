import React, { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function ResetPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (password !== again) return setError("Those passwords don't match.")
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password }).catch(error => ({ error }))
    setBusy(false)
    if (error) setError(error.message); else onDone()
  }
  const field = (label, value, set) => <label className="stack s8 small mid">{label}<input className="txt" type="password" required minLength={8} autoComplete="new-password" value={value} onChange={e => set(e.target.value)} /></label>

  return (
    <div className="solo mid-page">
      <form className="card stack" onSubmit={submit}>
        <h1 className="strong" style={{ fontSize: 18 }}>Choose a new password</h1>
        {field('New password, at least 8 characters', password, setPassword)}
        {field('Type it again', again, setAgain)}
        {error && <p className="bad small" role="alert">{error}</p>}
        <button className="pri" disabled={busy}>{busy ? 'Saving' : 'Save new password'}</button>
      </form>
    </div>
  )
}
