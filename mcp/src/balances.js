// Kalkulasi saldo & kekayaan bersih — di-port dari client/src/context/DataContext.jsx.
// Sumber kebenaran tetap sama dengan web app.
import { payLaterInfoFor } from './paylater.js'
import { summarizeAllInvestments, summarizeInvestment } from './investment.js'

// Saldo per akun CASH (paham transfer + fee).
// Akun paylater (utang/limit) & investasi (nilai portfolio dari snapshot) TIDAK punya saldo cash.
// asOf (YYYY-MM-DD, opsional): saldo di akhir tanggal itu, hanya transaksi <= asOf yang dihitung.
// Return { [accountId]: saldo }
export function computeBalances(accounts, transactions, asOf = null) {
  const map = {}
  for (const a of accounts) {
    if (a.kind === 'paylater' || a.kind === 'investment') continue
    map[a.id] = a.openingBalance || 0
  }
  for (const t of transactions) {
    if (asOf && t.date.slice(0, 10) > asOf) continue
    if (t.type === 'transfer') {
      if (t.fromAccountId in map) map[t.fromAccountId] -= t.amount + (t.fee || 0)
      if (t.toAccountId in map) map[t.toAccountId] += t.amount
    } else if (t.type === 'expense' || t.type === 'income') {
      if (!(t.accountId in map)) continue // skip paylater & pembelian cicilan
      map[t.accountId] += t.type === 'income' ? t.amount : -t.amount
    }
    // type 'installment' (pembelian cicilan) tidak menyentuh saldo cash
  }
  return map
}

// Info paylater tiap akun: { [accountId]: { limit, used, available } }
export function computePayLaterInfo(accounts, transactions, installments) {
  const map = {}
  for (const a of accounts) {
    if (a.kind !== 'paylater') continue
    map[a.id] = payLaterInfoFor(a, transactions, installments)
  }
  return map
}

// Total utang paylater = jumlah "used" semua akun paylater.
export function computeTotalDebt(payLaterInfo) {
  return Object.values(payLaterInfo).reduce((s, v) => s + v.used, 0)
}

// Total nilai portfolio seluruh akun investasi (mark-to-market dari snapshot).
export function computeInvestmentValue(accounts, investmentSnapshots = []) {
  return summarizeAllInvestments(accounts, investmentSnapshots).marketValue
}

// Kekayaan bersih = total saldo cash + nilai investasi − total utang paylater.
export function computeNetWorth(accountBalances, totalDebt, investmentValue = 0) {
  const cash = Object.values(accountBalances).reduce((s, v) => s + v, 0)
  return { cash, investment: investmentValue, debt: totalDebt, net: cash + investmentValue - totalDebt }
}

// Rekening dikunci (mis. tabungan): saldo cash / nilai portfolionya tidak dihitung di proyeksi gajian, sama dengan
// lockedAccounts + forecastBalance di DataContext.jsx. Server menjamin pay later tidak pernah dikunci.
// Return { items: [{ account, value }], total }
export function computeLocked(accounts, accountBalances, investmentSnapshots = []) {
  const items = accounts.filter((a) => a.locked).map((a) => ({
    account: a,
    value: a.kind === 'investment'
      ? summarizeInvestment(investmentSnapshots.filter((s) => s.accountId === a.id)).marketValue
      : accountBalances[a.id] || 0,
  }))
  return { items, total: items.reduce((s, x) => s + x.value, 0) }
}
