import { useState, useMemo, useEffect } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { ArrowLeft, Search, X, TrendingDown, Calendar, Percent, Tag, Check, SlidersHorizontal } from 'lucide-react'
import type { AnnualSummary, MonthData } from '../types'
import { usePatchCategory } from '../api'

interface Props {
  annual: AnnualSummary
  allData: Record<string, MonthData>
}

const COLOURS = [
  '#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981',
  '#3b82f6','#ef4444','#14b8a6','#f97316','#84cc16',
]

function fmt(n: number) {
  return n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

function fmtAbs(n: number) {
  return Math.abs(n).toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

export default function AnnualSpend({ annual, allData }: Props) {
  const years = Object.keys(annual.by_year).sort().reverse()
  const [year, setYear] = useState(years[0] ?? '')
  const [selectedCat, setSelectedCat] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const patchCategory = usePatchCategory()
  const [showFilters, setShowFilters] = useState(false)
  const [monthFrom, setMonthFrom] = useState('')
  const [monthTo, setMonthTo] = useState('')
  const [amtMode, setAmtMode] = useState<'any'|'gt'|'lt'|'between'>('any')
  const [amtA, setAmtA] = useState('')
  const [amtB, setAmtB] = useState('')
  const [sortBy, setSortBy] = useState<'date-desc'|'date-asc'|'amt-desc'|'amt-asc'>('date-desc')

  useEffect(() => {
    setSearch(''); setEditingId(null)
    setShowFilters(false); setMonthFrom(''); setMonthTo('')
    setAmtMode('any'); setAmtA(''); setAmtB(''); setSortBy('date-desc')
  }, [selectedCat])

  // close category picker on outside click or Escape
  useEffect(() => {
    if (!editingId) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEditingId(null) }
    const onClickOutside = () => setEditingId(null)
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClickOutside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClickOutside)
    }
  }, [editingId])

  const catTransactions = useMemo(() => {
    if (!selectedCat || !year) return []
    return Object.values(allData)
      .filter(m => m.month?.startsWith(year))
      .flatMap(m => m.transactions ?? [])
      .filter(t => t.category === selectedCat)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [selectedCat, year, allData])

  const availableMonths = useMemo(() =>
    [...new Set(catTransactions.map(t => t.date.slice(0, 7)))].sort(),
    [catTransactions]
  )

  const filteredTxns = useMemo(() => {
    const aNum = parseFloat(amtA)
    const bNum = parseFloat(amtB)
    const result = catTransactions.filter(t => {
      if (search && !t.description.toLowerCase().includes(search.toLowerCase())) return false
      const m = t.date.slice(0, 7)
      if (monthFrom && m < monthFrom) return false
      if (monthTo && m > monthTo) return false
      const abs = Math.abs(t.amount)
      if (amtMode === 'gt' && !isNaN(aNum) && abs <= aNum) return false
      if (amtMode === 'lt' && !isNaN(aNum) && abs >= aNum) return false
      if (amtMode === 'between') {
        if (!isNaN(aNum) && abs < aNum) return false
        if (!isNaN(bNum) && abs > bNum) return false
      }
      return true
    })
    result.sort((a, b) => {
      if (sortBy === 'date-asc') return a.date.localeCompare(b.date)
      if (sortBy === 'amt-desc') return Math.abs(b.amount) - Math.abs(a.amount)
      if (sortBy === 'amt-asc') return Math.abs(a.amount) - Math.abs(b.amount)
      return b.date.localeCompare(a.date)
    })
    return result
  }, [catTransactions, search, monthFrom, monthTo, amtMode, amtA, amtB, sortBy])

  const byMonth = useMemo(() => {
    if (sortBy === 'amt-desc' || sortBy === 'amt-asc') {
      return [{ label: '', txns: filteredTxns, subtotal: filteredTxns.reduce((s, t) => s + t.amount, 0) }]
    }
    const map = new Map<string, typeof filteredTxns>()
    for (const t of filteredTxns) {
      const m = t.date.slice(0, 7)
      if (!map.has(m)) map.set(m, [])
      map.get(m)!.push(t)
    }
    return [...map.entries()]
      .sort((a, b) => sortBy === 'date-asc' ? a[0].localeCompare(b[0]) : b[0].localeCompare(a[0]))
      .map(([m, txns]) => ({
        label: new Date(m + '-02').toLocaleString('en-AU', { month: 'long', year: 'numeric' }),
        txns,
        subtotal: txns.reduce((s, t) => s + t.amount, 0),
      }))
  }, [filteredTxns, sortBy])

  if (!years.length) return null

  const cats = annual.by_year[year] ?? {}
  const total = Object.values(cats).reduce((s, v) => s + v, 0)
  const chartData = Object.entries(cats).map(([cat, val]) => ({ cat, val }))
  const accounts = annual.year_accounts[year] ?? annual.accounts_present

  // all known categories across all years for the re-categorise dropdown
  const allCategories = [...new Set(
    Object.values(annual.by_year).flatMap(y => Object.keys(y))
  )].sort()

  // ── Detail page ──────────────────────────────────────────────────
  if (selectedCat) {
    const catIndex = chartData.findIndex(d => d.cat === selectedCat)
    const catColor = COLOURS[catIndex >= 0 ? catIndex % COLOURS.length : 0]
    const catValue = cats[selectedCat] ?? 0
    const grandTotal = catTransactions.reduce((s, t) => s + t.amount, 0)
    const pctOfYear = total ? (Math.abs(catValue) / Math.abs(total)) * 100 : 0
    const activeFilters = [monthFrom || monthTo, amtMode !== 'any', sortBy !== 'date-desc'].filter(Boolean).length
    const fmtM = (m: string) => new Date(m + '-02').toLocaleString('en-AU', { month: 'short', year: '2-digit' })
    function clearFilters() { setMonthFrom(''); setMonthTo(''); setAmtMode('any'); setAmtA(''); setAmtB(''); setSortBy('date-desc') }

    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm">
        {/* colored header */}
        <div
          className="px-5 pt-4 pb-5"
          style={{ background: `linear-gradient(135deg, ${catColor}18 0%, ${catColor}08 100%)`, borderBottom: `3px solid ${catColor}` }}
        >
          <button
            onClick={() => setSelectedCat(null)}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-4 transition-colors group"
          >
            <ArrowLeft size={13} className="group-hover:-translate-x-0.5 transition-transform" />
            Back to Annual {year}
          </button>
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: catColor }} />
                <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">Category</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-800">{selectedCat}</h2>
              <p className="text-sm text-slate-500 mt-1">{catTransactions.length} transactions in {year}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-3xl font-black" style={{ color: catColor }}>{fmtAbs(grandTotal)}</p>
              <p className="text-xs text-slate-400 mt-0.5">total spent</p>
            </div>
          </div>
        </div>

        {/* stats strip */}
        <div className="grid grid-cols-3 bg-white border-b border-slate-100">
          <div className="px-5 py-3 flex items-center gap-3">
            <div className="p-1.5 rounded-lg" style={{ background: `${catColor}15` }}>
              <TrendingDown size={14} style={{ color: catColor }} />
            </div>
            <div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wide">Avg / month</p>
              <p className="text-sm font-bold text-slate-700">{fmtAbs(grandTotal / 12)}</p>
            </div>
          </div>
          <div className="px-5 py-3 flex items-center gap-3 border-x border-slate-100">
            <div className="p-1.5 rounded-lg" style={{ background: `${catColor}15` }}>
              <Calendar size={14} style={{ color: catColor }} />
            </div>
            <div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wide">Transactions</p>
              <p className="text-sm font-bold text-slate-700">{catTransactions.length}</p>
            </div>
          </div>
          <div className="px-5 py-3 flex items-center gap-3">
            <div className="p-1.5 rounded-lg" style={{ background: `${catColor}15` }}>
              <Percent size={14} style={{ color: catColor }} />
            </div>
            <div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wide">Of annual spend</p>
              <p className="text-sm font-bold text-slate-700">{pctOfYear.toFixed(1)}%</p>
            </div>
          </div>
        </div>

        {/* search + filter bar */}
        <div className="bg-white border-b border-slate-100">
          <div className="px-4 py-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search transactions…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-slate-50"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-2 rounded-lg border transition-colors shrink-0 ${
                activeFilters > 0 || showFilters ? 'border-indigo-300 text-indigo-700 bg-indigo-50' : 'border-slate-200 text-slate-500 hover:border-slate-300'
              }`}
            >
              <SlidersHorizontal size={12} />
              Filters
              {activeFilters > 0 && <span className="bg-indigo-500 text-white text-[10px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">{activeFilters}</span>}
            </button>
          </div>

          {(search || activeFilters > 0) && (
            <p className="text-xs text-slate-400 px-4 pb-2">
              {filteredTxns.length} of {catTransactions.length} shown
              {activeFilters > 0 && (
                <button onClick={clearFilters} className="ml-2 text-indigo-500 hover:text-indigo-700">· Clear filters</button>
              )}
            </p>
          )}

          {showFilters && (
            <div className="px-4 pb-3 pt-1 space-y-2.5 border-t border-slate-50">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500 w-14 shrink-0">Month</span>
                <select value={monthFrom} onChange={e => setMonthFrom(e.target.value)}
                  className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white flex-1 focus:outline-none">
                  <option value="">From start</option>
                  {availableMonths.map(m => <option key={m} value={m}>{fmtM(m)}</option>)}
                </select>
                <span className="text-slate-300 text-xs">→</span>
                <select value={monthTo} onChange={e => setMonthTo(e.target.value)}
                  className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white flex-1 focus:outline-none">
                  <option value="">To end</option>
                  {availableMonths.map(m => <option key={m} value={m}>{fmtM(m)}</option>)}
                </select>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-slate-500 w-14 shrink-0">Amount</span>
                <div className="flex rounded-lg border border-slate-200 overflow-hidden shrink-0">
                  {(['any','gt','lt','between'] as const).map(v => (
                    <button key={v} onClick={() => setAmtMode(v)}
                      className={`text-xs px-2.5 py-1 transition-colors ${amtMode===v ? 'bg-indigo-500 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                      {v==='any'?'Any':v==='gt'?'>':v==='lt'?'<':'Range'}
                    </button>
                  ))}
                </div>
                {amtMode !== 'any' && (
                  <input type="number" min="0" placeholder="0" value={amtA} onChange={e => setAmtA(e.target.value)}
                    className="text-xs border border-slate-200 rounded-md px-2 py-1 w-20 focus:outline-none" />
                )}
                {amtMode === 'between' && <>
                  <span className="text-slate-300 text-xs">–</span>
                  <input type="number" min="0" placeholder="0" value={amtB} onChange={e => setAmtB(e.target.value)}
                    className="text-xs border border-slate-200 rounded-md px-2 py-1 w-20 focus:outline-none" />
                </>}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500 w-14 shrink-0">Sort by</span>
                <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                  className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white focus:outline-none">
                  <option value="date-desc">Newest first</option>
                  <option value="date-asc">Oldest first</option>
                  <option value="amt-desc">Largest amount</option>
                  <option value="amt-asc">Smallest amount</option>
                </select>
              </div>

              {(monthFrom || monthTo || amtMode !== 'any' || sortBy !== 'date-desc') && (
                <div className="pt-1 border-t border-slate-100">
                  <button onClick={clearFilters} className="text-xs text-indigo-500 hover:text-indigo-700 font-medium">
                    Clear all filters
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* month-grouped transactions */}
        <div className="bg-white">
          {filteredTxns.length === 0 ? (
            <p className="px-5 py-12 text-sm text-slate-400 text-center">
              {search || activeFilters > 0 ? 'No transactions match your filters' : 'No transactions found'}
            </p>
          ) : byMonth.map(({ label, txns, subtotal }) => (
            <div key={label || 'all'}>
              {label && (
                <div
                  className="flex items-center justify-between px-5 py-2.5 border-y border-slate-100"
                  style={{ background: `${catColor}08`, borderLeft: `3px solid ${catColor}` }}
                >
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">{label}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">{txns.length} txn{txns.length !== 1 ? 's' : ''}</span>
                    <span className={`text-xs font-bold ${subtotal > 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                      {fmt(subtotal)}
                    </span>
                  </div>
                </div>
              )}

              {txns.map((t, i) => (
                <div
                  key={t.id}
                  className={`relative flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors ${
                    i < txns.length - 1 ? 'border-b border-slate-50' : ''
                  } ${patchCategory.isPending && patchCategory.variables?.id === t.id ? 'opacity-50' : ''}`}
                >
                  <div className="min-w-0 mr-4">
                    <p className="text-sm text-slate-800 font-medium truncate">{t.description}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-slate-400">{t.date}</span>
                      <span className="w-1 h-1 rounded-full bg-slate-300" />
                      <span className="text-xs text-slate-400">{t.account}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-sm font-bold tabular-nums ${t.amount > 0 ? 'text-emerald-600' : 'text-slate-800'}`}>
                      {fmt(t.amount)}
                    </span>

                    {/* re-categorise button */}
                    <button
                      title="Change category"
                      onClick={e => { e.stopPropagation(); setEditingId(editingId === t.id ? null : t.id) }}
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-all ${
                        editingId === t.id
                          ? 'text-indigo-600 bg-indigo-100'
                          : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'
                      }`}
                    >
                      <Tag size={11} />
                    </button>
                  </div>

                  {/* category picker dropdown */}
                  {editingId === t.id && (
                    <div
                      className="absolute right-5 bottom-full mb-1 z-20 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 w-52"
                      onClick={e => e.stopPropagation()}
                    >
                      <p className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                        Move to category
                      </p>
                      <div className="max-h-64 overflow-y-auto">
                        {allCategories.map(cat => (
                          <button
                            key={cat}
                            disabled={cat === t.category || patchCategory.isPending}
                            onClick={() => {
                              patchCategory.mutate({ id: t.id, category: cat })
                              setEditingId(null)
                            }}
                            className={`w-full flex items-center justify-between px-3 py-1.5 text-sm text-left transition-colors ${
                              cat === t.category
                                ? 'text-slate-400 cursor-default'
                                : 'text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                            }`}
                          >
                            {cat}
                            {cat === t.category && <Check size={12} className="text-slate-400" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}

          <div className="flex justify-between items-center px-5 py-4 border-t-2 border-slate-200 bg-slate-50">
            <span className="text-sm text-slate-500 font-medium">
              {filteredTxns.length !== catTransactions.length
                ? `Filtered total (${filteredTxns.length} of ${catTransactions.length})`
                : `Year total (${catTransactions.length} transactions)`}
            </span>
            <span className="text-lg font-black text-slate-800">
              {filteredTxns.length !== catTransactions.length
                ? fmt(filteredTxns.reduce((s, t) => s + t.amount, 0))
                : fmt(grandTotal)}
            </span>
          </div>
        </div>
      </div>
    )
  }

  // ── Annual overview ───────────────────────────────────────────────
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-slate-700">Annual Spend</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Based on: {accounts.join(', ')} — data may be partial
          </p>
        </div>
        <div className="flex gap-1">
          {years.map(y => (
            <button
              key={y}
              onClick={() => setYear(y)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                y === year
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >{y}</button>
          ))}
        </div>
      </div>

      <div className="px-4 pt-2 pb-1">
        <p className="text-xs text-slate-500">
          Total spend {year}: <span className="font-semibold text-slate-700">{fmt(total)}</span>
          <span className="ml-2 text-slate-400">— click any bar or row to drill in</span>
        </p>
      </div>

      <div className="px-2">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
            <XAxis type="number" tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="cat" width={110} tick={{ fontSize: 11 }} />
            <Tooltip
              formatter={(v) => [fmt(v as number), 'Spend']}
              contentStyle={{ fontSize: 12 }}
            />
            <Bar dataKey="val" radius={[0, 4, 4, 0]} cursor="pointer" onClick={(entry: any) => setSelectedCat(entry.cat)}>
              {chartData.map((_, i) => (
                <Cell key={i} fill={COLOURS[i % COLOURS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-right">Avg/Month</th>
              <th className="px-3 py-2 text-right">% of Total</th>
            </tr>
          </thead>
          <tbody>
            {chartData.map(({ cat, val }, i) => (
              <tr
                key={cat}
                className="border-t border-slate-100 hover:bg-indigo-50 cursor-pointer transition-colors"
                onClick={() => setSelectedCat(cat)}
              >
                <td className="px-4 py-2.5 flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: COLOURS[i % COLOURS.length] }} />
                  <span className="font-medium text-slate-700">{cat}</span>
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-800">{fmt(val)}</td>
                <td className="px-3 py-2.5 text-right text-slate-500">{fmt(val / 12)}</td>
                <td className="px-3 py-2.5 text-right text-slate-500">{total ? ((val / total) * 100).toFixed(1) : '—'}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
