import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, Eye, EyeOff, Loader2 } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, Empty, Segmented, Toggle } from '../components/ui/index.jsx'
import WrappedPlayer from '../components/wrapped/WrappedPlayer.jsx'
import { PALETTES } from '../components/wrapped/palettes.js'
import { loadFonts } from '../components/wrapped/canvas.js'
import { useData } from '../context/DataContext.jsx'
import { useBalanceVisibility } from '../context/BalanceVisibilityContext.jsx'
import { buildShareWrapped, buildWrapped, categoryKey, wrappedYears } from '../lib/wrapped.js'
import { load, save } from '../lib/storage.js'

const PALETTE_OPTIONS = Object.entries(PALETTES).map(([value, p]) => ({ value, label: p.label }))

const MODES = {
  show: { label: 'Tampil', hint: 'Nominal kelihatan di slide, video, dan gambar. Cocok buat disimpan sendiri.' },
  censor: { label: 'Sensor', hint: 'Nominal ditutup, tapi persen, perbandingan, dan catatan belanja masih kelihatan.' },
  share: { label: 'Aman dishare', hint: 'Tanpa uang sama sekali: isinya jumlah pencatatan dan kebiasaanmu.' },
}
const MODE_OPTIONS = Object.entries(MODES).map(([value, m]) => ({ value, label: m.label }))

export default function Wrapped() {
  const { transactions, categoryMap } = useData()
  const { hidden, setHidden } = useBalanceVisibility()
  const years = useMemo(() => wrappedYears(transactions), [transactions])
  const [yearIndex, setYearIndex] = useState(0)
  const [paletteKey, setPaletteKey] = useState('brand')
  const [music, setMusic] = useState(true)
  const [share, setShare] = useState(false)
  // Nama kategori/catatan yang tidak boleh tampil di mode share: [{ key, name }], diingat per perangkat.
  const [concealed, setConcealed] = useState(() => load('wrappedConcealed', []))
  const [fontsReady, setFontsReady] = useState(false)

  useEffect(() => {
    loadFonts().then(() => setFontsReady(true))
  }, [])
  useEffect(() => save('wrappedConcealed', concealed), [concealed])

  // Tampil/Sensor memakai tombol mata yang sama dengan seluruh app; hanya mode share yang khusus halaman ini.
  const mode = share ? 'share' : hidden ? 'censor' : 'show'
  const changeMode = (next) => {
    setShare(next === 'share')
    if (next !== 'share') setHidden(next === 'censor')
  }

  const year = years[yearIndex]
  const story = useMemo(() => {
    if (!year) return null
    return share
      ? buildShareWrapped(transactions, categoryMap, year, new Set(concealed.map((c) => c.key)))
      : buildWrapped(transactions, categoryMap, year)
  }, [transactions, categoryMap, year, share, concealed])
  const look = useMemo(() => ({ palette: PALETTES[paletteKey], hidden }), [paletteKey, hidden])

  if (!story) {
    return <Card><Empty icon={Clapperboard} title="Belum ada yang bisa diputar" description="Wrapped dibuat dari transaksi setahun. Catat transaksi pertamamu dulu." /></Card>
  }
  if (!fontsReady) {
    return <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Menyiapkan slide…</p>
  }

  return (
    <WrappedPlayer story={story} look={look} music={music} modeLabel={MODES[mode].label}>
      <Card>
        <CardHeader title="Isi slide" subtitle={MODES[mode].hint} />
        <CardBody className="space-y-4">
          <Segmented options={MODE_OPTIONS} value={mode} onChange={changeMode} />
          {share && (story.names.length > 0 || concealed.length > 0) && (
            <div>
              <p className="text-[13px] text-muted">Nama yang ikut kelihatan. Ketuk yang mau disembunyikan, posisinya diganti urutan berikutnya.</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {story.names.map((n) => (
                  <Button key={n.key} variant="secondary" onClick={() => setConcealed([...concealed, n])} aria-label={`Sembunyikan ${n.name}`}>
                    <Eye size={16} aria-hidden="true" />{n.name}
                  </Button>
                ))}
                {concealed.map((n) => (
                  <Button key={n.key} variant="ghost" onClick={() => setConcealed(concealed.filter((c) => c.key !== n.key))} aria-label={`Tampilkan lagi ${n.name}`}>
                    <EyeOff size={16} aria-hidden="true" /><s>{n.name}</s>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Tampilan & suara" subtitle="Warna ikut ke video dan gambar, suara ikut ke video. Belum bunyi? Ketuk slidenya sekali." />
        <CardBody className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <Segmented options={PALETTE_OPTIONS} value={paletteKey} onChange={setPaletteKey} />
          <div className="flex items-center gap-3 h-9 touch:h-11">
            <span className="text-sm text-fg">Musik & efek suara</span>
            <Toggle checked={music} onChange={setMusic} label="Musik & efek suara" />
          </div>
          {years.length > 1 && (
            <div className="flex items-center gap-3">
              <Button size="icon" variant="secondary" onClick={() => setYearIndex(yearIndex + 1)} disabled={yearIndex === years.length - 1} aria-label="Tahun sebelumnya"><ChevronLeft size={16} /></Button>
              <span className="text-lg font-bold text-fg tnum" aria-live="polite">{year}</span>
              <Button size="icon" variant="secondary" onClick={() => setYearIndex(yearIndex - 1)} disabled={yearIndex === 0} aria-label="Tahun berikutnya"><ChevronRight size={16} /></Button>
            </div>
          )}
        </CardBody>
      </Card>
    </WrappedPlayer>
  )
}
