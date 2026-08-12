import type { RecurringPayment } from '../types'

interface Props {
  recurring: RecurringPayment[]
}

function fmt(n: number) {
  return Math.abs(n).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
}

export default function RecurringPayments({ recurring }: Props) {
  if (recurring.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 text-sm text-slate-400">
        No recurring payments detected.
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100">
        <h2 className="text-sm font-semibold text-slate-700">Recurring Payments</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Merchant</th>
              <th className="px-3 py-2 text-left">Freq</th>
              <th className="px-3 py-2 text-right">Avg</th>
              <th className="px-3 py-2 text-right">Annual Est.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {recurring.map((r, i) => (
              <tr key={i} className="hover:bg-slate-50">
                <td className="px-4 py-2 text-slate-700 max-w-[180px] truncate" title={r.description}>{r.description}</td>
                <td className="px-3 py-2 text-slate-500">{r.frequency}</td>
                <td className="px-3 py-2 text-right">{fmt(r.avg_amount)}</td>
                <td className="px-3 py-2 text-right font-medium text-slate-700">{fmt(r.annual_estimate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
