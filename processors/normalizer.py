import fnmatch
from pathlib import Path

from parsers import csv_parser, pdf_parser


def normalize_all(imports_dir: str, config: dict, client) -> list[dict]:
    """
    Scan imports_dir, match each file to a configured account via glob pattern,
    parse it with the correct parser, and return a unified transaction list.
    """
    accounts = config.get("accounts", [])
    transactions = []

    files = sorted(f for f in Path(imports_dir).rglob("*") if f.is_file() and not f.name.startswith("."))
    if not files:
        return []

    for filepath in files:
        account = _match_account(filepath.name, accounts)
        if account is None:
            print(f"  [skip] {filepath.name} — no matching pattern in config.yaml")
            continue

        print(f"  [parse] {filepath.name} → {account['name']}")
        raw = _parse_file(filepath, account, client)
        print(f"          {len(raw)} transactions found")

        for t in raw:
            t["account"] = account["name"]
            t["bank"] = account["bank"]
            t["month"] = t["date"][:7]  # YYYY-MM

        transactions.extend(raw)

    return transactions


def _match_account(filename: str, accounts: list[dict]) -> dict | None:
    for account in accounts:
        if fnmatch.fnmatch(filename.lower(), account["file_pattern"].lower()):
            return account
    return None


def _parse_file(filepath: Path, account: dict, client) -> list[dict]:
    fmt = account.get("format", "csv")
    if fmt == "csv":
        return csv_parser.parse(str(filepath), account.get("columns", {}))
    if fmt == "pdf":
        return pdf_parser.parse(str(filepath), client)
    return []
