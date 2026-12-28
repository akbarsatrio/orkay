import { z } from 'zod'
import { client } from '../client.js'
import { resolveAccount } from '../resolve.js'
import { text, safeTool } from '../util.js'
import { formatRupiah, formatSigned, formatPctChange, formatDate, periodLabel, toISODate } from '../format.js'
import {
  computeBalances,
  computePayLaterInfo,
  computeTotalDebt,
  computeNetWorth,
  computeInvestmentValue,
} from '../balances.js'
import { summarizeInvestment } from '../investment.js'
import { computeStatements } from '../paylater.js'
import { installmentSchedule } from '../installments.js'
import { netWorthTrend } from '../selectors.js'

const isCash = (a) => a.kind !== 'paylater' && a.kind !== 'investment'
const lockedTag = (a) => (a.locked ? ' (dikunci)' : '')

export function registerAccountTools(server) {
  server.tool(
    'get_balances',
    'Saldo semua rekening cash (dengan total), nilai tiap rekening investasi, dan pemakaian limit tiap pay later. ' +
      'Rekening bertanda (dikunci) tidak dihitung di proyeksi gajian. ' +
      'Isi asOf untuk saldo rekening cash di akhir tanggal tertentu (mis. "saldo BCA akhir bulan lalu").',
    {
      asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'asOf harus YYYY-MM-DD').optional()
        .describe('Tanggal YYYY-MM-DD: saldo cash di akhir tanggal itu (default sekarang)'),
    },
    safeTool(async (a) => {
      const { accounts, transactions, installments, investmentSnapshots = [] } = await client.bootstrap()
      const cash = accounts.filter(isCash)

      if (a.asOf) {
        const bals = computeBalances(accounts, transactions, a.asOf)
        let out = `💰 *Saldo Rekening Cash per akhir ${formatDate(a.asOf)}*\n`
        let total = 0
        for (const acc of cash) {
          total += bals[acc.id] || 0
          out += `\n• ${acc.name}${lockedTag(acc)}: ${formatRupiah(bals[acc.id] || 0)}`
        }
        out += `\n———\nTotal cash: *${formatRupiah(total)}*` +
          '\n(Nilai investasi & utang pay later per tanggal lampau tidak tersedia di tool ini.)'
        return text(out)
      }

      const bals = computeBalances(accounts, transactions)
      const pl = computePayLaterInfo(accounts, transactions, installments)
      const paylater = accounts.filter((x) => x.kind === 'paylater')
      const investment = accounts.filter((x) => x.kind === 'investment')

      let out = '💰 *Saldo Rekening*\n'
      let totalCash = 0
      for (const acc of cash) {
        totalCash += bals[acc.id] || 0
        out += `\n• ${acc.name}${lockedTag(acc)}: ${formatRupiah(bals[acc.id] || 0)}`
      }
      out += `\nTotal cash: *${formatRupiah(totalCash)}*`
      if (investment.length) {
        out += '\n\n📈 *Investasi*'
        const byAcc = {}
        for (const s of investmentSnapshots) (byAcc[s.accountId] ||= []).push(s)
        let totalInv = 0
        for (const acc of investment) {
          const sum = summarizeInvestment(byAcc[acc.id] || [])
          totalInv += sum.marketValue
          out += `\n• ${acc.name}${lockedTag(acc)}: ${formatRupiah(sum.marketValue)} (untung/rugi ${formatSigned(sum.cumulativeReturn)})`
        }
        out += `\nTotal investasi: ${formatRupiah(totalInv)}`
      }
      if (paylater.length) {
        out += '\n\n💳 *Pay Later*'
        let totalUsed = 0
        for (const acc of paylater) {
          const info = pl[acc.id]
          totalUsed += info.used
          out += `\n• ${acc.name}: terpakai ${formatRupiah(info.used)} / limit ${formatRupiah(info.limit)} (sisa ${formatRupiah(info.available)})`
        }
        out += `\nTotal utang pay later: ${formatRupiah(totalUsed)}`
      }
      return text(out)
    })
  )

  server.tool(
    'get_networth',
    'Kekayaan bersih sekarang = total saldo cash + nilai investasi − total utang pay later (sama dengan Total Saldo di ' +
      'Dashboard web). Isi months untuk tren di akhir tiap bulan seperti grafik Kekayaan Bersih di web.',
    {
      months: z.number().optional().describe('Jumlah bulan tren, 2-24 (opsional)'),
    },
    safeTool(async (a) => {
      const { accounts, transactions, installments, investmentSnapshots = [] } = await client.bootstrap()
      const bals = computeBalances(accounts, transactions)
      const pl = computePayLaterInfo(accounts, transactions, installments)
      const totalDebt = computeTotalDebt(pl)
      const invValue = computeInvestmentValue(accounts, investmentSnapshots)
      const { cash, net } = computeNetWorth(bals, totalDebt, invValue)

      let out =
        '📊 *Kekayaan Bersih*\n' +
        `\nTotal saldo cash: ${formatRupiah(cash)}`
      if (invValue > 0) out += `\nNilai investasi: ${formatRupiah(invValue)}`
      out +=
        `\nTotal utang pay later: ${formatRupiah(totalDebt)}` +
        `\n———\nKekayaan bersih: *${formatRupiah(net)}*`

      if (a.months) {
        const months = Math.min(24, Math.max(2, Math.round(Number(a.months)) || 6))
        const trend = netWorthTrend(accounts, transactions, installments, months, new Date())
        out += `\n\nTren ${months} bulan (posisi akhir bulan; bulan ini per hari ini):`
        for (const p of trend) out += `\n• ${p.label} ${p.monthEnd.slice(0, 4)}: ${formatRupiah(p.value)}`
        const first = trend[0].value
        const last = trend[trend.length - 1].value
        const pct = formatPctChange(last, first)
        out += `\nPerubahan ${trend[0].label} → ${trend[trend.length - 1].label}: ${formatSigned(last - first)}${pct ? ` (${pct})` : ''}`
        out += '\nCatatan: seperti grafik web, tren menghitung rekening investasi dari dana yang disetor/ditarik (bukan nilai ' +
          'pasar), jadi titik terakhir bisa beda dengan kekayaan bersih di atas sebesar untung/rugi investasi.'
      }
      return text(out)
    })
  )

  server.tool(
    'get_account',
    'Detail satu rekening: saldo (cash); limit, tagihan yang sudah closing, statement berjalan, & cicilan (pay later); ' +
      'atau nilai portfolio & untung/rugi (investasi).',
    {
      account: z.string().describe('Nama rekening'),
    },
    safeTool(async (a) => {
      const { accounts, transactions, installments, investmentSnapshots = [] } = await client.bootstrap()
      const acc = resolveAccount(a.account, accounts)
      if (acc.kind === 'investment') {
        const snaps = investmentSnapshots.filter((s) => s.accountId === acc.id)
        const sum = summarizeInvestment(snaps)
        return text(
          `📈 *${acc.name}* (investasi)\n` +
            `\nNilai portfolio: ${formatRupiah(sum.marketValue)}` +
            `\nModal bersih (setor−tarik): ${formatRupiah(sum.netInvested)}` +
            `\nUntung/rugi: ${formatSigned(sum.cumulativeReturn)} (${sum.returnPct >= 0 ? '+' : ''}${sum.returnPct.toFixed(1)}%)` +
            `\nTotal biaya: fee ${formatRupiah(sum.totalFee)} · tax ${formatRupiah(sum.totalTax)}` +
            `\nJumlah catatan: ${sum.count}`
        )
      }
      if (acc.kind === 'paylater') {
        const info = computePayLaterInfo(accounts, transactions, installments)[acc.id]
        const today = toISODate(new Date())
        let out =
          `💳 *${acc.name}* (pay later)\n` +
          `\nLimit: ${formatRupiah(info.limit)}` +
          `\nTerpakai: ${formatRupiah(info.used)}` +
          `\nSisa limit: ${formatRupiah(info.available)}` +
          `\nSiklus: closing tgl ${acc.closingDay || 1}, jatuh tempo tgl ${acc.dueDay || 1}`

        const unpaid = computeStatements(acc, transactions).filter((st) => st.unpaid > 0)
        const closed = unpaid.filter((st) => st.closingDate <= today)
        const open = unpaid.filter((st) => st.closingDate > today)
        if (closed.length) {
          out += '\n\nTagihan sudah closing, belum lunas:'
          for (const st of closed) {
            out += `\n• Statement ${periodLabel(st.period)}: ${formatRupiah(st.unpaid)}` +
              `${st.paid > 0 ? ` (sudah dibayar ${formatRupiah(st.paid)} dari ${formatRupiah(st.total)})` : ''}` +
              ` · jatuh tempo ${formatDate(st.dueDate)}`
          }
        }
        for (const st of open) {
          out += `\n\nStatement berjalan ${periodLabel(st.period)}: ${formatRupiah(st.unpaid)} (${st.charges.length} transaksi)` +
            ` · closing ${formatDate(st.closingDate)} · jatuh tempo ${formatDate(st.dueDate)}`
        }
        const active = installments.filter((i) => i.accountId === acc.id && i.active && i.paidCount < i.tenor)
        if (active.length) {
          out += '\n\nCicilan aktif:'
          for (const inst of active) {
            const next = installmentSchedule(inst, acc).find((s) => !s.paid)
            out += `\n• ${inst.name}: ${formatRupiah(inst.monthlyAmount)}/bln, sudah ${inst.paidCount}/${inst.tenor}, ` +
              `sisa ${formatRupiah((inst.tenor - inst.paidCount) * inst.monthlyAmount)}` +
              `${next ? ` · termin berikutnya ${formatDate(next.dueDate)}` : ''}`
          }
        }
        return text(out)
      }
      const bal = computeBalances(accounts, transactions)[acc.id] || 0
      return text(`🏦 *${acc.name}*\n\nSaldo: ${formatRupiah(bal)}`)
    })
  )
}
