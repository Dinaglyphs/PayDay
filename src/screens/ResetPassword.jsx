import React, { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../ui'

function PasswordForm({ title, onDone }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (password !== again) return setError("Those passwords don't match.")
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password }).catch(error => ({ error }))
    // Anyone still signed in with the old password, on any other device, is signed out.
    if (!error) await supabase.auth.signOut({ scope: 'others' }).catch(() => {})
    setBusy(false)
    if (error) setError(/fetch|network/i.test(error.message) ? "Can't reach the server. Try again in a minute." : error.message); else onDone()
  }
  const field = (label, value, set) => <label className="stack s8 small mid">{label}<input className="txt" type="password" required minLength={8} autoComplete="new-password" value={value} onChange={e => set(e.target.value)} /></label>

  return (
    <form className="card stack" onSubmit={submit}>
      {title && <h1 className="strong" style={{ fontSize: 18 }}>{title}</h1>}
      {field('New password, at least 8 characters', password, setPassword)}
      {field('Type it again', again, setAgain)}
      {error && <p className="bad small" role="alert">{error}</p>}
      <button className="pri" disabled={busy}>{busy ? 'Saving' : 'Save new password'}</button>
    </form>
  )
}

export default function ResetPassword({ onDone }) {
  return <div className="solo mid-page"><PasswordForm title="Choose a new password" onDone={onDone} /></div>
}

export function ChangePassword() {
  const { back, say } = useApp()
  return (
    <div className="stack">
      <p className="mute small">You'll stay signed in here. Any other device will need the new password.</p>
      <PasswordForm onDone={() => { say('Password changed'); back() }} />
    </div>
  )
}
