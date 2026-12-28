import { BAR } from './film.js'

// Musik latar orisinal, disintesis di browser: tidak ada berkas atau lisensi lagu, dan panjangnya selalu pas dengan film.
// 96 BPM. Setiap slide dimulai di awal birama; ketukan pertamanya jatuh di tengah peralihan (DOWNBEAT detik setelah
// slide mulai), saat slide baru paling cepat menutupi yang lama.
const RATE = 48_000
const DOWNBEAT = 0.4
const STEP = BAR / 16
const SWING = 0.018

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)

// Fmaj7 - G6 - Em7 - Am7, satu akor per birama.
const CHORDS = [
  { root: 41, notes: [57, 60, 64, 67] },
  { root: 43, notes: [59, 62, 64, 67] },
  { root: 40, notes: [55, 59, 62, 64] },
  { root: 45, notes: [57, 60, 64, 67] },
]

// Langkah 1/16 dalam satu birama.
const KICK = [0, 6, 10]
const CLAP = [4, 12]
const STAB = [0, 3, 6, 11]
const BASS = [[0, 0], [3, 0], [6, 12], [10, 0], [13, 7]]
const PLUCK = [[0, 76], [2, 79], [5, 81], [8, 79], [10, 76], [13, 74]]

// Susunan mengikuti cerita: pembuka tanpa drum, slide kategori & masuk/keluar lebih kosong sebelum naik lagi.
const PARTS = {
  intro: ['stab', 'hat'],
  count: ['drum', 'hat', 'bass', 'stab'],
  spend: ['drum', 'hat', 'bass', 'stab', 'pluck'],
  topCategory: ['bass', 'stab', 'hat'],
  categories: ['drum', 'hat', 'bass', 'stab', 'pluck'],
  bigDay: ['drum', 'hat', 'bass', 'stab'],
  frequent: ['drum', 'hat', 'bass', 'pluck'],
  weekday: ['drum', 'hat', 'bass', 'stab', 'pluck'],
  inOut: ['bass', 'stab', 'pluck'],
  receipt: ['drum', 'hat', 'bass', 'stab', 'pluck'],
}

function noiseBuffer() {
  const buffer = new AudioBuffer({ numberOfChannels: 1, length: RATE * 2, sampleRate: RATE })
  const data = buffer.getChannelData(0)
  // Acak dengan benih tetap, jadi hasil musiknya selalu sama.
  let seed = 1
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647
    data[i] = (seed / 2147483647) * 2 - 1
  }
  return buffer
}

