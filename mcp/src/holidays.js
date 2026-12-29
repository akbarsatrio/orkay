// Hari libur nasional untuk aturan gajian. Sumber sama dengan web app (client/src/lib/holidays.js),
// cache di memori proses 30 hari per tahun.
const API = 'https://tanggalmerah.upset.dev/api/holidays?year='
const TTL_MS = 30 * 86400000
const cache = new Map() // year -> { ts, data }

// Return array [{ date, name, ... }], atau null kalau gagal diambil dan belum pernah ada cache.
async function fetchHolidays(year) {
  const hit = cache.get(year)
  if (hit && Date.now() - hit.ts < TTL_MS) return hit.data
  try {
    const res = await fetch(API + year, { signal: AbortSignal.timeout(5000) })
    const json = await res.json()
    if (json && json.success && Array.isArray(json.data)) {
      cache.set(year, { ts: Date.now(), data: json.data })
      return json.data
    }
  } catch {
    // offline / API gagal: pakai cache lama kalau ada
  }
  return hit ? hit.data : null
}

// Set tanggal libur ISO untuk beberapa tahun. ok = false kalau ada tahun yang datanya tidak bisa diambil
// (gajian lalu hanya dimajukan dari weekend, dan tool wajib menyebutnya).
export async function buildHolidaySet(years) {
  const set = new Set()
  let ok = true
  for (const y of years) {
    const list = await fetchHolidays(y)
    if (!list) {
      ok = false
      continue
    }
    for (const h of list) set.add(h.date)
  }
  return { set, ok }
}
