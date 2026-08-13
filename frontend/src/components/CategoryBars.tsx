import { ChevronRight } from 'lucide-react'

interface Props {
  byCategory: Record<string, number>
  expenditure: number
  onCategoryClick?: (cat: string) => void
}

const COLORS = ['bg-indigo-500','bg-purple-500','bg-pink-500','bg-amber-500','bg-emerald-500','bg-blue-500','bg-red-400','bg-teal-500','bg-orange-500','bg-lime-500']

function fmt(n: number) { return `$${Math.round(n).toLocaleString('en-AU')}` }

export default function CategoryBars({ byCategory, expenditure, onCategoryClick }: Props) {
  const entries = Object.entries(byCategory).slice(0, 10)
  if (entries.length === 0) return null

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-700 mb-3">Category Breakdown</h2>
      <div className="space-y-2.5">
        {entries.map(([cat, amount], i) => {
          const pct = expenditure > 0 ? (amount / expenditure) * 100 : 0
          return (
            <button
              key={cat}
              onClick={() => onCategoryClick?.(cat)}
              className="group w-full text-left rounded-md px-1 -mx-1 hover:bg-slate-50 transition-colors"
            >
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span className="flex items-center gap-1">
                  {cat}
                  <ChevronRight size={12} className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
                <span className="font-medium">{fmt(amount)} <span className="text-slate-400">({pct.toFixed(0)}%)</span></span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${COLORS[i % COLORS.length]} transition-all duration-500`}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
