# Finance Tracker — Project Context

> **Last updated:** 2026-08-11  
> **Status:** Active development — 503 transactions, 8 months (Jan–Aug 2026)

---

## What This Is

A personal finance tracker that:
1. **Parses** bank PDF statements (ING, NAB) and CSV exports (CommBank, ANZ)
2. **Categorises** every transaction using a 3-pass cost-saving pipeline (local cache → regex rules → Claude API)
3. **Stores** everything in a local SQLite database
4. **Generates** a self-contained interactive HTML dashboard (no internet required)

All data is local — no external services except the Claude API for the initial categorisation pass.

---

## Tech Stack

| Concern | Library / Tool |
|---|---|
| Runtime | Python 3.14, venv at `.venv/` |
| PDF parsing | pdfplumber 0.11.10 |
| AI categorisation | Anthropic SDK → CBA Portkey (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`) |
| Model used | `@bedrock-eus1/us.anthropic.claude-haiku-4-5-20251001-v1:0` (Haiku — cheap) |
| Database | SQLite at `data/finance.db` |
| Templating | Jinja2 |
| Charts | Chart.js 4.4.0 (bundled inline — no CDN) |
| Config | `config.yaml` in project root |
| Env vars | `.env` file (see `.env.example`) |

---

## Project Structure

```
finance-tracker/
├── main.py                     # Entry point
├── config.yaml                 # Bank accounts, categories, thresholds
├── requirements.txt
├── data/
│   ├── finance.db              # SQLite DB (gitignored)
│   ├── imports/
│   │   ├── ing/                # Drop ING PDFs here
│   │   └── nab/                # Drop NAB PDFs here
│   └── reports/
│       └── dashboard.html      # Generated dashboard (gitignored)
├── parsers/
│   └── pdf_parser.py           # 5-pass PDF extraction
├── processors/
│   ├── normalizer.py           # Normalise raw transactions
│   ├── categorizer.py          # 3-pass categorisation engine
│   └── analyzer.py             # Monthly analytics + recurring detection
├── reporters/
│   ├── report.py               # Jinja2 render + file write
│   ├── static/
│   │   └── chart.min.js        # Bundled Chart.js
│   └── templates/
│       └── report.html         # Full dashboard template (~461 lines)
└── utils/
    └── storage.py              # SQLite init, upsert, cache CRUD
```

---

## How to Run

```bash
# Activate venv
source .venv/bin/activate

# Drop bank PDFs into the correct folder:
#   data/imports/ing/   → ING statements
#   data/imports/nab/   → NAB statements

# Run (processes all files, regenerates dashboard)
python main.py

# Skip opening the browser
python main.py --no-open

# Analyse a specific month
python main.py --month 2026-07
```

The dashboard is written to `data/reports/dashboard.html` and auto-opens in the browser.

---

## PDF Parsing — 5 Passes

`parsers/pdf_parser.py` tries each extraction strategy in order and returns the first that succeeds:

| Pass | Strategy | Format it targets |
|---|---|---|
| 1 | pdfplumber table extraction | Any PDF with embedded tables |
| 2 | ING monthly text regex | `DD Mon YYYY  $amount  $balance` |
| 3 | ING quarterly text regex | `DD/MM/YYYY  amount  balance` (no `$`, multi-line merchant) |
| 4 | NAB text regex | `DD Mon YY  $amount  $balance CR` |
| 5 | Claude vision fallback | Any other format — sends page image to Haiku |

---

## Categorisation — 3-Pass Pipeline

`processors/categorizer.py`

**Pass 1 — Cache lookup (free)**  
SQLite `category_cache` table stores `description → category`. If a description was seen before, it's reused instantly. Also bootstrapped from existing transactions so prior API spend is never repeated.

**Pass 2 — Local regex rules (free)**  
20+ hand-crafted patterns evaluated in order. Examples:

| Category | Key patterns |
|---|---|
| Income | `salary\|payroll\|staff.depart` |
| Groceries | `woolworths\|coles\|aldi\|costco` |
| Transport | `opal\b\|transport.nsw\|uber(?!.*eat)\|petrol\|bp\b` |
| Entertainment | `netflix\|stan\b\|disney\|spotify\|hoyts` |
| Subscriptions | `adobe\|microsoft.365\|icloud\|canva\|gym\b` |
| Inter-account Transfer | `osko\b\|pay.?id\|transfer\b\|tfr\b` |
| PayID Transfer | `^[a-z]\s+[a-z]{3,}$` (initial + surname) |
| Council rates | `city.?counci\|shire.?counci\|rockhampton.regional` |
| OVHC/OSHC | `ovhc\|oshc\|visitor.health` |

**Critical:** `"Other"` is **never saved** to the cache. This allows iterative improvement — unknown transactions are re-evaluated on every run as rules improve.

**Pass 3 — Claude API batch (paid, batches of 50)**  
Only transactions that passed through both Pass 1 and Pass 2 without a match reach the API. On a cold run with ~500 transactions, ~50 API calls are made. On every subsequent run: zero API calls.

---

## Categories (17 total)

```
Income, Housing, Groceries, Dining, Transport, Travel,
Entertainment, Shopping, Health, Utilities, Subscriptions,
Insurance, Investments, Inter-account Transfer, PayID Transfer,
Credit Card Payment, Other
```

**PayID Transfer** — Added 2026-08-11. Captures personal P2P payments to individuals (e.g. "P GUDALA", "NITIN SAINI", "p raina"). Distinct from Inter-account Transfer (which is own-account movement).

---

## Database Schema

```sql
-- Main transactions table
CREATE TABLE transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT NOT NULL,
    description TEXT,
    amount      REAL,           -- positive = credit, negative = debit
    balance     REAL,
    account     TEXT,           -- e.g. "ING Everyday", "NAB Everyday"
    bank        TEXT,           -- e.g. "ing", "nab"
    month       TEXT,           -- YYYY-MM, for fast monthly filtering
    category    TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
);

