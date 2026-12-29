import { z } from 'zod'
import { client } from '../client.js'
import { text, safeTool } from '../util.js'
import { formatRupiah, formatSigned, formatDate, periodLabel, toISODate } from '../format.js'
import { addDays, spanLabel, dayCount } from '../range.js'
import {
  computeBalances, computePayLaterInfo, computeTotalDebt, computeInvestmentValue, computeNetWorth, computeLocked,
} from '../balances.js'
import { getUpcomingRecurring, getPendingRecurring } from '../recurring.js'
import { getUnpaidStatements, computeStatements } from '../paylater.js'
import { getPendingInstallments, installmentSchedule } from '../installments.js'
import { getNextPayday, daysUntil } from '../payday.js'
import { buildHolidaySet } from '../holidays.js'
import { estimateDailyBurn, projectDiscretionary, forecastToPayday } from '../selectors.js'

const STATUS_LABEL = { aman: 'Aman', mepet: 'Mepet', minus: 'Kurang' }
const METHOD_LABEL = {
  weekpart: 'rata-rata hari kerja & weekend dipisah',
  mean: 'rata-rata harian',
  median: 'median harian',
  trim: 'rata-rata tanpa 10% hari paling boros',
}

// Kalimat status, sama dengan narrative() di CashflowForecast.jsx.
function narrative(forecast, includeBurn) {
  const { status, tagihanTotal, belanjaEstimasi } = forecast
  if (tagihanTotal === 0 && (!includeBurn || belanjaEstimasi === 0)) return 'Belum ada tagihan sampai gajian berikutnya.'
  if (status === 'minus') return 'Saldo diperkirakan tidak cukup sampai gajian.'
  if (status === 'mepet') return 'Sisa tipis. Hati-hati pengeluaran sampai gajian.'
  return includeBurn ? 'Aman, sudah termasuk perkiraan belanja harian.' : 'Aman menutup semua tagihan sampai gajian.'
}

function dueIn(dueISO, todayISO) {
  const d = dayCount(todayISO, dueISO) - 1
  if (d < 0) return `lewat ${-d} hari`
  if (d === 0) return 'hari ini'
  if (d === 1) return 'besok'
  return `${d} hari lagi`
}

