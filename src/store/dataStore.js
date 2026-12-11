// Stub — app now uses Electron IPC directly via window.electronAPI
// Kept to avoid import errors in any files that still reference it

export function emptyData() {
  return { preferences: { theme: 'light', currency: 'GBP' }, template: null, cycles: [], activeSession: null, payslips: [] }
}
