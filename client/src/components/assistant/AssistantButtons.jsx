import { Sparkles } from 'lucide-react'
import { useAssistant } from '../../context/AssistantContext.jsx'
import { cx } from '../ui/index.jsx'

// HP & tablet: ikon di samping tombol sembunyikan saldo (kanan judul halaman, dan panel bawah Peta Transaksi).
// Desktop memakai AssistantFab, jadi ikon ini disembunyikan mulai lg.
export function AssistantToggle() {
  const { enabled, open, setOpen } = useAssistant()
  if (!enabled) return null
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      title="Tanya Orkay"
      aria-label="Tanya Orkay"
      aria-expanded={open}
      aria-controls="assistant-panel"
      className="lg:hidden h-9 w-9 touch:h-11 touch:w-11 flex items-center justify-center rounded-md text-muted hover:text-fg hover:bg-surface-2 transition-colors"
    >
      <Sparkles size={16} aria-hidden="true" />
    </button>
  )
}

// Desktop: tombol bulat melayang di kanan bawah semua halaman. Di Peta Transaksi naik ke atas logo & atribusi Mapbox
// (wajib terlihat); kolom panel kanan Peta berhenti di atas tombol ini.
export function AssistantFab({ onMap }) {
  const { enabled, open, setOpen } = useAssistant()
  if (!enabled || open) return null
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      title="Tanya Orkay"
      aria-label="Tanya Orkay"
      aria-expanded={false}
      aria-controls="assistant-panel"
      className={cx(
        'hidden lg:flex fixed z-40 h-14 w-14 rounded-full bg-fg text-bg shadow-pop items-center justify-center',
        'hover:opacity-85 active:scale-95 transition',
        onMap ? 'bottom-14 right-4' : 'bottom-6 right-6'
      )}
    >
      <Sparkles size={22} aria-hidden="true" />
    </button>
  )
}
