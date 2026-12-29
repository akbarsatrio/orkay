import gsap from 'gsap'
import { H, W, clamp01 } from './canvas.js'
import { SCENES } from './scenes.js'

const WIPE = 0.8
// Satu birama 4/4 pada 96 BPM (detik). Durasi slide kelipatan birama supaya pergantiannya jatuh di ketukan musik.
export const BAR = 2.5

// Bentuk peralihan: area slide baru yang sudah menutupi slide lama pada progres p.
const WIPES = {
  up: (ctx, p) => ctx.rect(0, H * (1 - p), W, H * p),
  down: (ctx, p) => ctx.rect(0, 0, W, H * p),
  side: (ctx, p) => ctx.rect(W * (1 - p), 0, W * p, H),
  split: (ctx, p) => ctx.rect(0, (H / 2) * (1 - p), W, H * p),
  circle: (ctx, p) => ctx.arc(W / 2, H * 0.62, p * Math.hypot(W / 2, H * 0.62), 0, Math.PI * 2),
  bars: (ctx, p) => {
    const w = W / 6
    for (let i = 0; i < 6; i++) {
      const h = H * clamp01(p * 1.5 - i * 0.1)
      ctx.rect(i * w, H - h, w, h)
    }
  },
}

/**
 * Semua slide dalam satu timeline GSAP. Gambarnya hanya bergantung pada posisi timeline, jadi pratinjau, PNG, dan
 * video memakai penggambar yang sama: tinggal `tl.time(t)` lalu `draw(ctx, look)`.
 * look = { palette, hidden }.
 */
export function createFilm(story) {
  const tl = gsap.timeline({ paused: true })
  let at = 0
  const slides = story.slides.map((data, i) => {
    const scene = SCENES[data.id](data)
    const cover = { p: i ? 0 : 1 }
    // lazy: false = nilai tween langsung tertulis saat di-seek, sebelum frame digambar.
    const sceneTl = gsap.timeline({ defaults: { duration: 0.7, ease: 'power3.out', lazy: false } })
    scene.build(sceneTl)
    if (i) tl.to(cover, { p: 1, duration: WIPE, ease: 'expo.inOut', lazy: false }, at)
    // Jarak dari awal slide sampai isinya mulai bergerak (isi menunggu separuh peralihan).
    const lead = i ? WIPE * 0.55 : 0
    tl.add(sceneTl, at + lead)
    const start = at
    at += scene.bars * BAR
    return { ...scene, id: data.id, cover, start, lead, end: at, still: at - 0.05 }
  })
  // Slide terakhir ditahan sampai durasinya habis.
  tl.set({}, {}, at)

  const indexAt = (time) => Math.max(0, slides.findLastIndex((s) => s.start <= time + 1e-4))

  const draw = (ctx, { palette, hidden }) => {
    const i = indexAt(tl.time())
    const current = slides[i]
    const paint = (s) => s.draw(ctx, palette.slides[s.id], hidden)
    if (current.cover.p >= 1) return paint(current)
    paint(slides[i - 1])
    ctx.save()
    ctx.beginPath()
    WIPES[current.wipe](ctx, current.cover.p)
    ctx.clip()
    paint(current)
    ctx.restore()
  }

  return { tl, slides, duration: at, indexAt, draw }
}
