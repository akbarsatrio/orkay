import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, Loader2 } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, Empty, Segmented, Toggle } from '../components/ui/index.jsx'
import WrappedPlayer from '../components/wrapped/WrappedPlayer.jsx'
import { PALETTES } from '../components/wrapped/palettes.js'
import { loadFonts } from '../components/wrapped/canvas.js'
import { useData } from '../context/DataContext.jsx'
import { useBalanceVisibility } from '../context/BalanceVisibilityContext.jsx'
import { buildWrapped, wrappedYears } from '../lib/wrapped.js'

const PALETTE_OPTIONS = Object.entries(PALETTES).map(([value, p]) => ({ value, label: p.label }))

export default function Wrapped() {
  const { transactions, categoryMap } = useData()
  const { hidden } = useBalanceVisibility()
  const years = useMemo(() => wrappedYears(transactions), [transactions])
  const [yearIndex, setYearIndex] = useState(0)
  const [paletteKey, setPaletteKey] = useState('brand')
  const [music, setMusic] = useState(true)
  const [fontsReady, setFontsReady] = useState(false)

  useEffect(() => {
    loadFonts().then(() => setFontsReady(true))
  }, [])

  const year = years[yearIndex]
  const story = useMemo(() => (year ? buildWrapped(transactions, categoryMap, year) : null), [transactions, categoryMap, year])
  const look = useMemo(() => ({ palette: PALETTES[paletteKey], hidden }), [paletteKey, hidden])

  if (!story) {
    return <Card><Empty icon={Clapperboard} title="Belum ada yang bisa diputar" description="Wrapped dibuat dari transaksi setahun. Catat transaksi pertamamu dulu." /></Card>
  }
  if (!fontsReady) {
    return <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Menyiapkan slide…</p>
  }

  return (
    <WrappedPlayer story={story} look={look} music={music}>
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
