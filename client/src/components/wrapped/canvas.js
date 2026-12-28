import { formatNumber } from '../../lib/format.js'

// Bidang gambar 9:16 (ukuran story). Semua koordinat slide memakai satuan ini.
export const W = 1080
export const H = 1920
export const M = 84
export const CW = W - M * 2

// Tinggi angka & huruf kapital Instrument Sans dalam em.
export const CAP = 0.7

const FAMILY = "'Instrument Sans', system-ui, sans-serif"
// `condensed` = sumbu wdth 75, gestur angka raksasa Orkay. Lewat shorthand karena ctx.fontStretch belum ada di Safari.
const fontOf = (size, weight, condensed) => `${condensed ? 'condensed ' : ''}${weight} ${size}px ${FAMILY}`

// Canvas tidak menunggu webfont seperti DOM. Kalau font gagal dimuat (offline), slide memakai font sistem.
export async function loadFonts() {
  const sample = 'Rp0123456789.abc'
  await Promise.allSettled([
    document.fonts.load(fontOf(100, 700, true), sample),
    document.fonts.load(fontOf(100, 600, false), sample),
  ])
}

export const clamp01 = (v) => Math.min(1, Math.max(0, v))

export function textWidth(ctx, str, { size, weight = 700, condensed = true }) {
  ctx.font = fontOf(size, weight, condensed)
  return ctx.measureText(str).width
}

// Ukuran terbesar (maks `size`) supaya `str` muat di `maxWidth`.
export function fitSize(ctx, str, maxWidth, style) {
  return Math.min(style.size, (style.size * maxWidth) / textWidth(ctx, str, style))
}

