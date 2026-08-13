from collections import defaultdict
from pathlib import Path

_EXCLUDED = {"Inter-account Transfer", "Credit Card Payment"}


def analyze_all(db_path: str, config: dict) -> dict:
    """Analyze every month stored in the DB. Returns {month: analysis_dict}."""
    import sqlite3
    if not Path(db_path).exists():
        return {}
    with sqlite3.connect(db_path) as conn:
        months = [r[0] for r in conn.execute(
            "SELECT DISTINCT month FROM transactions ORDER BY month"
        ).fetchall()]
    if not months:
        return {}
    from utils.storage import get_all_transactions
    transactions = get_all_transactions(db_path)
    return {m: analyze(transactions, m, db_path, config) for m in months}


def analyze(transactions: list[dict], month: str, db_path: str, config: dict) -> dict:
    """Produce a monthly analysis dict from categorised + normalised transactions."""
    surge_threshold = config.get("surge_threshold_pct", 50) / 100
    big_threshold = config.get("big_event_threshold", 500)

    month_txns = [t for t in transactions if t.get("month") == month]

    income = sum(
        t["amount"] for t in month_txns
        if t["amount"] > 0 and t.get("category") not in _EXCLUDED
    )
    expenditure = sum(
        abs(t["amount"]) for t in month_txns
        if t["amount"] < 0 and t.get("category") not in _EXCLUDED
    )

    by_category: dict[str, float] = defaultdict(float)
    for t in month_txns:
        if t["amount"] < 0 and t.get("category") not in _EXCLUDED:
            by_category[t["category"]] += abs(t["amount"])

    # Transfers are excluded from real income/expenditure but tracked separately
    # so the account cards can show "Transfers" without inflating the per-account totals.
    by_account: dict[str, dict] = defaultdict(lambda: {
        "income": 0.0, "expenditure": 0.0,
        "transfers_in": 0.0, "transfers_out": 0.0,
    })
    for t in month_txns:
        acc = t["account"]
        cat = t.get("category")
        if cat in _EXCLUDED:
            if t["amount"] > 0:
                by_account[acc]["transfers_in"] += t["amount"]
            else:
                by_account[acc]["transfers_out"] += abs(t["amount"])
        else:
            if t["amount"] > 0:
                by_account[acc]["income"] += t["amount"]
            else:
                by_account[acc]["expenditure"] += abs(t["amount"])

    big_events = sorted(
        [t for t in month_txns if abs(t["amount"]) >= big_threshold],
        key=lambda x: abs(x["amount"]),
        reverse=True,
    )[:20]

    surges = _detect_surges(by_category, month, db_path, surge_threshold)
    trend = _get_trend(month, db_path)

    return {
        "month": month,
        "income": round(income, 2),
        "expenditure": round(expenditure, 2),
        "net": round(income - expenditure, 2),
        "by_category": {k: round(v, 2) for k, v in sorted(by_category.items(), key=lambda x: -x[1])},
        "by_account": {
            k: {
                "income": round(v["income"], 2),
                "expenditure": round(v["expenditure"], 2),
                "transfers_in": round(v["transfers_in"], 2),
                "transfers_out": round(v["transfers_out"], 2),
            }
            for k, v in by_account.items()
        },
        "big_events": [_fmt(t) for t in big_events],
        "transactions": sorted([_fmt(t) for t in month_txns], key=lambda x: x["date"]),
        "surges": surges,
        "trend": trend,
        "transaction_count": len(month_txns),
    }


def _detect_surges(by_category: dict, month: str, db_path: str, threshold: float) -> list[dict]:
    if not Path(db_path).exists():
        return []

    from utils.storage import get_monthly_totals
    history = get_monthly_totals(db_path, months_back=3, before_month=month)

    surges = []
    for cat, amount in by_category.items():
        past_values = [h.get(cat, 0.0) for h in history.values()]
        if not past_values or all(v == 0 for v in past_values):
            continue
        avg = sum(past_values) / len(past_values)
        if avg > 10 and (amount - avg) / avg > threshold:
            surges.append({
                "category": cat,
                "this_month": round(amount, 2),
                "avg_3m": round(avg, 2),
                "pct_above": round(((amount - avg) / avg) * 100, 1),
            })

    return sorted(surges, key=lambda x: -x["pct_above"])


