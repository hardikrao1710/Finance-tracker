import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import type { TrendPoint } from '../types'

interface Props {
  trendAll: TrendPoint[]
  activeMonth: string
}

function fmt(v: number) { return `$${Math.round(v).toLocaleString('en-AU')}` }

export default function TrendChart({ trendAll }: Props) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-700 mb-3">Monthly Trend</h2>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={trendAll} margin={{ left: 0, right: 8 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10 }} />
          <YAxis tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 10 }} />
          <Tooltip formatter={(v) => fmt(v as number)} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="income" name="Income" fill="#10b981" radius={[3,3,0,0]} />
          <Bar dataKey="expenditure" name="Expenses" fill="#6366f1" radius={[3,3,0,0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
