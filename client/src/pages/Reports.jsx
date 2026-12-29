import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Printer, ArrowDownLeft, ArrowUpRight, TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { Card, CardBody, CardHeader, Button, Progress, Empty, Segmented } from '../components/ui/index.jsx'
import Money from '../components/ui/Money.jsx'
import CashflowBar from '../components/charts/CashflowBar.jsx'
import { useData } from '../context/DataContext.jsx'
import { formatRupiah, monthNamesID } from '../lib/format.js'
import { periodKey, periodSummary, periodCategoryBreakdown, filterPeriod, cashflowByMonth } from '../lib/selectors.js'
import { computeSnapshotSeries } from '../lib/investment.js'
import { FileBarChart } from 'lucide-react'

const UNIT_OPTIONS = [
  { value: 'month', label: 'Bulanan' },
  { value: 'year', label: 'Tahunan' },
]

export default function Reports() {
  const { transactions, categoryMap, incomeSourceMap, accounts, investmentSnapshots, investmentSummary, totalInvestmentValue } = useData()
  const now = new Date()
  const [unit, setUnit] = useState('month')
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() })

  // Periode terpilih dibandingkan dengan periode sebelumnya: bulan vs bulan lalu, tahun vs tahun lalu.
  const yearly = unit === 'year'
  const prevMonth = new Date(cursor.y, cursor.m - 1, 1)
  const key = yearly ? periodKey(cursor.y) : periodKey(cursor.y, cursor.m)
  const prevKey = yearly ? periodKey(cursor.y - 1) : periodKey(prevMonth.getFullYear(), prevMonth.getMonth())
  const label = yearly ? String(cursor.y) : `${monthNamesID[cursor.m]} ${cursor.y}`
  const prevLabel = yearly ? String(cursor.y - 1) : `${monthNamesID[prevMonth.getMonth()]} ${prevMonth.getFullYear()}`
  const unitWord = yearly ? 'tahun' : 'bulan'
  const UnitWord = yearly ? 'Tahun' : 'Bulan'

  const summary = useMemo(() => periodSummary(transactions, key), [transactions, key])
  const prevSummary = useMemo(() => periodSummary(transactions, prevKey), [transactions, prevKey])
  const breakdown = useMemo(() => periodCategoryBreakdown(transactions, categoryMap, key), [transactions, categoryMap, key])
  const incomeBreakdown = useMemo(() => {
    const txs = filterPeriod(transactions, key).filter((t) => t.type === 'income')
    const map = {}
    for (const t of txs) {
      const sourceId = t.incomeSourceId || 'lainnya'
      map[sourceId] = (map[sourceId] || 0) + t.amount
    }
    return Object.entries(map).map(([id, value]) => ({
      name: incomeSourceMap[id]?.name || 'Tanpa sumber',
      color: incomeSourceMap[id]?.color || '#71717a',
      value,
    })).sort((a, b) => b.value - a.value)
  }, [transactions, incomeSourceMap, key])

  // Laporan tahunan: Januari s/d Desember, atau s/d bulan berjalan untuk tahun ini.
  const months = useMemo(() => {
    if (!yearly) return []
    const last = cursor.y === now.getFullYear() ? now.getMonth() : 11
    return cashflowByMonth(transactions, last + 1, new Date(cursor.y, last, 1))
  }, [transactions, yearly, cursor.y])
  // Rata-rata dibagi bulan yang ada transaksinya, supaya tahun pertama pemakaian tidak terlihat lebih hemat.
  const activeMonths = months.filter((r) => r.count > 0).length
  const avgExpense = activeMonths ? summary.expense / activeMonths : 0

  // Aktivitas investasi pada periode terpilih: setoran, tarikan, untung/rugi periode itu, biaya.
  const investAccounts = useMemo(() => accounts.filter((a) => a.kind === 'investment'), [accounts])
  const investPeriod = useMemo(() => {
    const byAcc = {}
    for (const s of investmentSnapshots) (byAcc[s.accountId] ||= []).push(s)
    let contribution = 0, withdrawal = 0, returnNet = 0, fee = 0, tax = 0
    const perAccount = []
    for (const a of investAccounts) {
      const series = computeSnapshotSeries(byAcc[a.id] || [])
      const inPeriod = series.filter((s) => s.date.startsWith(key))
      if (!inPeriod.length) continue
      let aC = 0, aW = 0, aR = 0
      for (const s of inPeriod) {
        contribution += s.contribution || 0; withdrawal += s.withdrawal || 0
        returnNet += s.returnNet || 0; fee += s.fee || 0; tax += s.tax || 0
        aC += s.contribution || 0; aW += s.withdrawal || 0; aR += s.returnNet || 0
      }
      perAccount.push({ name: a.name, color: a.color, contribution: aC, withdrawal: aW, returnNet: aR })
    }
    return { contribution, withdrawal, returnNet, fee, tax, perAccount, hasActivity: perAccount.length > 0 }
  }, [investmentSnapshots, investAccounts, key])

  const move = (delta) => {
    if (yearly) {
      // Bulan dipertahankan untuk kembali ke mode Bulanan, tapi tidak melewati bulan berjalan.
      const y = cursor.y + delta
      setCursor({ y, m: y === now.getFullYear() ? Math.min(cursor.m, now.getMonth()) : cursor.m })
      return
    }
    const d = new Date(cursor.y, cursor.m + delta, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() })
  }
  const isCurrentOrFuture = yearly
    ? cursor.y >= now.getFullYear()
    : cursor.y > now.getFullYear() || (cursor.y === now.getFullYear() && cursor.m >= now.getMonth())

  const openMonth = (m) => {
    setCursor({ y: cursor.y, m })
    setUnit('month')
    window.scrollTo({ top: 0 })
  }

  const totalExpense = summary.expense || 1
  const netDelta = prevSummary.net !== 0 ? ((summary.net - prevSummary.net) / Math.abs(prevSummary.net)) * 100 : null

  const compareRow = (label, cur, prev, inverse = false) => {
    const diff = cur - prev
    const pct = prev ? (diff / prev) * 100 : null
    return { label, cur, prev, diff, pct, inverse }
  }
  const comparisons = [
    compareRow('Pemasukan', summary.income, prevSummary.income),
    compareRow('Pengeluaran', summary.expense, prevSummary.expense, true),
    compareRow('Selisih (Net)', summary.net, prevSummary.net),
  ]

  return (
    <div className="space-y-6">
      {/* Periode: Bulanan/Tahunan + cetak, lalu pemilih bulan/tahun */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <Segmented options={UNIT_OPTIONS} value={unit} onChange={setUnit} />
          <Button size="icon" variant="secondary" onClick={() => window.print()} title="Cetak / simpan PDF" aria-label="Cetak / simpan PDF"><Printer size={16} /></Button>
        </div>
        <div className="flex items-center justify-between">
          <Button size="icon" variant="secondary" onClick={() => move(-1)} aria-label={`${UnitWord} sebelumnya`}><ChevronLeft size={16} /></Button>
          <div className="text-center" aria-live="polite">
            <p className="text-lg font-bold text-fg">{label}</p>
            <p className="text-xs text-muted">{summary.count} transaksi</p>
          </div>
          <Button size="icon" variant="secondary" onClick={() => move(1)} disabled={isCurrentOrFuture} aria-label={`${UnitWord} berikutnya`}><ChevronRight size={16} /></Button>
        </div>
      </div>

      {summary.count === 0 ? (
        <Card><Empty icon={FileBarChart} title={`Tidak ada data di ${unitWord} ini`} description={`Pilih ${unitWord} lain atau tambahkan transaksi.`} /></Card>
      ) : (
        <>
          {/* Big summary */}
          <div className="grid sm:grid-cols-3 gap-x-8 gap-y-6">
            <Card><CardBody>
              <div className="flex items-center gap-2 text-positive"><ArrowDownLeft size={15} /><span className="text-xs font-medium">Total Pemasukan</span></div>
              <Money value={summary.income} size="large" className="mt-2 text-fg" />
            </CardBody></Card>
            <Card><CardBody>
              <div className="flex items-center gap-2 text-negative"><ArrowUpRight size={15} /><span className="text-xs font-medium">Total Pengeluaran</span></div>
              <Money value={summary.expense} size="giant" className="mt-2 text-fg" />
              {yearly && activeMonths > 0 && (
                <p className="text-[13px] text-muted mt-1 tnum">Rata-rata {formatRupiah(avgExpense)} per bulan (dari {activeMonths} bulan)</p>
              )}
            </CardBody></Card>
            <Card><CardBody>
              <div className="flex items-center gap-2 text-muted"><Minus size={15} /><span className="text-xs font-medium">Selisih Bersih</span></div>
              <Money value={summary.net} size="large" className={`mt-2 ${summary.net >= 0 ? 'text-positive' : 'text-negative'}`} />
              {netDelta != null && Number.isFinite(netDelta) && (
                <p className="text-xs text-muted mt-1">{netDelta >= 0 ? '▲' : '▼'} {Math.abs(netDelta).toFixed(0)}% vs {unitWord} lalu</p>
              )}
            </CardBody></Card>
          </div>

          {/* Per bulan (hanya laporan tahunan) */}
          {yearly && (
            <Card>
              <CardHeader title="Per Bulan" subtitle="Bulan mana yang pengeluarannya melebihi pemasukan. Pilih nama bulan untuk rinciannya." />
              <CardBody className="space-y-4">
                <CashflowBar data={months} />
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead>
                      <tr className="text-[13px] text-muted border-b border-border">
                        <th className="text-left font-medium pl-0 pr-4 py-2.5">Bulan</th>
                        <th className="text-right font-medium px-4 py-2.5">Pemasukan</th>
                        <th className="text-right font-medium px-4 py-2.5">Pengeluaran</th>
                        <th className="text-right font-medium pl-4 pr-0 py-2.5">Selisih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {months.map((r) => {
                        const net = r.income - r.expense
                        return (
                          <tr key={r.month}>
                            <td className="pl-0 pr-4 py-3">
                              <button
                                type="button"
                                onClick={() => openMonth(r.month)}
                                className="text-fg font-medium rounded-sm underline decoration-border underline-offset-4 hover:decoration-fg"
                              >
                                {monthNamesID[r.month]}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right text-fg tnum">{formatRupiah(r.income)}</td>
                            <td className="px-4 py-3 text-right text-fg tnum">{formatRupiah(r.expense)}</td>
                            <td className={`pl-4 pr-0 py-3 text-right font-medium tnum ${net < 0 ? 'text-negative' : 'text-fg'}`}>{formatRupiah(net)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          )}

          {/* Comparison table */}
          <Card>
            <CardHeader title={`Perbandingan dengan ${UnitWord} Lalu`} subtitle={`${prevLabel} → ${label}`} />
            <CardBody className="pb-0 pt-2 overflow-x-auto">
              <table className="w-full text-sm min-w-[420px]">
                <thead>
                  <tr className="text-[13px] text-muted border-b border-border">
                    <th className="text-left font-medium pl-0 pr-4 py-2.5">Metrik</th>
                    <th className="text-right font-medium px-4 py-2.5">{UnitWord} Lalu</th>
                    <th className="text-right font-medium px-4 py-2.5">{UnitWord} Ini</th>
                    <th className="text-right font-medium pl-4 pr-0 py-2.5">Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {comparisons.map((c) => {
                    const good = c.inverse ? c.diff < 0 : c.diff > 0
                    const colorClass = c.diff === 0 ? 'text-muted' : good ? 'text-positive' : 'text-negative'
                    return (
                      <tr key={c.label}>
                        <td className="pl-0 pr-4 py-3 text-fg font-medium">{c.label}</td>
                        <td className="px-4 py-3 text-right text-muted tnum">{formatRupiah(c.prev)}</td>
                        <td className="px-4 py-3 text-right text-fg font-medium tnum">{formatRupiah(c.cur)}</td>
                        <td className="pl-4 pr-0 py-3 text-right">
                          <span className={`inline-flex items-center gap-1 tnum ${colorClass}`}>
                            {c.diff > 0 ? <TrendingUp size={13} /> : c.diff < 0 ? <TrendingDown size={13} /> : <Minus size={13} />}
                            {c.pct != null ? `${Math.abs(c.pct).toFixed(0)}%` : '-'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </CardBody>
          </Card>

          {/* Breakdowns */}
          <div className="grid lg:grid-cols-2 gap-x-8 gap-y-6">
            <Card>
              <CardHeader title="Rincian Pengeluaran" subtitle="Per kategori" />
              <CardBody className="space-y-3">
                {breakdown.length === 0 ? <p className="text-xs text-muted">Tidak ada pengeluaran.</p> : breakdown.map((b) => (
                  <div key={b.name}>
                    <div className="flex items-center gap-2.5 text-sm mb-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />
                      <span className="text-fg flex-1">{b.name}</span>
                      <span className="text-muted text-xs tnum">{((b.value / totalExpense) * 100).toFixed(0)}%</span>
                      <span className="font-medium text-fg tnum">{formatRupiah(b.value)}</span>
                    </div>
                    <Progress value={b.value} max={totalExpense} color={b.color} />
                  </div>
                ))}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Rincian Pemasukan" subtitle="Per sumber" />
              <CardBody className="space-y-3">
                {incomeBreakdown.length === 0 ? <p className="text-xs text-muted">Tidak ada pemasukan.</p> : incomeBreakdown.map((b) => (
                  <div key={b.name}>
                    <div className="flex items-center gap-2.5 text-sm mb-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />
                      <span className="text-fg flex-1">{b.name}</span>
                      <span className="text-muted text-xs tnum">{summary.income ? ((b.value / summary.income) * 100).toFixed(0) : 0}%</span>
                      <span className="font-medium text-fg tnum">{formatRupiah(b.value)}</span>
                    </div>
                    <Progress value={b.value} max={summary.income || 1} color={b.color} />
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </>
      )}

      {/* Investasi — portfolio & aktivitas periode terpilih */}
      {investAccounts.length > 0 && (
        <Card>
          <CardHeader
            title="Investasi"
            subtitle={`Portfolio ${formatRupiah(totalInvestmentValue)} · aktivitas ${label}`}
          />
          <CardBody className="space-y-4">
            {/* Ringkasan aktivitas periode terpilih */}
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-4">
              <div>
                <p className="text-xs text-muted">Setoran {unitWord} ini</p>
                <p className="text-lg font-bold text-fg tnum whitespace-nowrap mt-0.5">{formatRupiah(investPeriod.contribution)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Tarikan {unitWord} ini</p>
                <p className="text-lg font-bold text-fg tnum whitespace-nowrap mt-0.5">{formatRupiah(investPeriod.withdrawal)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Untung/rugi {unitWord} ini</p>
                <p className={`text-lg font-bold tnum whitespace-nowrap mt-0.5 ${investPeriod.returnNet > 0 ? 'text-positive' : investPeriod.returnNet < 0 ? 'text-negative' : 'text-fg'}`}>
                  {investPeriod.returnNet >= 0 ? '+' : '−'}{formatRupiah(Math.abs(investPeriod.returnNet))}
                </p>
              </div>
            </div>

            {(investPeriod.fee + investPeriod.tax) > 0 && (
              <p className="text-xs text-muted">Biaya {unitWord} ini: fee {formatRupiah(investPeriod.fee)} · tax {formatRupiah(investPeriod.tax)}</p>
            )}

            {!investPeriod.hasActivity && (
              <p className="text-xs text-muted">Tidak ada aktivitas investasi di {unitWord} ini.</p>
            )}

            {/* Per akun: nilai sekarang + untung/rugi total */}
            <div className="border-t border-border pt-3 space-y-2">
              <p className="text-[13px] text-muted">Nilai portfolio per rekening</p>
              {investAccounts.map((a) => {
                const sum = investmentSummary[a.id] || { marketValue: 0, cumulativeReturn: 0, returnPct: 0 }
                const ret = sum.cumulativeReturn || 0
                const retColor = ret > 0 ? 'text-positive' : ret < 0 ? 'text-negative' : 'text-muted'
                return (
                  <div key={a.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: a.color }} />
                    <span className="text-fg flex-1 min-w-0">{a.name}</span>
                    <span className={`text-xs tnum whitespace-nowrap ${retColor}`}>
                      {ret >= 0 ? '+' : '−'}{formatRupiah(Math.abs(ret))} ({(sum.returnPct || 0) >= 0 ? '+' : ''}{(sum.returnPct || 0).toFixed(1)}%)
                    </span>
                    <span className="font-medium text-fg tnum whitespace-nowrap sm:w-28 text-right">{formatRupiah(sum.marketValue || 0)}</span>
                  </div>
                )
              })}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
