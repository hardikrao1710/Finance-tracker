# Finance Tracker — Project Context

> **Last updated:** 2026-08-13  
> **Status:** Active development — ~500+ transactions, Jan–Aug 2026

---

## What This Is

A personal finance tracker that:
1. **Parses** bank PDF statements (ING, NAB) and CSV exports
2. **Categorises** every transaction using a 3-pass cost-saving pipeline (local cache → regex rules → Claude API)
3. **Stores** everything in a local SQLite database
4. **Serves** a React dashboard via a Flask server at `http://localhost:5001`

All data is local — no external services except the Claude API for the initial categorisation pass.

---

## Tech Stack

### Backend

| Concern | Library / Tool |
|---|---|
| Runtime | Python 3.14, venv at `.venv/` |
| HTTP server | Flask 3.1.1 (`server.py`) |
| PDF parsing | pdfplumber 0.11.10 |
| AI categorisation | Anthropic SDK → CBA Portkey (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`) |
| Model used | `@bedrock-eus1/us.anthropic.claude-haiku-4-5-20251001-v1:0` (Haiku — cheap) |
| Database | SQLite at `data/finance.db` |
| Config | `config.yaml` in project root |
| Env vars | `.env` file (see `.env.example`) |

### Frontend

| Concern | Library / Tool |
|---|---|
| Framework | React 19 + TypeScript |
| Build tool | Vite |
| CSS | Tailwind CSS v4 (`@import "tailwindcss"`) |
| Data fetching | TanStack Query (React Query) |
| Charts | Recharts |
| Icons | lucide-react |
| State | React hooks (`useState`, `useMemo`, `useEffect`) |

---

## Project Structure

```
finance-tracker/
├── server.py                   # Flask API server (serves frontend + API endpoints)
├── main.py                     # CLI entry point (process statements + categorise)
├── config.yaml                 # Bank accounts, categories, thresholds
├── requirements.txt
├── PROJECT_CONTEXT.md          # This file
├── README.md                   # Public-facing readme
│
├── data/
│   ├── finance.db              # SQLite DB (gitignored)
│   └── imports/
│       ├── ing/                # Drop ING PDFs here
│       └── nab/                # Drop NAB PDFs here
│
├── parsers/
│   └── pdf_parser.py           # 5-pass PDF extraction
│
├── processors/
│   ├── normalizer.py           # Normalise raw transactions
│   ├── categorizer.py          # 3-pass categorisation engine
│   └── analyzer.py             # Monthly analytics + recurring detection
│
├── utils/
│   └── storage.py              # SQLite init, upsert, cache CRUD
│
└── frontend/                   # React + TypeScript UI
    ├── src/
    │   ├── App.tsx             # Root: tab navigation, month selector
    │   ├── main.tsx
    │   ├── index.css           # Tailwind CSS v4 entry
    │   ├── hooks/
    │   │   └── useAppData.ts   # React Query: fetches /api/data, exposes usePatchCategory
    │   └── components/
    │       ├── Layout.tsx          # Top bar: month selector + Import button
    │       ├── SummaryCards.tsx    # KPI cards: Income, Operating Spend, Savings Rate, Investments
    │       ├── TrendChart.tsx      # Monthly Income vs Expenses bar chart (p90 Y-axis cap)
    │       ├── AnnualSpend.tsx     # Annual category breakdown + filterable drill-down
    │       ├── TransactionTable.tsx # Transactions tab with filter/sort
    │       ├── RecurringPayments.tsx # Recurring tab: category badges + monthly/annual totals
    │       └── ChatPanel.tsx       # Floating draggable AI chat window
    └── dist/                   # Built assets (served by Flask)
```

---

## Running the App

### Start the server

```bash
cd finance-tracker
source .venv/bin/activate
python server.py --skip-process --port 5001
```

Then open `http://localhost:5001`.

`--skip-process` skips re-importing statements on startup (recommended for daily use). Omit it only when you have new statement files to import.

### Import new statements

Drop PDFs into `data/imports/ing/` or `data/imports/nab/`, then restart the server without `--skip-process`:

```bash
python server.py --port 5001
```

Or use the **Import** button in the top bar of the UI to upload files directly.

### Build the frontend (after editing React code)

```bash
cd frontend
npm run build
# Hard-refresh browser (Cmd+Shift+R)
```

---

## Flask API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Serves the React app (`frontend/dist/index.html`) |
| `GET` | `/api/data` | Main payload: transactions, monthly analytics, recurring |
| `GET` | `/accounts-config` | Account list from `config.yaml` |
| `POST` | `/update-category` | Update a transaction category (propagates to all same-merchant transactions) |
| `GET` | `/find-transfer-matches` | Find inter-account transfer counterpart for a transaction |
| `POST` | `/chat` | AI chatbot (proxies to Anthropic) |
| `POST` | `/import` | Upload + process new bank statement files |

---

## Dashboard Features

### Overview Tab

**KPI Cards (SummaryCards.tsx)**
- **Income** — total credits excl. excluded categories
- **Operating Spend** — total debits minus Investments (what you actually spent on living)
- **Savings Rate** — `(income − operatingSpend) / income × 100` — highlighted green when positive
- **Investments** — standalone Investments spend (or Transactions count when no investment data)

**Trend Chart (TrendChart.tsx)**
- Monthly Income vs Expenses bar chart across all loaded months
- Y-axis capped at p90 × 1.3 (rounded to nearest $1k) — prevents one outlier month squashing the rest
- Dashed reference line + "Some months capped" note when clipping occurs
- Hover for exact values on any bar

### Transactions Tab (TransactionTable.tsx)

- All transactions for the selected month, inline edit to re-categorise
- Filter by: category (chips), account (checkboxes), amount range
- Sort by: date (asc/desc), amount (asc/desc)
- Search by description
- Active filter count badge on the Filters button
- "Clear all filters" link in the expanded filter panel
- Live row count

### Recurring Tab (RecurringPayments.tsx)

- Recurring payments detected from full transaction history (not just selected month)
- Header summary: `~$X,XXX/month · $Y,YYY/year · N payments`
- **Category badge** column — colour-coded per category
- Full merchant name displayed (no truncation)
- Merchant name cleanup: strips ING receipt prefixes, title-cases result
- Drill-down: click any row to see all individual transactions for that merchant
- Excludes: Inter-account Transfer, Credit Card Payment, PayID Transfer, Income

### Annual Tab (AnnualSpend.tsx)

- Annual spend by category across all months combined
- Click a category → detail page showing all transactions for that category
- **Filter panel** (within category detail):
  - Month range (From / To selects)
  - Amount filter (any / > / < / between with inputs)
  - Sort (date desc/asc, amount desc/asc)
  - Search by description
  - Active filter count badge on the Filters button
  - "Clear all filters" link
  - Footer: "Filtered total (N of M)" vs "Year total"
  - When sorted by amount, month headers are hidden and transactions shown in a flat list

### Chat Panel (ChatPanel.tsx)

- Floating draggable + resizable AI assistant (FAB in bottom-right corner)
- Minimised state snaps to bottom-right

---

## PDF Parsing — 5 Passes

`parsers/pdf_parser.py` tries each strategy in order, returns the first that succeeds:

| Pass | Strategy | Format it targets |
|---|---|---|
| 1 | pdfplumber table extraction | PDFs with embedded tables |
| 2 | ING monthly text regex | `DD Mon YYYY  $amount  $balance` |
| 3 | ING quarterly text regex | `DD/MM/YYYY  amount  balance` (no `$`, may wrap merchant names) |
| 4 | NAB text regex | `DD Mon YY  $amount  $balance CR` |
| 5 | Claude vision fallback | Any other format — sends page image to Haiku |

---

## Categorisation — 3-Pass Pipeline

**Pass 1 — Cache lookup (free)**  
SQLite `category_cache` stores `description → category`. Prior API spend is never repeated.

**Pass 2 — Local regex rules (free)**  
20+ hand-crafted patterns evaluated in order:

| Category | Key patterns |
|---|---|
| Income | `salary\|payroll\|staff.depart` |
| Groceries | `woolworths\|coles\|aldi\|costco` |
| Transport | `opal\b\|transport.nsw\|uber(?!.*eat)\|petrol\|bp\b` |
| Entertainment | `netflix\|stan\b\|disney\|spotify\|hoyts` |
| Subscriptions | `adobe\|microsoft.365\|icloud\|canva\|gym\b` |
| Inter-account Transfer | `osko\b\|pay.?id\|transfer\b\|tfr\b` |
| Council rates | `city.?counci\|shire.?counci` |
| OVHC/OSHC | `ovhc\|oshc\|visitor.health` |

`"Other"` is **never saved** to cache — allows iterative improvement on subsequent runs.

**Pass 3 — Claude API batch (paid, batches of 50)**  
Only transactions that cleared both passes without a match. On a cold run (~500 transactions) ~50 API calls are made. Subsequent runs: zero API calls.

---

## Categories (17 total)

```
Income, Housing, Groceries, Dining, Transport, Travel,
Entertainment, Shopping, Health, Utilities, Subscriptions,
Insurance, Investments, Inter-account Transfer, PayID Transfer,
Credit Card Payment, Other
```

**Excluded from income/expenditure totals:**  
`Inter-account Transfer`, `Credit Card Payment`

**Excluded from recurring detection:**  
`Inter-account Transfer`, `Credit Card Payment`, `PayID Transfer`, `Income`

**PayID Transfer** — personal P2P payments to individuals (e.g. "P GUDALA", "NITIN SAINI"). Distinct from Inter-account Transfer (own-account movement).

---

## Database Schema

```sql
CREATE TABLE transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT NOT NULL,
    description TEXT,
    amount      REAL,           -- positive = credit, negative = debit
    balance     REAL,
    account     TEXT,
    bank        TEXT,
    month       TEXT,           -- YYYY-MM
    category    TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE category_cache (
    description TEXT PRIMARY KEY,
    category    TEXT NOT NULL,
    updated_at  TEXT DEFAULT (datetime('now'))
);
```

**Upsert strategy:** Deletes all rows for every month present in the new import, then re-inserts. Fully idempotent.

---

## Known Quirks

### ING vs NAB description format
ING: `"Visa Purchase - Receipt 123456 | NETFLIX.COM/AU"`  
NAB: `"NETFLIX.COM/AU"`  
Recurring detector normalises both via `_clean_display_desc()` in `analyzer.py` — strips receipt prefix, title-cases result, preserves short all-caps words (AGL, KFC ≤4 chars).

### ING quarterly format
Uses `DD/MM/YYYY` dates, no `$` prefix, merchant names may span two lines.

### Inter-account transfers
Detected by patterns (`osko`, `pay.?id`, `transfer`, `tfr`) and own-name patterns (`mr hardik`, `mrs upasana`, `hubby`). Excluded from all spending analysis.

---

## Things To Do / Ideas

- [ ] CommBank CSV support (config is there, parser may need testing)
- [ ] ANZ credit card PDF support
- [ ] Monthly budget caps per category (progress bar, over/under alert)
- [ ] Merchant-level breakdown within categories in the Annual drill-down
- [ ] Savings rate trend over time (line chart)
- [ ] YoY comparison (this month vs same month last year)
- [ ] Category rules editor UI (edit regex rules without touching code)
- [ ] Export to CSV from the dashboard

---

## Environment Setup (fresh machine)

```bash
# Clone and enter
cd finance-tracker

# Backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env — add ANTHROPIC_AUTH_TOKEN + ANTHROPIC_BASE_URL (or ANTHROPIC_API_KEY)

# Frontend
cd frontend
npm install
npm run build
cd ..

# Drop bank statements
mkdir -p data/imports/ing data/imports/nab
# Copy PDFs into the appropriate folders

# Start
python server.py --port 5001
# Open http://localhost:5001
```
