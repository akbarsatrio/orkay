import { z } from 'zod'
import { client } from '../client.js'
import { resolveAccount, resolveCategory } from '../resolve.js'
import { text, safeTool, parseAmount } from '../util.js'
import {
  formatRupiah, formatSigned, formatPctChange, formatShare, formatDate, periodLabel,
  monthNamesID, dayNamesID, toISODate,
} from '../format.js'
import { periodParam, resolveRange, addDays, spanLabel, weekStart, dayCount } from '../range.js'
import {
  dayOf, inRange, summarize, expenseEntries, incomeEntries, matchesQuery, groupEntries, buckets, bucketKey,
} from '../analytics.js'

const DEFINITION =
  'Definisi sama dengan web: pengeluaran = transaksi pengeluaran (termasuk belanja pay later & bayar termin cicilan); ' +
  'transfer antar rekening, bayar tagihan pay later, dan pembelian cicilan bukan pengeluaran. Biaya admin transfer ' +
  'tidak masuk total pengeluaran, tapi masuk rincian per kategori & anggaran kalau berkategori.'

function nameIn(list, id, fallback) {
  return (list || []).find((x) => x.id === id)?.name || fallback
}

// "Rp X vs Rp Y → +Rp Z (+12%)"
function versus(cur, prev, fmt = formatRupiah) {
  const pct = formatPctChange(cur, prev)
  return `${fmt(cur)} vs ${fmt(prev)} → ${formatSigned(cur - prev)}${pct ? ` (${pct})` : ''}`
}

const txsIn = (boot, r) => boot.transactions.filter((t) => inRange(t, r))

