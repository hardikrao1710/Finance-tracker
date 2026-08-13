import { useState } from 'react'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

const COLORS = ['#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981','#3b82f6','#ef4444','#14b8a6','#f97316','#84cc16','#06b6d4','#a855f7']

interface Props {
  byCategory: Record<string, number>
  onCategoryClick?: (cat: string) => void
}

type ChartType = 'pie' | 'bar'

function fmt(n: number) {
  return `$${Math.round(n).toLocaleString('en-AU')}`
}

export default function CategoryChart({ byCategory, onCategoryClick }: Props) {
  const [type, setType] = useState<ChartType>('pie')

  const data = Object.entries(byCategory)
    .map(([name, value]) => ({ name, value: Math.round(value) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 12)

  if (data.length === 0) {
    return <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm h-72 flex items-center justify-center text-slate-400">No data</div>
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-700">Spending by Category</h2>
        <div className="flex gap-1">
          {(['pie', 'bar'] as ChartType[]).map(t => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={`text-xs px-2 py-0.5 rounded capitalize transition-colors ${
                type === t ? 'bg-indigo-100 text-indigo-700 font-medium' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={260}>
        {type === 'pie' ? (
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" outerRadius={95} dataKey="value"
              label={({ name, percent }: { name?: string; percent?: number }) => (percent ?? 0) > 0.05 ? `${(name ?? '').split(' ')[0]} ${((percent ?? 0)*100).toFixed(0)}%` : ''}
              labelLine={false}
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              onClick={(entry: any) => onCategoryClick?.(entry.name)}
              cursor={onCategoryClick ? 'pointer' : undefined}
            >
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={(v) => fmt(v as number)} />
          </PieChart>
        ) : (
          <BarChart data={data} layout="vertical" margin={{ left: 80, right: 16 }}>
            <XAxis type="number" tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={80} />
            <Tooltip formatter={(v) => fmt(v as number)} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} cursor={onCategoryClick ? 'pointer' : undefined}
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              onClick={(entry: any) => onCategoryClick?.(entry.name)}
            >
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
