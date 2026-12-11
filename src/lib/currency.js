const COMMON = ['GBP', 'USD', 'EUR', 'NGN', 'GHS', 'KES', 'ZAR', 'INR', 'CAD', 'AUD', 'AED', 'JPY']
const LOCAL = { KES: 'KSh' }   // browsers only know "KES"

const formatter = code => new Intl.NumberFormat('en-GB', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function symbolOf(code) {
  return LOCAL[code] || formatter(code).formatToParts(0).find(p => p.type === 'currency').value
}
export function makeMoney(code = 'GBP') {
  let nf
  try { nf = formatter(code) } catch { code = 'GBP'; nf = formatter(code) }
  const symbol = symbolOf(code)
  const fmt = v => {
    const n = Number(v) || 0
    const text = nf.formatToParts(Math.abs(n)).map(p => p.type === 'currency' ? symbol : p.value).join('')
    return (n < 0 ? '−' : '') + text
  }
  return { code, symbol, fmt, short: v => fmt(v).replace(/\.00$/, '') }
}

const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames('en-GB', { type: 'currency' }) : { of: c => c }
export const currencyName = code => names.of(code)
export function searchCurrencies(query, current) {
  const q = query.trim().toLowerCase()
  if (!q) return [...new Set([current, ...COMMON])]
  const every = Intl.supportedValuesOf ? Intl.supportedValuesOf('currency') : COMMON
  return every.filter(c => `${c} ${names.of(c)} ${symbolOf(c)}`.toLowerCase().includes(q)).slice(0, 30)
}
