import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Loader2, RotateCcw, SendHorizontal, Sparkles, X } from 'lucide-react'
import { useAssistant } from '../../context/AssistantContext.jsx'
import { useIsMobile } from '../ui/SwipeRow.jsx'
import { Button, cx, fieldClass } from '../ui/index.jsx'

// Saran pertanyaan per halaman, muncul saat percakapan masih kosong.
const SUGGESTIONS = {
  '/': ['Aman nggak sampai gajian?', 'Pengeluaran terbesar bulan ini apa?'],
  '/transactions': ['Catat jajan 25rb pakai gopay', 'Transaksi terakhir apa aja?'],
  '/accounts': ['Saldo semua rekening berapa?', 'Total kekayaan bersih berapa?'],
  '/investments': ['Portofolio untung atau rugi?', 'Riwayat investasi terakhir apa aja?'],
  '/recurring': ['Tagihan rutin bulan ini yang belum dibayar apa?', 'Total langganan sebulan berapa?'],
  '/budgets': ['Kategori mana yang hampir lewat batas?', 'Sisa anggaran makan berapa?'],
  '/reports': ['Ringkasan bulan ini gimana?', 'Pengeluaran per kategori bulan ini?'],
}
const DEFAULT_SUGGESTIONS = ['Saldo semua rekening berapa?', 'Catat jajan 25rb pakai gopay']

const ICON_BTN =
  'h-9 w-9 touch:h-11 touch:w-11 flex items-center justify-center rounded-md text-muted hover:text-fg hover:bg-surface-2 transition-colors disabled:opacity-50'

// Renderer Markdown dimuat terpisah; panel memuatnya begitu dibuka supaya balasan pertama tidak menunggu.
const loadMarkdown = () => import('./AssistantMarkdown.jsx')
const AssistantMarkdown = lazy(loadMarkdown)

function Message({ role, text }) {
  if (role === 'user') {
    return (
      <p className="ml-auto w-fit max-w-[85%] rounded-md bg-surface-2 px-3 py-2 text-sm text-fg whitespace-pre-wrap break-words">
        {text}
      </p>
    )
  }
  const plain = (
    <p className={cx('text-sm leading-relaxed whitespace-pre-wrap break-words', role === 'error' ? 'text-negative' : 'text-fg')}>
      {text}
    </p>
  )
  if (role === 'error') return plain
  return <Suspense fallback={plain}><AssistantMarkdown text={text} /></Suspense>
}

// Panel "Tanya Orkay". Desktop: panel kanan tanpa backdrop, halaman tetap bisa dilihat & dipakai.
// HP & tablet: sheet dari bawah dengan backdrop (pola MoreSheet).
// page: { path, title } halaman aktif, dikirim ke asisten sebagai konteks.
export default function AssistantPanel({ page }) {
  const { open, setOpen, messages, pending, send, reset } = useAssistant()
  const mobile = useIsMobile()
  const [draft, setDraft] = useState('')
  const panelRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Fokus masuk saat dibuka, kembali ke pemicu saat ditutup. Di HP fokus ke sheet, bukan isian,
  // supaya keyboard tidak langsung menutupi saran pertanyaan.
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement
    ;(mobile ? panelRef : inputRef).current?.focus()
    return () => prev?.focus?.()
  }, [open, mobile])

  useEffect(() => {
    if (!open || !mobile) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [open, mobile])

  useEffect(() => {
    if (open) loadMarkdown()
  }, [open])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, pending, open])

  // Isian tumbuh mengikuti isi sampai max-h-32. +2 = garis atas & bawah (scrollHeight tanpa border).
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [draft, open])

  if (!open) return null

  const submit = (text) => {
    if (!text.trim() || pending) return
    setDraft('')
    send(text, page)
    // Tombol saran hilang setelah pesan pertama; di desktop fokus pindah ke isian supaya bisa langsung lanjut ngetik.
    if (!mobile) inputRef.current?.focus()
  }
  const suggestions = SUGGESTIONS[page.path] || DEFAULT_SUGGESTIONS

  const content = (
    <>
      <header className="flex items-start justify-between gap-2 px-5 pt-5 pb-3 border-b border-border shrink-0">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-fg leading-snug">
            <Sparkles size={18} aria-hidden="true" />
            Tanya Orkay
          </h2>
          <p className="text-[13px] text-muted mt-0.5 truncate">Lagi di halaman {page.title}</p>
        </div>
        <div className="flex items-center -mr-2 shrink-0">
          {messages.length > 0 && (
            <button type="button" onClick={reset} disabled={pending} title="Mulai percakapan baru" aria-label="Mulai percakapan baru" className={ICON_BTN}>
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={() => setOpen(false)} aria-label="Tutup" className={ICON_BTN}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-4" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="text-sm text-muted">Catat transaksi, cek saldo, atau tanya soal halaman ini. Jawabannya dari data kamu sendiri.</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {suggestions.map((s) => (
                <Button key={s} type="button" variant="secondary" size="sm" onClick={() => submit(s)}>{s}</Button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => <Message key={i} {...m} />)}
        {pending && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            Lagi ngecek…
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); submit(draft) }}
        className="flex items-end gap-2 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-border shrink-0"
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit(draft)
            }
          }}
          placeholder="Tanya atau catat…"
          aria-label="Pesan untuk Orkay"
          className={cx(fieldClass, 'flex-1 min-w-0 max-h-32 resize-none px-3 py-2 text-base sm:text-sm')}
        />
        <Button type="submit" size="icon" disabled={pending || !draft.trim()} aria-label="Kirim">
          <SendHorizontal size={16} aria-hidden="true" />
        </Button>
      </form>
    </>
  )

  const onKeyDown = (e) => { if (e.key === 'Escape') setOpen(false) }

  if (!mobile) {
    return (
      <section
        id="assistant-panel"
        ref={panelRef}
        aria-label="Tanya Orkay"
        onKeyDown={onKeyDown}
        className="fixed inset-y-0 right-0 z-40 w-[400px] flex flex-col bg-bg border-l border-border shadow-pop animate-[fadeIn_.15s_ease]"
      >
        {content}
      </section>
    )
  }

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-[fadeIn_.15s_ease]" onClick={() => setOpen(false)} />
      <section
        id="assistant-panel"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Tanya Orkay"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="absolute inset-x-0 bottom-0 h-[85dvh] flex flex-col bg-bg rounded-t-2xl shadow-pop outline-none animate-[slideUp_.2s_ease]"
      >
        {content}
      </section>
    </div>
  )
}
