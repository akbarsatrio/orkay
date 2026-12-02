import { z } from 'zod'
import { client } from '../client.js'
import { resolveAccount, resolveCategory, resolveIncomeSource } from '../resolve.js'
import { text, safeTool, parseAmount, resolveDate } from '../util.js'
import { formatRupiah, formatDate } from '../format.js'
import { computeBalances } from '../balances.js'
import { periodParam, hasRange, resolveRange } from '../range.js'
import { inRange, matchesQuery } from '../analytics.js'

const TYPE_LABEL = { income: 'Masuk', expense: 'Keluar', transfer: 'Transfer', installment: 'Beli cicilan' }

// Ringkas 1 transaksi jadi teks (buat daftar & konfirmasi edit/hapus).
function describeTx(tx, boot) {
  const accName = (id) => boot.accounts.find((a) => a.id === id)?.name || '-'
  const catName = (id) => boot.categories.find((c) => c.id === id)?.name || null
  const srcName = (id) => (boot.incomeSources || []).find((s) => s.id === id)?.name || null
  let s = `${formatDate(tx.date)} — ${TYPE_LABEL[tx.type] || tx.type} ${formatRupiah(tx.amount)}`
  if (tx.type === 'transfer') {
    s += ` (${accName(tx.fromAccountId)} → ${accName(tx.toAccountId)})`
    if (tx.fee > 0) s += ` + biaya admin ${formatRupiah(tx.fee)}`
  } else {
    s += ` @ ${accName(tx.accountId)}`
    const c = catName(tx.categoryId)
    if (c) s += ` [${c}]`
    const src = tx.type === 'income' ? srcName(tx.incomeSourceId) : null
    if (src) s += ` · sumber ${src}`
  }
  if (tx.placeName) s += ` · di ${tx.placeName}`
  if (tx.note) s += ` — "${tx.note}"`
  s += `\n  id: ${tx.id}`
  return s
}

