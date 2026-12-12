import React, { useEffect, useRef } from 'react'

// Cloudflare Turnstile. The site key is public by design; the secret one lives only in Supabase.
// Left blank, the check is off and the sign-in form works without it.
const LIVE_SITE_KEY = '0x4AAAAAAGrjug-p64dqBTyp'
export const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || LIVE_SITE_KEY

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading
function loadTurnstile() {
  loading ||= new Promise((ok, bad) => {
    const s = document.createElement('script')
    s.src = SRC; s.async = true
    s.onload = () => window.turnstile ? ok(window.turnstile) : bad(new Error('Turnstile missing'))
    s.onerror = () => { s.remove(); loading = null; bad(new Error('Turnstile blocked')) }
    document.head.appendChild(s)
  })
  return loading
}

/**
 * onChange gets { token } when passed, { failed: true } if the check can't run,
 * and {} while waiting. Each token works once, so change `round` after using one.
 */
export default function Captcha({ round, onChange }) {
  const box = useRef(null)
  const report = useRef(onChange)
  report.current = onChange
  useEffect(() => {
    let id, gone = false
    const tell = v => { if (!gone) report.current(v) }
    tell({})
    loadTurnstile().then(t => {
      if (gone) return
      id = t.render(box.current, {
        sitekey: SITE_KEY, theme: 'auto', size: 'flexible',
        callback: token => tell({ token }),
        'expired-callback': () => tell({}),
        'error-callback': () => { tell({ failed: true }); return true },
      })
    }).catch(() => tell({ failed: true }))
    return () => { gone = true; if (id) window.turnstile.remove(id) }
  }, [round])
  // Cloudflare's box is never narrower than 300px, so on small phones let it use the card's padding.
  return <div ref={box} style={{ minHeight: 65, marginInline: 'calc((100% - max(100%, 300px)) / 2)' }} />
}
