import { formatRupiahCompact, maskRupiah, monthShortID, toISODate } from '../../lib/format.js'
import {
  CAP, CW, H, M, W, clamp01, digits, digitsWidth, ellipsize, fitLines, fitMoney, fitSize, label, money, text, textWidth, wordmark,
  wordmarkWidth,
} from './canvas.js'

// Satu scene = satu slide:
//   title     nama di daftar slide & nama file PNG
//   bars      lamanya dalam birama musik (BAR di film.js), sampai slide berikutnya mulai menutupi
//   wipe      bentuk peralihan masuk (lihat film.js)
//   build(tl) tween GSAP yang menggerakkan state { p } di closure
//   sfx       bunyi pengiring gerak di build: [jenis, detik mulai, ...argumen]; jenisnya di music.js. Waktunya sama
//             dengan posisi tween, jadi ubah keduanya bersamaan
//   draw(ctx, c, hidden) menggambar state saat ini; c = warna slide dari palettes.js
//   say(hidden) isi slide sebagai kalimat untuk pembaca layar
// Setiap gerak mewakili datanya: kotak per hari, tinggi isian = persen, satu kata = satu catatan, dan seterusnya.

const seq = (n) => Array.from({ length: n }, () => ({ p: 0 }))
const MONEY_ROLLS = 13

function fillRect(ctx, color, x, y, w, h, alpha = 1) {
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
  ctx.globalAlpha = 1
}

// Menggambar isi yang sama dua kali: warna `mark` di dalam kotak, warna latar di luarnya, jadi teks yang terpotong
// batas tetap terbaca di kedua sisi.
function splitPaint(ctx, c, [x, y, w, h], paint) {
  fillRect(ctx, c.bg, 0, 0, W, H)
  paint(c.fg)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  fillRect(ctx, c.mark, x, y, w, h)
  paint(c.onMark)
  ctx.restore()
}

function intro({ year, from, to }) {
  const rolls = seq(4)
  const brand = { p: 0 }
  const line = { p: 0 }
  const str = String(year)
  const range = from === to ? `Uangmu di bulan ${from}` : `Uangmu dari ${from} sampai ${to}`
  return {
    title: 'Pembuka',
    bars: 2,
    sfx: [['roll', 0.3, 1.6], ['pops', 1.7, 0.07, 5]],
    say: () => `Wrapped ${year}. ${range}.`,
    build(tl) {
      tl.to(brand, { p: 1 }, 0.15)
        .to(rolls, { p: 1, duration: 1.7, ease: 'expo.out', stagger: 0.14 }, 0.3)
        .to(line, { p: 1 }, 1.7)
    },
    draw(ctx, c) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      wordmark(ctx, M, 220, { size: 130, color: c.fg, rpColor: c.mark, p: brand.p })
      const size = (100 * CW) / digitsWidth(ctx, '00', 100)
      const top = 300 + CAP * size
      digits(ctx, str.slice(0, 2), M, top, { size, color: c.fg, rolls: rolls.slice(0, 2), flush: true })
      digits(ctx, str.slice(2), M, top + CAP * size + 72, { size, color: c.mark, rolls: rolls.slice(2), flush: true })
      const rangeStyle = { size: 54, weight: 600, condensed: false }
      text(ctx, range, M, 1760, { ...rangeStyle, size: fitSize(ctx, range, CW, rangeStyle), color: c.fg, p: line.p })
    },
  }
}

