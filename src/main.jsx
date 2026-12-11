import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './styles/index.css'
import App from './App'

class ErrorBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error, info) { console.error(error, info) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="solo mid-page">
        <h1 className="big">Something went wrong</h1>
        <p className="mute">Your saved data is safe. Reloading usually fixes it.</p>
        <button className="pri" onClick={() => { window.location.hash = '#/now'; window.location.reload() }}>Reload</button>
      </div>
    )
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>)
