import type { BillAlert } from '../types'

interface Props {
  bills: BillAlert[]
}

function fmt(n: number) {
  return n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

const STATUS_CONFIG = {
  green: {
    border: 'border-l-emerald-400',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-50 text-emerald-700',
    dotClass: '',
    label: 'On track',
  },
  amber: {
    border: 'border-l-amber-400',
    dot: 'bg-amber-400',
    badge: 'bg-amber-50 text-amber-700',
    dotClass: 'animate-pulse',
    label: 'Due soon',
  },
  red: {
    border: 'border-l-red-500',
    dot: 'bg-red-500',
    badge: 'bg-red-50 text-red-700',
    dotClass: 'animate-blink',
    label: 'Due now',
  },
}

export default function BillTracker({ bills }: Props) {
  if (!bills.length) return null

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100">
        <h2 className="text-sm font-semibold text-slate-700">Upcoming Bills</h2>
        <p className="text-xs text-slate-400 mt-0.5">Detected from your payment history</p>
      </div>
      <div className="divide-y divide-slate-100">
        {bills.map(bill => {
          const cfg = STATUS_CONFIG[bill.status]
          return (
            <div
              key={bill.name}
              className={`flex items-center gap-4 px-4 py-3 border-l-4 ${cfg.border}`}
            >
              {/* Status dot */}
              <span className={`w-3 h-3 rounded-full shrink-0 ${cfg.dot} ${cfg.dotClass}`} />

              {/* Bill info */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 truncate">{bill.name}</p>
                <p className="text-xs text-slate-400">
                  Last paid {bill.last_paid}
                  {bill.account && ` · ${bill.account}`}
                </p>
              </div>

              {/* Amount */}
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold text-slate-700">~{fmt(bill.avg_amount)}</p>
                <p className="text-xs text-slate-400">avg</p>
              </div>

              {/* Due date + badge */}
              <div className="text-right shrink-0 min-w-[90px]">
                <p className="text-xs font-medium text-slate-600">{bill.next_due}</p>
                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.badge}`}>
                  {bill.days_until === 0
                    ? 'Today!'
                    : bill.days_until < 0
                    ? 'Overdue'
                    : `${bill.days_until}d`}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
