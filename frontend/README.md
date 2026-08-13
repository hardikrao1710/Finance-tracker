# Frontend — Finance Tracker

React 19 + TypeScript + Vite dashboard, served as static files by the Flask backend.

## Stack

- **React 19** with TypeScript
- **Vite** for builds
- **Tailwind CSS v4** (`@import "tailwindcss"` in `index.css`)
- **TanStack Query** for data fetching / cache invalidation
- **Recharts** for bar charts
- **lucide-react** for icons

## Development

```bash
# Install
npm install

# Build for production (outputs to dist/, served by Flask)
npm run build

# Type-check
npm run type-check
```

After rebuilding, hard-refresh the browser (`Cmd+Shift+R`) to pick up the new assets.

## Key Files

| File | Purpose |
|---|---|
| `src/App.tsx` | Root component: tab navigation, month selector |
| `src/hooks/useAppData.ts` | React Query hook: `GET /api/data`, `usePatchCategory` |
| `src/components/Layout.tsx` | Top bar with month picker and Import button |
| `src/components/SummaryCards.tsx` | KPI cards (Income, Operating Spend, Savings Rate, Investments) |
| `src/components/TrendChart.tsx` | Monthly Income vs Expenses bar chart |
| `src/components/AnnualSpend.tsx` | Annual category totals + filterable drill-down |
| `src/components/TransactionTable.tsx` | Transactions tab with filter/sort |
| `src/components/RecurringPayments.tsx` | Recurring payments with category badges |
| `src/components/ChatPanel.tsx` | Floating AI chat window |