function count({ year, total, perDay, days, streak }) {
  const rolls = seq(String(total).length)
  const lines = seq(4)
  const wave = { p: 0 }
  const cells = []
  for (const d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    cells.push({ month: d.getMonth(), day: d.getDate() - 1, n: perDay.get(toISODate(d)) || 0 })
  }
  const busiest = Math.max(...perDay.values())
  const streakLine = streak > 1 ? `paling panjang ${streak} hari berturut-turut` : ''
  return {
    title: 'Jumlah transaksi',
    bars: 2,
    wipe: 'up',
    sfx: [['roll', 0.15, 1.3], ['ticks', 0.6, 2.4, 36]],
    say: () => `Sepanjang ${year} kamu mencatat ${total} transaksi di ${days} hari berbeda${streakLine && `, ${streakLine}`}.`,
    build(tl) {
      tl.to(lines, { p: 1, stagger: 0.1 }, 0)
        .to(rolls, { p: 1, duration: 1.5, ease: 'expo.out', stagger: 0.12 }, 0.15)
        .to(wave, { p: 1, duration: 2.4, ease: 'power1.inOut' }, 0.6)
    },
    draw(ctx, c) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, `Sepanjang ${year} kamu mencatat`, M, 260, { color: c.fg, p: lines[0].p })
      const str = String(total)
      const size = Math.min(520, (520 * CW) / digitsWidth(ctx, str, 520))
      const y = 310 + CAP * size
      digits(ctx, str, M, y, { size, color: c.fg, rolls, flush: true })
      text(ctx, 'transaksi', M, y + 120, { size: 130, color: c.fg, p: lines[1].p })
      label(ctx, `di ${days} hari berbeda`, M, y + 215, { size: 46, color: c.fg, p: lines[2].p })
      label(ctx, streakLine, M, y + 280, { size: 46, color: c.fg, p: lines[3].p })

      // Setahun = 12 baris bulan x 31 hari; makin banyak catatan, makin pekat.
      const x0 = M + 92
      const top = 1010
      const cw = (W - M - x0) / 31
      const row = 62
      monthShortID.forEach((m, i) => {
        label(ctx, m, M, top + i * row + 36, { size: 32, color: c.fg, p: clamp01(wave.p * 6 - i * 0.3) })
      })
      cells.forEach((cell, i) => {
        const s = clamp01((wave.p * (cells.length + 40) - i) / 40)
        if (!s) return
        const w = (cw - 5) * s
        const h = (row - 12) * s
        const x = x0 + (cell.day + 0.5) * cw - w / 2
        const yy = top + (cell.month + 0.5) * row - 6 - h / 2
        if (cell.n) fillRect(ctx, c.mark, x, yy, w, h, 0.45 + 0.55 * (cell.n / busiest))
        else fillRect(ctx, c.fg, x, yy, w, h, 0.12)
      })
    },
  }
}

// Batang per bulan, dipakai slide total pengeluaran & bulan paling sibuk. `tag` = teks di atas batang tertinggi.
function monthBars(ctx, c, { months, top, bars, tag, tagP }) {
  const base = 1680
  const maxH = 780
  const pitch = CW / 12
  months.forEach((m, i) => {
    const cx = M + (i + 0.5) * pitch
    const isTop = m === top
    const h = Math.max(6, (m.value / top.value) * maxH * bars[i].p)
    fillRect(ctx, isTop ? c.mark : c.fg, cx - pitch * 0.41, base - h, pitch * 0.82, h, m.value ? 1 : 0.3)
    label(ctx, m.label, cx, base + 54, { size: 32, color: c.fg, align: 'center', p: bars[i].p })
    if (isTop && tag) {
      const style = { size: 60 }
      const half = textWidth(ctx, tag, style) / 2
      const x = Math.min(W - M - half, Math.max(M + half, cx))
      text(ctx, tag, x, base - h - 28, { ...style, color: c.fg, align: 'center', p: tagP })
    }
  })
}

// Mode share: pengganti total pengeluaran, dihitung dari jumlah transaksi.
function busyMonth({ months, top }) {
  const lines = seq(3)
  const bars = seq(12)
  const tag = { p: 0 }
  return {
    title: 'Bulan paling sibuk',
    bars: 2,
    wipe: 'bars',
    sfx: [['thud', 0.25], ['pops', 0.85, 0.07, 12], ['ding', 2.3]],
    say: () => `Bulan paling sibuk: ${top.name}, ${top.value} transaksi dicatat.`,
    build(tl) {
      tl.to(lines, { p: 1, stagger: 0.12 }, 0)
        .to(bars, { p: 1, duration: 1.1, ease: 'expo.out', stagger: 0.07 }, 0.8)
        .to(tag, { p: 1 }, 2.2)
    },
    draw(ctx, c) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, 'Bulan paling sibuk', M, 260, { color: c.fg, p: lines[0].p })
      const size = fitSize(ctx, top.name, CW, { size: 320 })
      const y = 320 + CAP * size
      text(ctx, top.name, M, y, { size, color: c.fg, p: lines[1].p })
      label(ctx, `${top.value} transaksi dicatat`, M, y + 130, { size: 46, color: c.fg, p: lines[2].p })
      monthBars(ctx, c, { months, top, bars, tag: String(top.value), tagP: tag.p })
    },
  }
}

