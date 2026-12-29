// Rentang tanggal untuk tool analisis. Dihitung di sini, bukan oleh model, supaya "minggu ini", "bulan lalu", dst.
// selalu tepat. Minggu dimulai Senin. Semua tanggal ISO "YYYY-MM-DD" di zona waktu lokal server.
//
// Satu parameter `period` (bukan range/from/to terpisah): model function-calling cenderung mengisi semua parameter
// sekaligus, dan isian yang saling bertentangan tidak bisa ditebak maksudnya.
import { z } from 'zod'
import { toISODate, formatDate, monthNamesID, monthShortID } from './format.js'

export const PERIOD_PRESETS = [
  'today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month',
  'this_year', 'last_year', 'last_7_days', 'last_30_days', 'last_90_days',
]

const DATE = '\\d{4}-\\d{2}-\\d{2}'
const PERIOD_RE = new RegExp(`^(${PERIOD_PRESETS.join('|')}|\\d{4}|\\d{4}-(0[1-9]|1[0-2])|${DATE}|${DATE}\\.\\.${DATE})$`)

// Parameter periode bersama untuk semua tool analisis.
export const periodParam = {
  period: z.string().regex(PERIOD_RE, 'period tidak dikenal').optional().describe(
    'Periode, isi SATU nilai: preset relatif dari hari ini (today, yesterday, this_week, last_week [Senin-Minggu], ' +
      'this_month, last_month, this_year, last_year, last_7_days, last_30_days, last_90_days), bulan "YYYY-MM", ' +
      'tahun "YYYY", tanggal "YYYY-MM-DD", atau rentang "YYYY-MM-DD..YYYY-MM-DD" (inklusif). Default this_month.'
  ),
}

export function hasRange(a) {
  return Boolean(a.period)
}

const parse = (iso) => new Date(iso + 'T00:00:00')
const validDate = (iso) => toISODate(parse(iso)) === iso

