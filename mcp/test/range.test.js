// Rentang tanggal tool analisis: batas minggu/bulan/tahun dan periode pembanding. Tanpa server.
//   node --test test/range.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveRange } from '../src/range.js'

const day = (iso) => new Date(iso + 'T10:00:00')
const at = (period, today) => resolveRange({ period }, day(today))
const span = (r) => [r.from, r.to]

test('this_week pada hari Minggu tetap minggu Senin-Minggu yang sama, pembanding minggu sebelumnya', () => {
  const r = at('this_week', '2026-12-06')
  assert.deepEqual(span(r), ['2026-11-30', '2026-12-06'])
  assert.deepEqual(span(r.prev), ['2026-11-23', '2026-11-29'])
  assert.equal(r.ongoing, false)
})

test('last_week dari hari Senin', () => {
  assert.deepEqual(span(at('last_week', '2026-11-30')), ['2026-11-23', '2026-11-29'])
})

test('last_month di bulan Januari = Desember tahun lalu penuh, pembandingnya November', () => {
  const r = at('last_month', '2027-01-15')
  assert.deepEqual(span(r), ['2026-12-01', '2026-12-31'])
  assert.deepEqual(span(r.prev), ['2026-11-01', '2026-11-30'])
  assert.equal(r.label, 'Desember 2026')
})

test('pembanding bulan Maret kabisat = Februari penuh 29 hari', () => {
  const r = at('this_month', '2024-03-31')
  assert.deepEqual(span(r.prev), ['2024-02-01', '2024-02-29'])
  assert.equal(r.ongoing, false)
  assert.equal(r.elapsedDays, 31)
})

test('bulan berjalan: ditandai berjalan dan hari terlewat dihitung s/d hari ini', () => {
  const r = at('this_month', '2026-12-02')
  assert.equal(r.ongoing, true)
  assert.equal(r.elapsedDays, 2)
  assert.equal(r.label, 'Desember 2026, berjalan s/d 2 Desember 2026')
})

test('tahun "YYYY": pembanding tahun sebelumnya', () => {
  const r = at('2025', '2026-12-02')
  assert.deepEqual(span(r), ['2025-01-01', '2025-12-31'])
  assert.deepEqual(span(r.prev), ['2024-01-01', '2024-12-31'])
  assert.equal(r.label, 'tahun 2025')
})

test('last_7_days termasuk hari ini, pembanding 7 hari sebelumnya', () => {
  const r = at('last_7_days', '2026-12-02')
  assert.deepEqual(span(r), ['2026-11-26', '2026-12-02'])
  assert.deepEqual(span(r.prev), ['2026-11-19', '2026-11-25'])
})

test('rentang tanggal yang pas satu bulan kalender diperlakukan sebagai bulan', () => {
  const r = at('2026-11-01..2026-11-30', '2026-12-02')
  assert.equal(r.kind, 'month')
  assert.deepEqual(span(r.prev), ['2026-10-01', '2026-10-31'])
})

test('awal bulan s/d hari ini = bulan berjalan, pembandingnya bulan lalu (bukan 2 hari sebelumnya)', () => {
  const r = at('2026-12-01..2026-12-02', '2026-12-02')
  assert.equal(r.kind, 'month')
  assert.equal(r.ongoing, true)
  assert.deepEqual(span(r.prev), ['2026-11-01', '2026-11-30'])
})

test('rentang bebas lintas tahun: pembanding sama panjang tepat sebelumnya', () => {
  const r = at('2026-12-28..2027-01-03', '2027-02-01')
  assert.equal(r.kind, 'week')
  assert.equal(r.days, 7)
  assert.deepEqual(span(r.prev), ['2026-12-21', '2026-12-27'])
  const c = at('2026-11-05..2026-11-10', '2026-12-02')
  assert.equal(c.kind, 'custom')
  assert.deepEqual(span(c.prev), ['2026-10-30', '2026-11-04'])
})

test('tanggal tidak valid ditolak', () => {
  assert.throws(() => at('2026-02-30', '2026-03-01'), /tidak valid/)
  assert.throws(() => at('2026-03-02..2026-03-01', '2026-03-05'), /sebelum atau sama/)
  assert.throws(() => at('bulan_ini', '2026-03-05'), /tidak dikenal/)
})
