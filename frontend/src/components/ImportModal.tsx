import { useState, useRef } from 'react'
import { X, Upload } from 'lucide-react'
import { useAccounts, useUploadStatement, useParseScreenshot, useConfirmScreenshot } from '../api'

interface Props {
  open: boolean
  onClose: () => void
}

export default function ImportModal({ open, onClose }: Props) {
  const [tab, setTab] = useState<'file' | 'screenshot'>('file')
  const [account, setAccount] = useState('')
  const [msg, setMsg] = useState('')
  const [preview, setPreview] = useState<any[] | null>(null)

  const fileRef = useRef<HTMLInputElement>(null)
  const ssRef = useRef<HTMLInputElement>(null)

  const { data: accounts } = useAccounts()
  const upload = useUploadStatement()
  const parse = useParseScreenshot()
  const confirm = useConfirmScreenshot()

  if (!open) return null

  function handleUpload() {
    const f = fileRef.current?.files?.[0]
    if (!f || !account) { setMsg('Select file + account'); return }
    upload.mutate({ file: f, account }, {
      onSuccess: (d: any) => { setMsg(d.message || `Imported!`); },
      onError: () => setMsg('Import failed'),
    })
  }

  function handleParse() {
    const f = ssRef.current?.files?.[0]
    if (!f) { setMsg('Select a screenshot'); return }
    parse.mutate(f, {
      onSuccess: (d: any) => { setPreview(d.transactions); setMsg('') },
      onError: () => setMsg('Parse failed'),
    })
  }

  function handleConfirm() {
    confirm.mutate({ transactions: preview!, account }, {
      onSuccess: () => { setMsg('Imported!'); setPreview(null) },
      onError: () => setMsg('Confirm failed'),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-800">Import Transactions</h2>
          <button onClick={onClose}><X size={18} className="text-slate-400 hover:text-slate-700" /></button>
        </div>

        <div className="flex border-b border-slate-200">
          {(['file', 'screenshot'] as const).map(t => (
            <button
              key={t}
              onClick={() => { setTab(t); setMsg(''); setPreview(null) }}
              className={`flex-1 py-2 text-sm font-medium capitalize transition-colors ${tab === t ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-3">
          {tab === 'file' && (
            <>
              <select
                value={account}
                onChange={e => setAccount(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
              >
                <option value="">Select account…</option>
                {accounts && accounts.map((a: any) => (
                  <option key={a.name} value={a.name}>{a.name} ({a.bank})</option>
                ))}
              </select>
              <input type="file" accept=".csv,.pdf" ref={fileRef} className="text-sm text-slate-600 w-full" />
              <button
                onClick={handleUpload}
                disabled={upload.isPending}
                className="w-full flex items-center justify-center gap-2 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                <Upload size={15} /> {upload.isPending ? 'Uploading…' : 'Upload'}
              </button>
            </>
          )}

          {tab === 'screenshot' && !preview && (
            <>
              <input type="file" accept="image/*" ref={ssRef} className="text-sm text-slate-600 w-full" />
              <button
                onClick={handleParse}
                disabled={parse.isPending}
                className="w-full py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {parse.isPending ? 'Parsing…' : 'Parse Screenshot'}
              </button>
            </>
          )}

          {tab === 'screenshot' && preview && (
            <>
              <p className="text-xs text-slate-500">{preview.length} transactions detected</p>
              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg text-xs">
                <table className="w-full">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-1.5 text-left">Date</th>
                      <th className="px-3 py-1.5 text-left">Description</th>
                      <th className="px-3 py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.map((t: any, i: number) => (
                      <tr key={i}>
                        <td className="px-3 py-1">{t.date}</td>
                        <td className="px-3 py-1 max-w-[180px] truncate">{t.description}</td>
                        <td className="px-3 py-1 text-right">{t.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setPreview(null)} className="flex-1 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50">Back</button>
                <button onClick={handleConfirm} disabled={confirm.isPending} className="flex-1 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">
                  {confirm.isPending ? 'Importing…' : 'Confirm Import'}
                </button>
              </div>
            </>
          )}

          {msg && <p className="text-sm text-center text-slate-600">{msg}</p>}
        </div>
      </div>
    </div>
  )
}