function createBand(ctx, noise) {
  const master = ctx.createDynamicsCompressor()
  master.threshold.value = -16
  master.ratio.value = 4
  // Musik sedikit di belakang supaya efek suara (langsung ke keluaran) tetap jelas.
  const level = ctx.createGain()
  level.gain.value = 0.7
  master.connect(level).connect(ctx.destination)
  const echo = ctx.createDelay(1)
  echo.delayTime.value = STEP * 3
  const feedback = ctx.createGain()
  feedback.gain.value = 0.32
  echo.connect(feedback).connect(echo)
  echo.connect(master)

  const envelope = (at, peak, length, attack = 0.004, out = master) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + length)
    g.connect(out)
    return g
  }
  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(ctx, { type, frequency, Q })
  const tone = (type, midi, at, length, out, detune = 0) => {
    const osc = new OscillatorNode(ctx, { type, frequency: hz(midi), detune })
    osc.connect(out)
    osc.start(at)
    osc.stop(at + length)
    return osc
  }
  const hiss = (at, length, shape, out) => {
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    src.connect(shape).connect(out)
    src.start(at, at % 1)
    src.stop(at + length)
  }

  const fx = ctx.destination
  const blip = (midi, at, peak, length, type = 'sine') => tone(type, midi, at, length, envelope(at, peak, length, 0.003, fx))
  const click = (at, peak, frequency) => hiss(at, 0.03, filter('bandpass', frequency, 2), envelope(at, peak, 0.03, 0.002, fx))
  const thud = (at, peak = 0.5) => {
    const osc = tone('sine', 30, at, 0.22, envelope(at, peak, 0.22, 0.004, fx))
    osc.frequency.setValueAtTime(190, at)
    osc.frequency.exponentialRampToValueAtTime(52, at + 0.1)
    click(at, 0.35, 900)
  }
  // Nada pentatonik A minor, jadi efeknya selalu cocok dengan akor di belakangnya.
  const SCALE = [69, 72, 74, 76, 79]
  const note = (i) => SCALE[i % 5] + 12 * Math.min(2, Math.floor(i / 5))
  const times = (n, fn) => { for (let i = 0; i < n; i++) fn(i) }

  // Efek suara; dipanggil dari `sfx` di scenes.js.
  const effects = {
    thud,
    ding(at) {
      blip(88, at, 0.2, 0.7)
      blip(93, at + 0.07, 0.16, 0.8)
    },
    // Odometer: detik yang makin renggang seperti digitnya, lalu mendarat.
    roll(at, length) {
      times(18, (i) => click(at + length * (i / 18) ** 1.8, 0.4, 2200 + i * 70))
      thud(at + length, 0.4)
    },
    ticks: (at, length, n) => times(n, (i) => click(at + (length * i) / n, 0.16, 4200)),
    pops: (at, gap, n) => times(n, (i) => {
      const t = at + gap * i
      const osc = blip(note(i), t, 0.24, 0.12)
      osc.frequency.setValueAtTime(hz(note(i) - 7), t)
      osc.frequency.exponentialRampToValueAtTime(hz(note(i)), t + 0.04)
    }),
    thuds: (at, gap, n) => times(n, (i) => {
      thud(at + gap * i, 0.35 + 0.06 * i)
      blip(note(i), at + gap * i, 0.14, 0.25)
    }),
    // Isian naik: nada meluncur ke atas.
    swell(at, length) {
      const osc = tone('triangle', 45, at, length + 0.1, envelope(at, 0.2, length + 0.1, length, fx))
      osc.frequency.setValueAtTime(hz(45), at)
      osc.frequency.exponentialRampToValueAtTime(hz(69), at + length)
    },
    print: (at, length, n) => times(n, (i) => {
      const t = at + (length * (i + 1)) / n
      hiss(t, 0.09, filter('bandpass', 2600, 3), envelope(t, 0.5, 0.09, 0.01, fx))
      blip(50, t, 0.06, 0.07, 'square')
    }),
    // Mesin kasir: laci terbuka lalu bel.
    register(at) {
      click(at, 0.5, 1400)
      thud(at + 0.06, 0.45)
      for (const midi of [88, 93, 100]) blip(midi, at + 0.12, 0.13, 1.1)
    },
    whoosh(at, length) {
      const sweep = filter('bandpass', 400, 0.8)
      sweep.frequency.setValueAtTime(400, at)
      sweep.frequency.exponentialRampToValueAtTime(3800, at + length / 2)
      sweep.frequency.exponentialRampToValueAtTime(600, at + length)
      hiss(at, length, sweep, envelope(at, 0.45, length, length / 2, fx))
    },
  }

  return {
    effects,
    kick(at) {
      const osc = tone('sine', 28, at, 0.32, envelope(at, 0.95, 0.32))
      osc.frequency.setValueAtTime(150, at)
      osc.frequency.exponentialRampToValueAtTime(46, at + 0.09)
    },
    clap: (at) => hiss(at, 0.2, filter('bandpass', 1700, 0.9), envelope(at, 0.55, 0.2)),
    hat: (at, loud) => hiss(at, 0.06, filter('highpass', 7500), envelope(at, loud ? 0.16 : 0.08, 0.06)),
    bass(midi, at) {
      const low = filter('lowpass', 520, 3)
      low.connect(envelope(at, 0.42, 0.32))
      tone('sawtooth', midi, at, 0.32, low)
      tone('sine', midi, at, 0.32, low)
    },
    stab(notes, at, length = 0.3) {
      const low = filter('lowpass', 2100)
      low.connect(envelope(at, 0.1, length, 0.01))
      for (const n of notes) {
        tone('sawtooth', n, at, length, low, -7)
        tone('sawtooth', n, at, length, low, 7)
      }
    },
    pluck(midi, at) {
      const out = envelope(at, 0.13, 0.35)
      out.connect(echo)
      tone('triangle', midi, at, 0.35, out)
    },
    // Desis naik menuju ketukan pertama slide berikutnya.
    riser(to, length) {
      const at = to - length
      const sweep = filter('bandpass', 500, 1.2)
      sweep.frequency.setValueAtTime(500, at)
      sweep.frequency.exponentialRampToValueAtTime(6500, to)
      hiss(at, length + 0.05, sweep, envelope(at, 0.2, length + 0.05, length))
    },
  }
}

