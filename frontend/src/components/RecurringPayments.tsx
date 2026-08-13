import { useState, Fragment } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { RecurringPayment } from '../types'

interface Props {
  recurring: RecurringPayment[]
  allData?: unknown
}

function fmtAmt(n: number) {
  if (!isFinite(n)) return '—'
  return Math.abs(n).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
}

const CAT_COLORS: Record<string, string> = {
  Housing: 'bg-blue-100 text-blue-700',
  Groceries: 'bg-lime-100 text-lime-700',
  Dining: 'bg-orange-100 text-orange-700',
  Transport: 'bg-cyan-100 text-cyan-700',
  Health: 'bg-pink-100 text-pink-700',
  Shopping: 'bg-purple-100 text-purple-700',
  Entertainment: 'bg-violet-100 text-violet-700',
  Subscriptions: 'bg-indigo-100 text-indigo-700',
  Utilities: 'bg-teal-100 text-teal-700',
  Investments: 'bg-green-100 text-green-700',
  Insurance: 'bg-amber-100 text-amber-700',
}

function CatChip({ cat }: { cat: string }) {
  if (!cat) return <span className="text-xs text-slate-300">—</span>
  const cls = CAT_COLORS[cat] ?? 'bg-gray-100 text-gray-600'
  return <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded-full ${cls}`}>{cat}</span>
}

export default function RecurringPayments({ recurring }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null)
  if (recurring.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 text-sm text-slate-400">
        No recurring payments detected.
      </div>
    )
  }

  const monthlyTotal = recurring.reduce((s, r) => s + (r.frequency === 'Monthly' ? r.avg_amount : r.avg_amount / 3), 0)
  const annualTotal = recurring.reduce((s, r) => s + r.annual_cost, 0)

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Recurring Payments</h2>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span>~<span className="font-semibold text-slate-700">{fmtAmt(monthlyTotal)}</span>/month</span>
          <span><span className="font-semibold text-slate-700">{fmtAmt(annualTotal)}</span>/year</span>
          <span className="text-slate-400">{recurring.length} payments</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Merchant</th>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-left">Freq</th>
              <th className="px-3 py-2 text-right">Avg</th>
              <th className="px-3 py-2 text-right">Annual Est.</th>
            </tr>
          </thead>
          <tbody>
            {recurring.map(r => {
              const isOpen = expanded === r.description
              return (
                <Fragment key={r.description}>
                  <tr
                    onClick={() => setExpanded(isOpen ? null : r.description)}
                    className={`border-t border-slate-100 cursor-pointer transition-colors hover:bg-slate-50 ${isOpen ? 'bg-indigo-50' : ''}`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400 shrink-0">
                          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </span>
                        <span className="text-indigo-700 font-medium">{r.description}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5"><CatChip cat={r.category} /></td>
                    <td className="px-3 py-2.5 text-slate-500">{r.frequency}</td>
                    <td className="px-3 py-2.5 text-right">{fmtAmt(r.avg_amount)}</td>
                    <td className="px-3 py-2.5 text-right font-medium text-slate-700">{fmtAmt(r.annual_cost)}</td>
                  </tr>

                  {isOpen && (
                    <tr className="border-t border-indigo-100">
                      <td colSpan={5} className="bg-indigo-50/60 px-6 py-2">
                        {!r.txns?.length ? (
                          <p className="text-xs text-slate-400 py-1">No transactions found.</p>
                        ) : (
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-slate-500 uppercase tracking-wide">
                                <th className="py-1 text-left pr-4 font-medium">Date</th>
                                <th className="py-1 text-left pr-4 font-medium">Description</th>
                                <th className="py-1 text-left pr-4 font-medium">Account</th>
                                <th className="py-1 text-right font-medium">Amount</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-indigo-100">
                              {r.txns.map((t, i) => (
                                <tr key={`${t.date}-${i}`}>
                                  <td className="py-1.5 pr-4 text-slate-500 whitespace-nowrap">{t.date}</td>
                                  <td className="py-1.5 pr-4 text-slate-700 max-w-[200px] truncate">{t.description}</td>
                                  <td className="py-1.5 pr-4 text-slate-400">{t.account}</td>
                                  <td className={`py-1.5 text-right font-medium whitespace-nowrap ${t.amount >= 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                                    {t.amount < 0 ? '−' : '+'}{fmtAmt(t.amount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