-- Persistent category cache
CREATE TABLE category_cache (
    description TEXT PRIMARY KEY,
    category    TEXT NOT NULL,
    updated_at  TEXT DEFAULT (datetime('now'))
);
```

**Upsert strategy:** `upsert_transactions` deletes all rows for every month present in the new import, then re-inserts. This makes re-runs fully idempotent.

---

## Dashboard Features

`reporters/templates/report.html` — a single self-contained HTML file (~461 lines).

### Navigation
- Month selector dropdown in the top bar — all months loaded on page load, switching is instant (all data embedded as JSON)

### KPI Strip
- Total Income | Total Expenditure | Net (Saved) | Savings Rate

### Spending Surge Alert (yellow banner)
- Appears automatically when any category is >50% above its 3-month average
- Configurable via `surge_threshold_pct` in `config.yaml`

### Annual Overview
- Bar chart: Income vs Expenditure across all months, selected month highlighted

### Spending Breakdown
- Doughnut chart + horizontal bar list with amounts, per category

### By Account
- Cards per account: Money In / Money Out / Net

### Recurring Payments (added 2026-08-11)
- Detected automatically from transaction history using gap analysis
- **Monthly:** avg gap between appearances ≤ 1.5 months
- **Quarterly:** avg gap between 2.5–3.5 months
- Strips ING "Visa Purchase - Receipt XXXXXX | " prefix before grouping so same merchant from ING and NAB merges correctly
- **Summary strip:** Monthly commitment ($/mo) | Quarterly bills ($/qtr) | Estimated annual total
- **Filter tabs:** All / Monthly / Quarterly
- **Drill-down:** Click any description or the "Seen" count → modal showing all individual transactions for that recurring merchant (date, full description, account, amount)
- Modal closes via ×, clicking backdrop, or Escape key
- Excludes: Inter-account Transfers, Credit Card Payments, PayID Transfers, Income

### Transactions Table
- Searchable by description, filterable by category, sortable by date/amount/category

---

## Current Data State (as of 2026-08-11)

| Metric | Value |
|---|---|
| Total transactions | 503 |
| Date range | 2026-01 to 2026-08 |
| Banks | ING, NAB |
| Uncategorised ("Other") | 5 — all genuine unknown PTY Ltds |
| Recurring payments detected | 29 (28 monthly, 1 quarterly) |
| Monthly recurring commitment | ~$1,114/mo |
| Estimated annual recurring | ~$14,022 |

### Category distribution
| Category | Count |
|---|---|
| Dining | 168 |
| Groceries | 60 |
| Subscriptions | 51 |
| Transport | 40 |
| Shopping | 40 |
| Inter-account Transfer | 37 |
| Health | 21 |
| Entertainment | 18 |
| Travel | 17 |
| Income | 16 |
| Utilities | 13 |
| PayID Transfer | 6 |
| Insurance | 6 |
| Other | 5 |
| Investments | 3 |
| Credit Card Payment | 2 |

### Remaining "Other" (5 transactions — genuine unknowns)
- `MK NORWEST PTY LTD` — May & July, largest is $109 (Norwest Business Park area)
- `ADHYASHAKTI GROUP TALLAWONG` — May, $49 (religious/community, Tallawong station)
- `RHG PTY LTD` — July, $21
- `KOJIAOKI HOLDINGS PTY` — May & July, $6–$14
- `BONNY PARK PTY LTD` — July, $5 (possibly parking)

---

## Known Quirks & Rules

### ING vs NAB description format
ING wraps Visa purchases: `"Visa Purchase - Receipt 123456 | NETFLIX.COM/AU"`  
NAB shows the merchant directly: `"NETFLIX.COM/AU"`  
The recurring payment detector normalises these by stripping the receipt prefix, so the same merchant from both banks groups into one recurring entry.

### ING quarterly format
ING quarterly PDFs use `DD/MM/YYYY` dates (no `$` prefix) and sometimes wrap merchant names across two lines. Pass 3 of the PDF parser handles this.

### Inter-account transfers
Own-account movements are detected by:
- Description patterns: `osko`, `pay.?id`, `transfer`, `tfr`
- Own name patterns: `\bmr\s+hardik\b`, `\bmrs?\s+upasana\b`, `\bhubby\b`

These are excluded from all spending charts, surge detection, and recurring analysis.

### PayID Transfer vs Inter-account Transfer
- **Inter-account Transfer** = moving money between your own accounts (ING ↔ NAB)
- **PayID Transfer** = paying another person via PayID (friends, family)
  - Detection: `^[a-z]\s+[a-z]{3,}$` (initial + surname, case-insensitive)
  - Named: `nitin saini`, `p gudala`, `shree swaminarayan`, `s khattar`, `pratikkumar patel`

---

## Things To Do / Ideas for Next Session

- [ ] Add CommBank CSV support (config is there, parser may need testing)
- [ ] Add ANZ credit card PDF support (config is there)
- [ ] Handle the 5 remaining "Other" transactions if their merchants become known
- [ ] Consider deduplication for same merchant shown in both ING and NAB formats in recurring list (e.g. "TRANSPORTFORNSW OPAL" appears twice — once per bank format)
- [ ] Add a monthly budget target feature (set budget per category, show over/under)
- [ ] Export to CSV from the dashboard
- [ ] Add a "Year in Review" summary page

---

## Environment Setup (fresh machine)

```bash
# Clone and enter
cd finance-tracker

