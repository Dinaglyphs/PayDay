import * as XLSX from 'xlsx'
import { cycleSummary } from './money'

const statusName = s => ({ sorted: 'Paid', pending: 'Not paid', skipped: 'Skipped' }[s] || 'Not decided')

function buildCycleWorkbook(cycle, currencySymbol = '£') {
  const bills = [...(cycle.bills || [])].sort((a, b) => {
    const order = ['sorted', 'pending', 'skipped', 'untouched']
    return order.indexOf(a.status) - order.indexOf(b.status)
  })

  const payments  = cycle.debtPayments  || []
  const snapshots = cycle.debtSnapshots || []

  const summary           = cycleSummary(cycle)
  const billsConfirmedOut = summary.billsSorted
  const pendingTotal      = summary.pending
  const skippedTotal      = summary.skipped
  const debtPaid          = summary.debtPaid
  const confirmedOut      = summary.confirmedOut
  const remaining         = summary.remaining
  const unallocated       = summary.unallocated

  const cap = statusName

  const rows = []
  rows.push(['PayDay by Dinaglyphs — Payday report'])
  rows.push(['Date:', cycle.date])
  rows.push(['Exported:', new Date().toLocaleDateString('en-GB')])
  rows.push([])

  rows.push(['SUMMARY'])
  rows.push(['Total income', summary.income])
  rows.push(['Paid out', confirmedOut])
  rows.push(['Remaining',     remaining])
  rows.push([])

  rows.push(['BILLS'])
  rows.push(['Name', 'Category', `Usual (${currencySymbol})`, `Actual (${currencySymbol})`, 'Status'])
  bills.forEach(b => {
    rows.push([b.name || '', b.category || '', parseFloat(b.budgeted) || 0, parseFloat(b.actual) || 0, cap(b.status || 'untouched')])
  })
  rows.push([])

  rows.push(['TOTALS'])
  rows.push(['Paid',      billsConfirmedOut])
  rows.push(['Not paid',     pendingTotal])
  rows.push(['Skipped',     skippedTotal])
  rows.push(['Free', unallocated])
  rows.push([])

  if (payments.length > 0) {
    rows.push(['DEBT PAYMENTS'])
    rows.push(['Debt Name', `Amount Paid (${currencySymbol})`])
    payments.forEach(p => rows.push([p.debtName || '', parseFloat(p.amountPaid) || 0]))
    rows.push([])
  }

  if (snapshots.length > 0) {
    rows.push(['DEBT BALANCES AT CLOSE'])
    rows.push(['Debt Name', `Balance (${currencySymbol})`])
    snapshots.forEach(d => rows.push([d.name || '', parseFloat(d.balance) || 0]))
  }

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [{ wch: 32 }, { wch: 20 }, { wch: 15 }, { wch: 15 }, { wch: 14 }]
  XLSX.utils.book_append_sheet(wb, ws, 'Payday')
  return wb
}

export function exportXlsx(cycle, currencySymbol = '£') {
  const wb  = buildCycleWorkbook(cycle, currencySymbol)
  XLSX.writeFile(wb, `PayDay-${cycle.date}.xlsx`)
}

/** Everything the account holds, one sheet per kind of thing. */
export function buildEverything(data, symbol = '£') {
  const wb = XLSX.utils.book_new()
  const sheet = (name, rows) => {
    const ws = XLSX.utils.aoa_to_sheet(rows)
    ws['!cols'] = rows[0].map((_, i) => ({ wch: i === 0 ? 14 : 20 }))
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const cycles = [data.activeSession, ...(data.cycles || [])].filter(Boolean).sort((a, b) => b.date.localeCompare(a.date))
  const { bills, debts } = data.template
  sheet('Paydays', [['Date', `Pay (${symbol})`, `Other income (${symbol})`, `Bills paid (${symbol})`, `Debts paid (${symbol})`, `Left over (${symbol})`, 'Status'],
    ...cycles.map(c => { const s = cycleSummary(c); return [c.date, c.paycheck, c.otherIncome, s.billsSorted, s.debtPaid, s.balance, c === data.activeSession ? 'Open' : 'Closed'] })])
  sheet('Bills', [['Payday', 'Bill', 'Category', `Usual (${symbol})`, `Amount (${symbol})`, 'Status'],
    ...cycles.flatMap(c => c.bills.map(b => [c.date, b.name, b.category, b.budgeted, b.actual, statusName(b.status)]))])
  sheet('Debt payments', [['Payday', 'Debt', `Paid (${symbol})`], ...cycles.flatMap(c => c.debtPayments.map(p => [c.date, p.debtName, p.amountPaid]))])
  sheet('Regular bills', [['Bill', 'Category', `Usual (${symbol})`], ...bills.map(b => [b.name, b.category, b.budgeted])])
  sheet('Debts', [['Debt', 'Type', `Owed now (${symbol})`, `Owed at start (${symbol})`], ...debts.map(d => [d.name, d.type, d.startingBalance, d.originalBalance])])
  return wb
}
export const exportEverything = (data, symbol) => XLSX.writeFile(buildEverything(data, symbol), 'PayDay-everything.xlsx')