export function registerTransactionTools(server) {
  server.tool(
    'add_expense',
    'Catat pengeluaran (belanja/jajan). Uang keluar dari sebuah rekening. ' +
      'Untuk rekening pay later, ini dihitung sebagai charge (masuk tagihan statement).',
    {
      account: z.string().describe('Nama rekening sumber, mis. "gopay", "jago", atau nama pay later'),
      amount: z.union([z.number(), z.string()]).describe('Jumlah, mis. 25000, "25rb", "1,2jt"'),
      category: z.string().optional().describe('Nama kategori pengeluaran, mis. "makan"'),
      date: z.string().optional().describe('Tanggal YYYY-MM-DD (default hari ini)'),
      note: z.string().optional().describe('Catatan bebas'),
    },
    safeTool(async (a) => {
      const { accounts, categories } = await client.bootstrap()
      const acc = resolveAccount(a.account, accounts)
      const amount = parseAmount(a.amount)
      if (!(amount > 0)) throw new Error('Jumlah harus lebih dari 0.')
      const cat = a.category ? resolveCategory(a.category, categories, 'expense') : null
      const date = resolveDate(a.date)

      await client.post('/api/transactions', {
        type: 'expense',
        date,
        amount,
        accountId: acc.id,
        categoryId: cat?.id ?? null,
        note: a.note ?? null,
      })
      client.invalidate()

      const fresh = await client.bootstrap(true)
      let line = `✅ Pengeluaran ${formatRupiah(amount)} dicatat dari ${acc.name}`
      if (cat) line += ` (${cat.name})`
      line += ` — ${formatDate(date)}.`
      if (acc.kind !== 'paylater') {
        const bal = computeBalances(fresh.accounts, fresh.transactions)[acc.id]
        line += `\nSaldo ${acc.name} sekarang: ${formatRupiah(bal)}.`
      } else {
        line += `\n(Masuk tagihan pay later ${acc.name}.)`
      }
      return text(line)
    })
  )

  server.tool(
    'add_income',
    'Catat pemasukan (gaji, transferan masuk, dsb). Uang masuk ke sebuah rekening.',
    {
      account: z.string().describe('Nama rekening tujuan'),
      amount: z.union([z.number(), z.string()]).describe('Jumlah, mis. 5000000, "5jt"'),
      category: z.string().optional().describe('Nama kategori pemasukan, mis. "gaji" (lihat list_categories type income)'),
      incomeSource: z.string().optional().describe('Nama sumber pemasukan (lihat list_income_sources)'),
      date: z.string().optional().describe('Tanggal YYYY-MM-DD (default hari ini)'),
      note: z.string().optional().describe('Catatan bebas'),
    },
    safeTool(async (a) => {
      const { accounts, categories, incomeSources } = await client.bootstrap()
      const acc = resolveAccount(a.account, accounts, { cashOnly: true })
      const amount = parseAmount(a.amount)
      if (!(amount > 0)) throw new Error('Jumlah harus lebih dari 0.')
      const cat = a.category ? resolveCategory(a.category, categories, 'income') : null
      const src = a.incomeSource ? resolveIncomeSource(a.incomeSource, incomeSources) : null
      const date = resolveDate(a.date)

      await client.post('/api/transactions', {
        type: 'income',
        date,
        amount,
        accountId: acc.id,
        categoryId: cat?.id ?? null,
        incomeSourceId: src?.id ?? null,
        note: a.note ?? null,
      })
      client.invalidate()

      const fresh = await client.bootstrap(true)
      const bal = computeBalances(fresh.accounts, fresh.transactions)[acc.id]
      let line = `✅ Pemasukan ${formatRupiah(amount)} dicatat ke ${acc.name}`
      const tags = [cat?.name, src?.name].filter(Boolean)
      if (tags.length) line += ` (${tags.join(', ')})`
      line += ` — ${formatDate(date)}.\nSaldo ${acc.name} sekarang: ${formatRupiah(bal)}.`
      return text(line)
    })
  )

  server.tool(
    'add_transfer',
    'Transfer/pindah uang antar rekening. Bisa dengan biaya admin (fee).',
    {
      from: z.string().describe('Nama rekening asal'),
      to: z.string().describe('Nama rekening tujuan'),
      amount: z.union([z.number(), z.string()]).describe('Jumlah transfer'),
      fee: z.union([z.number(), z.string()]).optional().describe('Biaya admin (opsional)'),
      date: z.string().optional().describe('Tanggal YYYY-MM-DD (default hari ini)'),
      note: z.string().optional().describe('Catatan bebas'),
    },
    safeTool(async (a) => {
      const { accounts } = await client.bootstrap()
      const from = resolveAccount(a.from, accounts)
      const to = resolveAccount(a.to, accounts)
      if (from.id === to.id) throw new Error('Rekening asal dan tujuan tidak boleh sama.')
      const amount = parseAmount(a.amount)
      if (!(amount > 0)) throw new Error('Jumlah transfer harus lebih dari 0.')
      const fee = a.fee ? parseAmount(a.fee) : 0
      const date = resolveDate(a.date)

      await client.post('/api/transactions', {
        type: 'transfer',
        date,
        amount,
        fromAccountId: from.id,
        toAccountId: to.id,
        fee,
        note: a.note ?? null,
      })
      client.invalidate()

      const fresh = await client.bootstrap(true)
      const bals = computeBalances(fresh.accounts, fresh.transactions)
      let line = `✅ Transfer ${formatRupiah(amount)} dari ${from.name} ke ${to.name}`
      if (fee > 0) line += ` (biaya ${formatRupiah(fee)})`
      line += ` — ${formatDate(date)}.`
      if (from.kind !== 'paylater') line += `\nSaldo ${from.name}: ${formatRupiah(bals[from.id])}.`
      if (to.kind !== 'paylater') line += `\nSaldo ${to.name}: ${formatRupiah(bals[to.id])}.`
      return text(line)
    })
  )

  server.tool(
    'list_transactions',
    'Cari & daftar transaksi dengan filter: rentang tanggal, tipe, kategori, rekening, sumber pemasukan, kata kunci ' +
      '(catatan atau nama/alamat tempat), dan nominal. Selalu memberi jumlah & total nominal SEMUA transaksi yang cocok ' +
      '(bukan cuma baris yang ditampilkan): pakai angka itu untuk "total X berapa" atau "berapa kali". ' +
      'Tanpa period = semua waktu. Dipakai juga untuk mencari id sebelum update_transaction/delete_transaction.',
    {
      ...periodParam,
      type: z.enum(['expense', 'income', 'transfer', 'installment']).optional()
        .describe('expense = pengeluaran, income = pemasukan, transfer, installment = pembelian cicilan'),
      category: z.string().optional().describe('Nama kategori'),
      account: z.string().optional().describe('Nama rekening (cocok sebagai rekening transaksi, asal, atau tujuan transfer)'),
      incomeSource: z.string().optional().describe('Nama sumber pemasukan'),
      query: z.string().optional().describe('Kata kunci di catatan atau nama/alamat tempat, mis. "kopi", "indomaret"'),
      minAmount: z.union([z.number(), z.string()]).optional().describe('Nominal minimum, mis. 100000, "100rb"'),
      maxAmount: z.union([z.number(), z.string()]).optional().describe('Nominal maksimum'),
      sort: z.enum(['newest', 'oldest', 'largest', 'smallest']).optional().describe('Urutan baris (default newest)'),
      limit: z.number().optional().describe('Jumlah baris yang ditampilkan (default 10, maks 50). Total tetap dari semua hasil.'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const range = hasRange(a) ? resolveRange(a) : null
      const filters = []
      const cat = a.category
        ? resolveCategory(a.category, boot.categories, a.type === 'income' || a.type === 'expense' ? a.type : undefined)
        : null
      const acc = a.account ? resolveAccount(a.account, boot.accounts) : null
      const src = a.incomeSource ? resolveIncomeSource(a.incomeSource, boot.incomeSources || []) : null
      const q = a.query ? a.query.toLowerCase().trim() : ''
      // 0 = tidak diisi (model kadang mengisi angka opsional yang tidak dipakai dengan 0).
      const min = parseAmount(a.minAmount ?? 0) || null
      const max = parseAmount(a.maxAmount ?? 0) || null
      if (a.type) filters.push(`tipe ${TYPE_LABEL[a.type].toLowerCase()}`)
      if (cat) filters.push(`kategori ${cat.name}`)
      if (acc) filters.push(`rekening ${acc.name}`)
      if (src) filters.push(`sumber ${src.name}`)
      if (q) filters.push(`kata kunci "${a.query.trim()}"`)
      if (min !== null) filters.push(`nominal ≥ ${formatRupiah(min)}`)
      if (max !== null) filters.push(`nominal ≤ ${formatRupiah(max)}`)

      const matches = boot.transactions.filter((t) =>
        (!range || inRange(t, range)) &&
        (!a.type || t.type === a.type) &&
        (!cat || t.categoryId === cat.id) &&
        (!acc || t.accountId === acc.id || t.fromAccountId === acc.id || t.toAccountId === acc.id) &&
        (!src || t.incomeSourceId === src.id) &&
        matchesQuery(t, q) &&
        (min === null || t.amount >= min) &&
        (max === null || t.amount <= max)
      )

      let out = `🧾 *Transaksi* · ${range ? range.label : 'semua waktu'}`
      if (filters.length) out += `\nFilter: ${filters.join(', ')}`
      if (!matches.length) return text(`${out}\n\nTidak ada transaksi yang cocok.`)

      // Total per tipe dari SEMUA hasil.
      const totals = {}
      let fee = 0
      for (const t of matches) {
        const g = (totals[t.type] ||= { amount: 0, count: 0 })
        g.amount += t.amount
        g.count++
        if (t.type === 'transfer') fee += t.fee || 0
      }
      const parts = ['expense', 'income', 'transfer', 'installment']
        .filter((k) => totals[k])
        .map((k) => {
          const name = { expense: 'pengeluaran', income: 'pemasukan', transfer: 'transfer', installment: 'beli cicilan' }[k]
          return `${name} ${formatRupiah(totals[k].amount)} (${totals[k].count}x)`
        })
      out += `\nCocok: ${matches.length} transaksi · ${parts.join(' · ')}`
      if (fee > 0) out += `\nBiaya admin transfer di hasil ini: ${formatRupiah(fee)}`

      // API mengirim transaksi terurut tanggal terbaru dulu; sort stabil menjaga urutan itu untuk tanggal yang sama.
      const rows = [...matches]
      if (a.sort === 'oldest') rows.reverse()
      else if (a.sort === 'largest') rows.sort((x, y) => y.amount - x.amount)
      else if (a.sort === 'smallest') rows.sort((x, y) => x.amount - y.amount)
      const limit = Math.min(50, Math.max(1, Math.round(Number(a.limit)) || 10))
      const shown = rows.slice(0, limit)
      const order = { oldest: 'terlama dulu', largest: 'terbesar dulu', smallest: 'terkecil dulu' }[a.sort] || 'terbaru dulu'
      out += `\n\nDitampilkan ${shown.length} dari ${matches.length} (${order}):\n`
      out += shown.map((t) => `• ${describeTx(t, boot)}`).join('\n')
      return text(out)
    })
  )

  server.tool(
    'update_transaction',
    'Ubah/koreksi transaksi yang sudah ada berdasarkan id. Pakai ini untuk membetulkan ' +
      'nominal/kategori/catatan/tanggal yang salah — JANGAN membuat transaksi baru untuk koreksi. ' +
      'Cari id dulu via list_transactions. Hanya field yang diisi yang diubah.',
    {
      id: z.string().describe('id transaksi (mis. dari list_transactions)'),
      amount: z.union([z.number(), z.string()]).optional().describe('Nominal baru, mis. 30000, "30rb"'),
      category: z.string().optional().describe('Kategori baru (untuk income/expense)'),
      account: z.string().optional().describe('Rekening baru (untuk income/expense)'),
      date: z.string().optional().describe('Tanggal baru YYYY-MM-DD'),
      note: z.string().optional().describe('Catatan baru'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const existing = boot.transactions.find((t) => t.id === a.id)
      if (!existing) throw new Error(`Transaksi dengan id "${a.id}" tidak ditemukan. Cek dulu via list_transactions.`)

      const patch = {}
      if (a.amount !== undefined) {
        const amt = parseAmount(a.amount)
        if (!(amt > 0)) throw new Error('Nominal harus lebih dari 0.')
        patch.amount = amt
      }
      if (a.note !== undefined) patch.note = a.note
      if (a.date !== undefined) patch.date = resolveDate(a.date)
      if (a.account !== undefined) {
        if (existing.type === 'transfer') throw new Error('Untuk transfer, ubah rekening tidak didukung lewat tool ini.')
        patch.accountId = resolveAccount(a.account, boot.accounts).id
      }
      if (a.category !== undefined) {
        const type = existing.type === 'income' ? 'income' : 'expense'
        patch.categoryId = resolveCategory(a.category, boot.categories, type).id
      }
      if (Object.keys(patch).length === 0) throw new Error('Tidak ada perubahan yang diberikan.')

      const updated = await client.put(`/api/transactions/${a.id}`, patch)
      client.invalidate()
      const fresh = await client.bootstrap(true)
      let line = `✏️ Transaksi diperbarui:\n${describeTx(updated, fresh)}`
      // tampilkan saldo terbaru rekening terkait (kalau cash)
      const bals = computeBalances(fresh.accounts, fresh.transactions)
      const acc = fresh.accounts.find((x) => x.id === updated.accountId)
      if (acc && acc.kind !== 'paylater') line += `\n\nSaldo ${acc.name}: ${formatRupiah(bals[acc.id])}.`
      return text(line)
    })
  )

  server.tool(
    'delete_transaction',
    'Hapus transaksi berdasarkan id (mis. salah catat/dobel). Cari id via list_transactions dulu.',
    {
      id: z.string().describe('id transaksi yang akan dihapus'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const existing = boot.transactions.find((t) => t.id === a.id)
      if (!existing) throw new Error(`Transaksi dengan id "${a.id}" tidak ditemukan.`)
      const desc = describeTx(existing, boot)

      await client.del(`/api/transactions/${a.id}`)
      client.invalidate()
      return text(`🗑️ Transaksi dihapus:\n${desc}`)
    })
  )
}
