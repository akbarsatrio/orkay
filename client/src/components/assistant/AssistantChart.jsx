import { useMemo } from 'react'
import { useData } from '../../context/DataContext.jsx'
import { categoryBreakdown, dailySpendingTrend, cashflowByMonth, netWorthTrend } from '../../lib/selectors.js'
import { monthLabel } from '../../lib/format.js'
import CategoryDonut from '../charts/CategoryDonut.jsx'
import SpendingTrend from '../charts/SpendingTrend.jsx'
import CashflowBar from '../charts/CashflowBar.jsx'
import NetWorthTrend from '../charts/NetWorthTrend.jsx'

// Blok ```chart di balasan asisten: model hanya memilih jenis + rentang (daftar jenisnya ada di prompt channel web,
// brain/src/prompt.js). Angkanya dihitung di sini dari data app dengan selector & komponen grafik yang sama dengan
// Dashboard, jadi grafik tidak bisa berisi angka karangan model.
const clamp = (raw, min, max, fallback) => {
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

function parseMonth(raw, now) {
  const m = /^(\d{4})-(\d{2})$/.exec(raw || '')
  const month = m ? Number(m[2]) - 1 : -1
  return month >= 0 && month <= 11 ? { y: Number(m[1]), m: month } : { y: now.getFullYear(), m: now.getMonth() }
}

export default function AssistantChart({ spec }) {
  const { transactions, accounts, installments, categoryMap } = useData()
  const [kind, arg] = spec.trim().split(/\s+/)

  const chart = useMemo(() => {
    const now = new Date()
    switch (kind) {
      case 'kategori': {
        const { y, m } = parseMonth(arg, now)
        return {
          caption: `Pengeluaran per kategori, ${monthLabel(y, m)}`,
          body: <CategoryDonut data={categoryBreakdown(transactions, categoryMap, y, m)} stacked />,
        }
      }
      case 'harian': {
        const days = clamp(arg, 7, 90, 30)
        return {
          caption: `Pengeluaran harian, ${days} hari terakhir`,
          body: <SpendingTrend data={dailySpendingTrend(transactions, now, days)} />,
        }
      }
      case 'arus-kas': {
        const months = clamp(arg, 2, 12, 6)
        return {
          caption: `Pemasukan vs pengeluaran, ${months} bulan terakhir`,
          body: <CashflowBar data={cashflowByMonth(transactions, months, now)} />,
        }
      }
      case 'kekayaan': {
        const months = clamp(arg, 2, 12, 6)
        return {
          caption: `Kekayaan bersih, ${months} bulan terakhir`,
          body: <NetWorthTrend data={netWorthTrend(accounts, transactions, installments, months, now)} />,
        }
      }
      default:
        return null
    }
  }, [kind, arg, transactions, accounts, installments, categoryMap])

  if (!chart) return <p className="text-[13px] text-muted">Grafik "{kind}" belum tersedia.</p>
  return (
    <figure>
      <figcaption className="text-[13px] text-muted mb-2">{chart.caption}</figcaption>
      {chart.body}
    </figure>
  )
}