export function ellipsize(ctx, str, maxWidth, style) {
  if (textWidth(ctx, str, style) <= maxWidth) return str
  let cut = str
  while (cut && textWidth(ctx, `${cut}…`, style) > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

// Nama panjang boleh jadi dua baris kalau hurufnya jadi lebih besar daripada satu baris.
export function fitLines(ctx, str, maxWidth, style) {
  let best = { lines: [str], size: fitSize(ctx, str, maxWidth, style) }
  const words = str.split(/\s+/)
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const size = Math.min(...lines.map((l) => fitSize(ctx, l, maxWidth, style)))
    if (size > best.size * 1.15) best = { lines, size }
  }
  return best
}

/** Satu baris teks. `p` 0..1: teks naik dari balik garis dasarnya. */
export function text(ctx, str, x, y, { size, color, weight = 700, condensed = true, align = 'left', p = 1 }) {
  if (p <= 0) return
  ctx.save()
  ctx.font = fontOf(size, weight, condensed)
  ctx.textAlign = align
  ctx.fillStyle = color
  if (p < 1) {
    ctx.beginPath()
    ctx.rect(-W, y - size, W * 3, size * 1.28)
    ctx.clip()
  }
  ctx.fillText(str, x, y + (1 - p) * size * 1.28)
  ctx.restore()
}

// Keterangan: lebar normal, semibold.
export const label = (ctx, str, x, y, opts) => text(ctx, str, x, y, { size: 52, weight: 600, condensed: false, ...opts })

const isDigit = (ch) => ch >= '0' && ch <= '9'

// Angka digambar per sel selebar digit terlebar (canvas tidak punya font-variant-numeric), jadi tidak goyang saat berputar.
function cellWidths(ctx, str, size) {
  ctx.font = fontOf(size, 700, true)
  const digit = Math.max(...Array.from({ length: 10 }, (_, d) => ctx.measureText(String(d)).width))
  return [...str].map((ch) => (isDigit(ch) ? digit : ctx.measureText(ch).width))
}

const sum = (nums) => nums.reduce((a, b) => a + b, 0)

export const digitsWidth = (ctx, str, size) => sum(cellWidths(ctx, str, size))

/** Angka raksasa. `rolls` = [{ p }] per digit: tiap digit berputar seperti odometer sampai nilai akhirnya. */
export function digits(ctx, str, x, y, { size, color, rolls, flush = false }) {
  const widths = cellWidths(ctx, str, size)
  const step = size * 0.9
  ctx.save()
  ctx.textAlign = 'center'
  ctx.fillStyle = color
  // flush: tepi kiri digit pertama (bukan selnya) tepat di x, supaya angka raksasa lurus dengan teks lain.
  if (flush) x -= widths[0] / 2 - ctx.measureText(str[0]).actualBoundingBoxLeft
  let k = 0
  ;[...str].forEach((ch, i) => {
    const p = rolls ? rolls[Math.min(k, rolls.length - 1)].p : 1
    const cx = x + widths[i] / 2
    x += widths[i]
    if (isDigit(ch)) k += 1
    if (p >= 1) return ctx.fillText(ch, cx, y)
    if (p <= 0) return

    ctx.save()
    ctx.beginPath()
    ctx.rect(cx - widths[i] / 2, y - size * 0.72, widths[i], size * 0.735)
    ctx.clip()
    if (isDigit(ch)) {
      // Mulai dari kosong (-1), lewat satu putaran atau lebih (makin ke kanan makin banyak), berhenti di digitnya.
      const pos = -1 + p * (Number(ch) + 10 * Math.ceil(k / 3) + 1)
      const base = Math.floor(pos)
      const frac = pos - base
      if (base >= 0) ctx.fillText(String(base % 10), cx, y - frac * step)
      ctx.fillText(String((base + 1) % 10), cx, y + (1 - frac) * step)
    } else {
      ctx.fillText(ch, cx, y + (1 - p) * step)
    }
    ctx.restore()
  })
  ctx.restore()
}

// Susunan nominal sama dengan components/ui/Money.jsx: "Rp" 0.42em semibold, rata atas dengan digit.
const RP_SCALE = 0.42
const RP_GAP = 0.08

const moneyParts = (value, hidden) => ({
  sign: !hidden && value < 0 ? '−' : '',
  body: hidden ? '••••••' : formatNumber(Math.abs(Math.round(value))),
})

function moneyWidth(ctx, value, size, hidden) {
  const { sign, body } = moneyParts(value, hidden)
  return digitsWidth(ctx, sign + body, size)
    + textWidth(ctx, 'Rp', { size: size * RP_SCALE, weight: 600 }) + size * RP_GAP
}

export function fitMoney(ctx, value, maxWidth, maxSize, hidden) {
  return Math.min(maxSize, (maxSize * maxWidth) / moneyWidth(ctx, value, maxSize, hidden))
}

export function money(ctx, value, x, y, { size, color, rolls, hidden }) {
  const { sign, body } = moneyParts(value, hidden)
  const p = rolls ? rolls[0].p : 1
  if (sign) {
    digits(ctx, sign, x, y, { size, color, rolls })
    x += digitsWidth(ctx, sign, size)
  }
  const rp = { size: size * RP_SCALE, weight: 600 }
  text(ctx, 'Rp', x, y - CAP * size * (1 - RP_SCALE), { ...rp, color, p })
  digits(ctx, body, x + textWidth(ctx, 'Rp', rp) + size * RP_GAP, y, { size, color, rolls })
}

export const wordmarkWidth = (ctx, size) =>
  textWidth(ctx, 'Rp', { size: size * RP_SCALE, weight: 600 }) + size * RP_GAP + textWidth(ctx, 'orkay', { size })

// Wordmark "Rp orkay", susunan yang sama dengan components/Wordmark.jsx.
export function wordmark(ctx, x, y, { size, color, rpColor, p }) {
  const rp = { size: size * RP_SCALE, weight: 600 }
  text(ctx, 'Rp', x, y - CAP * size * (1 - RP_SCALE), { ...rp, color: rpColor, p })
  text(ctx, 'orkay', x + textWidth(ctx, 'Rp', rp) + size * RP_GAP, y, { size, color, p })
}
