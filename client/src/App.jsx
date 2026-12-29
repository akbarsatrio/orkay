import { lazy, Suspense, useState } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { Loader2, WifiOff } from 'lucide-react'
import { useData } from './context/DataContext.jsx'
import { Button } from './components/ui/index.jsx'
import Wordmark from './components/Wordmark.jsx'
import Sidebar from './components/layout/Sidebar.jsx'
import Topbar from './components/layout/Topbar.jsx'
import BottomNav from './components/layout/BottomNav.jsx'
import NewUiNotice from './components/layout/NewUiNotice.jsx'
import TransactionForm from './components/transactions/TransactionForm.jsx'
import AssistantPanel from './components/assistant/AssistantPanel.jsx'
import { AssistantFab } from './components/assistant/AssistantButtons.jsx'
import { SETTINGS_SECTIONS } from './lib/settingsSections.js'
import { useIsMobile } from './components/ui/SwipeRow.jsx'

// Lazy-load halaman: memecah bundle awal per halaman.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const Transactions = lazy(() => import('./pages/Transactions.jsx'))
const Accounts = lazy(() => import('./pages/Accounts.jsx'))
const Investments = lazy(() => import('./pages/Investments.jsx'))
const Recurring = lazy(() => import('./pages/Recurring.jsx'))
const Budgets = lazy(() => import('./pages/Budgets.jsx'))
const Reports = lazy(() => import('./pages/Reports.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))
// Peta: mapbox-gl besar dan hanya dibutuhkan di menu ini.
const TransactionMap = lazy(() => import('./pages/TransactionMap.jsx'))
// Wrapped: GSAP hanya dipakai di sini.
const Wrapped = lazy(() => import('./pages/Wrapped.jsx'))

const meta = {
  '/': { title: 'Dashboard', subtitle: 'Ringkasan keuangan kamu' },
  '/transactions': { title: 'Transaksi', subtitle: 'Semua catatan pemasukan & pengeluaran' },
  '/accounts': { title: 'Rekening', subtitle: 'Saldo tiap dompet & rekening' },
  '/investments': { title: 'Investasi', subtitle: 'Portofolio & untung/rugi mark-to-market' },
  '/recurring': { title: 'Tagihan Rutin', subtitle: 'Pengeluaran tetap tiap bulan' },
  '/budgets': { title: 'Anggaran', subtitle: 'Batas pengeluaran per kategori' },
  '/reports': { title: 'Laporan', subtitle: 'Rekap bulanan & tahunan keuangan' },
  '/peta': { title: 'Peta Transaksi', subtitle: 'Di mana uang kamu keluar' },
  '/wrapped': { title: 'Wrapped', subtitle: 'Rekap setahun yang bisa diputar' },
  '/settings': { title: 'Pengaturan', subtitle: 'Kategori, sumber dana & payday' },
}

export default function App() {
  const [txOpen, setTxOpen] = useState(false)
  const { pathname } = useLocation()
  const { loading, error, bootstrap } = useData()
  const mobile = useIsMobile()
  // Sub-layar Pengaturan di HP & tablet: judul = nama bagian + tombol kembali ke menu.
  // Desktop menampilkan menu & isi berdampingan, jadi judul tetap "Pengaturan".
  const settingsSection = SETTINGS_SECTIONS[pathname.match(/^\/settings\/([^/]+)/)?.[1]]
  const m = settingsSection
    ? (mobile ? { title: settingsSection.title, subtitle: settingsSection.subtitle, back: '/settings' } : meta['/settings'])
    : meta[pathname] || { title: 'Orkay' }

  // Fallback ringan saat chunk halaman lazy sedang dimuat (gaya konsisten dengan loading global).
  const routeFallback = (
    <div className="flex items-center justify-center py-24 text-muted text-sm gap-2">
      <Loader2 size={16} className="animate-spin" />
      Memuat halaman…
    </div>
  )

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-bg gap-3">
        <Wordmark className="h-10 w-auto text-fg" />
        <div className="flex items-center gap-2 text-muted text-sm">
          <Loader2 size={16} className="animate-spin" />
          Memuat data…
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-bg gap-4 px-6 text-center">
        <WifiOff size={22} className="text-negative" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-fg">Gagal terhubung ke server</p>
          <p className="text-xs text-muted mt-1 max-w-sm">{error}</p>
          <p className="text-xs text-muted mt-2">Pastikan backend berjalan (npm run dev menjalankan server + client).</p>
        </div>
        <Button onClick={bootstrap}>Coba Lagi</Button>
      </div>
    )
  }

  const routes = (
    <Suspense fallback={routeFallback}>
      <Routes>
        <Route path="/" element={<Dashboard onAddTransaction={() => setTxOpen(true)} />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/accounts" element={<Accounts />} />
        <Route path="/investments" element={<Investments />} />
        <Route path="/recurring" element={<Recurring />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/reports" element={<Reports />} />
        <Route
          path="/peta"
          element={(
            <Suspense fallback={<p className="h-full flex items-center justify-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Memuat peta…</p>}>
              <TransactionMap />
            </Suspense>
          )}
        />
        <Route
          path="/wrapped"
          element={(
            <Suspense fallback={<p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Memuat Wrapped…</p>}>
              <Wrapped />
            </Suspense>
          )}
        />
        <Route path="/settings/:section?" element={<Settings />} />
      </Routes>
    </Suspense>
  )

  // Peta Transaksi memenuhi area konten (dari sidebar sampai tepi kanan, setinggi layar) dan membawa judul sendiri
  // di panel mengambang, jadi tanpa Topbar & padding halaman.
  const fullBleed = pathname === '/peta'

  return (
    <div className="min-h-screen flex bg-bg theme-transition">
      <Sidebar onQuickAdd={() => setTxOpen(true)} />

      {fullBleed ? (
        <main className="flex-1 min-w-0 h-[100dvh]">{routes}</main>
      ) : (
        <div className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
          <div className="max-w-[1280px] w-full mx-auto">
            <Topbar title={m.title} subtitle={m.subtitle} back={m.back} />
            <NewUiNotice />
            <main>{routes}</main>
          </div>
        </div>
      )}

      <BottomNav onQuickAdd={() => setTxOpen(true)} />
      <TransactionForm open={txOpen} onClose={() => setTxOpen(false)} />
      {/* Asisten AI di semua halaman: tombol melayang di desktop; di HP & tablet pemicunya di samping tombol sembunyikan saldo. */}
      <AssistantFab onMap={fullBleed} />
      <AssistantPanel page={{ path: pathname, title: m.title }} />
    </div>
  )
}
