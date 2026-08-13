interface Props {
  income: number
  expenditure: number
  net: number
  txCount: number
  byCategory: Record<string, number>
}

function fmt(n: number) {
  return n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

interface CardProps { label: string; value: string; sub?: string; highlight?: boolean }
function Card({ label, value, sub, highlight }: CardProps) {
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${highlight ? 'bg-indigo-50 border-indigo-200' : 'bg-white border-slate-200'}`}>
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${highlight ? 'text-indigo-700' : 'text-slate-800'}`}>{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  )
}

export default function SummaryCards({ income, expenditure, byCategory, txCount }: Props) {
  const investmentSpend = byCategory['Investments'] ?? 0
  const operatingSpend = Math.max(0, expenditure - investmentSpend)
  const savingsRate = income > 0 ? Math.round(((income - operatingSpend) / income) * 100) : null

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      <Card label="Income" value={fmt(income)} />
      <Card
        label="Operating Spend"
        value={fmt(operatingSpend)}
        sub={investmentSpend > 0 ? `excl. ${fmt(investmentSpend)} investments` : undefined}
      />
      <Card
        label="Savings Rate"
        value={savingsRate !== null ? `${savingsRate}%` : '—'}
        sub={savingsRate !== null ? (savingsRate >= 0 ? 'of income saved' : 'over budget') : undefined}
        highlight={savingsRate !== null && savingsRate > 0}
      />
      {investmentSpend > 0
        ? <Card label="Investments" value={fmt(investmentSpend)} sub={`${txCount} transactions`} />
        : <Card label="Transactions" value={String(txCount)} />
      }
    </div>
  )
}
