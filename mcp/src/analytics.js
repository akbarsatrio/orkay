// Hitungan untuk tool analisis. Definisi angka mengikuti web app supaya jawaban AI sama dengan layar:
// - Pemasukan = transaksi income.
// - Pengeluaran = transaksi expense: belanja dari rekening cash, charge pay later, dan bayar termin cicilan.
//   Transfer antar rekening, bayar tagihan pay later (transfer), dan pembelian cicilan (type installment) bukan pengeluaran.
// - Biaya admin transfer TIDAK masuk total pengeluaran (Total Pengeluaran & Arus Kas di web), tapi masuk rincian per
//   kategori dan Anggaran kalau transfernya punya kategori biaya (feeCategoryId), sama dengan web.
import { addDays, weekStart, spanLabel } from './range.js'
import { monthShortID, dayNamesID } from './format.js'

export const dayOf = (t) => String(t.date).slice(0, 10)
export const inRange = (t, r) => {
  const d = dayOf(t)
  return d >= r.from && d <= r.to
}

// Total sebuah kumpulan transaksi.
export function summarize(txs) {
  const s = { income: 0, expense: 0, fee: 0, count: txs.length, incomeCount: 0, expenseCount: 0, transferCount: 0, installmentCount: 0 }
  for (const t of txs) {
    if (t.type === 'income') { s.income += t.amount; s.incomeCount++ }
    else if (t.type === 'expense') { s.expense += t.amount; s.expenseCount++ }
    else if (t.type === 'transfer') { s.fee += t.fee || 0; s.transferCount++ }
    else if (t.type === 'installment') s.installmentCount++
  }
  s.net = s.income - s.expense
  return s
}

// Baris pengeluaran untuk rincian (sama dengan categoryBreakdown/spendingPerCategory di web):
// expense + biaya admin transfer yang berkategori. Biaya admin dibebankan ke rekening asal transfer.
export function expenseEntries(txs) {
  const out = []
  for (const t of txs) {
    if (t.type === 'expense') {
      out.push({ tx: t, amount: t.amount, categoryId: t.categoryId, accountId: t.accountId, isFee: false })
    } else if (t.type === 'transfer' && t.fee > 0 && t.feeCategoryId) {
      out.push({ tx: t, amount: t.fee, categoryId: t.feeCategoryId, accountId: t.fromAccountId, isFee: true })
    }
  }
  return out
}

export function incomeEntries(txs) {
  return txs
    .filter((t) => t.type === 'income')
    .map((t) => ({ tx: t, amount: t.amount, categoryId: t.categoryId, accountId: t.accountId, incomeSourceId: t.incomeSourceId, isFee: false }))
}

// Teks yang dicari kata kunci: catatan + nama & alamat tempat.
export function matchesQuery(t, q) {
  if (!q) return true
  return `${t.note || ''} ${t.placeName || ''} ${t.placeAddress || ''}`.toLowerCase().includes(q)
}

// Kelompokkan baris (expenseEntries/incomeEntries) per kunci. Return [{ key, amount, count }] urut terbesar.
export function groupEntries(entries, keyOf) {
  const map = new Map()
  for (const e of entries) {
    const key = keyOf(e) ?? null
    const g = map.get(key) || { key, amount: 0, count: 0 }
    g.amount += e.amount
    g.count++
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

// Kunci ember waktu sebuah tanggal ISO.
export function bucketKey(iso, interval) {
  if (interval === 'month') return iso.slice(0, 7)
  if (interval === 'week') return weekStart(iso)
  return iso
}

// Ember waktu yang menutupi rentang, dipotong di batas rentang. Return [{ key, from, to, label }].
export function buckets(range, interval) {
  const out = []
  let cur = interval === 'month' ? `${range.from.slice(0, 7)}-01` : interval === 'week' ? weekStart(range.from) : range.from
  while (cur <= range.to) {
    let next
    if (interval === 'month') {
      const d = new Date(cur + 'T00:00:00')
      next = addDays(cur, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())
    } else {
      next = addDays(cur, interval === 'week' ? 7 : 1)
    }
    const from = cur < range.from ? range.from : cur
    const end = addDays(next, -1)
    const to = end > range.to ? range.to : end
    const d = new Date(from + 'T00:00:00')
    const label =
      interval === 'month' ? `${monthShortID[d.getMonth()]} ${d.getFullYear()}` :
      interval === 'week' ? spanLabel(from, to) :
      `${dayNamesID[d.getDay()].slice(0, 3)} ${d.getDate()} ${monthShortID[d.getMonth()]}`
    out.push({ key: bucketKey(cur, interval), from, to, label })
    cur = next
  }
  return out
}