def _get_trend(current_month: str, db_path: str) -> list[dict]:
    if not Path(db_path).exists():
        return []

    from utils.storage import get_monthly_totals
    history = get_monthly_totals(db_path, months_back=6, before_month=current_month)

    return [
        {
            "month": m,
            "income": round(v.get("_income", 0.0), 2),
            "expenditure": round(v.get("_expenditure", 0.0), 2),
        }
        for m, v in sorted(history.items())
    ]


def _fmt(t: dict) -> dict:
    return {
        "id": t.get("id"),
        "date": t["date"],
        "description": t["description"],
        "amount": t["amount"],
        "category": t.get("category") or "",
        "account": t.get("account") or "",
        "transfer_peer_id": t.get("transfer_peer_id"),
    }


def _normalize_desc_for_recurring(desc: str) -> str:
    """Normalize description for recurring grouping — strips ING Visa receipt prefixes."""
    d = desc.strip()
    if "|" in d:
        parts = d.split("|", 1)
        if any(k in parts[0].lower() for k in ("receipt", "visa", "purchase", "eftpos", "mastercard")):
            d = parts[1].strip()
    return d.upper()


def _clean_display_desc(desc: str) -> str:
    """Return a human-readable merchant name from a raw bank description."""
    d = desc.strip()
    if "|" in d:
        left, right = d.split("|", 1)
        if any(k in left.lower() for k in ("receipt", "visa", "purchase", "eftpos", "mastercard")):
            d = right.strip()
    # Title-case; preserve short all-caps words like AGL, KFC, NAB
    words = d.split()
    result = []
    for w in words:
        if len(w) <= 4 and w.isupper() and w.isalpha():
            result.append(w)
        else:
            result.append(w.capitalize())
    return " ".join(result)


def detect_recurring_payments(transactions: list[dict]) -> list[dict]:
    """
    Detect monthly and quarterly recurring payments across all months in the dataset.
    Returns a list sorted by estimated annual cost descending.
    """
    from collections import defaultdict

    _EXCL = {"Inter-account Transfer", "Credit Card Payment", "Income", "PayID Transfer"}

    by_key: dict[str, list] = defaultdict(list)
    for t in transactions:
        if (t.get("amount") or 0) >= 0:
            continue
        if t.get("category") in _EXCL:
            continue
        key = _normalize_desc_for_recurring(t.get("description") or "")
        if key:
            by_key[key].append(t)

    results = []
    for key, txns in by_key.items():
        months = sorted(set(t["month"] for t in txns))
        if len(months) < 2:
            continue

        gaps = []
        for i in range(1, len(months)):
            y1, m1 = map(int, months[i - 1].split("-"))
            y2, m2 = map(int, months[i].split("-"))
            gaps.append((y2 - y1) * 12 + (m2 - m1))

        avg_gap = sum(gaps) / len(gaps)

        if avg_gap <= 1.5:
            frequency = "Monthly"
        elif 2.5 <= avg_gap <= 3.5:
            frequency = "Quarterly"
        else:
            continue

        amounts = [abs(t["amount"]) for t in txns]
        avg_amount = sum(amounts) / len(amounts)
        annual_cost = avg_amount * (12 if frequency == "Monthly" else 4)

        # Use description from the most recent transaction for display
        raw_desc = max(txns, key=lambda x: x["date"])["description"]
        display_desc = _clean_display_desc(raw_desc)

        results.append({
            "description": display_desc,
            "category": max(txns, key=lambda x: x["date"]).get("category") or "",
            "avg_amount": round(avg_amount, 2),
            "frequency": frequency,
            "annual_cost": round(annual_cost, 2),
            "months_seen": months,
            "occurrences": len(months),
            "last_seen": months[-1],
            "txns": [
                {"date": t["date"], "amount": round(abs(t["amount"]), 2), "account": t.get("account") or "", "description": t.get("description") or ""}
                for t in sorted(txns, key=lambda x: x["date"])
            ],
        })

    return sorted(results, key=lambda x: -x["annual_cost"])


