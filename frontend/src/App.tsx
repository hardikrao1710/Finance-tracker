import { useState, Component, type ReactNode, type ErrorInfo } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

class ErrorBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null }
  static getDerivedStateFromError(e: Error) { return { err: e.message } }
  componentDidCatch(e: Error, info: ErrorInfo) { console.error('Render error:', e, info) }
  render() {
    if (this.state.err) return (
      <div className="p-6 text-red-600 bg-red-50 rounded-xl border border-red-200 text-sm font-mono">
        <strong>Render error:</strong> {this.state.err}
        <br /><button className="mt-2 underline" onClick={() => this.setState({ err: null })}>Reset</button>
      </div>
    )
    return this.props.children
  }
}
import { useAppData } from './api'
import Layout from './components/Layout'
import SummaryCards from './components/SummaryCards'
import CategoryChart from './components/CategoryChart'
import CategoryBars from './components/CategoryBars'
import TrendChart from './components/TrendChart'
import TransactionTable from './components/TransactionTable'
import BigEvents from './components/BigEvents'
import RecurringPayments from './components/RecurringPayments'
import SurgeAlerts from './components/SurgeAlerts'
import ImportModal from './components/ImportModal'
import ChatPanel from './components/ChatPanel'

const qc = new QueryClient()

function Dashboard() {
  const { data, isLoading, error } = useAppData()
  const [month, setMonth] = useState<string>('')
  const [importOpen, setImportOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen text-slate-500">
        Loading…
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center h-screen text-red-500">
        Failed to load data. Is the server running?
      </div>
    )
  }

  const activeMonth = month || data.default_month
  const monthData = data.all_data[activeMonth]

  return (
    <>
      <Layout
        months={data.months}
        activeMonth={activeMonth}
        onMonthChange={setMonth}
        onImportClick={() => setImportOpen(true)}
        onChatClick={() => setChatOpen(true)}
      />

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {monthData?.surges?.length > 0 && <SurgeAlerts surges={monthData.surges} />}

        <SummaryCards
          income={monthData?.income ?? 0}
          expenditure={monthData?.expenditure ?? 0}
          net={monthData?.net ?? 0}
          txCount={monthData?.transaction_count ?? 0}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CategoryChart byCategory={monthData?.by_category ?? {}} />
          <TrendChart trendAll={data.trend_all} activeMonth={activeMonth} />
        </div>

        <CategoryBars byCategory={monthData?.by_category ?? {}} expenditure={monthData?.expenditure ?? 0} />

        <TransactionTable transactions={monthData?.transactions ?? []} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BigEvents events={monthData?.big_events ?? []} />
          <ErrorBoundary>
            <RecurringPayments recurring={data.recurring} allData={data.all_data} />
          </ErrorBoundary>
        </div>
      </main>

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <ChatPanel open={chatOpen} onClose={() => setChatOpen(false)} />
    </>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <Dashboard />
    </QueryClientProvider>
  )
}
