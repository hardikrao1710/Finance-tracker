#!/usr/bin/env python3
"""
Finance Tracker – server mode with chatbot.

Usage:
  python server.py                   # process transactions then serve at :5001
  python server.py --skip-process    # just serve the existing dashboard
  python server.py --port 5002       # custom port
  python server.py --month 2025-11   # process a specific month
"""
import json
import os
import sqlite3
import subprocess
import sys
import threading
import webbrowser
import base64
import yaml
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_file, send_from_directory
from werkzeug.utils import secure_filename

BASE_DIR = Path(__file__).parent
DB_PATH = BASE_DIR / "data" / "finance.db"
REPORTS_DIR = BASE_DIR / "data" / "reports"

load_dotenv(BASE_DIR / ".env", override=True)

app = Flask(__name__, static_folder=str(BASE_DIR / "frontend" / "dist"), static_url_path="")

# Allow Vite dev server to call Flask during local development
@app.after_request
def _add_dev_cors(response):
    if os.environ.get("FLASK_ENV") == "development":
        response.headers["Access-Control-Allow-Origin"] = "http://localhost:5173"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response

@app.route("/api/data")
def api_data():
    """Aggregate analysis data consumed by the React frontend."""
    try:
        from processors.analyzer import analyze_all, detect_recurring_payments, compute_annual_summary, detect_bills
        from utils.storage import get_all_transactions, init_db

        init_db(str(DB_PATH))
        cfg = _load_config()
        all_data = analyze_all(str(DB_PATH), cfg)

        if not all_data:
            return jsonify({"months": [], "default_month": None, "all_data": {},
                            "trend_all": [], "recurring": []})

        months = sorted(all_data.keys())
        default_month = months[-1]

        # Flat trend across all months for the TrendChart
        trend_all = []
        for m in months:
            d = all_data[m]
            y, mo = m.split("-")
            label = f"{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(mo)-1]} '{y[2:]}"
            trend_all.append({
                "month": m,
                "label": label,
                "income": d["income"],
                "expenditure": d["expenditure"],
                "net": d["net"],
            })

        transactions = get_all_transactions(str(DB_PATH))
        recurring = detect_recurring_payments(transactions)
        annual = compute_annual_summary(transactions)
        bills = detect_bills(transactions)

        return jsonify({
            "months": months,
            "default_month": default_month,
            "all_data": all_data,
            "trend_all": trend_all,
            "recurring": recurring,
            "annual": annual,
            "bills": bills,
        })
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 500

# ── Schema description sent to Claude so it generates correct SQL ─────────────
_SCHEMA = """
Table: transactions
Columns:
  id          INTEGER   (primary key)
  date        TEXT      (YYYY-MM-DD)
  description TEXT      (raw bank description)
  amount      REAL      (positive = money in, negative = money out; AUD)
  balance     REAL      (running account balance)
  account     TEXT      (e.g. "NAB Everyday", "ING Everyday", "CommBank Offset", "ANZ Credit Card", "CommBank Everyday")
  bank        TEXT      (nab | ing | commbank | anz_cc)
  month       TEXT      (YYYY-MM, e.g. "2026-08")
  category    TEXT      (e.g. "Housing", "Groceries", "Income", "Coffee", "Inter-account Transfer", "Credit Card Payment")
  created_at  TEXT

Important rules:
- Positive amount  → money received (income, transfers in)
- Negative amount  → money spent (expenses, transfers out)
- Use ABS(amount) when computing spending totals
- "Inter-account Transfer" and "Credit Card Payment" are transfers between own accounts — exclude them from income/expenditure unless the user specifically asks about transfers
- month column is TEXT 'YYYY-MM' — use it directly for filtering (e.g. month = '2026-03')
- To compare months, GROUP BY month
- Limit to 50 rows unless user asks for more
"""

_SQL_SYSTEM = (
    "You are a finance data analyst. The user has a SQLite finance database.\n\n"
    + _SCHEMA
    + "\nYour job: output ONE SQLite SQL query that answers the user's question.\n"
    "Return ONLY the raw SQL — no markdown fences, no explanation, nothing else."
)

