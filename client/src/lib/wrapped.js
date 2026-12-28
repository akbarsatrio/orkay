import { filterPeriod, periodCategoryBreakdown, periodKey, periodSummary, sumBy } from './selectors.js'
import { dayName, monthNamesID, monthShortID, toISODate } from './format.js'

// Belanja sehari-hari: tanpa tagihan rutin & cicilan, supaya "hari paling boros" bukan sekadar tanggal bayar kos.
const isDaily = (t) => t.type === 'expense' && !t.recurringId && !t.installmentId

const nextDay = (iso) => {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + 1)
  return toISODate(d)
}

// Senin = 0 .. Minggu = 6
const weekdayIndex = (iso) => (new Date(iso + 'T00:00:00').getDay() + 6) % 7
const WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

function longestStreak(days) {
  let best = 0
  let run = 0
  let prev = null
  for (const iso of [...days].sort()) {
    run = prev && nextDay(prev) === iso ? run + 1 : 1
    best = Math.max(best, run)
    prev = iso
  }
  return best
}

// Nilai per bulan menurut `valueOf(transaksi sebulan)`: total rupiah, atau jumlah transaksi di mode share.
function byMonth(txs, year, valueOf) {
  const months = monthShortID.map((label, m) => ({
    label,
    name: monthNamesID[m],
    value: valueOf(txs.filter((t) => t.date.startsWith(periodKey(year, m)))),
  }))
  return { months, top: months.reduce((a, b) => (b.value > a.value ? b : a)) }
}

function dayParts(iso) {
  const date = new Date(iso + 'T00:00:00')
  return { weekday: dayName(iso), day: date.getDate(), month: monthNamesID[date.getMonth()] }
}

function biggestDay(daily, categoryMap) {
  const byDay = new Map()
  for (const t of daily) {
    if (!byDay.has(t.date)) byDay.set(t.date, [])
    byDay.get(t.date).push(t)
  }
  let best = null
  for (const [iso, items] of byDay) {
    const total = sumBy(items, 'expense')
    if (!best || total > best.total) best = { iso, items, total }
  }
  if (!best) return null
  return {
    total: best.total,
    ...dayParts(best.iso),
    items: best.items
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map((t) => ({ name: t.note?.trim() || categoryMap[t.categoryId]?.name || 'Tanpa catatan', amount: t.amount })),
  }
}

// Catatan yang paling sering ditulis; huruf besar/kecil dianggap sama.
function mostFrequentNote(daily) {
  const byNote = new Map()
  for (const t of daily) {
    const key = t.note?.trim().toLowerCase()
    if (!key) continue
    const entry = byNote.get(key) || { count: 0, total: 0 }
    entry.count += 1
    entry.total += t.amount
    byNote.set(key, entry)
  }
  let best = null
  for (const [key, entry] of byNote) {
    if (!best || entry.count > best.count || (entry.count === best.count && entry.total > best.total)) {
      best = { key, note: key[0].toUpperCase() + key.slice(1), ...entry }
    }
  }
  return best && best.count >= 3 ? best : null
}

// Rata-rata per nama hari, dibagi jumlah hari itu di rentang pencatatan (hari tanpa belanja ikut dihitung).
function weekdayAverages(daily, firstISO, lastISO, valueOf) {
  const total = Array(7).fill(0)
  const seen = Array(7).fill(0)
  for (let iso = firstISO; iso <= lastISO; iso = nextDay(iso)) seen[weekdayIndex(iso)] += 1
  for (const t of daily) total[weekdayIndex(t.date)] += valueOf(t)
  const days = WEEKDAYS.map((name, i) => ({ name, value: seen[i] ? total[i] / seen[i] : 0 }))
  return { days, top: days.reduce((a, b) => (b.value > a.value ? b : a)) }
}

// Tahun yang punya transaksi, terbaru dulu.
export function wrappedYears(transactions) {
  return [...new Set(transactions.map((t) => Number(t.date.slice(0, 4))))].sort((a, b) => b - a)
}

// Dasar yang sama untuk semua mode: rentang pencatatan dan dua slide pertama (tidak memuat uang).
function overview(txs, year) {
  const perDay = new Map()
  for (const t of txs) perDay.set(t.date, (perDay.get(t.date) || 0) + 1)
  const dates = [...perDay.keys()].sort()
  const first = dates[0]
  const last = dates[dates.length - 1]
  const monthOf = (iso) => monthNamesID[Number(iso.slice(5, 7)) - 1]
  const streak = longestStreak(dates)
  return {
    perDay,
    first,
    last,
    streak,
    activeMonths: new Set(dates.map((d) => d.slice(0, 7))).size,
    slides: [
      { id: 'intro', year, from: monthOf(first), to: monthOf(last) },
      { id: 'count', year, total: txs.length, perDay, days: perDay.size, streak },
    ],
  }
}

/**
 * Isi Wrapped satu tahun: daftar slide berurutan `{ id, ...angka }`. Slide yang datanya tidak ada dilewati.
 * Total pengeluaran & pemasukan memakai selector yang sama dengan Laporan supaya angkanya cocok.
 */