function spend({ total, average, activeMonths, months, top }) {
  const rolls = seq(MONEY_ROLLS)
  const lines = seq(3)
  const bars = seq(12)
  const tag = { p: 0 }
  return {
    title: 'Total pengeluaran',
    bars: 2,
    wipe: 'bars',
    sfx: [['roll', 0.1, 1.7], ['pops', 0.85, 0.07, 12], ['ding', 2.3]],
    say: (hidden) => `Uang yang keluar ${maskRupiah(total, hidden)}, rata-rata ${maskRupiah(average, hidden)} per bulan dari ${activeMonths} bulan. Paling besar di ${top.name}.`,
    build(tl) {
      tl.to(lines, { p: 1, stagger: 0.12 }, 0)
        .to(rolls, { p: 1, duration: 1.8, ease: 'expo.out', stagger: 0.09 }, 0.1)
        .to(bars, { p: 1, duration: 1.1, ease: 'expo.out', stagger: 0.07 }, 0.8)
        .to(tag, { p: 1 }, 2.2)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, 'Uang yang keluar', M, 260, { color: c.fg, p: lines[0].p })
      const size = fitMoney(ctx, total, CW, 320, hidden)
      const y = 310 + CAP * size
      money(ctx, total, M, y, { size, color: c.fg, rolls, hidden })
      label(ctx, `Rata-rata ${maskRupiah(average, hidden)} per bulan`, M, y + 100, { size: 46, color: c.fg, p: lines[1].p })
      label(ctx, `dari ${activeMonths} bulan, paling besar ${top.name}`, M, y + 165, { size: 46, color: c.fg, p: lines[2].p })

      monthBars(ctx, c, { months, top, bars, tag: hidden ? '' : formatRupiahCompact(top.value), tagP: tag.p })
    },
  }
}

function topCategory({ name, value, share, counts }) {
  const heading = counts ? 'Paling sering buat' : 'Paling banyak habis di'
  const whole = counts ? 'dari semua catatan belanja' : 'dari semua pengeluaran'
  const amount = (hidden) => (counts ? `${value} kali dicatat` : maskRupiah(value, hidden))
  const lines = seq(4)
  const fill = { v: 0 }
  const pct = Math.round(share * 100)
  return {
    title: 'Kategori teratas',
    bars: 2,
    wipe: 'circle',
    sfx: [['thud', 0.35], ['swell', 0.6, 1.6], ['ding', 2.1]],
    say: (hidden) => `${heading} ${name}: ${pct}% ${whole}, ${amount(hidden)}.`,
    build(tl) {
      tl.to(lines[0], { p: 1 }, 0)
        .to(lines.slice(1, 3), { p: 1, duration: 0.9, ease: 'expo.out', stagger: 0.12 }, 0.25)
        .to(fill, { v: share, duration: 1.8, ease: 'power3.inOut' }, 0.6)
        .to(lines[3], { p: 1 }, 2)
    },
    draw(ctx, c, hidden) {
      // Tinggi isian = persentase kategori ini terhadap semua pengeluaran.
      const h = Math.min(1, fill.v) * H
      const { lines: words, size } = fitLines(ctx, name, CW, { size: 440 })
      splitPaint(ctx, c, [0, H - h, W, h], (color) => {
        label(ctx, heading, M, 260, { color, p: lines[0].p })
        words.forEach((w, i) => text(ctx, w, M, 320 + CAP * size + i * size * 0.95, { size, color, p: lines[i + 1].p }))
        const pctSize = fitSize(ctx, `${pct}%`, CW, { size: 520 })
        text(ctx, `${Math.round(fill.v * 100)}%`, M, 1560, { size: pctSize, color, p: clamp01(fill.v * 20) })
        label(ctx, whole, M, 1650, { color, p: lines[3].p })
        label(ctx, amount(hidden), M, 1730, { color, p: lines[3].p })
      })
    },
  }
}

