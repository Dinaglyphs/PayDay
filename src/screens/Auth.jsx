import React, { useState } from 'react'
import { supabase, linkFailed } from '../lib/supabase'
import Captcha, { SITE_KEY } from '../Captcha'

const COPY = {
  signin: { title: 'Sign in', button: 'Sign in' },
  signup: { title: 'Create your account', button: 'Create account', done: ['Check your email', 'We sent you a link. Open it to confirm your account, then sign in.'] },
  forgot: { title: 'Reset your password', button: 'Send reset link', done: ['Check your email', "If that address has an account, a reset link is on its way."] },
}
const plain = msg => /failed to fetch|network/i.test(msg) ? "Can't reach the server. Check your connection and try again in a minute."
  : /invalid login/i.test(msg) ? "That email and password don't match an account."
    : /captcha/i.test(msg) ? "We couldn't check that you're a person. Reload the page, or turn off any ad blocker for PayDay, and try again."
    : /already registered/i.test(msg) ? 'That email already has an account. Sign in, or use Forgot password.'
      : /rate limit/i.test(msg) ? 'Too many tries just now. Wait an hour, then try again.' : msg

export default function Auth({ onPrivacy }) {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState('idle')   // idle | busy | done
  const [error, setError] = useState(linkFailed ? 'That link has expired or was already used. Ask for a new one with Forgot password.' : null)
  const [check, setCheck] = useState({})     // the human check: {} waiting, { token }, or { failed }
  const [round, setRound] = useState(0)
  const checking = Boolean(SITE_KEY) && !check.token && !check.failed
  const copy = COPY[mode]
  const switchTo = m => { setMode(m); setState('idle'); setError(null) }

  async function submit(e) {
    e.preventDefault()
    setState('busy'); setError(null)
    const redirect = window.location.origin, captchaToken = check.token
    try {
      const { error } = mode === 'forgot' ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect, captchaToken })
        : mode === 'signup' ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect, captchaToken } })
          : await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
      if (error) throw error
      setState(mode === 'signin' ? 'idle' : 'done')
    } catch (err) { setError(plain(err.message || 'Something went wrong. Try again.')); setState('idle') }
    setRound(r => r + 1)   // a check can only be used once
  }

  return (
    <div className="solo mid-page">
      <div className="tight"><span className="big">PayDay</span><p className="mute">Know what's yours to spend until you're next paid.</p></div>
      {state === 'done' ? (
        <div className="card stack s10"><h1 className="strong">{copy.done[0]}</h1><p className="mute">{copy.done[1]}</p><button className="pri" onClick={() => switchTo('signin')}>Back to sign in</button></div>
      ) : (
        <form className="card stack" onSubmit={submit}>
          <h1 className="strong" style={{ fontSize: 18 }}>{copy.title}</h1>
          <label className="stack s8 small mid">Email<input className="txt" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          {mode !== 'forgot' && <label className="stack s8 small mid">Password<input className="txt" type="password" required minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} />{mode === 'signup' && <span className="mute tiny">At least 8 characters. Check your email is spelled right, as it's the only way back in if you forget this.</span>}</label>}
          {error && <p className="bad small" role="alert">{error}</p>}
          {SITE_KEY && <Captcha round={round} onChange={setCheck} />}
          <button className="pri" disabled={state === 'busy' || checking}>{state === 'busy' ? 'One moment' : checking ? "Checking you're a person" : copy.button}</button>
        </form>
      )}
      <div className="line" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        {mode !== 'signin' ? <button className="qui acc" onClick={() => switchTo('signin')}>I have an account</button>
          : <><button className="qui acc" onClick={() => switchTo('signup')}>Create an account</button><button className="qui" onClick={() => switchTo('forgot')}>Forgot password</button></>}
        <button className="qui" onClick={onPrivacy}>Privacy</button>
      </div>
    </div>
  )
}