# Create venv and install
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Create .env from example
cp .env.example .env
# Edit .env — add ANTHROPIC_AUTH_TOKEN and ANTHROPIC_BASE_URL
# (or ANTHROPIC_API_KEY for personal Anthropic account)

# Drop bank statements
mkdir -p data/imports/ing data/imports/nab
# Copy ING PDFs → data/imports/ing/
# Copy NAB PDFs → data/imports/nab/

# Run
python main.py
```

---

## Key Files Quick Reference

| File | Purpose |
|---|---|
| `main.py` | Entry point, argument parsing, orchestration |
| `config.yaml` | Bank account definitions, category list, thresholds |
| `processors/categorizer.py` | 3-pass categorisation, 20+ regex rules, "Other" never cached |
| `processors/analyzer.py` | Monthly spending analysis, surge detection, recurring payment detection |
| `processors/normalizer.py` | Normalise raw parsed transactions into consistent shape |
| `parsers/pdf_parser.py` | 5-pass PDF extraction (pdfplumber + regex + Claude vision) |
| `utils/storage.py` | SQLite DB init, transaction upsert, category cache CRUD |
| `reporters/report.py` | Jinja2 render, write HTML, open browser |
| `reporters/templates/report.html` | Full interactive dashboard template |
| `data/finance.db` | SQLite database (all transactions + category cache) |