function categories({ items, counts }) {
  const title = seq(2)
  const rows = seq(items.length)
  const many = `${['', '', '', 'Tiga', 'Empat', 'Lima'][items.length]} kategori ${counts ? 'paling sering' : 'terbesar'}`
  const amountOf = (item, hidden) => {
    if (counts) return `${item.value}×`
    return hidden ? `${Math.round(item.share * 100)}%` : maskRupiah(item.value)
  }
  return {
    title: 'Daftar kategori',
    bars: 2,
    wipe: 'side',
    sfx: [['thuds', 0.45, 0.35, items.length], ['ding', 0.45 + 0.35 * items.length]],
    say: (hidden) => `${many}: ${items.map((c) => `${c.name} ${amountOf(c, hidden)}`).join(', ')}.`,
    build(tl) {
      // Dari urutan terakhir ke juara satu.
      tl.to(title, { p: 1, stagger: 0.12 }, 0)
        .to(rows, { p: 1, duration: 1, ease: 'expo.out', stagger: { each: 0.35, from: 'end' } }, 0.4)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      const heading = 'Ke mana perginya'
      text(ctx, heading, M, 300, { size: fitSize(ctx, heading, CW, { size: 150 }), color: c.fg, p: title[0].p })
      label(ctx, many, M, 380, { size: 46, color: c.fg, p: title[1].p })
      const amountStyle = { size: 56, weight: 600, condensed: false }
      const roomOf = (item) => CW - textWidth(ctx, amountOf(item, hidden), amountStyle) - 40
      // Satu ukuran untuk semua nama: mengikuti nama terpanjang, tidak lebih kecil dari 60.
      const style = { size: Math.max(60, Math.min(...items.map((item) => fitSize(ctx, item.name, roomOf(item), { size: 92 })))) }
      const pitch = 1340 / items.length
      items.forEach((item, i) => {
        const { p } = rows[i]
        const y = 540 + i * pitch
        text(ctx, ellipsize(ctx, item.name, roomOf(item), style), M, y, { ...style, color: c.fg, p })
        text(ctx, amountOf(item, hidden), W - M, y, { ...amountStyle, color: c.fg, align: 'right', p })
        fillRect(ctx, i === 0 ? c.mark : c.fg, M, y + 34, CW * (item.value / items[0].value) * p, i === 0 ? 96 : 48)
      })
    },
  }
}

function bigDay({ total, weekday, day, month, items, counts }) {
  const title = counts ? 'Hari paling sibuk' : 'Hari paling boros'
  const lines = seq(3)
  const dayRolls = seq(2)
  const rolls = seq(MONEY_ROLLS)
  const rows = seq(items.length + 1)
  return {
    title,
    bars: 2,
    wipe: 'up',
    sfx: [['roll', 0.2, 1.4], counts ? ['thud', 1.4] : ['roll', 1.3, 1.1], ['pops', 2.1, 0.14, items.length]],
    say: (hidden) => (counts
      ? `${title}: ${weekday}, ${day} ${month}, ${total} transaksi.`
      : `${title}: ${weekday}, ${day} ${month}, ${maskRupiah(total, hidden)} di luar tagihan rutin dan cicilan. Terbesar: ${items.map((i) => `${i.name} ${maskRupiah(i.amount, hidden)}`).join(', ')}.`),
    build(tl) {
      tl.to(lines, { p: 1, stagger: 0.12 }, 0)
        .to(dayRolls, { p: 1, duration: 1.7, ease: 'power4.out', stagger: 0.2 }, 0.2)
        .to(rolls, { p: 1, duration: 1.4, ease: 'expo.out', stagger: 0.07 }, 1.3)
        .to(rows, { p: 1, stagger: 0.14 }, 2)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, title, M, 260, { color: c.fg, p: lines[0].p })
      text(ctx, weekday, M, 390, { size: 150, color: c.fg, p: lines[1].p })
      const size = (100 * CW) / digitsWidth(ctx, '00', 100)
      const y = 440 + CAP * size
      digits(ctx, String(day), M, y, { size, color: c.fg, rolls: dayRolls, flush: true })
      text(ctx, month, M, y + 170, { size: 190, color: c.fg, p: lines[2].p })
      if (counts) {
        text(ctx, `${total} transaksi`, M, y + 370, { size: 150, color: c.fg, p: rolls[0].p })
        return
      }
      const moneySize = fitMoney(ctx, total, CW, 170, hidden)
      const my = y + 230 + CAP * moneySize
      money(ctx, total, M, my, { size: moneySize, color: c.fg, rolls, hidden })
      items.forEach((item, i) => {
        const yy = my + 100 + i * 72
        const style = { size: 44, weight: 600, condensed: false }
        const amount = maskRupiah(item.amount, hidden)
        const room = CW - textWidth(ctx, amount, style) - 32
        text(ctx, ellipsize(ctx, item.name, room, style), M, yy, { ...style, color: c.fg, p: rows[i].p })
        text(ctx, amount, W - M, yy, { ...style, color: c.fg, align: 'right', p: rows[i].p })
      })
      label(ctx, 'Di luar tagihan rutin dan cicilan', M, 1800, { size: 36, color: c.fg, p: rows[items.length].p })
    },
  }
}