_FORMAT_SYSTEM = (
    "You are a friendly personal finance assistant. "
    "The user asked a question about their finances and you have the query results. "
    "Write a concise, conversational answer in plain English. "
    "Format currency as $X,XXX (round to dollars unless cents matter). "
    "If the result is empty, say so naturally. "
    "Add a helpful insight if obvious (e.g. 'that's about $X/week'). "
    "Keep it under 120 words."
)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _build_client():
    """Build Anthropic client from environment variables (mirrors main.py logic)."""
    import anthropic

    auth_token = os.environ.get("ANTHROPIC_AUTH_TOKEN") or os.environ.get("ANTHROPIC_API_KEY")
    if not auth_token:
        raise RuntimeError(
            "No Claude API credentials. Set ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY."
        )
    base_url = os.environ.get("ANTHROPIC_BASE_URL")
    extra_headers: dict[str, str] = {}
    for part in os.environ.get("ANTHROPIC_CUSTOM_HEADERS", "").split(","):
        if ":" in part:
            k, _, v = part.partition(":")
            extra_headers[k.strip()] = v.strip()
    # Portkey gateway requires Bearer auth; ANTHROPIC_API_KEY falls back to x-api-key
    kwargs: dict = {}
    if os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        kwargs["auth_token"] = os.environ["ANTHROPIC_AUTH_TOKEN"]
    else:
        kwargs["api_key"] = os.environ.get("ANTHROPIC_API_KEY", "")
    if base_url:
        kwargs["base_url"] = base_url
    if extra_headers:
        kwargs["default_headers"] = extra_headers
    else:
        kwargs["default_headers"] = {}
    return anthropic.Anthropic(**kwargs)


def _strip_fences(sql: str) -> str:
    """Remove markdown code fences that Claude sometimes adds despite instructions."""
    lines = sql.strip().splitlines()
    if lines and lines[0].startswith("```"):
        lines = lines[1:]
    if lines and lines[-1].strip() == "```":
        lines = lines[:-1]
    return "\n".join(lines).strip()


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/chat", methods=["POST"])
def chat():
    body = request.get_json(force=True, silent=True) or {}
    question = (body.get("question") or "").strip()
    if not question:
        return jsonify({"error": "No question provided"}), 400

    try:
        client = _build_client()
        model = (
            os.environ.get("ANTHROPIC_DEFAULT_HAIKU_MODEL")
            or "claude-haiku-4-5-20251001"
        )

        # Step 1 — translate question to SQL
        sql_resp = client.messages.create(
            model=model,
            max_tokens=512,
            system=_SQL_SYSTEM,
            messages=[{"role": "user", "content": question}],
        )
        sql = _strip_fences(sql_resp.content[0].text)

        # Step 2 — execute SQL against local SQLite
        conn = sqlite3.connect(str(DB_PATH))
        conn.row_factory = sqlite3.Row
        try:
            cur = conn.execute(sql)
            rows = cur.fetchall()
            columns = [d[0] for d in cur.description] if cur.description else []
            result_rows = [dict(zip(columns, row)) for row in rows]
        except sqlite3.Error as exc:
            return jsonify({"answer": f"I had trouble running that query: {exc}", "sql": sql})
        finally:
            conn.close()

        # Step 3 — format results in natural language
        payload = (
            f"User question: {question}\n\n"
            f"SQL query used:\n{sql}\n\n"
            f"Query results ({len(result_rows)} row(s)):\n"
            f"{json.dumps(result_rows, indent=2, default=str)}"
        )
        fmt_resp = client.messages.create(
            model=model,
            max_tokens=350,
            system=_FORMAT_SYSTEM,
            messages=[{"role": "user", "content": payload}],
        )
        answer = fmt_resp.content[0].text.strip()

        return jsonify({"answer": answer, "sql": sql, "row_count": len(result_rows)})

    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 500


_VALID_CATEGORIES = {
    "Coffee", "Dining", "Entertainment", "Groceries", "Health", "Housing",
    "Income", "Insurance", "Inter-account Transfer", "Investments", "Other",
    "PayID Transfer", "Credit Card Payment", "Shopping", "Subscriptions",
    "Transport", "Travel", "Utilities",
}


def _normalize_merchant(desc: str) -> str:
    """Strip ING Visa receipt prefix — 'Visa Purchase - Receipt 12345 | Merchant' → 'Merchant'."""
    if desc and "|" in desc:
        prefix, _, merchant = desc.partition("|")
        if any(k in prefix.lower() for k in ("receipt", "visa", "purchase")):
            return merchant.strip()
    return desc


