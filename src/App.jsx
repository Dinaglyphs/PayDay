import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, cameToReset } from './lib/supabase'
import { makeMoney } from './lib/currency'
import { loadData, saveChanges } from './store/dataStore'
import { createSync } from './store/sync'
import { AppContext, Icon } from './ui'
import Auth from './screens/Auth'
import ResetPassword, { ChangePassword } from './screens/ResetPassword'
import Privacy from './screens/Privacy'
import Setup from './screens/Setup'
import Now from './screens/Now'
import Payday from './screens/Payday'
import { Progress, PastPayday, YearView } from './screens/Progress'
import Payslips from './screens/Payslips'
import { Settings, Currency, RegularBills, Debts, About } from './screens/Settings'

const TABS = [['now', 'Now'], ['payday', 'Payday'], ['progress', 'Progress']]
const SCREENS = {
  now: [Now, 'PayDay'], payday: [Payday, 'Payday'], progress: [Progress, 'Progress'],
  past: [PastPayday, 'Past payday', 'progress'], year: [YearView, 'Your year', 'progress'], payslips: [Payslips, 'Payslips', 'progress'],
  settings: [Settings, 'Settings', 'now'], currency: [Currency, 'Currency', 'settings'], bills: [RegularBills, 'Regular bills', 'settings'],
  debts: [Debts, 'Debts', 'settings'], about: [About, 'About', 'settings'],
  password: [ChangePassword, 'Change password', 'settings'], privacy: [Privacy, 'Privacy', 'about'],
}

