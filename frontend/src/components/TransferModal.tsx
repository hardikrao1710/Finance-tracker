import { useTransferMatches, useLinkTransfers } from '../api'
import { X } from 'lucide-react'

interface Props {
  txnId: number | null
  onClose: () => void
}

function fmt(n: number) {
  return Math.abs(n).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })
}

export default function TransferModal({ txnId, onClose }: Props) {
  const { data: candidates, isLoading } = useTransferMatches(txnId)
  const link = useLinkTransfers()

  if (txnId === null) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-800">Link Transfer</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
        </div>

        <div className="p-5">
          {isLoading && <p className="text-sm text-slate-500">Finding matches…</p>}
          {!isLoading && (!candidates || candidates.length === 0) && (
            <p className="text-sm text-slate-500">No matching transactions found.</p>
          )}
          {candidates && candidates.length > 0 && (
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="py-1 text-left">Date</th>
                  <th className="py-1 text-left">Description</th>
                  <th className="py-1 text-right">Amount</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {candidates.map((c: any) => (
                  <tr key={c.id}>
                    <td className="py-1.5 text-slate-500">{c.date}</td>
                    <td className="py-1.5 text-slate-700 max-w-[160px] truncate">{c.description}</td>
                    <td className="py-1.5 text-right">{fmt(c.amount)}</td>
                    <td className="py-1.5 pl-2">
                      <button
                        onClick={() => {
                          link.mutate({ id_a: txnId, id_b: c.id })
                          onClose()
                        }}
                        className="text-xs px-2 py-0.5 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                      >
                        Link
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
