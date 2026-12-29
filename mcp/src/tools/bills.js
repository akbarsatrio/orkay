import { z } from 'zod'
import { client } from '../client.js'
import { resolveAccount, resolveCategory, resolveInstallment } from '../resolve.js'
import { text, safeTool, parseAmount, resolveDate } from '../util.js'
import { formatRupiah, formatDate, periodLabel } from '../format.js'
import { getUnpaidStatements } from '../paylater.js'
import { getPendingInstallments, installmentSchedule } from '../installments.js'
import { computeBalances } from '../balances.js'

export function registerBillTools(server) {
  server.tool(
    'list_bills',
    'Daftar tagihan pay later (statement non-cicilan) yang belum lunas & sudah closing.',
    {},
    safeTool(async () => {
      const { accounts, transactions } = await client.bootstrap()
      const bills = getUnpaidStatements(accounts, transactions)
      if (!bills.length) return text('✅ Tidak ada tagihan pay later yang belum dibayar. Aman!')

      let out = '🧾 *Tagihan Pay Later Belum Lunas*\n'
      let total = 0
      for (const b of bills) {
        total += b.unpaid
        out += `\n• ${b.account.name} — ${periodLabel(b.period)}` +
          `\n  Tagihan: ${formatRupiah(b.unpaid)}` +
          (b.paid > 0 ? ` (sebagian sudah dibayar ${formatRupiah(b.paid)})` : '') +
          `\n  Jatuh tempo: ${formatDate(b.dueDate)}`
      }
      out += `\n———\nTotal: *${formatRupiah(total)}*`
      return text(out)
    })
  )

  server.tool(
    'list_installments',
    'Daftar cicilan aktif: termin berikutnya (nominal & jatuh tempo), termin terbayar, sisa termin, sisa yang harus ' +
      'dibayar, dan perkiraan lunas. includeFinished = tampilkan juga cicilan yang sudah lunas/nonaktif.',
    {
      includeFinished: z.boolean().optional().describe('Tampilkan juga cicilan lunas/nonaktif (default false)'),
    },
    safeTool(async (a) => {
      const { accounts, installments } = await client.bootstrap()
      const pending = getPendingInstallments(installments, accounts)
      const finished = a.includeFinished
        ? installments.filter((i) => !i.active || i.paidCount >= i.tenor)
        : []
      if (!pending.length && !finished.length) return text('✅ Tidak ada cicilan aktif.')

      let out = '📆 *Cicilan Aktif*\n'
      let totalNext = 0
      let totalRemaining = 0
      for (const p of pending) {
        const inst = p.installment
        const remaining = (inst.tenor - inst.paidCount) * inst.monthlyAmount
        const last = installmentSchedule(inst, p.account).at(-1)
        totalNext += p.amount
        totalRemaining += remaining
        out += `\n• ${inst.name} (${p.account?.name || '-'})` +
          `\n  Termin berikutnya ${p.termin}/${inst.tenor}: ${formatRupiah(p.amount)}, jatuh tempo ${formatDate(p.dueDate)}` +
          `${p.isDue ? ' ⚠️ sudah jatuh tempo' : ''}` +
          `\n  Sudah bayar ${inst.paidCount}x · sisa ${inst.tenor - inst.paidCount}x = ${formatRupiah(remaining)}` +
          `${last ? ` · lunas ${formatDate(last.dueDate)}` : ''}`
      }
      if (pending.length) {
        out += `\n———\nTotal termin berikutnya: *${formatRupiah(totalNext)}*` +
          `\nTotal sisa cicilan: ${formatRupiah(totalRemaining)}`
      } else out += '\nTidak ada cicilan aktif.'
      if (finished.length) {
        out += '\n\nLunas / nonaktif:'
        for (const inst of finished) {
          const acc = accounts.find((x) => x.id === inst.accountId)
          out += `\n• ${inst.name} (${acc?.name || '-'}): ${inst.paidCount}/${inst.tenor} termin × ${formatRupiah(inst.monthlyAmount)}` +
            `${inst.paidCount >= inst.tenor ? ' · lunas' : ' · nonaktif'}`
        }
      }
      return text(out)
    })
  )

  server.tool(
    'pay_bill',
    'Bayar tagihan statement pay later. Uang keluar dari rekening cash ke akun pay later ' +
      '(mengurangi saldo cash & utang statement, tidak dihitung ulang sebagai pengeluaran).',
    {
      paylater: z.string().describe('Nama akun pay later yang tagihannya dibayar'),
      from: z.string().describe('Nama rekening cash sumber pembayaran'),
      amount: z.union([z.number(), z.string()]).optional()
        .describe('Jumlah bayar (default: total tagihan tertua yang belum lunas)'),
      date: z.string().optional().describe('Tanggal YYYY-MM-DD (default hari ini)'),
    },
    safeTool(async (a) => {
      const { accounts, transactions } = await client.bootstrap()
      const pl = resolveAccount(a.paylater, accounts, { paylaterOnly: true })
      const from = resolveAccount(a.from, accounts, { cashOnly: true })

      const bills = getUnpaidStatements(accounts, transactions).filter((b) => b.account.id === pl.id)
      if (!bills.length) return text(`✅ ${pl.name} tidak punya tagihan yang belum lunas.`)
      const target = bills[0] // tertua / paling dekat jatuh tempo

      const amount = a.amount ? parseAmount(a.amount) : target.unpaid
      if (!(amount > 0)) throw new Error('Jumlah bayar harus lebih dari 0.')
      const date = resolveDate(a.date)

      await client.post('/api/paylater/pay-statement', {
        paylaterAccountId: pl.id,
        fromAccountId: from.id,
        amount,
        date,
        statementPeriod: target.period,
      })
      client.invalidate()

      const fresh = await client.bootstrap(true)
      const bal = computeBalances(fresh.accounts, fresh.transactions)[from.id]
      return text(
        `✅ Bayar tagihan ${pl.name} (${periodLabel(target.period)}) ${formatRupiah(amount)} dari ${from.name}.` +
          `\nSaldo ${from.name} sekarang: ${formatRupiah(bal)}.`
      )
    })
  )

  server.tool(
    'pay_installment',
    'Bayar 1 termin cicilan. Uang keluar dari rekening cash (dihitung sebagai pengeluaran ' +
      'bulan ini) dan termin cicilan bertambah.',
    {
      installment: z.string().describe('Nama cicilan, mis. "iphone"'),
      from: z.string().describe('Nama rekening cash pembayar'),
      date: z.string().optional().describe('Tanggal YYYY-MM-DD (default hari ini)'),
    },
    safeTool(async (a) => {
      const { accounts, installments } = await client.bootstrap()
      const inst = resolveInstallment(a.installment, installments)
      const from = resolveAccount(a.from, accounts, { cashOnly: true })
      const date = resolveDate(a.date)

      const res = await client.post(`/api/installments/${inst.id}/pay`, {
        date,
        fromAccountId: from.id,
      })
      client.invalidate()

      const fresh = await client.bootstrap(true)
      const bal = computeBalances(fresh.accounts, fresh.transactions)[from.id]
      const termin = res.paidCount
      let line = `✅ Bayar cicilan ${inst.name} termin ${termin}/${inst.tenor} — ${formatRupiah(inst.monthlyAmount)} dari ${from.name}.`
      if (termin >= inst.tenor) line += `\n🎉 Cicilan ${inst.name} LUNAS!`
      line += `\nSaldo ${from.name} sekarang: ${formatRupiah(bal)}.`
      return text(line)
    })
  )

  server.tool(
    'add_installment',
    'Buat cicilan baru (pembelian dicicil) di akun pay later. ' +
      'Contoh: "nyicil iPhone 15jt 12x di gopaylater bunga 2%". Bunga bisa nominal Rp/bulan ' +
      'atau persen flat dari pokok. Pembelian ini TIDAK dihitung sebagai pengeluaran; ' +
      'yang dihitung adalah pembayaran tiap termin (lewat pay_installment).',
    {
      paylater: z.string().describe('Nama akun pay later tempat mencicil'),
      name: z.string().describe('Nama barang/cicilan, mis. "iPhone 15"'),
      total: z.union([z.number(), z.string()]).describe('Total harga pokok, mis. 15000000, "15jt"'),
      tenor: z.number().describe('Jumlah termin (bulan), mis. 12'),
      interestRp: z.union([z.number(), z.string()]).optional()
        .describe('Bunga nominal per bulan (Rp). Pakai ini ATAU interestPercent.'),
      interestPercent: z.number().optional()
        .describe('Bunga persen flat dari pokok per bulan, mis. 2 untuk 2%. Dikonversi ke Rp.'),
      category: z.string().optional().describe('Kategori pengeluaran (buat pembayaran termin nanti)'),
      date: z.string().optional().describe('Tanggal beli YYYY-MM-DD (default hari ini)'),
    },
    safeTool(async (a) => {
      const { accounts, categories } = await client.bootstrap()
      const pl = resolveAccount(a.paylater, accounts, { paylaterOnly: true })
      const principal = parseAmount(a.total)
      if (!(principal > 0)) throw new Error('Total harga harus lebih dari 0.')
      const tenor = Math.max(1, Math.round(Number(a.tenor) || 1))
      const cat = a.category ? resolveCategory(a.category, categories, 'expense') : null
      const date = resolveDate(a.date)

      // Hitung bunga per bulan (nominal Rp). Persen = flat dari pokok.
      let interestPerMonth = 0
      if (a.interestPercent !== undefined && a.interestPercent !== null) {
        interestPerMonth = Math.round(principal * (Number(a.interestPercent) / 100))
      } else if (a.interestRp !== undefined && a.interestRp !== null) {
        interestPerMonth = parseAmount(a.interestRp)
      }
      const monthlyAmount = Math.round(principal / tenor) + interestPerMonth

      const res = await client.post('/api/installments', {
        accountId: pl.id,
        categoryId: cat?.id ?? null,
        name: a.name,
        purchaseDate: date,
        principalTotal: principal,
        tenor,
        monthlyAmount,
        interestPerMonth,
      })
      client.invalidate()

      const inst = res.installment || res
      let line = `✅ Cicilan dibuat: *${inst.name}* di ${pl.name}` +
        `\nPokok: ${formatRupiah(principal)} — ${tenor}x` +
        (interestPerMonth > 0 ? `\nBunga: ${formatRupiah(interestPerMonth)}/bln` : '') +
        `\nCicilan per bulan: *${formatRupiah(inst.monthlyAmount || monthlyAmount)}*` +
        `\nTotal bayar: ${formatRupiah((inst.monthlyAmount || monthlyAmount) * tenor)}`
      if (cat) line += `\nKategori: ${cat.name}`
      return text(line)
    })
  )
}