// Ukuran huruf terbesar supaya `n` kata mengisi wadah secara mengalir.
function tallyLayout(ctx, word, n, maxH) {
  for (let size = 260; ; size -= 4) {
    const gap = size * 0.24
    const w = textWidth(ctx, word, { size })
    const perRow = Math.floor((CW + gap) / (w + gap))
    const row = size * 0.92
    if (size <= 28 || (perRow > 0 && Math.ceil(n / perRow) * row <= maxH)) {
      return { size, step: w + gap, perRow: Math.max(1, perRow), row }
    }
  }
}

function frequent({ note, count: times, total, counts }) {
  const lines = seq(2)
  // Satu kata = satu kali dicatat (dibatasi supaya tetap terbaca).
  const words = seq(Math.min(times, 240))
  return {
    title: 'Paling sering dicatat',
    bars: 2,
    wipe: 'bars',
    // Paling banyak 40 bunyi, supaya ratusan kata tidak jadi dengung.
    sfx: [['pops', 0.4, 2 / Math.min(40, words.length), Math.min(40, words.length)], ['ding', 2.65]],
    say: (hidden) => `Paling sering kamu catat: ${note}, ${times} kali${counts ? '' : `, totalnya ${maskRupiah(total, hidden)}`}.`,
    build(tl) {
      tl.to(lines[0], { p: 1 }, 0)
        .to(words, { p: 1, duration: 0.45, stagger: { amount: 2 } }, 0.35)
        .to(lines[1], { p: 1 }, 2.6)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, 'Paling sering kamu catat', M, 260, { color: c.fg, p: lines[0].p })
      const { size, step, perRow, row } = tallyLayout(ctx, note, words.length, 860)
      const latest = words.findLastIndex((w) => w.p > 0)
      words.forEach((w, i) => {
        const x = M + (i % perRow) * step
        const y = 320 + CAP * size + Math.floor(i / perRow) * row
        text(ctx, note, x, y, { size, color: i === latest ? c.mark : c.fg, p: w.p })
      })
      const shown = Math.round((times * (latest + 1)) / words.length)
      text(ctx, `${shown}×`, M, 1600, { size: 460, color: c.fg, p: words[0].p })
      if (!counts) label(ctx, `totalnya ${maskRupiah(total, hidden)}`, M, 1710, { color: c.fg, p: lines[1].p })
    },
  }
}