export function registerPlanningTools(server) {
  server.tool(
    'get_cashflow_forecast',
    'Proyeksi sampai gajian berikutnya, sama dengan "Proyeksi Sampai Gajian" di Dashboard web: tanggal gajian efektif ' +
      '(dimajukan kalau weekend/libur sesuai pengaturan), saldo sekarang (tanpa rekening yang dikunci, mis. tabungan), ' +
      'tagihan yang jatuh tempo sebelum gajian, perkiraan belanja harian dari 60 hari terakhir, proyeksi saldo pas ' +
      'gajian, status Aman/Mepet/Kurang, dan batas belanja per hari. Pakai untuk "aman nggak sampai gajian", ' +
      '"gajian kapan", "sehari boleh jajan berapa".',
    {
      method: z.enum(['weekpart', 'mean', 'median', 'trim']).optional().describe(
        'Cara memperkirakan belanja harian (default weekpart = hari kerja & weekend dipisah, sama dengan default web)'
      ),
      includeSpending: z.boolean().optional().describe('Sertakan perkiraan belanja harian (default true)'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const { accounts, transactions, installments, recurring, investmentSnapshots = [] } = boot
      const settings = boot.settings || {}
      const now = new Date()
      const today = toISODate(now)
      const payDay = settings.payDay || 28
      const shift = settings.payDayShift ?? true

      const holidays = await buildHolidaySet([now.getFullYear(), now.getFullYear() + 1])
      const next = getNextPayday(now, payDay, holidays.set, shift)
      const daysToPay = daysUntil(next.effective, now)

      // "Saldo sekarang" sama dengan web (forecastBalance): saldo cash + nilai investasi − utang pay later,
      // tanpa rekening yang dikunci.
      const bals = computeBalances(accounts, transactions)
      const debt = computeTotalDebt(computePayLaterInfo(accounts, transactions, installments))
      const investment = computeInvestmentValue(accounts, investmentSnapshots)
      const nw = computeNetWorth(bals, debt, investment)
      const locked = computeLocked(accounts, bals, investmentSnapshots)

      // Tagihan sama dengan forecastBills di Dashboard.jsx.
      const bills = [
        ...getUpcomingRecurring(recurring, Math.max(daysToPay, 0), now)
          .filter((u) => !u.confirmed)
          .map((u) => ({ name: u.recurring.name, dueDate: u.dueDate, amount: u.recurring.amount })),
        ...getUnpaidStatements(accounts, transactions, now)
          .map((st) => ({ name: `Tagihan ${st.account.name}`, dueDate: st.dueDate, amount: st.unpaid })),
        ...getPendingInstallments(installments, accounts, now)
          .map((it) => ({ name: `${it.installment.name} (cicilan ${it.termin})`, dueDate: it.dueDate, amount: it.amount })),
      ]

      const method = a.method || 'weekpart'
      const includeBurn = a.includeSpending !== false
      const estimate = estimateDailyBurn(transactions, now, 60, method)
      const discretionary = includeBurn ? projectDiscretionary(estimate, today, next.effective) : 0
      const f = forecastToPayday({
        totalBalance: nw.net - locked.total, bills, paydayISO: next.effective, discretionary, bufferRatio: 0.1,
      })

      let out = '🔮 *Proyeksi sampai gajian*\n' +
        `\nGajian berikutnya: ${formatDate(next.effective, { withDay: true })} (${dueIn(next.effective, today)})`
      if (next.shifted) out += `\nDimajukan dari tanggal ${payDay} karena ${next.reason}.`
      if (!holidays.ok) out += '\nCatatan: data libur nasional tidak bisa diambil; gajian hanya dimajukan dari weekend.'
      out += `\nStatus: *${STATUS_LABEL[f.status]}* · ${narrative(f, includeBurn)}`

      out += `\n\nSaldo sekarang: ${formatRupiah(f.saldoSekarang)}` +
        ` (cash ${formatRupiah(nw.cash)}${investment ? ` + investasi ${formatRupiah(investment)}` : ''}` +
        `${debt ? ` − utang pay later ${formatRupiah(debt)}` : ''}` +
        `${locked.items.length ? ` − rekening dikunci ${formatRupiah(locked.total)}` : ''})`
      if (locked.items.length) {
        out += `\nRekening dikunci (tidak dihitung): ` +
          locked.items.map((x) => `${x.account.name} ${formatRupiah(x.value)}`).join(', ')
      }
      out += `\nTagihan sampai gajian: ${formatSigned(-f.tagihanTotal)} (${f.bills.length})`
      for (const b of f.bills) out += `\n  • ${formatDate(b.dueDate)} — ${b.name}: ${formatRupiah(b.amount)}`
      if (includeBurn) {
        out += `\nPerkiraan belanja: ${formatSigned(-f.belanjaEstimasi)} (${METHOD_LABEL[method]}, dari 60 hari terakhir)`
        if (method === 'weekpart') {
          let weekday = 0
          let weekend = 0
          for (let d = addDays(today, 1); d <= next.effective; d = addDays(d, 1)) {
            const dow = new Date(d + 'T00:00:00').getDay()
            if (dow === 0 || dow === 6) weekend++
            else weekday++
          }
          out += `\n  ${weekday} hari kerja × ${formatRupiah(estimate.weekday)} + ${weekend} hari weekend × ${formatRupiah(estimate.weekend)}`
        } else {
          out += `\n  ≈ ${formatRupiah(estimate.perDay)}/hari`
        }
      }
      out += `\n———\nProyeksi saldo pas gajian: *${formatSigned(f.proyeksi)}*`
      if (daysToPay > 0) {
        const allowance = (f.saldoSekarang - f.tagihanTotal) / daysToPay
        out += allowance > 0
          ? `\nBatas belanja: ${formatRupiah(allowance)}/hari selama ${daysToPay} hari (saldo − tagihan, habis tepat pas gajian)`
          : '\nSaldo sudah tidak cukup untuk tagihan sampai gajian, tanpa belanja tambahan.'
      }
      return text(out)
    })
  )

  server.tool(
    'list_upcoming_bills',
    'Semua kewajiban belum dibayar yang jatuh tempo dalam N hari ke depan (default 30), termasuk yang sudah lewat ' +
      'jatuh tempo: tagihan rutin/langganan yang belum dikonfirmasi, tagihan pay later yang sudah closing, statement ' +
      'pay later yang masih berjalan (nominal bisa bertambah), dan setiap termin cicilan. Urut tanggal, dengan total.',
    {
      days: z.number().optional().describe('Jumlah hari ke depan, 1-90 (default 30)'),
    },
    safeTool(async (a) => {
      const { accounts, transactions, installments, recurring } = await client.bootstrap()
      const now = new Date()
      const today = toISODate(now)
      const days = Math.min(90, Math.max(1, Math.round(Number(a.days)) || 30))
      const end = addDays(today, days)
      const items = []

      // Langganan: yang belum dikonfirmasi bulan ini (termasuk yang sudah lewat) + yang jatuh tempo dalam jendela.
      const seen = new Set()
      const pushRecurring = (rec, dueDate) => {
        const key = `${rec.id}|${dueDate}`
        if (seen.has(key) || dueDate > end) return
        seen.add(key)
        items.push({ dueDate, name: rec.name, amount: rec.amount, kind: 'langganan' })
      }
      for (const p of getPendingRecurring(recurring, now)) pushRecurring(p.recurring, p.dueDate)
      for (const u of getUpcomingRecurring(recurring, days, now)) if (!u.confirmed) pushRecurring(u.recurring, u.dueDate)

      for (const acc of accounts) {
        if (acc.kind !== 'paylater') continue
        for (const st of computeStatements(acc, transactions)) {
          if (st.unpaid <= 0 || st.dueDate > end) continue
          const open = st.closingDate > today
          items.push({
            dueDate: st.dueDate,
            name: `Tagihan ${acc.name} (statement ${periodLabel(st.period)})`,
            amount: st.unpaid,
            kind: open ? `pay later, berjalan s/d closing ${formatDate(st.closingDate)}, nominal bisa bertambah` : 'pay later',
          })
        }
      }

      const accMap = Object.fromEntries(accounts.map((x) => [x.id, x]))
      for (const inst of installments) {
        if (!inst.active || inst.paidCount >= inst.tenor) continue
        for (const s of installmentSchedule(inst, accMap[inst.accountId])) {
          if (s.paid || s.dueDate > end) continue
          items.push({
            dueDate: s.dueDate,
            name: `${inst.name} (termin ${s.termin}/${inst.tenor})`,
            amount: s.amount,
            kind: `cicilan ${accMap[inst.accountId]?.name || ''}`.trim(),
          })
        }
      }

      let out = `📅 *Tagihan ${days} hari ke depan* (${spanLabel(today, end)}, termasuk yang lewat jatuh tempo)\n`
      if (!items.length) return text(`${out}\nTidak ada tagihan yang belum dibayar.`)
      items.sort((x, y) => x.dueDate.localeCompare(y.dueDate))
      let total = 0
      let overdue = 0
      for (const it of items) {
        total += it.amount
        if (it.dueDate < today) overdue += it.amount
        out += `\n• ${formatDate(it.dueDate)} (${dueIn(it.dueDate, today)}) — ${it.name}: ${formatRupiah(it.amount)} · ${it.kind}`
      }
      out += `\n———\nTotal: *${formatRupiah(total)}* (${items.length} tagihan)`
      if (overdue) out += `\nSudah lewat jatuh tempo: ${formatRupiah(overdue)}`
      return text(out)
    })
  )
}