export function addDays(iso, n) {
  const d = parse(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

// Jumlah hari kalender from..to, inklusif.
export function dayCount(from, to) {
  return Math.round((parse(to) - parse(from)) / 86400000) + 1
}

// month boleh di luar 0-11 (mis. -1 = Desember tahun lalu).
export function monthWindow(year, month) {
  return { kind: 'month', from: toISODate(new Date(year, month, 1)), to: toISODate(new Date(year, month + 1, 0)) }
}

function yearWindow(year) {
  return { kind: 'year', from: `${year}-01-01`, to: `${year}-12-31` }
}

// Senin dari minggu yang memuat tanggal iso.
export function weekStart(iso) {
  return addDays(iso, -((parse(iso).getDay() + 6) % 7))
}

function weekWindow(iso) {
  const from = weekStart(iso)
  return { kind: 'week', from, to: addDays(from, 6) }
}

// "Rabu, 2 Desember 2026", "1–15 Des 2026", "28 Nov – 4 Des 2026", "30 Des 2025 – 5 Jan 2026".
export function spanLabel(from, to) {
  if (from === to) return formatDate(from, { withDay: true })
  const a = parse(from)
  const b = parse(to)
  const end = `${b.getDate()} ${monthShortID[b.getMonth()]} ${b.getFullYear()}`
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${monthShortID[a.getMonth()]} ${a.getFullYear()} – ${end}`
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${monthShortID[a.getMonth()]} – ${end}`
  return `${a.getDate()}–${end}`
}

// Rentang tanggal eksplisit yang tepat satu hari/minggu/bulan/tahun kalender, atau bagian awalnya sampai hari ini
// (mis. 1 Des s/d hari ini = bulan ini), diperlakukan sebagai unit itu supaya label & pembandingnya benar.
function classify(from, to, todayISO) {
  if (from === to) return { kind: 'day', from, to }
  const toOrToday = (w) => w.from === from && (w.to === to || (to === todayISO && w.to > todayISO))
  const d = parse(from)
  const month = monthWindow(d.getFullYear(), d.getMonth())
  if (toOrToday(month)) return month
  const year = yearWindow(d.getFullYear())
  if (toOrToday(year)) return year
  const week = weekWindow(from)
  if (toOrToday(week)) return week
  return { kind: 'custom', from, to }
}

function windowLabel(w, prefix) {
  if (prefix) return `${prefix} (${spanLabel(w.from, w.to)})`
  const d = parse(w.from)
  if (w.kind === 'month') return `${monthNamesID[d.getMonth()]} ${d.getFullYear()}`
  if (w.kind === 'year') return `tahun ${d.getFullYear()}`
  if (w.kind === 'week') return `minggu ${spanLabel(w.from, w.to)}`
  return spanLabel(w.from, w.to)
}

// Pembanding: bulan/tahun kalender sebelumnya; selain itu jendela sama panjang tepat sebelum rentang.
function previousWindow(w) {
  const d = parse(w.from)
  if (w.kind === 'month') return monthWindow(d.getFullYear(), d.getMonth() - 1)
  if (w.kind === 'year') return yearWindow(d.getFullYear() - 1)
  const len = dayCount(w.from, w.to)
  return { kind: w.kind, from: addDays(w.from, -len), to: addDays(w.from, -1) }
}

function finish(w, todayISO, prefix) {
  const ongoing = w.from <= todayISO && w.to > todayISO
  const prev = previousWindow(w)
  let label = windowLabel(w, prefix)
  // Periode yang belum selesai disebut jelas supaya angka bulan/tahun berjalan tidak dikira angka penuh.
  if (ongoing) label += `, berjalan s/d ${formatDate(todayISO)}`
  return {
    ...w,
    label,
    days: dayCount(w.from, w.to),
    ongoing,
    // Hari yang sudah lewat (sampai hari ini) untuk rata-rata per hari; 0 kalau rentang seluruhnya di masa depan.
    elapsedDays: w.from > todayISO ? 0 : dayCount(w.from, w.to < todayISO ? w.to : todayISO),
    prev: { ...prev, label: windowLabel(prev) },
  }
}

function preset(name, t) {
  const now = parse(t)
  const y = now.getFullYear()
  const m = now.getMonth()
  switch (name) {
    case 'today': return finish({ kind: 'day', from: t, to: t }, t, 'hari ini')
    case 'yesterday': {
      const d = addDays(t, -1)
      return finish({ kind: 'day', from: d, to: d }, t, 'kemarin')
    }
    case 'this_week': return finish(weekWindow(t), t, 'minggu ini')
    case 'last_week': return finish(weekWindow(addDays(t, -7)), t, 'minggu lalu')
    case 'this_month': return finish(monthWindow(y, m), t)
    case 'last_month': return finish(monthWindow(y, m - 1), t)
    case 'this_year': return finish(yearWindow(y), t)
    case 'last_year': return finish(yearWindow(y - 1), t)
    default: {
      const n = Number(name.match(/^last_(\d+)_days$/)[1])
      return finish({ kind: 'rolling', from: addDays(t, -(n - 1)), to: t }, t, `${n} hari terakhir`)
    }
  }
}

/**
 * Terjemahkan parameter `period` tool jadi rentang konkret.
 * Return { kind, from, to, label, days, ongoing, elapsedDays, prev: { kind, from, to, label } }.
 * kind: 'day' | 'week' | 'month' | 'year' | 'rolling' | 'custom'.
 */
export function resolveRange(a = {}, today = new Date(), fallback = 'this_month') {
  const t = toISODate(today)
  const p = a.period || fallback
  if (!PERIOD_RE.test(p)) throw new Error(`period "${p}" tidak dikenal.`)
  if (PERIOD_PRESETS.includes(p)) return preset(p, t)
  if (/^\d{4}$/.test(p)) return finish(yearWindow(Number(p)), t)
  if (/^\d{4}-\d{2}$/.test(p)) {
    const [y, m] = p.split('-').map(Number)
    return finish(monthWindow(y, m - 1), t)
  }
  const [from, to = from] = p.split('..')
  if (!validDate(from)) throw new Error(`Tanggal "${from}" tidak valid.`)
  if (!validDate(to)) throw new Error(`Tanggal "${to}" tidak valid.`)
  if (from > to) throw new Error('Tanggal awal harus sebelum atau sama dengan tanggal akhir.')
  return finish(classify(from, to, t), t)
}
