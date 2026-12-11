import React, { useState, useEffect, useCallback, useRef } from 'react'
import { CurrencyProvider } from './context/CurrencyContext'
import ErrorBoundary from './components/ErrorBoundary'
import Welcome from './screens/Welcome'
import Setup from './screens/Setup'
import Session from './screens/Session'
import DebtTracker from './screens/DebtTracker'
import AnnualWrap from './screens/AnnualWrap'
import Settings from './screens/Settings'
import CycleDetail from './screens/CycleDetail'
import Payslips from './screens/Payslips'
import Sidebar from './components/Sidebar'

function emptyData() {
  return { preferences: { theme: 'light', currency: 'GBP' }, template: null, cycles: [], activeSession: null, payslips: [] }
}

export default function App() {
  const [data,            setData]            = useState(null)
  const [loading,         setLoading]         = useState(true)
  const [currentScreen,   setCurrentScreen]   = useState('session')
  const [selectedCycleId, setSelectedCycleId] = useState(null)
  const [sidebarOpen,     setSidebarOpen]     = useState(false)
  const dataRef = useRef(null)

  // ── Load data on mount via Electron IPC ───────────────────────────────────
  useEffect(() => {
    async function init() {
      setLoading(true)
      try {
        const loaded = await window.electronAPI.readData()
        const d = loaded || emptyData()
        if (!d.preferences)          d.preferences = {}
        if (!d.preferences.theme)    d.preferences.theme    = 'light'
        if (!d.preferences.currency) d.preferences.currency = 'GBP'
        if (!d.payslips)             d.payslips = []
        dataRef.current = d
        setData(d)
        if (d.preferences.theme === 'dark') {
          document.documentElement.classList.add('dark')
        } else {
          document.documentElement.classList.remove('dark')
        }
      } catch (err) {
        console.error('Failed to load data:', err)
        const d = emptyData()
        dataRef.current = d
        setData(d)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [])

  // ── Persist: write full state to local SQLite via IPC ─────────────────────
  const persist = useCallback((newData) => {
    dataRef.current = newData
    setData(newData)
    window.electronAPI.writeData(newData).catch(console.error)
  }, [])

  function toggleTheme() {
    const next = data.preferences?.theme === 'light' ? 'dark' : 'light'
    if (next === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
    persist({ ...data, preferences: { ...(data.preferences || {}), theme: next } })
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (loading || !data) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <span style={{ fontSize: 14, color: 'var(--c-text-3)' }}>Loading…</span>
      </div>
    )
  }

  // ── Onboarding: welcome ───────────────────────────────────────────────────
  if (!data.preferences?.hasSeenWelcome) {
    return (
      <CurrencyProvider initialCurrency={data.preferences?.currency || 'GBP'}>
        <Welcome
          onComplete={(selectedCurrency) => {
            persist({
              ...data,
              preferences: { ...(data.preferences || {}), hasSeenWelcome: true, currency: selectedCurrency },
            })
          }}
        />
      </CurrencyProvider>
    )
  }

  // ── Onboarding: setup ─────────────────────────────────────────────────────
  if (!data.template) {
    return (
      <CurrencyProvider initialCurrency={data.preferences?.currency || 'GBP'}>
        <Setup onComplete={(template) => persist({ ...data, template })} />
      </CurrencyProvider>
    )
  }

  // ── Main app ──────────────────────────────────────────────────────────────
  function viewCycle(cycleId) {
    setSelectedCycleId(cycleId)
    setCurrentScreen('cycleDetail')
  }

  function deleteCycle(cycleId) {
    persist({ ...data, cycles: (data.cycles || []).filter(c => c.id !== cycleId) })
    setCurrentScreen('session')
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case 'session':     return <Session data={data} persist={persist} />
      case 'debts':       return <DebtTracker data={data} persist={persist} />
      case 'payslips':    return <Payslips data={data} persist={persist} />
      case 'annual':      return <AnnualWrap data={data} />
      case 'patterns':    return <AnnualWrap data={data} defaultTab="patterns" />
      case 'settings':    return <Settings data={data} persist={persist} toggleTheme={toggleTheme} />
      case 'about':       return <Welcome revisit onRevisitDone={() => setCurrentScreen('session')} />
      case 'cycleDetail': {
        const cycle = (data.cycles || []).find(c => c.id === selectedCycleId)
        return <CycleDetail cycle={cycle} onBack={() => setCurrentScreen('session')} onDelete={deleteCycle} />
      }
      default: return <Session data={data} persist={persist} />
    }
  }

  const isDark = data.preferences?.theme === 'dark'

  return (
    <ErrorBoundary>
      <CurrencyProvider initialCurrency={data.preferences?.currency || 'GBP'}>
        <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', position: 'relative' }}>
          {sidebarOpen && (
            <div className="mobile-overlay" onClick={() => setSidebarOpen(false)} />
          )}
          <Sidebar
            data={data}
            currentScreen={currentScreen}
            setCurrentScreen={(s) => { setCurrentScreen(s); setSidebarOpen(false) }}
            viewCycle={(id) => { viewCycle(id); setSidebarOpen(false) }}
            deleteCycle={deleteCycle}
            isDark={isDark}
            toggleTheme={toggleTheme}
            sidebarOpen={sidebarOpen}
          />
          <main style={{ flex: 1, overflowY: 'auto', minWidth: 0 }}>
            <div className="mobile-header">
              <button className="mobile-menu-btn" onClick={() => setSidebarOpen(true)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="3" y1="6" x2="21" y2="6"/>
                  <line x1="3" y1="12" x2="21" y2="12"/>
                  <line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
                Menu
              </button>
              <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--c-text-2)' }}>PayDay</span>
            </div>
            {renderScreen()}
          </main>
        </div>
      </CurrencyProvider>
    </ErrorBoundary>
  )
}