@app.route("/update-category", methods=["POST"])
def update_category():
    body = request.get_json(force=True, silent=True) or {}
    txn_id = body.get("id")
    new_cat = (body.get("category") or "").strip()

    if not txn_id or not new_cat:
        return jsonify({"error": "id and category are required"}), 400
    if new_cat not in _VALID_CATEGORIES:
        return jsonify({"error": f"Unknown category: {new_cat}"}), 400

    conn = sqlite3.connect(str(DB_PATH))
    try:
        row = conn.execute(
            "SELECT description FROM transactions WHERE id = ?", (txn_id,)
        ).fetchone()
        if not row:
            return jsonify({"error": "Transaction not found"}), 404
        description = row[0]
        normalized = _normalize_merchant(description)

        # Find all transactions from the same merchant (handles ING per-receipt numbering)
        if normalized != description:
            # ING-style: match by the post-pipe merchant portion
            matching = conn.execute(
                "SELECT id, description FROM transactions "
                "WHERE INSTR(description,'|') > 0 "
                "AND TRIM(SUBSTR(description, INSTR(description,'|')+1)) = ?",
                (normalized,),
            ).fetchall()
        else:
            matching = conn.execute(
                "SELECT id, description FROM transactions WHERE description = ?",
                (description,),
            ).fetchall()

        ids = [r[0] for r in matching]
        raw_descriptions = list({r[1] for r in matching})

        placeholders = ",".join("?" * len(ids))
        conn.execute(
            f"UPDATE transactions SET category = ? WHERE id IN ({placeholders})",
            [new_cat, *ids],
        )
        # Cache every raw description variant + the normalized merchant name
        cache_entries = [(d, new_cat) for d in raw_descriptions]
        if normalized not in raw_descriptions:
            cache_entries.append((normalized, new_cat))
        conn.executemany(
            """INSERT INTO category_cache (description, category, updated_at)
               VALUES (?, ?, datetime('now'))
               ON CONFLICT(description) DO UPDATE SET
                   category = excluded.category,
                   updated_at = excluded.updated_at""",
            cache_entries,
        )
        conn.commit()
    except sqlite3.Error as exc:
        return jsonify({"error": str(exc)}), 500
    finally:
        conn.close()

    return jsonify({"ok": True, "id": txn_id, "category": new_cat, "updated": len(ids)})


# ── Config helper ─────────────────────────────────────────────────────────────

def _load_config() -> dict:
    cfg_path = BASE_DIR / "config.yaml"
    if cfg_path.exists():
        with open(cfg_path) as f:
            return yaml.safe_load(f) or {}
    return {}


@app.route("/accounts-config")
def accounts_config():
    cfg = _load_config()
    accounts = [{"name": a["name"], "bank": a["bank"], "format": a.get("format", "csv")}
                for a in cfg.get("accounts", [])]
    return jsonify(accounts)


# ── Transfer linking endpoints ────────────────────────────────────────────────

@app.route("/find-transfer-matches")
def find_transfer_matches():
    txn_id = request.args.get("id", type=int)
    if not txn_id:
        return jsonify({"error": "id required"}), 400

    conn = sqlite3.connect(str(DB_PATH))
    try:
        row = conn.execute(
            "SELECT amount, date, account FROM transactions WHERE id = ?", (txn_id,)
        ).fetchone()
        if not row:
            return jsonify({"error": "Not found"}), 404
        amount, date, account = row

        # Matches: opposite sign, same absolute amount (±$1), within ±4 days, different account
        candidates = conn.execute(
            """SELECT id, date, description, amount, account, bank, category
               FROM transactions
               WHERE ABS(amount + ?) < 1.0
                 AND date BETWEEN date(?, '-4 days') AND date(?, '+4 days')
                 AND id != ?
               ORDER BY ABS(julianday(date) - julianday(?))
               LIMIT 8""",
            (amount, date, date, txn_id, date),
        ).fetchall()
    finally:
        conn.close()

    return jsonify([{
        "id": r[0], "date": r[1], "description": r[2],
        "amount": r[3], "account": r[4], "bank": r[5], "category": r[6],
    } for r in candidates])


