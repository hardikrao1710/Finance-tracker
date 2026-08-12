import type { Surge } from '../types'

interface Props {
  surges: Surge[]
}

function fmt(n: number) {
  return `$${Math.round(n).toLocaleString('en-AU')}`
}

export default function SurgeAlerts({ surges }: Props) {
  if (surges.length === 0) return null

  return (
    <div className="space-y-2">
      {surges.map((s, i) => (
        <div key={i} className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <span className="text-amber-600 text-lg">⚡</span>
          <p className="text-sm text-amber-800">
            <span className="font-semibold">{s.category}</span> spending is{' '}
            <span className="font-semibold">↑{Math.round(s.pct_above)}%</span> above your 3-month average
            {s.this_month != null && s.avg_3m != null && (
              <> ({fmt(s.this_month)} vs {fmt(s.avg_3m)} avg)</>
            )}
          </p>
        </div>
      ))}
    </div>
  )
}
