import type { BigEvent } from '../types'

interface Props {
  events: BigEvent[]
}

function fmt(n: number) {
  return Math.abs(n).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
}

export default function BigEvents({ events }: Props) {
  if (events.length === 0) return null

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100">
        <h2 className="text-sm font-semibold text-slate-700">Large Transactions</h2>
      </div>
      <ul className="divide-y divide-slate-100">
        {events.map((e, i) => (
          <li key={i} className="flex items-center justify-between px-4 py-2.5">
            <div>
              <p className="text-sm text-slate-700 truncate max-w-[220px]" title={e.description}>{e.description}</p>
              <p className="text-xs text-slate-400">{e.date}</p>
            </div>
            <span className={`text-sm font-medium ${e.amount >= 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
              {e.amount >= 0 ? '+' : '−'}{fmt(e.amount)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
