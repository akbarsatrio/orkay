// Warna per slide: bg/fg = latar & teks, mark/onMark = bidang yang ditonjolkan & teks di atasnya.
// Teks kecil selalu fg di atas bg atau onMark di atas mark (>= 4.5:1); mark di atas bg hanya untuk bidang & angka besar (>= 3:1).
// Alasan warnanya ada di DESIGN.md > Wrapped.

const INK = '#0A0A0A'
const WHITE = '#FFFFFF'
const BRICK = '#C2410C'
const ORANGE = '#F97316'

const ink = { bg: INK, fg: WHITE, mark: ORANGE, onMark: INK }
const paper = { bg: WHITE, fg: INK, mark: BRICK, onMark: WHITE }
const brick = { bg: BRICK, fg: WHITE, mark: INK, onMark: WHITE }

const YELLOW = '#FFC629'
const RED = '#C81E3A'
const GREEN = '#0B5D3B'
const BLUE = '#1B36C9'
const PINK = '#FF9EC4'
const CREAM = '#FFF3DC'

export const PALETTES = {
  brand: {
    label: 'Orkay',
    slides: {
      intro: ink,
      count: paper,
      spend: brick,
      topCategory: ink,
      categories: paper,
      bigDay: brick,
      frequent: ink,
      weekday: paper,
      inOut: ink,
      receipt: { ...brick, mark: WHITE, onMark: INK },
    },
  },
  loud: {
    label: 'Rame',
    slides: {
      intro: { bg: YELLOW, fg: INK, mark: RED, onMark: CREAM },
      count: { bg: GREEN, fg: CREAM, mark: YELLOW, onMark: INK },
      spend: { bg: RED, fg: CREAM, mark: YELLOW, onMark: INK },
      topCategory: { bg: PINK, fg: INK, mark: BLUE, onMark: CREAM },
      categories: { bg: CREAM, fg: INK, mark: RED, onMark: CREAM },
      bigDay: { bg: BLUE, fg: CREAM, mark: YELLOW, onMark: INK },
      frequent: { bg: YELLOW, fg: INK, mark: BLUE, onMark: CREAM },
      weekday: { bg: PINK, fg: INK, mark: BLUE, onMark: CREAM },
      inOut: { bg: CREAM, fg: INK, mark: GREEN, onMark: CREAM },
      receipt: { bg: RED, fg: CREAM, mark: CREAM, onMark: INK },
    },
  },
}