@app.route("/link-transfers", methods=["POST"])
def link_transfers():
    body = request.get_json(force=True, silent=True) or {}
    id_a = body.get("id_a")
    id_b = body.get("id_b")
    if not id_a or not id_b:
        return jsonify({"error": "id_a and id_b required"}), 400

    conn = sqlite3.connect(str(DB_PATH))
    try:
        conn.execute(
            "UPDATE transactions SET transfer_peer_id = ?, category = 'Inter-account Transfer' WHERE id = ?",
            (id_b, id_a),
        )
        conn.execute(
            "UPDATE transactions SET transfer_peer_id = ?, category = 'Inter-account Transfer' WHERE id = ?",
            (id_a, id_b),
        )
        conn.commit()
    except sqlite3.Error as exc:
        return jsonify({"error": str(exc)}), 500
    finally:
        conn.close()

    return jsonify({"ok": True, "linked": [id_a, id_b]})


# ── Web file upload endpoint ──────────────────────────────────────────────────

_ALLOWED_EXTS = {".csv", ".pdf"}
_MAX_UPLOAD_MB = 20


@app.route("/upload-statement", methods=["POST"])
def upload_statement():
    f = request.files.get("file")
    account_name = (request.form.get("account") or "").strip()

    if not f or not account_name:
        return jsonify({"error": "file and account are required"}), 400

    suffix = Path(f.filename).suffix.lower()
    if suffix not in _ALLOWED_EXTS:
        return jsonify({"error": f"Only .csv and .pdf files are accepted (got {suffix})"}), 400

    cfg = _load_config()
    account_cfg = next((a for a in cfg.get("accounts", []) if a["name"] == account_name), None)
    if not account_cfg:
        return jsonify({"error": f"Unknown account: {account_name}"}), 400

    # Save to imports/{bank}/ preserving original filename
    dest_dir = BASE_DIR / "data" / "imports" / account_cfg["bank"]
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / secure_filename(f.filename or f"upload{suffix}")
    if f.content_length and f.content_length > _MAX_UPLOAD_MB * 1024 * 1024:
        return jsonify({"error": f"File too large (max {_MAX_UPLOAD_MB} MB)"}), 400
    f.save(str(dest))

    try:
        from parsers import csv_parser, pdf_parser
        from processors.categorizer import categorise
        from utils.storage import init_db, upsert_transactions

        client = _build_client()
        model = os.environ.get("ANTHROPIC_DEFAULT_HAIKU_MODEL") or cfg.get("anthropic_model", "claude-haiku-4-5")

        init_db(str(DB_PATH))
        fmt = account_cfg.get("format", "csv")
        if fmt == "csv":
            raw = csv_parser.parse(str(dest), account_cfg.get("columns", {}))
        else:
            raw = pdf_parser.parse(str(dest), client)

        for t in raw:
            t["account"] = account_cfg["name"]
            t["bank"] = account_cfg["bank"]
            t["month"] = t["date"][:7]

        if not raw:
            return jsonify({"ok": True, "imported": 0, "months": []})

        categorised = categorise(raw, client, model, str(DB_PATH))
        upsert_transactions(str(DB_PATH), categorised)

        months = sorted({t["month"] for t in categorised})
        return jsonify({"ok": True, "imported": len(categorised), "months": months})

    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 500


# ── Screenshot parsing endpoints ──────────────────────────────────────────────

_SCREENSHOT_PROMPT = (
    "Extract every financial transaction visible in this bank statement screenshot. "
    "Return a JSON array only — no markdown, no explanation, no text outside the JSON. "
    "Each object must have exactly these keys:\n"
    '  "date": "YYYY-MM-DD",\n'
    '  "description": "<merchant or narration text>",\n'
    '  "amount": <number — negative for debit/money out, positive for credit/money in>,\n'
    '  "balance": <number or null if not shown>\n'
    "If you cannot determine the year, use the current year. "
    "Ignore header rows, summary rows, and opening/closing balance lines."
)


