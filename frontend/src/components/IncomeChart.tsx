import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Transaction } from '../types'

interface Props {
  transactions: Transaction[]
  income: number
}

const EXCLUDED = new Set(['Inter-account Transfer', 'Credit Card Payment'])
const COLOURS = ['#10b981','#3b82f6','#6366f1','#f59e0b','#8b5cf6','#14b8a6','#f97316','#ec4899']

function fmt(n: number) {
  return n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

export default function IncomeChart({ transactions, income }: Props) {
  const [expandedCat, setExpandedCat] = useState<string | null>(null)

  const incomeTxns = transactions.filter(t => t.amount > 0 && !EXCLUDED.has(t.category))

  // group by category
  const grouped: Record<string, number> = {}
  for (const t of incomeTxns) {
    const key = t.category || 'Other'
    grouped[key] = (grouped[key] ?? 0) + t.amount
  }
  const sorted = Object.entries(grouped).sort((a, b) => b[1] - a[1])
  const maxVal = sorted[0]?.[1] ?? 1

  if (sorted.length === 0) return null

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-700">Income Sources</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {incomeTxns.length} transactions ·{' '}
            <span className="font-semibold text-emerald-600">{fmt(income)} total</span>
          </p>
        </div>
      </div>

      <div className="space-y-1">
        {sorted.map(([cat, amount], i) => {
          const pct = (amount / maxVal) * 100
          const catTxns = incomeTxns
            .filter(t => (t.category || 'Other') === cat)
            .sort((a, b) => b.date.localeCompare(a.date))
          const isOpen = expandedCat === cat

          return (
            <div key={cat}>
              <button
                onClick={() => setExpandedCat(isOpen ? null : cat)}
                className="w-full text-left group px-2 py-2 rounded-lg hover:bg-emerald-50/60 transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: COLOURS[i % COLOURS.length] }}
                    />
                    <span className="text-xs font-medium text-slate-700">{cat}</span>
                    {isOpen
                      ? <ChevronDown size={11} className="text-slate-400" />
                      : <ChevronRight size={11} className="text-slate-300 group-hover:text-slate-400" />
                    }
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-emerald-700">{fmt(amount)}</span>
                    <span className="text-xs text-slate-400 ml-1.5">
                      {income ? ((amount / income) * 100).toFixed(0) : 0}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, background: COLOURS[i % COLOURS.length] }}
                  />
                </div>
              </button>

              {/* expanded transaction list */}
              {isOpen && (
                <div className="mx-2 mb-1 border border-emerald-100 rounded-lg overflow-hidden">
                  {catTxns.map((t, idx) => (
                    <div
                      key={t.id}
                      className={`flex items-center justify-between px-3 py-2 text-xs hover:bg-emerald-50/40 ${
                        idx < catTxns.length - 1 ? 'border-b border-slate-50' : ''
                      }`}
                    >
                      <div className="min-w-0 mr-3">
                        <p className="font-medium text-slate-700 truncate">{t.description}</p>
                        <p className="text-slate-400 mt-0.5">{t.date} · {t.account}</p>
                      </div>
                      <span className="font-bold text-emerald-600 shrink-0">{fmt(t.amount)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between px-3 py-1.5 bg-emerald-50 text-xs font-semibold text-emerald-700 border-t border-emerald-100">
                    <span>{catTxns.length} transaction{catTxns.length !== 1 ? 's' : ''}</span>
                    <span>{fmt(amount)}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
