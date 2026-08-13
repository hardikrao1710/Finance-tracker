import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Surge, Transaction } from '../types'

interface Props {
  surges: Surge[]
  transactions: Transaction[]
}

function fmt(n: number) {
  return `$${Math.round(n).toLocaleString('en-AU')}`
}

export default function SurgeAlerts({ surges, transactions }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null)

  if (surges.length === 0) return null

  return (
    <div className="space-y-2">
      {surges.map((s, i) => {
        const isOpen = expanded === s.category
        const catTxns = transactions
          .filter(t => t.category === s.category && t.amount < 0)
          .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))

        return (
          <div key={i} className="bg-amber-50 border border-amber-200 rounded-lg overflow-hidden">
            <button
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-amber-100 transition-colors"
              onClick={() => setExpanded(isOpen ? null : s.category)}
            >
              <span className="text-amber-600 text-lg">⚡</span>
              <p className="flex-1 text-sm text-amber-800">
                <span className="font-semibold">{s.category}</span> spending is{' '}
                <span className="font-semibold">↑{Math.round(s.pct_above)}%</span> above your 3-month average
                {s.this_month != null && s.avg_3m != null && (
                  <> ({fmt(s.this_month)} vs {fmt(s.avg_3m)} avg)</>
                )}
              </p>
              <span className="text-amber-600 shrink-0">
                {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </button>

            {isOpen && catTxns.length > 0 && (
              <div className="border-t border-amber-200 bg-white">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-100">
                      <th className="text-left px-4 py-2 font-medium">Date</th>
                      <th className="text-left px-4 py-2 font-medium">Description</th>
                      <th className="text-left px-4 py-2 font-medium">Account</th>
                      <th className="text-right px-4 py-2 font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catTxns.map(t => (
                      <tr key={t.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="px-4 py-2 text-slate-500 whitespace-nowrap">{t.date}</td>
                        <td className="px-4 py-2 text-slate-700">{t.description}</td>
                        <td className="px-4 py-2 text-slate-400 whitespace-nowrap">{t.account}</td>
                        <td className="px-4 py-2 text-right font-medium text-red-600 whitespace-nowrap">
                          {fmt(Math.abs(t.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-amber-50">
                      <td colSpan={3} className="px-4 py-2 text-xs text-slate-500 font-medium">{catTxns.length} transactions</td>
                      <td className="px-4 py-2 text-right text-xs font-semibold text-slate-700">
                        {fmt(catTxns.reduce((s, t) => s + Math.abs(t.amount), 0))} total
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