@app.route("/parse-screenshot", methods=["POST"])
def parse_screenshot():
    f = request.files.get("file")
    if not f:
        return jsonify({"error": "file required"}), 400

    suffix = f.filename.rsplit(".", 1)[-1].lower() if "." in (f.filename or "") else "png"
    media_type_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                      "gif": "image/gif", "webp": "image/webp"}
    media_type = media_type_map.get(suffix, "image/png")

    img_bytes = f.read()
    if len(img_bytes) > _MAX_UPLOAD_MB * 1024 * 1024:
        return jsonify({"error": f"Image too large (max {_MAX_UPLOAD_MB} MB)"}), 400

    try:
        client = _build_client()
        # Use Sonnet for vision (Haiku vision quality is lower)
        model = os.environ.get("ANTHROPIC_DEFAULT_SONNET_MODEL", "claude-sonnet-4-6")

        resp = client.messages.create(
            model=model,
            max_tokens=2048,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": media_type,
                            "data": base64.standard_b64encode(img_bytes).decode(),
                        },
                    },
                    {"type": "text", "text": _SCREENSHOT_PROMPT},
                ],
            }],
        )
        text = resp.content[0].text.strip()
        # Strip any accidental markdown fences
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        transactions = json.loads(text)
        return jsonify({"ok": True, "transactions": transactions})

    except json.JSONDecodeError as exc:
        return jsonify({"error": f"Could not parse Claude response as JSON: {exc}"}), 500
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 500


@app.route("/confirm-screenshot-import", methods=["POST"])
def confirm_screenshot_import():
    body = request.get_json(force=True, silent=True) or {}
    raw = body.get("transactions", [])
    account_name = (body.get("account") or "").strip()

    if not raw or not account_name:
        return jsonify({"error": "transactions and account are required"}), 400

    cfg = _load_config()
    account_cfg = next((a for a in cfg.get("accounts", []) if a["name"] == account_name), None)
    if not account_cfg:
        return jsonify({"error": f"Unknown account: {account_name}"}), 400

    try:
        from processors.categorizer import categorise
        from utils.storage import init_db, upsert_transactions

        client = _build_client()
        model = os.environ.get("ANTHROPIC_DEFAULT_HAIKU_MODEL") or cfg.get("anthropic_model", "claude-haiku-4-5")

        init_db(str(DB_PATH))
        for t in raw:
            t["account"] = account_cfg["name"]
            t["bank"] = account_cfg["bank"]
            t["month"] = t["date"][:7]
            t.setdefault("balance", None)

        categorised = categorise(raw, client, model, str(DB_PATH))
        upsert_transactions(str(DB_PATH), categorised)

        months = sorted({t["month"] for t in categorised})
        return jsonify({"ok": True, "imported": len(categorised), "months": months})

    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 500


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_react(path: str):
    """Serve React SPA for any route not handled above. Falls back to dashboard.html during migration."""
    dist = BASE_DIR / "frontend" / "dist"
    if dist.exists():
        target = dist / path
        if path and target.exists() and target.is_file():
            return send_from_directory(str(dist), path)
        return send_from_directory(str(dist), "index.html")
    # Migration fallback: serve old dashboard while React is being built
    report = REPORTS_DIR / "dashboard.html"
    if report.exists():
        return send_file(str(report))
    return (
        "<h2>Dashboard not ready</h2>"
        "<p>Run <code>python main.py</code> first, then restart the server.</p>",
        404,
    )


# ── Entry point ───────────────────────────────────────────────────────────────

def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Finance Tracker server with chatbot")
    parser.add_argument("--month", default=None, help="Month to process (YYYY-MM)")
    parser.add_argument("--port", type=int, default=5001, help="HTTP port (default 5001)")
    parser.add_argument(
        "--skip-process",
        action="store_true",
        help="Skip transaction processing; just serve the existing dashboard",
    )
    args = parser.parse_args()

    if not args.skip_process:
        cmd = [sys.executable, str(BASE_DIR / "main.py"), "--no-open"]
        if args.month:
            cmd += ["--month", args.month]
        result = subprocess.run(cmd, cwd=str(BASE_DIR))
        if result.returncode != 0:
            sys.exit(result.returncode)

    url = f"http://localhost:{args.port}"
    print(f"\n{'─'*52}")
    print(f"  Finance Tracker  ·  {url}")
    print(f"  Chatbot ready   ·  {url}/chat")
    print(f"  Press Ctrl+C to stop")
    print(f"{'─'*52}\n")

    # Open browser after a short delay so Flask is ready
    def _open():
        import time
        time.sleep(0.9)
        webbrowser.open(url)

    threading.Thread(target=_open, daemon=True).start()
    app.run(host="127.0.0.1", port=args.port, debug=False)


if __name__ == "__main__":
    main()
