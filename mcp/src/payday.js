// COPY dari client/src/lib/payday.js (keputusan A1).
// Import diarahkan ke ./format.js lokal. Logika TIDAK diubah; sinkronkan manual kalau aturan gajian di client berubah.
import { toISODate } from './format.js'

// Cek weekend (Sabtu=6, Minggu=0)
function isWeekend(date) {
  const d = date.getDay()
  return d === 0 || d === 6
}

// holidaySet: Set berisi string ISO 'YYYY-MM-DD'
function isHoliday(date, holidaySet) {
  return holidaySet.has(toISODate(date))
}

function isNonWorking(date, holidaySet) {
  return isWeekend(date) || isHoliday(date, holidaySet)
}

// Tanggal gajian efektif: tanggal `payDay` (clamp ke akhir bulan). Kalau `shift` aktif dan jatuh di weekend/libur,
// mundur ke hari kerja terdekat sebelumnya.
// Return { target, effective, shifted, reason }
export function getPaydayDate(year, month, payDay = 28, holidaySet = new Set(), shift = true) {
  const lastDay = new Date(year, month + 1, 0).getDate()
  const day = Math.min(payDay, lastDay)

  const target = new Date(year, month, day)
  const targetISO = toISODate(target)

  let eff = new Date(year, month, day)
  let guard = 0
  while (shift && isNonWorking(eff, holidaySet) && guard < 40) {
    eff.setDate(eff.getDate() - 1)
    guard++
  }

  const effectiveISO = toISODate(eff)
  const shifted = effectiveISO !== targetISO
  let reason = null
  if (shifted) {
    if (isWeekend(target)) reason = 'weekend'
    else if (isHoliday(target, holidaySet)) reason = 'libur'
    else reason = 'libur'
  }

  return { target: targetISO, effective: effectiveISO, shifted, reason }
}

// Gajian efektif BERIKUTNYA (hari ini termasuk) dari tanggal acuan.
export function getNextPayday(from, payDay = 28, holidaySet = new Set(), shift = true) {
  const base = new Date(from)
  base.setHours(0, 0, 0, 0)

  // cek bulan ini & 2 bulan ke depan (untuk aman dekat pergantian bulan)
  for (let i = 0; i < 3; i++) {
    const y = base.getFullYear()
    const m = base.getMonth() + i
    const yy = y + Math.floor(m / 12)
    const mm = ((m % 12) + 12) % 12
    const pd = getPaydayDate(yy, mm, payDay, holidaySet, shift)
    const effDate = new Date(pd.effective + 'T00:00:00')
    if (effDate >= base) {
      return pd
    }
  }
  return getPaydayDate(base.getFullYear(), base.getMonth() + 1, payDay, holidaySet, shift)
}

export function daysUntil(iso, from = new Date()) {
  const a = new Date(iso + 'T00:00:00')
  const b = new Date(from)
  b.setHours(0, 0, 0, 0)
  return Math.round((a - b) / 86400000)
}
