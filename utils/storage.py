import sqlite3
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from dateutil.relativedelta import relativedelta

_EXCLUDED = {"Inter-account Transfer", "Credit Card Payment"}


def init_db(db_path: str) -> None:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS transactions (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                date        TEXT    NOT NULL,
                description TEXT,
                amount      REAL,
                balance     REAL,
                account     TEXT,
                bank        TEXT,
                month       TEXT,
                category    TEXT,
                created_at  TEXT    DEFAULT (datetime('now'))
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_month   ON transactions(month)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_account ON transactions(account)")
        # Idempotent migration: transfer linking column added post-v1
        try:
            conn.execute("ALTER TABLE transactions ADD COLUMN transfer_peer_id INTEGER")
        except sqlite3.OperationalError:
            pass
        # Persistent category cache — avoids re-calling the API for known descriptions
        conn.execute("""
            CREATE TABLE IF NOT EXISTS category_cache (
                description TEXT PRIMARY KEY,
                category    TEXT NOT NULL,
                updated_at  TEXT DEFAULT (datetime('now'))
            )
        """)


def load_category_cache(db_path: str) -> dict[str, str]:
    """Return all known description→category mappings, bootstrapped from both cache and
    existing transactions so previous API spend is never repeated."""
    if not Path(db_path).exists():
        return {}
    with sqlite3.connect(db_path) as conn:
        # Primary cache table
        rows = conn.execute(
            "SELECT description, category FROM category_cache WHERE description IS NOT NULL"
        ).fetchall()
        cache = {desc: cat for desc, cat in rows}
        # Also absorb any categorized transactions not yet in cache (e.g. from a prior run)
        txn_rows = conn.execute(
            "SELECT DISTINCT description, category FROM transactions "
            "WHERE description IS NOT NULL AND category IS NOT NULL AND category != 'Other'"
        ).fetchall()
        for desc, cat in txn_rows:
            cache.setdefault(desc, cat)
    return cache


def save_category_cache(db_path: str, new_items: dict[str, str]) -> None:
    """Upsert newly categorised descriptions so future runs skip the API call."""
    if not new_items:
        return
    with sqlite3.connect(db_path) as conn:
        conn.executemany(
            """INSERT INTO category_cache (description, category, updated_at)
               VALUES (?, ?, datetime('now'))
               ON CONFLICT(description) DO UPDATE SET
                   category   = excluded.category,
                   updated_at = excluded.updated_at""",
            list(new_items.items()),
        )


def upsert_transactions(db_path: str, transactions: list[dict]) -> None:
    """Replace stored transactions for every month present in the new data — idempotent."""
    months = list({t["month"] for t in transactions if t.get("month")})
    if not months:
        return
    placeholders = ",".join("?" * len(months))
    with sqlite3.connect(db_path) as conn:
        conn.execute(f"DELETE FROM transactions WHERE month IN ({placeholders})", months)
        conn.executemany(
            """INSERT INTO transactions
               (date, description, amount, balance, account, bank, month, category)
               VALUES (:date, :description, :amount, :balance, :account, :bank, :month, :category)""",
            transactions,
        )


def get_all_transactions(db_path: str) -> list[dict]:
    """Return every stored transaction as a list of dicts."""
    if not Path(db_path).exists():
        return []
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT id, date, description, amount, balance, account, bank, month, category, transfer_peer_id "
            "FROM transactions ORDER BY date"
        ).fetchall()
    return [dict(r) for r in rows]


def get_monthly_totals(db_path: str, months_back: int, before_month: str) -> dict:
    """
    Return per-month, per-category spending totals for the N months before before_month.
    Also sets synthetic keys _income and _expenditure per month.
    """
    if not Path(db_path).exists():
        return {}

    ref = datetime.strptime(before_month, "%Y-%m")
    months = [(ref - relativedelta(months=i)).strftime("%Y-%m") for i in range(1, months_back + 1)]
    placeholders = ",".join("?" * len(months))

    result: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    with sqlite3.connect(db_path) as conn:
        rows = conn.execute(
            f"SELECT month, category, amount FROM transactions WHERE month IN ({placeholders})",
            months,
        ).fetchall()

    for month, category, amount in rows:
        if amount is None:
            continue
        if amount < 0 and category not in _EXCLUDED:
            result[month][category] += abs(amount)
            result[month]["_expenditure"] += abs(amount)
        elif amount > 0 and category not in _EXCLUDED:
            result[month]["_income"] += amount

    return {m: dict(result[m]) for m in months if m in result}
