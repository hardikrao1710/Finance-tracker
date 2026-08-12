interface Props {
  income: number
  expenditure: number
  net: number
  txCount: number
}

function fmt(n: number) {
  return n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
}

function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-800">{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  )
}

export default function SummaryCards({ income, expenditure, net, txCount }: Props) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      <Card label="Income" value={fmt(income)} />
      <Card label="Expenditure" value={fmt(expenditure)} />
      <Card
        label="Net"
        value={fmt(net)}
        sub={net >= 0 ? 'Surplus' : 'Deficit'}
      />
      <Card label="Transactions" value={String(txCount)} />
    </div>
  )
}
