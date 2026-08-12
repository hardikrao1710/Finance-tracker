import pandas as pd
from pathlib import Path


def parse(filepath: str, column_config: dict) -> list[dict]:
    """Parse a bank CSV export into a list of raw transaction dicts."""
    skip = _detect_header_rows(filepath)
    df = pd.read_csv(filepath, skiprows=skip, encoding="utf-8-sig", on_bad_lines="skip")
    df.columns = [str(c).strip() for c in df.columns]

    date_col = column_config["date"]
    desc_col = column_config["description"]
    balance_col = column_config.get("balance")
    date_fmt = column_config.get("date_format", "%d/%m/%Y")

    rows = []
    for _, row in df.iterrows():
        raw_date = str(row.get(date_col, "")).strip()
        if not raw_date or raw_date.lower() in ("nan", "date"):
            continue

        try:
            date_str = pd.to_datetime(raw_date, format=date_fmt).strftime("%Y-%m-%d")
        except Exception:
            continue

        if column_config.get("amount"):
            amount = _to_float(row.get(column_config["amount"]))
        else:
            # Separate debit/credit columns: debit is money out (positive value stored as negative)
            debit = _to_float(row.get(column_config.get("debit") or "", None))
            credit = _to_float(row.get(column_config.get("credit") or "", None))
            amount = credit - debit

        rows.append({
            "date": date_str,
            "description": str(row.get(desc_col, "")).strip(),
            "amount": round(amount, 2),
            "balance": _to_float(row.get(balance_col)) if balance_col else None,
        })

    return rows


def _detect_header_rows(filepath: str) -> int:
    """Skip metadata rows that appear before the actual CSV header in some bank exports."""
    with open(filepath, encoding="utf-8-sig", errors="replace") as f:
        for i, line in enumerate(f):
            if any(kw in line for kw in ["Date", "date", "Transaction", "transaction"]):
                return i
    return 0


def _to_float(val) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        import math
        return 0.0 if math.isnan(float(val)) else float(val)
    s = str(val).replace(",", "").replace("$", "").replace(" ", "").strip()
    if not s or s == "-":
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0