function weekday({ days, top, counts }) {
  const heading = counts ? 'Paling sering jajan tiap hari' : 'Paling boros tiap hari'
  const average = (hidden) => (counts
    ? `Rata-rata ${top.value.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kali sehari`
    : `Rata-rata ${maskRupiah(top.value, hidden)} sehari`)
  const lines = seq(4)
  const dots = seq(7)
  // Senin-Minggu dibaca kiri ke kanan: 2, 3, 2.
  const spots = [[-170, 0], [170, 0], [-310, 1], [0, 1], [310, 1], [-170, 2], [170, 2]]
  return {
    title: 'Hari paling jajan',
    bars: 2,
    wipe: 'circle',
    sfx: [['thud', 0.15], ['pops', 0.7, 0.1, 7]],
    say: (hidden) => `${heading} ${top.name}. ${average(hidden)} di luar tagihan rutin dan cicilan.`,
    build(tl) {
      tl.to(lines, { p: 1, stagger: 0.12 }, 0)
        .to(dots, { p: 1, duration: 0.9, ease: 'back.out(1.6)', stagger: 0.1 }, 0.6)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      label(ctx, heading, M, 260, { color: c.fg, p: lines[0].p })
      const size = fitSize(ctx, top.name, CW, { size: 400 })
      const y = 320 + CAP * size
      text(ctx, top.name, M, y, { size, color: c.mark, p: lines[1].p })
      label(ctx, average(hidden), M, y + 130, { size: 46, color: c.fg, p: lines[2].p })
      label(ctx, 'di luar tagihan rutin dan cicilan', M, y + 195, { size: 46, color: c.fg, p: lines[3].p })
      // Luas lingkaran sebanding rata-rata hari itu.
      days.forEach((d, i) => {
        const [dx, r] = spots[i]
        const cx = W / 2 + dx
        const cy = 1000 + r * 310
        ctx.fillStyle = d === top ? c.mark : c.fg
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(0, 128 * Math.sqrt(d.value / top.value) * dots[i].p), 0, Math.PI * 2)
        ctx.fill()
        label(ctx, d.name, cx, cy + 128 + 46, { size: 38, color: c.fg, align: 'center', p: clamp01(dots[i].p) })
      })
    },
  }
}

function inOut({ income, expense, net }) {
  const lines = seq(3)
  const inRolls = seq(MONEY_ROLLS)
  const outRolls = seq(MONEY_ROLLS)
  const netRolls = seq(MONEY_ROLLS)
  const split = { v: 0.5 }
  const netLabel = net < 0 ? 'Nombok' : 'Sisanya'
  return {
    title: 'Masuk dan keluar',
    bars: 2,
    wipe: 'split',
    sfx: [['roll', 0.1, 1], ['roll', 0.8, 1], ['swell', 1.7, 0.5], ['roll', 2.3, 1.2]],
    say: (hidden) => `Uang masuk ${maskRupiah(income, hidden)}, uang keluar ${maskRupiah(expense, hidden)}. ${netLabel} ${maskRupiah(Math.abs(net), hidden)}.`,
    build(tl) {
      tl.to(lines[0], { p: 1 }, 0)
        .to(inRolls, { p: 1, duration: 1.4, ease: 'expo.out', stagger: 0.06 }, 0.1)
        .to(lines[1], { p: 1 }, 0.7)
        .to(outRolls, { p: 1, duration: 1.4, ease: 'expo.out', stagger: 0.06 }, 0.8)
        .to(split, { v: income / (income + expense), duration: 1.3, ease: 'elastic.out(1, 0.6)' }, 1.7)
        .to(lines[2], { p: 1 }, 2.2)
        .to(netRolls, { p: 1, duration: 1.4, ease: 'expo.out', stagger: 0.06 }, 2.3)
    },
    draw(ctx, c, hidden) {
      // Batas bidang = porsi masuk dibanding keluar.
      const amount = (value, y, rolls, color, max = 230) => {
        const size = fitMoney(ctx, value, CW, max, hidden)
        money(ctx, value, M, y + CAP * size, { size, color, rolls, hidden })
      }
      splitPaint(ctx, c, [0, 0, W, split.v * H], (color) => {
        label(ctx, 'Uang masuk', M, 260, { color, p: lines[0].p })
        amount(income, 310, inRolls, color)
        label(ctx, netLabel, M, 880, { color, p: lines[2].p })
        amount(Math.abs(net), 930, netRolls, color, 300)
        label(ctx, 'Uang keluar', M, 1500, { color, p: lines[1].p })
        amount(expense, 1550, outRolls, color)
      })
    },
  }
}

