import { MessageSquare, Upload } from 'lucide-react'

interface Props {
  months: string[]
  activeMonth: string
  onMonthChange: (m: string) => void
  onImportClick: () => void
  onChatClick: () => void
}

function monthLabel(m: string) {
  const [y, mo] = m.split('-')
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${names[parseInt(mo, 10) - 1]} ${y}`
}

export default function Layout({ months, activeMonth, onMonthChange, onImportClick, onChatClick }: Props) {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center gap-4">
        <span className="font-bold text-lg text-indigo-600 mr-2">💰 Finance Tracker</span>

        <select
          value={activeMonth}
          onChange={e => onMonthChange(e.target.value)}
          className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {[...months].reverse().map(m => (
            <option key={m} value={m}>{monthLabel(m)}</option>
          ))}
        </select>

        <div className="ml-auto flex gap-2">
          <button
            onClick={onImportClick}
            className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-50 transition-colors"
          >
            <Upload size={15} /> Import
          </button>
          <button
            onClick={onChatClick}
            className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
          >
            <MessageSquare size={15} /> Chat
          </button>
        </div>
      </div>
    </header>
  )
}