export function registerReportTools(server) {
  server.tool(
    'get_summary',
    'Ringkasan keuangan sebuah rentang (default bulan ini): pemasukan, pengeluaran, selisih (net), rasio tabungan, ' +
      'rata-rata pengeluaran, jumlah transaksi, kategori pengeluaran teratas, pemasukan per sumber, pengeluaran terbesar, ' +
      'dan perbandingan dengan periode sebelumnya (selisih & persen sudah dihitung; periode berjalan juga dibandingkan ' +
      'sampai hari yang sama). Untuk setahun ada rincian per bulan. ' + DEFINITION,
    {
      ...periodParam,
      compare: z.boolean().optional().describe('Bandingkan dengan periode sebelumnya (default true)'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const r = resolveRange(a)
      const txs = txsIn(boot, r)
      const s = summarize(txs)

      let out = `🗓️ *Ringkasan ${r.label}*\n`
      if (!s.count) out += '\nBelum ada transaksi di periode ini.'
      else {
        out += `\nPemasukan: ${formatRupiah(s.income)}` +
          `\nPengeluaran: ${formatRupiah(s.expense)}` +
          `\nSelisih: *${formatSigned(s.net)}*${s.net < 0 ? ' (defisit)' : ''}`
        if (s.income > 0) out += `\nRasio tabungan: ${Math.round((s.net / s.income) * 100)}% dari pemasukan`

        // Setahun: rata-rata dibagi bulan yang ada transaksinya (sama dengan halaman Laporan web).
        const byMonth = new Map()
        if (r.kind === 'year') {
          for (const t of txs) {
            const m = (byMonth.get(dayOf(t).slice(5, 7)) || { income: 0, expense: 0 })
            if (t.type === 'income') m.income += t.amount
            else if (t.type === 'expense') m.expense += t.amount
            byMonth.set(dayOf(t).slice(5, 7), m)
          }
          out += `\nRata-rata pengeluaran: ${formatRupiah(s.expense / byMonth.size)}/bulan (${byMonth.size} bulan ada transaksi)`
        } else if (r.elapsedDays > 1) {
          out += `\nRata-rata pengeluaran: ${formatRupiah(s.expense / r.elapsedDays)}/hari (${r.elapsedDays} hari${r.ongoing ? ' s/d hari ini' : ''})`
        }
        if (s.fee > 0) out += `\nBiaya admin transfer: ${formatRupiah(s.fee)} (di luar total pengeluaran)`
        out += `\nJumlah transaksi: ${s.count} (${s.expenseCount} keluar, ${s.incomeCount} masuk, ${s.transferCount} transfer` +
          `${s.installmentCount ? `, ${s.installmentCount} beli cicilan` : ''})`

        const expenses = expenseEntries(txs)
        const byCat = groupEntries(expenses, (e) => e.categoryId)
        if (byCat.length) {
          const total = byCat.reduce((sum, g) => sum + g.amount, 0)
          const fees = expenses.filter((e) => e.isFee).reduce((sum, e) => sum + e.amount, 0)
          out += `\n\nKategori pengeluaran teratas${fees ? ' (termasuk biaya admin berkategori)' : ''}:`
          for (const g of byCat.slice(0, 5)) {
            out += `\n• ${nameIn(boot.categories, g.key, 'Tanpa kategori')}: ${formatRupiah(g.amount)} (${formatShare(g.amount, total)})`
          }
          if (byCat.length > 5) out += `\n• ${byCat.length - 5} kategori lain: ${formatRupiah(byCat.slice(5).reduce((sum, g) => sum + g.amount, 0))}`
        }

        const bySource = groupEntries(incomeEntries(txs), (e) => e.incomeSourceId)
        if (bySource.length) {
          out += '\n\nPemasukan per sumber:'
          for (const g of bySource) out += `\n• ${nameIn(boot.incomeSources, g.key, 'Tanpa sumber')}: ${formatRupiah(g.amount)} (${formatShare(g.amount, s.income)})`
        }

        const biggest = txs.filter((t) => t.type === 'expense').sort((x, y) => y.amount - x.amount)[0]
        if (biggest) {
          const cat = nameIn(boot.categories, biggest.categoryId, null)
          out += `\n\nPengeluaran terbesar: ${formatRupiah(biggest.amount)} — ${formatDate(dayOf(biggest))}` +
            `${cat ? ` [${cat}]` : ''} @ ${nameIn(boot.accounts, biggest.accountId, '-')}${biggest.note ? ` "${biggest.note}"` : ''}`
        }

        if (byMonth.size) {
          out += '\n\nPer bulan (masuk / keluar / selisih):'
          for (const [mm, m] of [...byMonth].sort(([x], [y]) => x.localeCompare(y))) {
            out += `\n• ${monthNamesID[Number(mm) - 1].slice(0, 3)}: ${formatRupiah(m.income)} / ${formatRupiah(m.expense)} / ${formatSigned(m.income - m.expense)}`
          }
        }
      }

      if (a.compare !== false) {
        const p = summarize(txsIn(boot, r.prev))
        out += `\n\nDibanding ${r.prev.label}:` +
          `\n• Pemasukan: ${versus(s.income, p.income)}` +
          `\n• Pengeluaran: ${versus(s.expense, p.expense)}` +
          `\n• Selisih: ${versus(s.net, p.net, formatSigned)}`
        if (r.ongoing && r.elapsedDays > 0) {
          // Periode berjalan vs periode penuh tidak adil; bandingkan juga sampai hari ke-N yang sama.
          const end = addDays(r.prev.from, r.elapsedDays - 1)
          const same = { from: r.prev.from, to: end < r.prev.to ? end : r.prev.to }
          const ps = summarize(txsIn(boot, same))
          out += `\nPeriode ini belum selesai. Sampai hari yang sama (${spanLabel(same.from, same.to)}):` +
            `\n• Pemasukan: ${versus(s.income, ps.income)}` +
            `\n• Pengeluaran: ${versus(s.expense, ps.expense)}`
        }
      }
      return text(out)
    })
  )

  server.tool(
    'get_breakdown',
    'Rincian pengeluaran atau pemasukan per kelompok dalam sebuah rentang (default bulan ini): per kategori, sumber ' +
      'pemasukan, rekening, tempat, atau hari dalam minggu. Memberi nominal, porsi %, jumlah transaksi, total, dan ' +
      'opsional perbandingan tiap kelompok dengan periode sebelumnya. Pakai untuk "paling boros di mana/kategori apa", ' +
      '"kategori apa yang naik". ' + DEFINITION,
    {
      ...periodParam,
      type: z.enum(['expense', 'income']).optional().describe('expense (default) atau income'),
      by: z.enum(['category', 'source', 'account', 'place', 'weekday']).optional().describe(
        'Kelompok: category (default pengeluaran), source = sumber pemasukan (default pemasukan), account = rekening, ' +
          'place = tempat transaksi, weekday = hari Senin-Minggu'
      ),
      category: z.string().optional().describe('Batasi ke satu kategori (mis. lihat kategori Makan per tempat)'),
      account: z.string().optional().describe('Batasi ke satu rekening'),
      query: z.string().optional().describe('Kata kunci di catatan atau nama/alamat tempat'),
      compare: z.boolean().optional().describe('Tambahkan perbandingan tiap kelompok dengan periode sebelumnya'),
      limit: z.number().optional().describe('Jumlah kelompok ditampilkan (default 10, maks 50); sisanya digabung'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const r = resolveRange(a)
      const type = a.type || 'expense'
      const by = a.by || (type === 'income' ? 'source' : 'category')
      if (by === 'source' && type !== 'income') throw new Error('by "source" hanya untuk type income.')
      const cat = a.category ? resolveCategory(a.category, boot.categories, type) : null
      const acc = a.account ? resolveAccount(a.account, boot.accounts) : null
      const q = a.query ? a.query.toLowerCase().trim() : ''

      const entriesIn = (range) => {
        const txs = boot.transactions.filter((t) => inRange(t, range) && matchesQuery(t, q))
        return (type === 'income' ? incomeEntries(txs) : expenseEntries(txs))
          .filter((e) => (!cat || e.categoryId === cat.id) && (!acc || e.accountId === acc.id))
      }
      const placeNames = new Map()
      const keyOf = {
        category: (e) => e.categoryId,
        source: (e) => e.incomeSourceId,
        account: (e) => e.accountId,
        place: (e) => {
          const key = e.tx.placeId || e.tx.placeName || null
          if (key && !placeNames.has(key)) placeNames.set(key, e.tx.placeName || e.tx.placeAddress || key)
          return key
        },
        weekday: (e) => new Date(dayOf(e.tx) + 'T00:00:00').getDay(),
      }[by]
      const labelOf = {
        category: (k) => nameIn(boot.categories, k, 'Tanpa kategori'),
        source: (k) => nameIn(boot.incomeSources, k, 'Tanpa sumber'),
        account: (k) => nameIn(boot.accounts, k, 'Tanpa rekening'),
        place: (k) => (k === null ? 'Tanpa lokasi' : placeNames.get(k)),
        weekday: (k) => dayNamesID[k],
      }[by]

      const entries = entriesIn(r)
      const groups = groupEntries(entries, keyOf)
      // Hari tanpa pengeluaran tetap ditampilkan (Rp 0) supaya "hari paling hemat" tidak salah baca.
      if (by === 'weekday' && entries.length) {
        for (let i = 0; i < Math.min(7, r.elapsedDays); i++) {
          const dow = new Date(addDays(r.from, i) + 'T00:00:00').getDay()
          if (!groups.some((g) => g.key === dow)) groups.push({ key: dow, amount: 0, count: 0 })
        }
      }
      const total = groups.reduce((s, g) => s + g.amount, 0)
      const fees = entries.filter((e) => e.isFee).reduce((s, e) => s + e.amount, 0)

      const what = type === 'income' ? 'Pemasukan' : 'Pengeluaran'
      const byLabel = { category: 'kategori', source: 'sumber', account: 'rekening', place: 'tempat', weekday: 'hari' }[by]
      let out = `📊 *${what} per ${byLabel}* · ${r.label}`
      const filters = [cat && `kategori ${cat.name}`, acc && `rekening ${acc.name}`, q && `kata kunci "${a.query.trim()}"`].filter(Boolean)
      if (filters.length) out += `\nFilter: ${filters.join(', ')}`
      if (!groups.length) return text(`${out}\n\nTidak ada ${what.toLowerCase()} di periode ini.`)

      const prevGroups = a.compare ? new Map(groupEntries(entriesIn(r.prev), keyOf).map((g) => [g.key, g])) : null
      // Hari dalam minggu: rata-rata per kemunculan hari itu (rentang bisa punya 4 Senin tapi 5 Sabtu).
      const weekdayCount = new Map()
      if (by === 'weekday' && r.elapsedDays > 0) {
        for (let i = 0; i < r.elapsedDays; i++) {
          const dow = new Date(addDays(r.from, i) + 'T00:00:00').getDay()
          weekdayCount.set(dow, (weekdayCount.get(dow) || 0) + 1)
        }
      }

      const limit = Math.min(50, Math.max(1, Math.round(Number(a.limit)) || 10))
      out += '\n'
      for (const g of groups.slice(0, limit)) {
        out += `\n• ${labelOf(g.key)}: ${formatRupiah(g.amount)} (${formatShare(g.amount, total)}) · ${g.count} trx`
        const n = weekdayCount.get(g.key)
        if (n) out += ` · rata-rata ${formatRupiah(g.amount / n)} per ${dayNamesID[g.key]} (${n} hari)`
        if (prevGroups) out += `\n  vs ${r.prev.label}: ${versus(g.amount, prevGroups.get(g.key)?.amount || 0)}`
      }
      if (groups.length > limit) {
        const rest = groups.slice(limit)
        out += `\n• ${rest.length} lainnya: ${formatRupiah(rest.reduce((s, g) => s + g.amount, 0))}`
      }
      if (prevGroups) {
        const gone = [...prevGroups.values()].filter((g) => !groups.some((x) => x.key === g.key))
        for (const g of gone) out += `\n• ${labelOf(g.key) ?? 'Lainnya'}: Rp 0 (di ${r.prev.label} ${formatRupiah(g.amount)})`
      }
      out += `\n———\nTotal: *${formatRupiah(total)}*`
      if (fees) out += ` (termasuk biaya admin transfer ${formatRupiah(fees)})`
      if (prevGroups) {
        const prevTotal = [...prevGroups.values()].reduce((s, g) => s + g.amount, 0)
        out += `\nTotal vs ${r.prev.label}: ${versus(total, prevTotal)}`
        if (r.ongoing) out += '\n(Periode ini belum selesai; pembandingnya periode penuh.)'
      }
      return text(out)
    })
  )

  server.tool(
    'get_trend',
    'Tren pemasukan, pengeluaran, dan selisih per hari / minggu (Senin-Minggu) / bulan dalam sebuah rentang, plus ' +
      'rata-rata, tertinggi, dan terendah. Default: 6 bulan terakhir per bulan, 8 minggu terakhir per minggu, ' +
      '30 hari terakhir per hari. Dengan filter kategori, yang ditampilkan pengeluaran kategori itu. ' + DEFINITION,
    {
      ...periodParam,
      interval: z.enum(['day', 'week', 'month']).optional().describe('Ukuran ember waktu (default month)'),
      category: z.string().optional().describe('Hanya pengeluaran kategori ini'),
      account: z.string().optional().describe('Hanya transaksi rekening ini'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const interval = a.interval || 'month'
      const today = toISODate(new Date())
      let r
      if (a.period) r = resolveRange(a)
      else if (interval === 'month') {
        const d = new Date()
        r = resolveRange({ period: `${toISODate(new Date(d.getFullYear(), d.getMonth() - 5, 1))}..${toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0))}` })
      } else if (interval === 'week') {
        const start = weekStart(today)
        r = resolveRange({ period: `${addDays(start, -49)}..${addDays(start, 6)}` })
      } else r = resolveRange({ period: 'last_30_days' })

      const list = buckets(r, interval)
      if (list.length > 120) throw new Error(`Terlalu banyak titik (${list.length}). Perkecil rentang atau pakai interval lebih besar.`)
      const cat = a.category ? resolveCategory(a.category, boot.categories, 'expense') : null
      const acc = a.account ? resolveAccount(a.account, boot.accounts) : null

      const rows = new Map(list.map((b) => [b.key, { ...b, income: 0, expense: 0 }]))
      const txs = boot.transactions.filter((t) => inRange(t, r))
      if (cat) {
        for (const e of expenseEntries(txs)) {
          if (e.categoryId !== cat.id || (acc && e.accountId !== acc.id)) continue
          rows.get(bucketKey(dayOf(e.tx), interval)).expense += e.amount
        }
      } else {
        for (const t of txs) {
          if (acc && t.accountId !== acc.id) continue
          const row = rows.get(bucketKey(dayOf(t), interval))
          if (t.type === 'income') row.income += t.amount
          else if (t.type === 'expense') row.expense += t.amount
        }
      }

      const unit = { day: 'hari', week: 'minggu', month: 'bulan' }[interval]
      let out = `📈 *Tren ${cat ? `pengeluaran ${cat.name}` : 'arus kas'} per ${unit}* · ${r.label}`
      if (acc) out += `\nFilter: rekening ${acc.name}`
      out += '\n'
      const all = [...rows.values()].filter((b) => b.from <= today)
      for (const b of all) {
        const ongoing = b.to > today
        out += cat
          ? `\n• ${b.label}: ${formatRupiah(b.expense)}`
          : `\n• ${b.label}: masuk ${formatRupiah(b.income)} · keluar ${formatRupiah(b.expense)} · selisih ${formatSigned(b.income - b.expense)}`
        if (ongoing) out += ' (berjalan)'
      }
      if (!all.length) return text(`${out}\nRentang ini belum dimulai.`)

      // Statistik dari ember yang sudah lengkap saja supaya ember berjalan tidak menurunkan rata-rata.
      const complete = all.filter((b) => b.to <= today)
      const basis = complete.length ? complete : all
      const expenses = basis.map((b) => b.expense)
      const avg = expenses.reduce((s, v) => s + v, 0) / basis.length
      const hi = basis.reduce((m, b) => (b.expense > m.expense ? b : m), basis[0])
      const lo = basis.reduce((m, b) => (b.expense < m.expense ? b : m), basis[0])
      const note = complete.length && complete.length < all.length ? `, tanpa ${unit} berjalan` : ''
      out += `\n———\nRata-rata pengeluaran: ${formatRupiah(avg)}/${unit} (${basis.length} ${unit}${note})` +
        `\nTertinggi: ${hi.label} ${formatRupiah(hi.expense)} · Terendah: ${lo.label} ${formatRupiah(lo.expense)}`
      if (!cat) {
        const inc = basis.reduce((s, b) => s + b.income, 0) / basis.length
        out += `\nRata-rata pemasukan: ${formatRupiah(inc)}/${unit}`
      }
      return text(out)
    })
  )

  server.tool(
    'get_budget_status',
    'Status anggaran (budget) tiap kategori untuk satu bulan (default bulan ini), sama dengan halaman Anggaran web: ' +
      'batas, terpakai (termasuk biaya admin transfer berkategori), sisa, persen, status, total, dan untuk bulan berjalan ' +
      'sisa per hari sampai akhir bulan.',
    {
      ...periodParam,
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const month = resolveRange(a)
      if (month.kind !== 'month') throw new Error('Anggaran dihitung per bulan: pakai period this_month, last_month, atau "YYYY-MM".')
      const period = month.from.slice(0, 7)
      const rows = boot.budgets
        .map((b) => ({ ...b, cat: boot.categories.find((c) => c.id === b.categoryId) }))
        .filter((b) => b.cat)
      if (!rows.length) return text('Belum ada anggaran yang diset.')

      const spent = {}
      for (const e of expenseEntries(boot.transactions.filter((t) => inRange(t, month)))) {
        spent[e.categoryId] = (spent[e.categoryId] || 0) + e.amount
      }

      const today = toISODate(new Date())
      const current = today >= month.from && today <= month.to
      const daysLeft = current ? dayCount(today, month.to) : 0

      const items = rows
        .map((b) => {
          const used = spent[b.categoryId] || 0
          const pct = b.limit ? (used / b.limit) * 100 : 0
          return { ...b, used, pct, remaining: b.limit - used }
        })
        .sort((x, y2) => y2.pct - x.pct)

      let out = `🎯 *Anggaran ${periodLabel(period)}*${current ? ` (sisa ${daysLeft} hari termasuk hari ini)` : ''}\n`
      for (const b of items) {
        const status = b.remaining < 0 ? 'Lewat batas' : b.remaining === 0 ? 'Pas' : b.pct >= 85 ? 'Hampir habis' : 'Aman'
        out += `\n• ${b.cat.name}: ${formatRupiah(b.used)} / ${formatRupiah(b.limit)} (${Math.round(b.pct)}%) · ${status}` +
          `\n  Sisa: ${b.remaining < 0 ? formatSigned(b.remaining) : formatRupiah(b.remaining)}`
        if (current && b.remaining > 0) out += ` (≈ ${formatRupiah(b.remaining / daysLeft)}/hari)`
      }
      const limit = items.reduce((s, b) => s + b.limit, 0)
      const used = items.reduce((s, b) => s + b.used, 0)
      const over = items.filter((b) => b.remaining < 0).length
      out += `\n———\nTotal: ${formatRupiah(used)} / ${formatRupiah(limit)} (${formatShare(used, limit)}) · sisa ${limit - used < 0 ? formatSigned(limit - used) : formatRupiah(limit - used)}` +
        `\nLewat batas: ${over} dari ${items.length} kategori`
      return text(out)
    })
  )

  server.tool(
    'set_budget',
    'Set/ubah budget bulanan untuk sebuah kategori pengeluaran (mis. "budget makan 2jt"). ' +
      'Kalau kategori sudah punya budget, nilainya diperbarui.',
    {
      category: z.string().describe('Nama kategori pengeluaran'),
      limit: z.union([z.number(), z.string()]).describe('Batas budget per bulan, mis. 2000000, "2jt"'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const cat = resolveCategory(a.category, boot.categories, 'expense')
      const limit = parseAmount(a.limit)
      if (!(limit > 0)) throw new Error('Batas budget harus lebih dari 0.')

      await client.post('/api/budgets', { categoryId: cat.id, limit })
      client.invalidate()
      return text(`✅ Budget ${cat.name} diset ${formatRupiah(limit)}/bulan.`)
    })
  )

  server.tool(
    'delete_budget',
    'Hapus budget sebuah kategori. Konfirmasi dulu ke user sebelum menghapus.',
    {
      category: z.string().describe('Nama kategori yang budgetnya mau dihapus'),
    },
    safeTool(async (a) => {
      const boot = await client.bootstrap()
      const cat = resolveCategory(a.category, boot.categories, 'expense')
      const budget = boot.budgets.find((b) => b.categoryId === cat.id)
      if (!budget) return text(`Kategori ${cat.name} belum punya budget.`)
      await client.del(`/api/budgets/${budget.id}`)
      client.invalidate()
      return text(`🗑️ Budget ${cat.name} dihapus.`)
    })
  )
}
