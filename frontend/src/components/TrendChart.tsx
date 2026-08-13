import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts'
import type { TrendPoint } from '../types'

interface Props {
  trendAll: TrendPoint[]
  activeMonth: string
}

function fmt(v: number) { return `$${Math.round(v).toLocaleString('en-AU')}` }

export default function TrendChart({ trendAll }: Props) {
  // Cap Y-axis at ~90th percentile so one outlier month doesn't squash everything
  const allVals = trendAll.flatMap(d => [d.income, d.expenditure]).filter(v => v > 0).sort((a, b) => a - b)
  const p90 = allVals[Math.floor(allVals.length * 0.9)] ?? 0
  const yMax = Math.ceil(p90 * 1.3 / 1000) * 1000
  const hasClipped = trendAll.some(d => d.income > yMax || d.expenditure > yMax)

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-700">Monthly Trend</h2>
        {hasClipped && (
          <span className="text-[11px] text-slate-400">Some months capped — hover for exact value</span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={trendAll} margin={{ left: 0, right: 8 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10 }} />
          <YAxis tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 10 }} domain={[0, yMax]} />
          <Tooltip formatter={(v) => fmt(v as number)} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {hasClipped && <ReferenceLine y={yMax} stroke="#e2e8f0" strokeDasharray="4 2" />}
          <Bar dataKey="income" name="Income" fill="#10b981" radius={[3,3,0,0]} maxBarSize={40} />
          <Bar dataKey="expenditure" name="Expenses" fill="#6366f1" radius={[3,3,0,0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