// Satu slide. Waktu 0 = awal slide; TAIL memberi ruang untuk ketukan pertama slide berikutnya dan gemanya.
const TAIL = 2
function renderSlide({ id, bars, sfx, lead }, firstBar, last, noise) {
  const ctx = new OfflineAudioContext(2, Math.ceil((bars * BAR + TAIL) * RATE), RATE)
  const band = createBand(ctx, noise)
  const parts = new Set(PARTS[id])
  if (firstBar > 0) band.effects.whoosh(0, DOWNBEAT * 2)
  for (const [kind, at, ...args] of sfx) band.effects[kind](lead + at, ...args)
  if (!last) band.riser(bars * BAR + DOWNBEAT, BAR / 4)
  for (let b = 0; b < bars; b++) {
    const start = DOWNBEAT + b * BAR
    const at = (step) => start + step * STEP + (step % 2) * SWING
    const chord = CHORDS[(firstBar + b) % CHORDS.length]
    if (last && b === bars - 1) {
      // Penutup: satu pukulan lalu akor Am9 yang dibiarkan habis.
      band.kick(start)
      band.clap(start)
      band.bass(45, start)
      band.stab([57, 60, 64, 67, 71], start, BAR - DOWNBEAT - 0.1)
      continue
    }
    if (parts.has('drum')) {
      KICK.forEach((s) => band.kick(at(s)))
      CLAP.forEach((s) => band.clap(at(s)))
    }
    if (parts.has('hat')) for (let s = 0; s < 16; s++) if (s % 2 === 0 || s > 12) band.hat(at(s), s % 4 === 2)
    if (parts.has('bass')) BASS.forEach(([s, up]) => band.bass(chord.root + up, at(s)))
    if (parts.has('stab')) STAB.forEach((s) => band.stab(chord.notes, at(s)))
    if (parts.has('pluck')) PLUCK.forEach(([s, midi]) => band.pluck(midi, at(s)))
  }
  return ctx.startRendering()
}

async function synthesize({ slides, duration }) {
  const noise = noiseBuffer()
  let bar = 0
  // Per slide, bukan sekaligus: biaya sintesis naik kuadratik terhadap panjangnya (52 detik sekaligus = 4 detik kerja).
  const pieces = await Promise.all(slides.map((slide, i) => {
    const firstBar = bar
    bar += slide.bars
    return renderSlide(slide, firstBar, i === slides.length - 1, noise)
  }))
  const mix = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(duration * RATE), sampleRate: RATE })
  let peak = 0
  for (let ch = 0; ch < 2; ch++) {
    const out = mix.getChannelData(ch)
    pieces.forEach((piece, i) => {
      const data = piece.getChannelData(ch)
      const from = Math.round(slides[i].start * RATE)
      const n = Math.min(data.length, out.length - from)
      for (let k = 0; k < n; k++) out[from + k] += data[k]
    })
    for (const v of out) peak = Math.max(peak, Math.abs(v))
  }
  // Puncak dibulatkan (tanh) lalu dipasang di -1 dB: lebih lantang tanpa pecah setelah dikompresi AAC.
  const DRIVE = 2.4
  for (let ch = 0; ch < 2; ch++) {
    const out = mix.getChannelData(ch)
    for (let k = 0; k < out.length; k++) out[k] = (0.89 * Math.tanh((DRIVE * out[k]) / peak)) / Math.tanh(DRIVE)
  }
  return mix
}

// Suara hanya bergantung pada susunan slide & efeknya, jadi hasil terakhir dipakai ulang oleh saklar dan ekspor video.
let cache = { key: null, music: null }

/** Musik + efek suara sepanjang film sebagai AudioBuffer stereo. */
export function renderMusic(film) {
  const key = JSON.stringify(film.slides.map((s) => [s.id, s.sfx]))
  if (cache.key !== key) {
    const music = synthesize(film)
    cache = { key, music }
    music.catch(() => { if (cache.music === music) cache = { key: null, music: null } })
  }
  return cache.music
}

/** Pemutar musik untuk pratinjau; posisinya selalu mengikuti timeline film. */
export function createSpeaker() {
  const ctx = new AudioContext()
  let playing = null // { node, gain, buffer, origin } ; origin = waktu ctx saat musik di detik 0

  const stop = () => {
    if (!playing) return
    const { node, gain } = playing
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01) // tanpa bunyi "klik"
    node.stop(ctx.currentTime + 0.06)
    playing = null
  }
  const onVisibility = () => (document.hidden ? ctx.suspend() : ctx.resume())
  document.addEventListener('visibilitychange', onVisibility)

  return {
    // Browser menahan suara sampai ada klik/ketukan; dipanggil dari event pengguna.
    wake: () => { if (ctx.state === 'suspended') ctx.resume() },
    // Dipanggil tiap frame: mulai ulang hanya kalau belum bunyi atau posisinya meleset (mis. pindah slide).
    sync(buffer, time) {
      if (ctx.state !== 'running') return
      if (playing?.buffer === buffer && Math.abs(ctx.currentTime - playing.origin - time) < 0.12) return
      stop()
      if (time >= buffer.duration) return
      const node = ctx.createBufferSource()
      const gain = ctx.createGain()
      node.buffer = buffer
      node.connect(gain).connect(ctx.destination)
      node.start(0, time)
      playing = { node, gain, buffer, origin: ctx.currentTime - time }
    },
    stop,
    close() {
      document.removeEventListener('visibilitychange', onVisibility)
      ctx.close()
    },
  }
}
