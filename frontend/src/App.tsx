import { useState, useEffect, Component, type ReactNode, type ErrorInfo } from 'react'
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
import BillTracker from './components/BillTracker'
import IncomeChart from './components/IncomeChart'
import AnnualSpend from './components/AnnualSpend'
import ImportModal from './components/ImportModal'
import ChatPanel from './components/ChatPanel'

const qc = new QueryClient()

type Tab = 'overview' | 'transactions' | 'recurring' | 'annual'

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview',     label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'recurring',    label: 'Recurring' },
  { id: 'annual',       label: 'Annual' },
]

function Dashboard() {
  const { data, isLoading, error } = useAppData()
  const [month, setMonth] = useState<string>('')
  const [tab, setTab] = useState<Tab>('overview')
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [importOpen, setImportOpen] = useState(false)

  // reset category filter whenever the user picks a different month
  useEffect(() => { setSelectedCategories([]) }, [month])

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

  function drillToCategory(cat: string) {
    setSelectedCategories([cat])
    setTab('transactions')
  }

  return (
    <>
      <Layout
        months={data.months}
        activeMonth={activeMonth}
        onMonthChange={setMonth}
        onImportClick={() => setImportOpen(true)}
      />

      <main className="max-w-7xl mx-auto px-4">
        {/* Tab bar */}
        <div className="flex gap-1 border-b border-slate-200 pt-4">
          {TABS.map(t => {
            const badge =
              t.id === 'overview'     ? (monthData?.surges?.length ?? 0) || (data.bills?.length ?? 0) || null
            : t.id === 'transactions' ? (monthData?.transaction_count ?? null)
            : t.id === 'recurring'    ? (data.recurring?.length ?? null)
            : null
            const active = tab === t.id
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-b-2 border-indigo-600 text-indigo-600 -mb-px'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t.label}
                {badge != null && badge > 0 && (
                  <span className={`text-xs rounded-full px-1.5 py-0.5 font-semibold ${
                    active ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'
                  }`}>{badge}</span>
                )}
              </button>
            )
          })}
        </div>

        <div className="py-6 space-y-6">
          {tab === 'overview' && (
            <>
              {monthData?.surges?.length > 0 && (
                <SurgeAlerts surges={monthData.surges} transactions={monthData.transactions ?? []} />
              )}
              {data.bills?.length > 0 && <BillTracker bills={data.bills} />}
              <SummaryCards
                income={monthData?.income ?? 0}
                expenditure={monthData?.expenditure ?? 0}
                net={monthData?.net ?? 0}
                txCount={monthData?.transaction_count ?? 0}
                byCategory={monthData?.by_category ?? {}}
              />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <CategoryChart byCategory={monthData?.by_category ?? {}} onCategoryClick={drillToCategory} />
                <IncomeChart transactions={monthData?.transactions ?? []} income={monthData?.income ?? 0} />
              </div>
              <TrendChart trendAll={data.trend_all} activeMonth={activeMonth} />
              <CategoryBars byCategory={monthData?.by_category ?? {}} expenditure={monthData?.expenditure ?? 0} onCategoryClick={drillToCategory} />
            </>
          )}

          {tab === 'transactions' && (
            <>
              <TransactionTable
                transactions={monthData?.transactions ?? []}
                selectedCategories={selectedCategories}
                onSelectedCategoriesChange={setSelectedCategories}
              />
              <BigEvents events={monthData?.big_events ?? []} />
            </>
          )}

          {tab === 'recurring' && (
            <ErrorBoundary>
              <RecurringPayments recurring={data.recurring} allData={data.all_data} />
            </ErrorBoundary>
          )}

          {tab === 'annual' && data.annual && (
            <AnnualSpend annual={data.annual} allData={data.all_data} />
          )}
        </div>
      </main>

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <ChatPanel />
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
