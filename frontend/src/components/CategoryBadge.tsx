import { useState } from 'react'
import { usePatchCategory } from '../api'
import type { Transaction } from '../types'

const CATEGORIES = [
  'Coffee','Dining','Entertainment','Groceries','Health','Housing',
  'Income','Insurance','Inter-account Transfer','Investments','Other',
  'PayID Transfer','Credit Card Payment','Shopping','Subscriptions',
  'Transport','Travel','Utilities',
]

const CAT_COLORS: Record<string, string> = {
  Income: 'bg-emerald-100 text-emerald-800',
  Housing: 'bg-blue-100 text-blue-800',
  Groceries: 'bg-lime-100 text-lime-800',
  Dining: 'bg-orange-100 text-orange-800',
  Transport: 'bg-cyan-100 text-cyan-800',
  Health: 'bg-pink-100 text-pink-800',
  Shopping: 'bg-purple-100 text-purple-800',
  Entertainment: 'bg-violet-100 text-violet-800',
  Subscriptions: 'bg-indigo-100 text-indigo-800',
  Utilities: 'bg-teal-100 text-teal-800',
  Travel: 'bg-sky-100 text-sky-800',
  Investments: 'bg-green-100 text-green-800',
  'Inter-account Transfer': 'bg-slate-100 text-slate-700',
  'Credit Card Payment': 'bg-slate-100 text-slate-700',
  Other: 'bg-gray-100 text-gray-700',
}

interface Props {
  txn: Transaction
  onTransferClick: (id: number) => void
}

export default function CategoryBadge({ txn, onTransferClick }: Props) {
  const [open, setOpen] = useState(false)
  const patch = usePatchCategory()

  const color = CAT_COLORS[txn.category] ?? 'bg-gray-100 text-gray-700'

  function handleChange(cat: string) {
    patch.mutate({ id: txn.id, category: cat })
    setOpen(false)
  }

  return (
    <div className="relative flex items-center gap-1.5">
      <button
        onClick={() => setOpen(o => !o)}
        title="Click to change category"
        className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${color} cursor-pointer hover:opacity-80`}
      >
        {txn.category}
      </button>

      {txn.amount < 0 && txn.category !== 'Inter-account Transfer' && (
        <button
          title="Link as inter-account transfer"
          onClick={() => onTransferClick(txn.id)}
          className="text-slate-400 hover:text-indigo-600 text-xs leading-none"
        >
          ⇄
        </button>
      )}

      {open && (
        <div className="absolute z-50 top-7 left-0 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5 w-48 max-h-60 overflow-y-auto">
          {CATEGORIES.map(c => (
            <button
              key={c}
              onClick={() => handleChange(c)}
              className={`w-full text-left text-xs px-2 py-1 rounded hover:bg-indigo-50 ${c === txn.category ? 'font-medium text-indigo-700 bg-indigo-50' : 'text-slate-700'}`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
