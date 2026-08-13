export interface Transaction {
  id: number
  date: string
  description: string
  amount: number
  balance: number | null
  account: string
  bank: string
  month: string
  category: string
  transfer_peer_id: number | null
}

export interface AccountSummary {
  income: number
  expenditure: number
  transfers_in: number
  transfers_out: number
}

export interface BigEvent extends Transaction {}

export interface Surge {
  category: string
  this_month: number
  avg_3m: number
  pct_above: number
}

export interface TrendPoint {
  month: string
  label: string
  income: number
  expenditure: number
  net: number
}

export interface MonthData {
  month: string
  income: number
  expenditure: number
  net: number
  by_category: Record<string, number>
  by_account: Record<string, AccountSummary>
  big_events: BigEvent[]
  transactions: Transaction[]
  surges: Surge[]
  trend: TrendPoint[]
  transaction_count: number
}

export interface RecurringTxn {
  date: string
  description: string
  amount: number
  account: string
}

export interface RecurringPayment {
  description: string
  frequency: string
  avg_amount: number
  annual_cost: number
  category: string
  last_seen: string
  months_seen: string[]
  occurrences: number
  txns: RecurringTxn[]
}

export interface AnnualSummary {
  by_year: Record<string, Record<string, number>>
  accounts_present: string[]
  year_accounts: Record<string, string[]>
}

export interface BillAlert {
  name: string
  last_paid: string
  next_due: string
  days_until: number
  status: 'green' | 'amber' | 'red'
  avg_amount: number
  account: string
}

export interface AppData {
  months: string[]
  default_month: string
  all_data: Record<string, MonthData>
  trend_all: TrendPoint[]
  recurring: RecurringPayment[]
  annual: AnnualSummary
  bills: BillAlert[]
}

export interface AccountConfig {
  name: string
  bank: string
  format: string
}
