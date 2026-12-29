import { H, W } from './canvas.js'
import { createFilm } from './film.js'
import { renderMusic } from './music.js'

const FPS = 30

function createCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  return canvas
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Browser membaca blob setelah klik; URL dilepas setelah unduhan pasti dimulai.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** PNG 1080x1920 untuk slide-slide di `indexes`, diunduh satu per satu. */
export async function downloadSlides(story, look, indexes) {
  const film = createFilm(story)
  const canvas = createCanvas()
  const ctx = canvas.getContext('2d')
  try {
    for (const [n, i] of indexes.entries()) {
      const slide = film.slides[i]
      film.tl.time(slide.still)
      film.draw(ctx, look)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Gambar gagal dibuat. Coba lagi.')
      // Jeda antar unduhan: beberapa browser membuang unduhan yang datang bersamaan.
      if (n) await new Promise((resolve) => setTimeout(resolve, 400))
      download(blob, `orkay-wrapped-${story.year}-${String(i + 1).padStart(2, '0')}-${slug(slide.title)}.png`)
    }
  } finally {
    film.tl.kill()
  }
}

/**
 * Video 1080x1920 30 fps, digambar frame per frame dari timeline (bukan rekam layar), jadi hasilnya tidak patah-patah
 * di perangkat lambat. MP4 (H.264 + AAC) kalau browser bisa, selain itu WebM. Mengembalikan null kalau dibatalkan;
 * `hasMusic` false kalau musik diminta tapi browser tidak punya encoder audionya.
 */
export async function renderVideo(story, look, { music, signal, onProgress }) {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error(window.isSecureContext
      ? 'Browser ini belum bisa membuat video. Pakai Chrome, Edge, atau Safari versi terbaru, atau simpan slidenya sebagai gambar.'
      : 'Membuat video butuh alamat HTTPS atau localhost. Slidenya tetap bisa disimpan sebagai gambar.')
  }
  const {
    AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat,
    getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  } = await import('mediabunny')
  const quality = new Quality('high')
  const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H, quality })
  if (!codec) throw new Error('Perangkat ini tidak punya encoder video yang cocok. Simpan slidenya sebagai gambar.')

  const format = codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat()
  const film = createFilm(story)
  const canvas = createCanvas()
  const ctx = canvas.getContext('2d', { alpha: false })
  const source = new CanvasSource(canvas, { codec, quality })
  const output = new Output({ format, target: new BufferTarget() })
  output.addVideoTrack(source, { frameRate: FPS })
  try {
    const track = music ? await renderMusic(film) : null
    // Opus di dalam MP4 sering tidak bunyi di iPhone & aplikasi chat, jadi MP4 hanya memakai AAC.
    const audioCodec = track && typeof AudioEncoder !== 'undefined'
      ? await getFirstEncodableAudioCodec([codec === 'avc' ? 'aac' : 'opus'], {
        numberOfChannels: track.numberOfChannels, sampleRate: track.sampleRate, quality,
      })
      : null
    const audio = audioCodec && new AudioBufferSource({ codec: audioCodec, quality })
    if (audio) output.addAudioTrack(audio)
    await output.start()
    if (audio) {
      await audio.add(track)
      audio.close()
    }
    const frames = Math.round(film.duration * FPS)
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) {
        await output.cancel()
        return null
      }
      film.tl.time(i / FPS)
      film.draw(ctx, look)
      await source.add(i / FPS, 1 / FPS)
      if (i % 10 === 0) {
        onProgress(i / frames)
        // Beri giliran ke UI supaya progres & tombol Batalkan tetap jalan.
        await new Promise((resolve) => setTimeout(resolve))
      }
    }
    await output.finalize()
    return {
      blob: new Blob([output.target.buffer], { type: format.mimeType }),
      name: `orkay-wrapped-${story.year}${format.fileExtension}`,
      hasMusic: !!audio,
    }
  } finally {
    film.tl.kill()
  }
}
