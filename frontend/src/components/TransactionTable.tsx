import { useState } from 'react'
import type { Transaction } from '../types'
import CategoryBadge from './CategoryBadge'
import TransferModal from './TransferModal'

interface Props {
  transactions: Transaction[]
}

function fmt(amount: number) {
  const abs = Math.abs(amount).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
  return amount >= 0 ? `+${abs}` : `−${abs.replace('-', '')}`
}

export default function TransactionTable({ transactions }: Props) {
  const [search, setSearch] = useState('')
  const [transferId, setTransferId] = useState<number | null>(null)

  const filtered = search.trim()
    ? transactions.filter(t =>
        t.description.toLowerCase().includes(search.toLowerCase()) ||
        t.category.toLowerCase().includes(search.toLowerCase()) ||
        t.account.toLowerCase().includes(search.toLowerCase())
      )
    : transactions

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-700">Transactions</h2>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search…"
          className="text-sm border border-slate-300 rounded-md px-3 py-1 w-48 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <span className="text-xs text-slate-400">{filtered.length} rows</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
            <tr>
              <th className="px-4 py-2 text-left">Date</th>
              <th className="px-4 py-2 text-left">Description</th>
              <th className="px-4 py-2 text-left">Account</th>
              <th className="px-4 py-2 text-left">Category</th>
              <th className="px-4 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(t => (
              <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-4 py-2 text-slate-500 whitespace-nowrap">{t.date}</td>
                <td className="px-4 py-2 text-slate-700 max-w-xs truncate" title={t.description}>{t.description}</td>
                <td className="px-4 py-2 text-slate-500 whitespace-nowrap text-xs">{t.account}</td>
                <td className="px-4 py-2">
                  <CategoryBadge txn={t} onTransferClick={setTransferId} />
                </td>
                <td className={`px-4 py-2 text-right font-medium whitespace-nowrap ${t.amount >= 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                  {fmt(t.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TransferModal txnId={transferId} onClose={() => setTransferId(null)} />
    </div>
  )
}