def compute_annual_summary(transactions: list[dict]) -> dict:
    """
    Return annual spend breakdown and coverage info.
    {
      by_year: {year: {category: total}},
      accounts_present: [...],
      year_accounts: {year: [accounts seen that year]},
    }
    """
    from collections import defaultdict

    _EXCL = {"Inter-account Transfer", "Credit Card Payment", "Income"}

    by_year: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    year_accounts: dict[str, set] = defaultdict(set)
    all_accounts: set = set()

    for t in transactions:
        if (t.get("amount") or 0) >= 0:
            continue
        if t.get("category") in _EXCL:
            continue
        year = (t.get("month") or t.get("date", "")[:7])[:4]
        if not year.isdigit():
            continue
        cat = t.get("category") or "Other"
        by_year[year][cat] += abs(t["amount"])
        acct = t.get("account") or ""
        if acct:
            year_accounts[year].add(acct)
            all_accounts.add(acct)

    return {
        "by_year": {
            yr: {cat: round(amt, 2) for cat, amt in sorted(cats.items(), key=lambda x: -x[1])}
            for yr, cats in sorted(by_year.items())
        },
        "accounts_present": sorted(all_accounts),
        "year_accounts": {yr: sorted(accts) for yr, accts in year_accounts.items()},
    }


def detect_bills(transactions: list[dict]) -> list[dict]:
    """
    Detect upcoming bills by finding credit card payments and large predictable
    direct debits, then projecting the next due date.
    Status: green >14 days, amber 7-14, red <7.
    """
    from collections import defaultdict
    from datetime import date, timedelta
    import re

    _BILL_CATEGORIES = {"Credit Card Payment"}
    _BILL_KEYWORDS = re.compile(
        r"(credit card|cc payment|card payment|bpay|bill payment|direct debit|anz payment)",
        re.IGNORECASE,
    )

    today = date.today()

    # Group candidate transactions: credit card payments OR bill-keyword descriptions
    groups: dict[str, list] = defaultdict(list)
    for t in transactions:
        amt = t.get("amount") or 0
        if amt >= 0:
            continue
        cat = t.get("category") or ""
        desc = t.get("description") or ""
        acct = t.get("account") or ""

        if cat in _BILL_CATEGORIES:
            # Key: "ANZ Credit Card" → "ANZ Credit Card payment"
            key = f"{acct} payment" if acct else cat
        elif _BILL_KEYWORDS.search(desc):
            key = desc[:40].strip()
        else:
            continue

        groups[key].append(t)

    results = []
    for name, txns in groups.items():
        if len(txns) < 2:
            continue

        # Compute typical day-of-month from payment dates
        days = []
        for t in txns:
            try:
                days.append(int(t["date"].split("-")[2]))
            except (IndexError, ValueError):
                pass
        if not days:
            continue
        typical_day = sorted(days)[len(days) // 2]  # median

        latest = max(txns, key=lambda x: x["date"])
        try:
            last_paid = date.fromisoformat(latest["date"])
        except ValueError:
            continue

        # Project next due: advance ~30 days from last_paid, land on typical_day
        candidate = last_paid.replace(day=1) + timedelta(days=32)
        candidate = candidate.replace(day=1)
        import calendar
        max_day = calendar.monthrange(candidate.year, candidate.month)[1]
        candidate = candidate.replace(day=min(typical_day, max_day))
        if candidate <= today:
            candidate = candidate.replace(day=1) + timedelta(days=32)
            candidate = candidate.replace(day=1)
            max_day = calendar.monthrange(candidate.year, candidate.month)[1]
            candidate = candidate.replace(day=min(typical_day, max_day))

        days_until = (candidate - today).days
        if days_until > 60:
            continue  # too far out, probably wrong detection

        if days_until > 14:
            status = "green"
        elif days_until >= 7:
            status = "amber"
        else:
            status = "red"

        amounts = [abs(t["amount"]) for t in txns]
        avg_amount = sum(amounts) / len(amounts)

        results.append({
            "name": name,
            "last_paid": latest["date"],
            "next_due": candidate.isoformat(),
            "days_until": days_until,
            "status": status,
            "avg_amount": round(avg_amount, 2),
            "account": latest.get("account") or "",
        })

    return sorted(results, key=lambda x: x["days_until"])