export function buildWrapped(transactions, categoryMap, year) {
  const key = periodKey(year)
  const txs = filterPeriod(transactions, key)
  if (!txs.length) return null

  const summary = periodSummary(transactions, key)
  const daily = txs.filter(isDaily)
  const { first, last, activeMonths, slides } = overview(txs, year)

  if (summary.expense > 0) {
    const categories = periodCategoryBreakdown(transactions, categoryMap, key)
      .map((c) => ({ name: c.name, value: c.value, share: c.value / summary.expense }))
    slides.push({
      id: 'spend',
      total: summary.expense,
      average: summary.expense / activeMonths,
      activeMonths,
      ...byMonth(txs, year, (month) => sumBy(month, 'expense')),
    })
    slides.push({ id: 'topCategory', ...categories[0] })
    if (categories.length >= 3) slides.push({ id: 'categories', items: categories.slice(0, 5) })
  }

  const bigDay = biggestDay(daily, categoryMap)
  if (bigDay) slides.push({ id: 'bigDay', ...bigDay })
  const frequent = mostFrequentNote(daily)
  if (frequent) slides.push({ id: 'frequent', ...frequent })
  const weekday = daily.length ? weekdayAverages(daily, first, last, (t) => t.amount) : null
  if (weekday) slides.push({ id: 'weekday', ...weekday })

  if (summary.income > 0 && summary.expense > 0) slides.push({ id: 'inOut', ...summary })

  slides.push({
    id: 'receipt',
    year,
    expense: summary.expense,
    rows: [
      { label: 'Transaksi dicatat', value: String(txs.length) },
      { label: 'Uang masuk', money: summary.income },
      { label: 'Selisih', money: summary.net },
      summary.expense > 0 && { label: 'Kategori teratas', value: slides.find((s) => s.id === 'topCategory').name },
      bigDay && { label: 'Hari paling boros', value: `${bigDay.day} ${bigDay.month}` },
      frequent && { label: 'Paling sering', value: `${frequent.note} ${frequent.count}×` },
      weekday && { label: 'Hari belanja', value: weekday.top.name },
    ].filter(Boolean),
  })

  return { year, slides }
}

export const categoryKey = (id) => `c:${id}`
export const noteKey = (note) => `n:${note}`

/**
 * Wrapped yang aman dibagikan: cerita kebiasaan, semua angkanya jumlah pencatatan (`counts: true`). Nominal sengaja tidak
 * pernah masuk ke hasilnya, jadi tidak ada yang bisa bocor lewat slide, grafik, atau teks pembaca layar.
 * `hiddenKeys` = Set categoryKey/noteKey yang tidak boleh tampil; posisinya diisi urutan berikutnya.
 * `names` = nama pribadi yang sedang tampil, untuk dipilih mana yang disembunyikan.
 */
export function buildShareWrapped(transactions, categoryMap, year, hiddenKeys) {
  const txs = filterPeriod(transactions, periodKey(year))
  if (!txs.length) return null
  const { perDay, first, last, streak, slides } = overview(txs, year)
  const counts = true

  slides.push({ id: 'spend', counts, ...byMonth(txs, year, (month) => month.length) })

  const expenses = txs.filter((t) => t.type === 'expense')
  const perCategory = new Map()
  for (const t of expenses) perCategory.set(t.categoryId, (perCategory.get(t.categoryId) || 0) + 1)
  const categories = [...perCategory]
    .filter(([id]) => !hiddenKeys.has(categoryKey(id)))
    .map(([id, value]) => ({ key: categoryKey(id), name: categoryMap[id]?.name || 'Lainnya', value, share: value / expenses.length }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5)
  if (categories.length) slides.push({ id: 'topCategory', counts, ...categories[0] })
  if (categories.length >= 3) slides.push({ id: 'categories', counts, items: categories })

  const [busiest, total] = [...perDay].reduce((a, b) => (b[1] > a[1] ? b : a))
  const bigDay = { total, ...dayParts(busiest), items: [] }
  slides.push({ id: 'bigDay', counts, ...bigDay })

  const daily = txs.filter(isDaily)
  // Catatan dari kategori yang disembunyikan ikut disembunyikan.
  const frequent = mostFrequentNote(daily.filter((t) => !hiddenKeys.has(categoryKey(t.categoryId))
    && !hiddenKeys.has(noteKey(t.note?.trim().toLowerCase()))))
  if (frequent) slides.push({ id: 'frequent', counts, note: frequent.note, count: frequent.count })
  const weekday = daily.length ? weekdayAverages(daily, first, last, () => 1) : null
  if (weekday) slides.push({ id: 'weekday', counts, ...weekday })

  slides.push({
    id: 'receipt',
    counts,
    year,
    total: txs.length,
    rows: [
      { label: 'Hari mencatat', value: String(perDay.size) },
      streak > 1 && { label: 'Berturut-turut', value: `${streak} hari` },
      categories.length > 0 && { label: 'Kategori tersering', value: categories[0].name },
      { label: 'Hari paling sibuk', value: `${bigDay.day} ${bigDay.month}` },
      frequent && { label: 'Paling sering', value: `${frequent.note} ${frequent.count}×` },
      weekday && { label: 'Hari jajan', value: weekday.top.name },
    ].filter(Boolean),
  })

  return {
    year,
    slides,
    names: [
      ...categories.map((c) => ({ key: c.key, name: c.name })),
      ...(frequent ? [{ key: noteKey(frequent.key), name: frequent.note }] : []),
    ],
  }
}