// Screens live in the address (#/progress) so the phone's back button works.
function readRoute() {
  const [screen, id] = window.location.hash.replace(/^#\/?/, '').split('/')
  return SCREENS[screen] ? { screen, id } : { screen: 'now' }
}
function useRoute() {
  const [route, setRoute] = useState(readRoute)
  useEffect(() => {
    const sync = () => setRoute(readRoute())
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])
  const go = useCallback((screen, id) => {
    window.history.pushState({ depth: (window.history.state?.depth || 0) + 1 }, '', `#/${screen}${id ? `/${id}` : ''}`)
    setRoute({ screen, id })
  }, [])
  const back = useCallback(() => {
    if (window.history.state?.depth > 0) window.history.back()
    else go(SCREENS[readRoute().screen][2] || 'now')
  }, [go])
  return { ...route, go, back }
}

const Solo = ({ children }) => <div className="solo mid-page">{children}</div>

export default function App() {
  const [user, setUser] = useState(undefined)      // undefined = checking, null = signed out
  const [recovery, setRecovery] = useState(cameToReset)
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [saveState, setSaveState] = useState('saved')
  const [toast, setToast] = useState(null)
  const route = useRoute()
  const sync = useRef(null)
  sync.current ||= createSync({ save: saveChanges, onStatus: setSaveState })
  const dataRef = useRef(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setUser(session?.user ?? null)).catch(() => setUser(null))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      // Keep the same object for the same person, or a token refresh would reload everything.
      setUser(old => (old?.id && old.id === session?.user?.id ? old : session?.user ?? null))
      if (!session) setRecovery(false)
    })
    return () => subscription.unsubscribe()
  }, [])

  const show = useCallback(d => { sync.current.reset(d); dataRef.current = d; setData(d) }, [])
  const load = useCallback(async () => {
    setLoadError(null)
    try { show(await loadData()) } catch (e) { console.error('Load failed:', e); setLoadError(e) }
  }, [show])
  useEffect(() => {
    show(null); setLoadError(null)
    if (user) load()
  }, [user, load, show])

  // Leaving the page: save straight away. Coming back after a while: fetch what
  // another device may have changed, unless there is unsaved work here.
  useEffect(() => {
    let hiddenAt = Date.now()
    const onVisible = () => {
      if (!dataRef.current) return
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); sync.current.flush(); return }
      if (Date.now() - hiddenAt < 60000 || sync.current.dirty()) return
      const before = dataRef.current
      loadData().then(d => { if (dataRef.current === before) show(d) }).catch(() => {})
    }
    const onLeave = e => { if (dataRef.current && sync.current.dirty()) { sync.current.flush(); e.preventDefault(); e.returnValue = '' } }
    const onOnline = () => { if (dataRef.current) sync.current.flush() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('beforeunload', onLeave)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('beforeunload', onLeave)
      window.removeEventListener('online', onOnline)
    }
  }, [show])

  const update = useCallback(change => {
    const next = { ...dataRef.current, ...change(dataRef.current) }
    dataRef.current = next; setData(next); sync.current.set(next)
  }, [])
  const setPrefs = useCallback(p => update(d => ({ preferences: { ...d.preferences, ...p } })), [update])

  const timer = useRef()
  // A toast with Undo stays 6 seconds, and doesn't count down while the pointer or keyboard is on it.
  const hide = useCallback(ms => { clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), ms) }, [])
  const say = useCallback((text, undo) => { setToast({ text, undo }); hide(undo ? 6000 : 3000) }, [hide])
  const hold = () => clearTimeout(timer.current)
  const resume = e => {
    const t = e.currentTarget
    const still = t.contains(e.relatedTarget) || (e.type === 'mouseleave' ? t.contains(document.activeElement) : t.matches(':hover'))
    if (!still) hide(toast?.undo ? 6000 : 3000)
  }

  const dark = data?.preferences.theme === 'dark'
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])
  const currency = data?.preferences.currency || 'GBP'
  const money = useMemo(() => makeMoney(currency), [currency])

  const signOut = useCallback(async () => {
    if (!await sync.current.flush()) return say("Can't sign out yet. Your last change hasn't saved")
    await supabase.auth.signOut()
    window.history.replaceState(null, '', '#/now')
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, [say])

  const mainRef = useRef(null)
  useEffect(() => { mainRef.current?.scrollTo(0, 0) }, [route.screen, route.id])
  const lastTab = useRef('now')

  if (recovery) return <ResetPassword onDone={() => setRecovery(false)} />
  if (user === undefined) return <Solo><p className="mute">Loading</p></Solo>
  if (!user && route.screen === 'privacy') return (
    <div className="solo">
      <div className="line" style={{ gap: 2, justifyContent: 'flex-start' }}><button className="icon" onClick={route.back} aria-label="Back"><Icon name="back" /></button><h1 className="big">Privacy</h1></div>
      <Privacy />
    </div>
  )
  if (!user) return <Auth onPrivacy={() => route.go('privacy')} />
  if (loadError) return (
    <Solo>
      <h1 className="big">Can't reach your data</h1>
      <p className="mute">Nothing has been lost. This is usually the internet connection, or the server waking up.</p>
      <button className="pri" onClick={load}>Try again</button>
      <button className="qui" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </Solo>
  )
  if (!data) return <Solo><p className="mute">Loading your data</p></Solo>

  const app = { data, prefs: data.preferences, update, setPrefs, say, user, signOut, ...money, ...route }
  const toastBox = (
    <div role="status">
      {toast && <div className="toast" onMouseEnter={hold} onMouseLeave={resume} onFocus={hold} onBlur={resume}><span>{toast.text}</span>{toast.undo && <button onClick={() => { toast.undo(); setToast(null) }}>Undo</button>}</div>}
    </div>
  )
  if (!data.template) return <AppContext.Provider value={app}><Setup />{toastBox}</AppContext.Provider>

  const [Screen, title, parent] = SCREENS[route.screen]
  const isTab = !parent
  if (isTab) lastTab.current = route.screen
  const here = isTab ? route.screen : parent === 'progress' ? 'progress' : lastTab.current

  return (
    <AppContext.Provider value={app}>
      <div className="app">
        {saveState === 'error' && (
          <div className="offline" role="alert"><span>Your last change hasn't saved yet. Keep this page open.</span><button className="pill" onClick={() => sync.current.flush()}>Try now</button></div>
        )}
        <header className="head">
          <div className="line" style={{ gap: 2 }}>
            {!isTab && <button className="icon" onClick={route.back} aria-label="Back"><Icon name="back" /></button>}
            <h1>{title}</h1>
          </div>
          {isTab && <button className="icon" style={{ padding: '0 10px' }} onClick={() => route.go('settings')}><Icon name="settings" />Settings</button>}
        </header>
        <main ref={mainRef}><Screen key={route.screen + (route.id || '')} /></main>
        <nav className="tabs" aria-label="Main">
          <span className="brand">PayDay</span>
          {TABS.map(([k, label]) => <button key={k} aria-current={here === k ? 'page' : undefined} onClick={() => route.go(k)}><Icon name={k} size={22} />{label}</button>)}
        </nav>
      </div>
      {toastBox}
    </AppContext.Provider>
  )
}
