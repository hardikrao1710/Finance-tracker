import { useState, useRef, useEffect } from 'react'
import { ChevronDown, X, SlidersHorizontal } from 'lucide-react'
import type { Transaction } from '../types'
import CategoryBadge from './CategoryBadge'
import TransferModal from './TransferModal'

interface Props {
  transactions: Transaction[]
  selectedCategories?: string[]
  onSelectedCategoriesChange?: (cats: string[]) => void
}

function fmt(amount: number) {
  const abs = Math.abs(amount).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
  return amount >= 0 ? `+${abs}` : `−${abs.replace('-', '')}`
}

export default function TransactionTable({ transactions, selectedCategories = [], onSelectedCategoriesChange }: Props) {
  const [search, setSearch] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [transferId, setTransferId] = useState<number | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const [accountFilter, setAccountFilter] = useState<string[]>([])
  const [amtMode, setAmtMode] = useState<'any'|'gt'|'lt'|'between'>('any')
  const [amtA, setAmtA] = useState('')
  const [amtB, setAmtB] = useState('')
  const [sortBy, setSortBy] = useState<'date-desc'|'date-asc'|'amt-desc'|'amt-asc'>('date-desc')
  const dropdownRef = useRef<HTMLDivElement>(null)

  // close dropdown on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const allCategories = [...new Set(transactions.map(t => t.category))].sort()
  const allAccounts = [...new Set(transactions.map(t => t.account))].sort()

  const countByCategory = allCategories.reduce<Record<string, number>>((acc, cat) => {
    acc[cat] = transactions.filter(t => t.category === cat).length
    return acc
  }, {})

  const searchFiltered = search.trim()
    ? transactions.filter(t =>
        t.description.toLowerCase().includes(search.toLowerCase()) ||
        t.category.toLowerCase().includes(search.toLowerCase()) ||
        t.account.toLowerCase().includes(search.toLowerCase())
      )
    : transactions

  const aNum = parseFloat(amtA)
  const bNum = parseFloat(amtB)
  const filtered = (selectedCategories.length > 0
    ? searchFiltered.filter(t => selectedCategories.includes(t.category))
    : searchFiltered
  ).filter(t => {
    if (accountFilter.length > 0 && !accountFilter.includes(t.account)) return false
    const abs = Math.abs(t.amount)
    if (amtMode === 'gt' && !isNaN(aNum) && abs <= aNum) return false
    if (amtMode === 'lt' && !isNaN(aNum) && abs >= aNum) return false
    if (amtMode === 'between') {
      if (!isNaN(aNum) && abs < aNum) return false
      if (!isNaN(bNum) && abs > bNum) return false
    }
    return true
  }).sort((a, b) => {
    if (sortBy === 'date-asc') return a.date.localeCompare(b.date)
    if (sortBy === 'amt-desc') return Math.abs(b.amount) - Math.abs(a.amount)
    if (sortBy === 'amt-asc') return Math.abs(a.amount) - Math.abs(b.amount)
    return b.date.localeCompare(a.date)
  })

  function toggleCategory(cat: string) {
    if (!onSelectedCategoriesChange) return
    onSelectedCategoriesChange(
      selectedCategories.includes(cat)
        ? selectedCategories.filter(c => c !== cat)
        : [...selectedCategories, cat]
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3 flex-wrap">
        <h2 className="text-sm font-semibold text-slate-700 mr-auto">Transactions</h2>

        {/* category multi-select */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(o => !o)}
            className={`flex items-center gap-1.5 text-sm border rounded-md px-3 py-1 transition-colors ${
              selectedCategories.length > 0
                ? 'border-indigo-400 text-indigo-700 bg-indigo-50'
                : 'border-slate-300 text-slate-600 hover:border-slate-400'
            }`}
          >
            {selectedCategories.length === 0
              ? 'All Categories'
              : `${selectedCategories.length} categor${selectedCategories.length === 1 ? 'y' : 'ies'}`}
            <ChevronDown size={14} />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-lg w-56 overflow-hidden">
              {selectedCategories.length > 0 && (
                <button
                  onClick={() => { onSelectedCategoriesChange?.([]); setDropdownOpen(false) }}
                  className="w-full text-left px-3 py-2 text-xs text-indigo-600 hover:bg-indigo-50 border-b border-slate-100 font-medium"
                >
                  Clear all filters
                </button>
              )}
              <div className="max-h-64 overflow-y-auto py-1">
                {allCategories.map(cat => (
                  <label key={cat} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes(cat)}
                      onChange={() => toggleCategory(cat)}
                      className="accent-indigo-600"
                    />
                    <span className="flex-1 text-sm text-slate-700">{cat}</span>
                    <span className="text-xs text-slate-400">{countByCategory[cat]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          onClick={() => setShowFilters(f => !f)}
          className={`flex items-center gap-1.5 text-sm border rounded-md px-3 py-1 transition-colors ${
            accountFilter.length > 0 || amtMode !== 'any' || sortBy !== 'date-desc' || showFilters
              ? 'border-indigo-400 text-indigo-700 bg-indigo-50'
              : 'border-slate-300 text-slate-600 hover:border-slate-400'
          }`}
        >
          <SlidersHorizontal size={14} />
          Filters
          {(accountFilter.length > 0 || amtMode !== 'any' || sortBy !== 'date-desc') && (
            <span className="bg-indigo-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center ml-0.5">
              {[accountFilter.length > 0, amtMode !== 'any', sortBy !== 'date-desc'].filter(Boolean).length}
            </span>
          )}
        </button>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search…"
          className="text-sm border border-slate-300 rounded-md px-3 py-1 w-40 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <span className="text-xs text-slate-400 shrink-0">{filtered.length} rows</span>
      </div>

      {/* active category chips */}
      {selectedCategories.length > 0 && (
        <div className="flex gap-1.5 flex-wrap px-4 py-2 border-b border-slate-100 bg-slate-50">
          {selectedCategories.map(cat => (
            <span key={cat} className="flex items-center gap-1 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs rounded-full px-2 py-0.5">
              {cat}
              <button onClick={() => toggleCategory(cat)} className="hover:text-indigo-900">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* expanded filter panel */}
      {showFilters && (
        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 space-y-2.5">
          <div className="flex items-start gap-3">
            <span className="text-xs font-medium text-slate-500 w-16 shrink-0 pt-1">Account</span>
            <div className="flex flex-wrap gap-1.5">
              {allAccounts.map(acc => (
                <label key={acc} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                  accountFilter.includes(acc) ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}>
                  <input type="checkbox" checked={accountFilter.includes(acc)}
                    onChange={() => setAccountFilter(a => a.includes(acc) ? a.filter(x => x !== acc) : [...a, acc])}
                    className="accent-indigo-600 w-3 h-3" />
                  {acc}
                </label>
              ))}
              {accountFilter.length > 0 && (
                <button onClick={() => setAccountFilter([])} className="text-xs text-slate-400 hover:text-slate-600 px-1">Clear</button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-slate-500 w-16 shrink-0">Amount</span>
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
                className="text-xs border border-slate-200 rounded-md px-2 py-1 w-20 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300" />
            )}
            {amtMode === 'between' && <>
              <span className="text-slate-300 text-xs">–</span>
              <input type="number" min="0" placeholder="0" value={amtB} onChange={e => setAmtB(e.target.value)}
                className="text-xs border border-slate-200 rounded-md px-2 py-1 w-20 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300" />
            </>}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 w-16 shrink-0">Sort by</span>
            <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
              className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300">
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="amt-desc">Largest amount</option>
              <option value="amt-asc">Smallest amount</option>
            </select>
          </div>

          {(accountFilter.length > 0 || amtMode !== 'any' || sortBy !== 'date-desc') && (
            <div className="pt-1 border-t border-slate-200">
              <button
                onClick={() => { setAccountFilter([]); setAmtMode('any'); setAmtA(''); setAmtB(''); setSortBy('date-desc') }}
                className="text-xs text-indigo-500 hover:text-indigo-700 font-medium"
              >
                Clear all filters
              </button>
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
            <tr>
              <th className="px-4 py-2 text-left">Date</th>
              <th className="px-4 py-2 text-left">Description</th>
              <th className="px-4 py-2 text-left">Account</th>
              <th className="px-4 py-2 text-left">Category</th>
              <th className="px-4 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(t => (
              <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-4 py-2 text-slate-500 whitespace-nowrap">{t.date}</td>
                <td className="px-4 py-2 text-slate-700 max-w-xs truncate" title={t.description}>{t.description}</td>
                <td className="px-4 py-2 text-slate-500 whitespace-nowrap text-xs">{t.account}</td>
                <td className="px-4 py-2">
                  <CategoryBadge txn={t} onTransferClick={setTransferId} />
                </td>
                <td className={`px-4 py-2 text-right font-medium whitespace-nowrap ${t.amount >= 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                  {fmt(t.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TransferModal txnId={transferId} onClose={() => setTransferId(null)} />
    </div>
  )
}
