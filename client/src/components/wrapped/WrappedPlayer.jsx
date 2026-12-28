import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ChevronLeft, ChevronRight, Download, Pause, Play } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, Progress, cx } from '../ui/index.jsx'
import { H, W } from './canvas.js'
import { createFilm } from './film.js'
import { download, downloadSlides, renderVideo } from './exportFilm.js'
import { createSpeaker, renderMusic } from './music.js'

gsap.registerPlugin(useGSAP)

// Lebar panggung supaya slide 9:16 + kontrolnya muat setinggi layar. --chrome = judul halaman, tombol, dan bottom nav (HP).
const STAGE_WIDTH = 'min(100%, max(16rem, calc((100dvh - var(--chrome)) * 9 / 16)))'

/** Pemutar slide + panel simpan. `look` = { palette, hidden }, `music` = bunyi atau tidak, `children` = kontrol tampilan. */
export default function WrappedPlayer({ story, look, music, children }) {
  const canvasRef = useRef(null)
  const barsRef = useRef(null)
  const filmRef = useRef(null)
  const lookRef = useRef(look)
  const [slides, setSlides] = useState([])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  // job: null | { kind: 'video', progress } | { kind: 'png' }
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const abortRef = useRef(null)
  const speakerRef = useRef(null)
  // Musik yang sedang boleh bunyi (AudioBuffer), atau null kalau dimatikan / belum selesai disintesis.
  const trackRef = useRef(null)

  const render = () => {
    const film = filmRef.current
    const time = film.tl.time()
    film.draw(canvasRef.current.getContext('2d'), lookRef.current)
    film.slides.forEach((s, i) => {
      const p = Math.min(1, Math.max(0, (time - s.start) / (s.end - s.start)))
      barsRef.current.children[i].firstChild.style.transform = `scaleX(${p})`
    })
    setIndex(film.indexAt(time))
    if (trackRef.current && !film.tl.paused()) speakerRef.current?.sync(trackRef.current, time)
  }

  useGSAP(() => {
    const film = createFilm(story)
    filmRef.current = film
    setSlides(film.slides)
    film.tl.eventCallback('onUpdate', render)
    // Dijeda, bukan sekadar berhenti: kalau tidak, melompat ke slide lain akan memutarnya lagi.
    film.tl.eventCallback('onComplete', pause)
    // Pengguna yang meminta gerak minimal mulai dari slide diam; tombol Putar tetap tersedia.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) film.tl.time(film.slides[0].still)
    else film.tl.play()
    setPlaying(!still)
    render()
    return () => film.tl.kill()
  }, { dependencies: [story], revertOnUpdate: true })

  useEffect(() => {
    lookRef.current = look
    render()
  }, [look])

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    const speaker = createSpeaker()
    speakerRef.current = speaker
    return () => {
      speakerRef.current = null
      speaker.close()
    }
  }, [])

  useEffect(() => {
    if (!music || !slides.length) return
    let stale = false
    renderMusic(filmRef.current).then((buffer) => {
      if (!stale) trackRef.current = buffer
    }).catch(() => setNotice('Musiknya gagal dibuat di browser ini, jadi diputar tanpa suara.'))
    return () => {
      stale = true
      trackRef.current = null
      speakerRef.current?.stop()
    }
  }, [music, slides])

  function pause() {
    filmRef.current.tl.pause()
    speakerRef.current?.stop()
    setPlaying(false)
  }
  const togglePlay = () => {
    if (playing) return pause()
    const { tl } = filmRef.current
    if (tl.progress() === 1) tl.restart()
    else tl.play()
    setPlaying(true)
  }
  // Sambil diputar: mulai dari peralihannya. Saat dijeda: langsung ke slide yang sudah lengkap.
  const goTo = (i) => {
    const { tl, slides: all } = filmRef.current
    if (all[i]) tl.time(tl.paused() ? all[i].still : all[i].start)
  }
  const step = (delta) => goTo(filmRef.current.indexAt(filmRef.current.tl.time()) + delta)

  const run = async (kind, task) => {
    pause()
    setError('')
    setNotice('')
    setJob({ kind, progress: 0 })
    try {
      await task()
    } catch (e) {
      setError(e.message || 'Gagal menyimpan. Coba lagi.')
    } finally {
      setJob(null)
    }
  }
  const saveVideo = () => run('video', async () => {
    abortRef.current = new AbortController()
    const file = await renderVideo(story, look, {
      music,
      signal: abortRef.current.signal,
      onProgress: (progress) => setJob({ kind: 'video', progress }),
    })
    if (!file) return
    download(file.blob, file.name)
    if (music && !file.hasMusic) setNotice('Browser ini tidak bisa menyimpan suara, jadi videonya tanpa musik. Coba Chrome atau Safari terbaru.')
  })
  const saveSlides = (indexes) => run('png', () => downloadSlides(story, look, indexes))

  const wake = () => speakerRef.current?.wake()
  const onKeyDown = (e) => {
    wake()
    if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'ArrowLeft') step(-1)
    else return
    e.preventDefault()
  }

  const count = story.slides.length
  const percent = Math.round((job?.progress ?? 0) * 100)

  return (
    <div className="lg:flex lg:gap-12 lg:items-start" onClick={wake} onKeyDown={onKeyDown}>
      <section aria-label="Pemutar Wrapped" className="mx-auto lg:mx-0 shrink-0 [--chrome:18.5rem] lg:[--chrome:14rem]" style={{ width: STAGE_WIDTH }}>
        <div ref={barsRef} className="flex gap-1 mb-2" aria-hidden="true">
          {story.slides.map((s) => (
            <span key={s.id} className="h-1 flex-1 bg-border overflow-hidden">
              <span className="block h-full bg-fg origin-left" style={{ transform: 'scaleX(0)' }} />
            </span>
          ))}
        </div>

        <div className="relative rounded-md overflow-hidden border border-border">
          <canvas ref={canvasRef} width={W} height={H} className="block w-full h-auto" aria-hidden="true" />
          {/* Ketuk kiri/kanan seperti story; untuk keyboard & pembaca layar ada tombol di bawahnya. */}
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => step(-1)} className="absolute inset-y-0 left-0 w-1/3" />
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => step(1)} className="absolute inset-y-0 right-0 w-2/3" />
        </div>
        <p className="sr-only" aria-live={playing ? 'off' : 'polite'}>{slides[index]?.say(look.hidden)}</p>

        <div className="flex items-center justify-between mt-3">
          <Button size="icon" variant="secondary" onClick={() => step(-1)} disabled={index === 0} aria-label="Slide sebelumnya"><ChevronLeft size={16} /></Button>
          <div className="flex items-center gap-3">
            <Button size="icon" onClick={togglePlay} disabled={!!job} aria-label={playing ? 'Jeda' : 'Putar'}>{playing ? <Pause size={16} /> : <Play size={16} />}</Button>
            <span className="text-[13px] text-muted tnum">{index + 1} / {count}</span>
          </div>
          <Button size="icon" variant="secondary" onClick={() => step(1)} disabled={index === count - 1} aria-label="Slide berikutnya"><ChevronRight size={16} /></Button>
        </div>
      </section>

      {/* lg:pb-14: baris slide terakhir bisa di-scroll melewati tombol asisten yang melayang. */}
      <div className="mt-6 lg:mt-0 lg:pb-14 space-y-6 min-w-0 lg:flex-1">
        {children}

        <Card>
          <CardHeader
            title="Simpan"
            subtitle={look.hidden
              ? 'Nominal sedang disembunyikan, jadi di video dan gambar juga tidak kelihatan.'
              : 'Nominal ikut kelihatan. Mau dibagikan tanpa nominal? Pakai tombol mata di kanan judul.'}
          />
          <CardBody>
            {job?.kind === 'video' ? (
              <div className="space-y-3">
                <p className="text-sm text-fg tnum" role="status">Membuat video, {percent}%</p>
                <Progress value={percent} color="rgb(var(--fg))" />
                <Button variant="secondary" onClick={() => abortRef.current.abort()}>Batalkan</Button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button onClick={saveVideo} disabled={!!job}>Simpan video</Button>
                <Button variant="secondary" onClick={() => saveSlides([index])} disabled={!!job}>Simpan slide ini</Button>
                <Button variant="secondary" onClick={() => saveSlides(story.slides.map((_, i) => i))} disabled={!!job}>
                  {job ? 'Menyimpan…' : `Simpan semua (${count} PNG)`}
                </Button>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-negative mt-3">{error}</p>}
            {notice && <p role="status" className="text-sm text-fg mt-3">{notice}</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Slide" subtitle="Pilih untuk membuka, atau unduh satu per satu." />
          <CardBody className="pt-2">
            <ol className="divide-y divide-border">
              {slides.map((s, i) => (
                <li key={s.id} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={i === index ? 'true' : undefined}
                    className={cx('flex-1 min-w-0 flex items-center gap-4 h-12 text-left text-[15px]', i === index ? 'text-fg font-semibold' : 'text-muted hover:text-fg')}
                  >
                    <span className="tnum w-5 text-right">{i + 1}</span>
                    {s.title}
                  </button>
                  <Button size="icon" variant="ghost" onClick={() => saveSlides([i])} disabled={!!job} aria-label={`Unduh PNG ${s.title}`}><Download size={16} /></Button>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
