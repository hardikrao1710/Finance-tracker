# Finance Tracker

A personal finance dashboard that parses bank statements, categorises transactions using AI, and presents everything in a local React web app — no cloud sync, no subscriptions.

---

## Features

- **Multi-bank import** — ING (PDF), NAB (PDF), with a 5-pass parser (table extraction → regex → Claude vision fallback)
- **Smart categorisation** — 3-pass pipeline: cache → 20+ regex rules → Claude API (Haiku). Cold run costs ~$0.05; subsequent runs cost nothing
- **17 categories** — Income, Housing, Groceries, Dining, Transport, Utilities, Investments, and more
- **React dashboard** served locally via Flask

### Dashboard Tabs

| Tab | What it shows |
|---|---|
| **Overview** | Income · Operating Spend · Savings Rate · Investments KPI cards + monthly trend chart |
| **Transactions** | Filterable/sortable table with inline re-categorisation |
| **Recurring** | Auto-detected monthly & quarterly payments with category badges and annual cost estimate |
| **Annual** | Full-year spend by category with filterable transaction drill-down |

### Smart Details

- **Operating Spend** excludes Investments so the savings rate is meaningful
- **Trend chart** caps the Y-axis at p90 so one outlier month doesn't squash the rest
- **Merchant name cleanup** strips bank receipt prefixes (e.g. `Visa Purchase - Receipt 139454 |`) before display
- **Filter panels** on Transactions and Annual drill-down: month range, amount, account, sort order, "Clear all"

---

## Stack

| Layer | Tech |
|---|---|
| Backend | Python 3.14, Flask 3.1.1, SQLite, pdfplumber |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, React Query |
| AI | Anthropic Claude Haiku (categorisation + chat) |

---

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 18+
- An Anthropic API key (or compatible endpoint)

### Setup

```bash
# 1. Backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env — set ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN + ANTHROPIC_BASE_URL)

# 2. Frontend
cd frontend
npm install
npm run build
cd ..
```

### Import statements

```bash
mkdir -p data/imports/ing data/imports/nab
# Copy ING PDFs → data/imports/ing/
# Copy NAB PDFs → data/imports/nab/
```

### Run

```bash
# First run: processes + categorises all statements
python server.py --port 5001

# Subsequent runs: skip reprocessing (faster startup)
python server.py --skip-process --port 5001
```

Open **http://localhost:5001**.

You can also import new files at any time using the **Import** button in the top bar.

---

## Re-categorising Transactions

Click any transaction in the Transactions tab and select a new category. The change is saved to the database and propagates to all transactions from the same merchant.

---

## Data Privacy

Everything stays local:
- `data/finance.db` — SQLite database (gitignored)
- `data/imports/` — your statement files (gitignored)
- The Claude API is only called during initial categorisation. Once categorised, a merchant is cached forever and never sent again.

---

## Project Layout

```
finance-tracker/
├── server.py          # Flask server (API + serves React app)
├── main.py            # CLI: process statements
├── config.yaml        # Bank accounts, category config, thresholds
├── parsers/           # PDF / CSV parsing
├── processors/        # Normalisation, categorisation, analytics
├── utils/             # SQLite storage
└── frontend/          # React + TypeScript UI
    └── src/components/
        ├── SummaryCards.tsx
        ├── TrendChart.tsx
        ├── AnnualSpend.tsx
        ├── TransactionTable.tsx
        ├── RecurringPayments.tsx
        └── ChatPanel.tsx
```

See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the full technical reference.
