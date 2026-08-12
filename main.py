#!/usr/bin/env python3
"""
Finance Tracker
===============
Usage:
  python main.py                        # process current month
  python main.py --month 2025-07        # process specific month
  python main.py --no-open              # skip auto-opening browser
  python main.py --store-credentials    # save bank credentials to macOS Keychain
"""
import argparse
import getpass
import os
import sys
from datetime import datetime
from pathlib import Path

import yaml
from dotenv import load_dotenv

BASE_DIR = Path(__file__).parent
IMPORTS_DIR = BASE_DIR / "data" / "imports"
REPORTS_DIR = BASE_DIR / "data" / "reports"
DB_PATH = BASE_DIR / "data" / "finance.db"
CONFIG_PATH = BASE_DIR / "config.yaml"
TEMPLATE_DIR = BASE_DIR / "reporters" / "templates"


def load_config() -> dict:
    with open(CONFIG_PATH) as f:
        return yaml.safe_load(f)


def cmd_store_credentials(config: dict) -> None:
    """Interactive wizard to save bank credentials to macOS Keychain."""
    from utils.keychain import store

    print("\nStore bank credentials in macOS Keychain")
    print("─" * 40)
    banks = {a["bank"] for a in config.get("accounts", [])}
    for bank in sorted(banks):
        print(f"\n  Bank: {bank}")
        username = input("  Username / email: ").strip()
        password = getpass.getpass("  Password (hidden): ")
        store(bank, username, password)
        print(f"  ✓ Saved to Keychain")
    print("\nDone. Run 'python main.py' to process your transactions.\n")


def cmd_process(args, config: dict) -> None:
    import anthropic
    from processors.normalizer import normalize_all
    from processors.categorizer import categorise
    from processors.analyzer import analyze_all
    from reporters.report import generate
    from utils.storage import init_db, upsert_transactions

    # Support both CBA Portkey setup (ANTHROPIC_AUTH_TOKEN) and personal key (ANTHROPIC_API_KEY)
    auth_token = os.environ.get("ANTHROPIC_AUTH_TOKEN") or os.environ.get("ANTHROPIC_API_KEY")
    if not auth_token:
        print("ERROR: No Claude API credentials found.")
        print("  Option A (CBA): ensure Claude Code env vars are active (ANTHROPIC_AUTH_TOKEN).")
        print("  Option B (personal): set ANTHROPIC_API_KEY in a .env file.")
        sys.exit(1)

    base_url = os.environ.get("ANTHROPIC_BASE_URL")  # None → uses Anthropic default

    # Parse custom headers e.g. "x-portkey-provider: @bedrock-eus1"
    extra_headers: dict[str, str] = {}
    raw_headers = os.environ.get("ANTHROPIC_CUSTOM_HEADERS", "")
    for part in raw_headers.split(","):
        if ":" in part:
            k, _, v = part.partition(":")
            extra_headers[k.strip()] = v.strip()

    client_kwargs: dict = {"api_key": auth_token}
    if base_url:
        client_kwargs["base_url"] = base_url
    if extra_headers:
        client_kwargs["default_headers"] = extra_headers

    client = anthropic.Anthropic(**client_kwargs)

    # Prefer haiku for cheap batch categorisation; fall back to a sensible default
    model = (
        os.environ.get("ANTHROPIC_DEFAULT_HAIKU_MODEL")
        or config.get("anthropic_model")
        or "claude-haiku-4-5-20251001"
    )

    IMPORTS_DIR.mkdir(parents=True, exist_ok=True)
    # Create a subfolder per bank so statements don't pile up in one place
    for acct in config.get("accounts", []):
        (IMPORTS_DIR / acct["bank"]).mkdir(exist_ok=True)
    init_db(str(DB_PATH))

    import_files = list(IMPORTS_DIR.rglob("*"))
    import_files = [f for f in import_files if f.is_file() and not f.name.startswith(".")]
    if not import_files:
        print(f"\nNo files found under {IMPORTS_DIR}/")
        print("Drop your bank statement exports into the matching subfolder:")
        for acct in config.get("accounts", []):
            print(f"  {IMPORTS_DIR}/{acct['bank']}/   ({acct['file_pattern']})  →  {acct['name']}")
        sys.exit(0)

    print(f"\n{'='*50}")
    print(f"  Finance Tracker  ·  {args.month}")
    print(f"{'='*50}\n")

    print("Parsing transaction files...")
    transactions = normalize_all(str(IMPORTS_DIR), config, client)

    if not transactions:
        print("\nNo transactions were parsed.")
        print("Check your file names match the patterns defined in config.yaml.")
        sys.exit(0)

    month_count = len([t for t in transactions if t.get("month") == args.month])
    print(f"\n{len(transactions)} transactions parsed ({month_count} for {args.month}).")

    print("\nCategorising with Claude API...")
    transactions = categorise(transactions, client, model, str(DB_PATH))

    print("\nSaving to local database...")
    upsert_transactions(str(DB_PATH), transactions)

    print("Analysing spending patterns...")
    all_analyses = analyze_all(str(DB_PATH), config)

    from processors.analyzer import detect_recurring_payments
    from utils.storage import get_all_transactions
    recurring = detect_recurring_payments(get_all_transactions(str(DB_PATH)))

    print("Generating HTML dashboard...")
    report_path = generate(
        all_analyses,
        args.month,
        str(REPORTS_DIR),
        str(TEMPLATE_DIR),
        open_browser=not args.no_open,
        recurring_data=recurring,
    )

    print(f"\n{'─'*50}")
    print(f"  Dashboard: {report_path}")

    cur = all_analyses.get(args.month, {})
    if cur:
        print(f"  [{args.month}]  Income: ${cur['income']:,.2f}  |  Expenditure: ${cur['expenditure']:,.2f}  |  Net: ${cur['net']:,.2f}")

    if cur.get("surges"):
        print(f"\n  ⚠  Surges detected:")
        for s in cur["surges"]:
            print(f"     {s['category']}: ${s['this_month']:,.0f}  (+{s['pct_above']}% vs 3-month avg)")

    if cur.get("big_events"):
        print(f"\n  Notable transactions (>${config.get('big_event_threshold', 500)}):")
        for e in cur["big_events"][:5]:
            sign = "−" if e["amount"] < 0 else "+"
            print(f"     {e['date']}  {sign}${abs(e['amount']):,.2f}  {e['description'][:45]}")

    print()


def main():
    load_dotenv()

    parser = argparse.ArgumentParser(
        description="Personal Finance Tracker — CommBank, NAB, ING, ANZ",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--month",
        default=datetime.now().strftime("%Y-%m"),
        help="Month to analyse (YYYY-MM). Defaults to current month.",
    )
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="Do not auto-open the HTML report in the browser.",
    )
    parser.add_argument(
        "--store-credentials",
        action="store_true",
        help="Securely store bank login credentials in macOS Keychain.",
    )
    args = parser.parse_args()

    config = load_config()

    if args.store_credentials:
        cmd_store_credentials(config)
    else:
        cmd_process(args, config)


if __name__ == "__main__":
    main()