function receipt({ year, expense, total, rows, counts }) {
  const feed = { p: 0 }
  const rolls = seq(MONEY_ROLLS)
  return {
    title: 'Struk setahun',
    bars: 3,
    wipe: 'down',
    sfx: [['print', 0.1, 2, 12], ['roll', 2, 1.4], ['register', 3.5]],
    say: (hidden) => `Struk ${year}. ${rows.map((r) => `${r.label}: ${r.value ?? maskRupiah(r.money, hidden)}`).join('. ')}. ${counts ? `Total ${total} transaksi` : `Total keluar ${maskRupiah(expense, hidden)}`}.`,
    build(tl) {
      // Kertas keluar tersendat seperti printer struk.
      tl.to(feed, { p: 1, duration: 2, ease: 'steps(12)' }, 0.1)
        .to(rolls, { p: 1, duration: 1.6, ease: 'expo.out', stagger: 0.08 }, 2)
    },
    draw(ctx, c, hidden) {
      fillRect(ctx, c.bg, 0, 0, W, H)
      const x = 90
      const w = W - x * 2
      const bottom = 1690
      const inner = x + 64
      const right = W - inner
      ctx.save()
      ctx.translate(0, (feed.p - 1) * (bottom + 40))
      ctx.fillStyle = c.mark
      ctx.beginPath()
      ctx.moveTo(x, -40)
      ctx.lineTo(x, bottom)
      const teeth = 20
      for (let i = 0; i < teeth; i++) {
        ctx.lineTo(x + ((i + 0.5) * w) / teeth, bottom + 30)
        ctx.lineTo(x + ((i + 1) * w) / teeth, bottom)
      }
      ctx.lineTo(x + w, -40)
      ctx.fill()

      const color = c.onMark
      const rule = (y) => {
        ctx.strokeStyle = color
        ctx.lineWidth = 4
        ctx.setLineDash([16, 14])
        ctx.beginPath()
        ctx.moveTo(inner, y)
        ctx.lineTo(right, y)
        ctx.stroke()
      }
      // Ada browser yang mengabaikan `condensed` di canvas: huruf jadi lebih lebar, jadi judul mengecil supaya tidak bertabrakan.
      const headWidth = wordmarkWidth(ctx, 150) + textWidth(ctx, String(year), { size: 150 })
      const head = Math.min(150, (150 * (right - inner - 48)) / headWidth)
      wordmark(ctx, inner, 300, { size: head, color, rpColor: c.bg })
      text(ctx, String(year), right, 300, { size: head, color, align: 'right' })
      rule(400)
      const pitch = Math.min(112, 800 / rows.length)
      rows.forEach((r, i) => {
        const y = 500 + i * pitch
        label(ctx, r.label, inner, y, { size: 42, color })
        // Nominal mengecil supaya utuh; hanya nama yang boleh dipotong.
        const value = r.value ?? maskRupiah(r.money, hidden)
        const room = right - inner - textWidth(ctx, r.label, { size: 42, weight: 600, condensed: false }) - 32
        const style = { size: r.value == null ? fitSize(ctx, value, room, { size: 64 }) : 64 }
        text(ctx, ellipsize(ctx, value, room + 1, style), right, y, { ...style, color, align: 'right' })
      })
      rule(1310)
      label(ctx, counts ? 'Total' : 'Total keluar', inner, 1400, { size: 46, color })
      if (counts) {
        const str = String(total)
        const unit = { size: 110 }
        const room = right - inner - textWidth(ctx, 'transaksi', unit) - 30
        const size = Math.min(230, (230 * room) / digitsWidth(ctx, str, 230))
        const y = 1440 + CAP * size
        digits(ctx, str, inner, y, { size, color, rolls, flush: true })
        text(ctx, 'transaksi', inner + digitsWidth(ctx, str, size) + 30, y, { ...unit, color, p: rolls[0].p })
      } else {
        const size = fitMoney(ctx, expense, right - inner, 230, hidden)
        money(ctx, expense, inner, 1440 + CAP * size, { size, color, rolls, hidden })
      }
      ctx.restore()
    },
  }
}

// Mode share (`counts`) memakai slide yang sama dengan jumlah pencatatan sebagai angkanya; hanya total pengeluaran yang diganti.
export const SCENES = {
  intro, count, spend: (data) => (data.counts ? busyMonth(data) : spend(data)), topCategory, categories, bigDay, frequent, weekday, inOut, receipt,
}
