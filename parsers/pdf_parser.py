import base64
import io
import json
import re
import pdfplumber
from dateutil import parser as dparser

# ING: "DD Mon YYYY  Description  [-]$amount  $balance"
_ING_LINE_RE = re.compile(
    r'^(\d{2} [A-Z][a-z]{2} \d{4})\s+(.+?)\s+(-?\$[\d,]+\.\d{2})\s+(\$[\d,]+\.\d{2})\s*$'
)
# ING quarterly: "DD/MM/YYYY  Description  [-]amount  balance"  (no $ signs, multi-line desc)
_ING_QUARTERLY_RE = re.compile(
    r'^(\d{2}/\d{2}/\d{4})\s+(.+?)\s+(-?[\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$'
)
# NAB quarterly: "DD Mon YY  Particulars  $amount  $balance CR"
_NAB_LINE_RE = re.compile(
    r'^(\d{2} [A-Z][a-z]{2} \d{2})\s+(.+?)\s+(\$[\d,]+\.\d{2})\s+(\$[\d,]+\.\d{2})\s*CR\s*$',
    re.IGNORECASE,
)
# NAB interim/monthly: "DD Mon YYYY  Particulars  $amount  $balance" (4-digit year, no CR)
_NAB_INTERIM_RE = re.compile(
    r'^(\d{2} [A-Z][a-z]{2} \d{4})\s+(.+?)\s+(\$[\d,]+\.\d{2})\s+(\$[\d,]+\.\d{2})\s*$',
    re.IGNORECASE,
)
# ANZ CC: "DD/MM/YYYY DD/MM/YYYY CARD_LAST4 DESCRIPTION $AMOUNT $BALANCE"
_ANZ_CC_LINE_RE = re.compile(
    r'^(\d{2}/\d{2}/\d{4})\s+(\d{2}/\d{2}/\d{4})\s+\d{4}\s+(.+?)\s+\$([\d,]+\.\d{2})\s+\$([\d,]+\.\d{2})\s*$'
)
# CommBank PDF: transaction end line — ends with AMOUNT BALANCE CR (no preceding $ signs)
_CB_END_RE = re.compile(r'^(.*?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*CR\s*$')
# CommBank PDF: transaction start — begins with DDMon (2-digit day + 3-letter month abbreviation)
_CB_START_RE = re.compile(
    r'^(\d{2})(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s*(.*)',
    re.IGNORECASE
)
_CB_MONTHS = {m: i+1 for i, m in enumerate(
    ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"]
)}


def parse(filepath: str, client) -> list[dict]:
    """
    Parse a bank/credit card PDF statement.
    All passes 1-6 are local (pdfplumber + regex) — zero API cost.
    Pass 7: Claude vision fallback — only for scanned/unreadable PDFs.
    """
    rows = _extract_with_pdfplumber(filepath)
    if rows:
        return rows
    rows = _extract_with_text(filepath)              # ING monthly: DD Mon YYYY $amount $balance
    if rows:
        return rows
    rows = _extract_ing_quarterly_text(filepath)     # ING quarterly: DD/MM/YYYY amount balance (no $)
    if rows:
        return rows
    rows = _extract_nab_text(filepath)               # NAB: DD Mon YY $amount $balance CR
    if rows:
        return rows
    rows = _extract_anz_cc_text(filepath)            # ANZ CC: DD/MM/YYYY DD/MM/YYYY CARD DESC $amount $balance
    if rows:
        return rows
    rows = _extract_commbank_pdf_text(filepath)      # CommBank offset/transaction: DDMon ... NNNNCR multi-line
    if rows:
        return rows
    print(f"    pdfplumber found no tables — falling back to Claude vision for {filepath}")
    return _extract_with_claude_vision(filepath, client)


def _extract_with_text(filepath: str) -> list[dict]:
    """Parse PDFs where each transaction is a single formatted text line (e.g. ING)."""
    rows = []
    with pdfplumber.open(filepath) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            for line in text.splitlines():
                m = _ING_LINE_RE.match(line.strip())
                if not m:
                    continue
                date_raw, desc, txn_amount_raw, balance_raw = m.groups()
                try:
                    date_str = dparser.parse(date_raw, dayfirst=True).strftime("%Y-%m-%d")
                except Exception:
                    continue
                rows.append({
                    "date": date_str,
                    "description": desc.strip(),
                    "amount": round(_to_float(txn_amount_raw), 2),
                    "balance": _to_float(balance_raw),
                })
    return rows


def _extract_ing_quarterly_text(filepath: str) -> list[dict]:
    """Parse ING quarterly statements.

    Format: DD/MM/YYYY  Description  [-]amount  balance  (no $ signs)
    Transactions may span multiple lines; the first continuation line is typically
    the merchant name and is appended to the description.
    """
    rows = []
    with pdfplumber.open(filepath) as pdf:
        pending = None  # (date_str, desc, amount, balance)
        for page in pdf.pages:
            text = page.extract_text() or ""
            for line in text.splitlines():
                m = _ING_QUARTERLY_RE.match(line.strip())
                if m:
                    # Flush previous pending row
                    if pending:
                        rows.append(pending)
                    date_raw, desc, amount_raw, balance_raw = m.groups()
                    try:
                        date_str = dparser.parse(date_raw, dayfirst=True).strftime("%Y-%m-%d")
                    except Exception:
                        pending = None
                        continue
                    pending = {
                        "date": date_str,
                        "description": desc.strip(),
                        "amount": round(_to_float(amount_raw), 2),
                        "balance": _to_float(balance_raw),
                    }
                elif pending is not None:
                    # First continuation line after a transaction is typically the merchant name
                    stripped = line.strip()
                    # Skip lines that are clearly metadata (e.g. "Date 31/12/25 Card 9565")
                    if stripped and not stripped.lower().startswith("date ") and not stripped.lower().startswith("transactions"):
                        pending["description"] = f"{pending['description']} | {stripped}"
                        pending = {**pending}  # snapshot so next line won't re-append
                        # After appending one continuation, stop looking for more for this txn
                        rows.append(pending)
                        pending = None
        if pending:
            rows.append(pending)
    return rows


def _extract_nab_text(filepath: str) -> list[dict]:
    """Parse NAB PDFs: quarterly (DD Mon YY $amt $bal CR) and interim (DD Mon YYYY $amt $bal).
    Sign is derived from balance delta.
    """
    rows = []
    prev_balance = None
    with pdfplumber.open(filepath) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            for line in text.splitlines():
                m = _NAB_LINE_RE.match(line.strip()) or _NAB_INTERIM_RE.match(line.strip())
                if not m:
                    continue
                date_raw, desc, amount_raw, balance_raw = m.groups()
                try:
                    date_str = dparser.parse(date_raw, dayfirst=True).strftime("%Y-%m-%d")
                except Exception:
                    continue
                raw_amt = _to_float(amount_raw)
                balance = _to_float(balance_raw)
                if prev_balance is not None:
                    # balance went up → credit (+), down → debit (-)
                    amount = round(balance - prev_balance, 2)
                    # sanity-check magnitude matches; if not, trust raw_amt with inferred sign
                    if abs(abs(amount) - raw_amt) > 0.02:
                        amount = raw_amt if balance >= prev_balance else -raw_amt
                else:
                    # first transaction on first page — we can't compute delta; skip sign assignment
                    amount = raw_amt  # will be corrected on next iteration
                prev_balance = balance
                rows.append({
                    "date": date_str,
                    "description": desc.strip(),
                    "amount": round(amount, 2),
                    "balance": balance,
                })
    return rows


def _extract_anz_cc_text(filepath: str) -> list[dict]:
    """ANZ credit card: each line is PROCESSED_DATE TXN_DATE CARD_DIGITS DESCRIPTION $AMOUNT $BALANCE."""
    rows = []
    with pdfplumber.open(filepath) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            for line in text.splitlines():
                m = _ANZ_CC_LINE_RE.match(line.strip())
                if not m:
                    continue
                _proc_date, txn_date_raw, desc, amount_raw, balance_raw = m.groups()
                try:
                    date_str = dparser.parse(txn_date_raw, dayfirst=True).strftime("%Y-%m-%d")
                except Exception:
                    continue
                rows.append({
                    "date": date_str,
                    "description": desc.strip(),
                    "amount": round(_to_float(amount_raw), 2),
                    "balance": _to_float(balance_raw),
                })
    if not rows:
        return rows

    # CC statement: balance increases on a charge, decreases on a payment.
    # Infer sign from balance delta; first row has opening balance = 0 (standard CC).
    prev_balance = 0.0
    for row in rows:
        delta = round(row["balance"] - prev_balance, 2)
        if delta > 0:  # balance went up → charge (debit, negative in our system)
            row["amount"] = -row["amount"]
        # if delta <= 0 it's a payment/credit; leave positive
        prev_balance = row["balance"]
    return rows


def _detect_cb_year(lines: list[str]) -> int:
    """Extract the statement start year from any CommBank PDF format.

    Tries in order:
    1. Year fused before OPENINGBALANCE (quarterly: '01Oct 2025OPENINGBALANCE')
    2. Any 4-digit year on the same line as OPENINGBALANCE
    3. First plausible 4-digit year in the first 40 lines (header area)
    4. Current calendar year as last resort
    """
    from datetime import datetime
    for line in lines:
        if 'OPENINGBALANCE' in line.upper():
            m = re.search(r'(20\d{2})', line)   # \b fails when year is fused to a word e.g. 2025OPENINGBALANCE
            if m:
                return int(m.group(1))
    for line in lines[:40]:
        m = re.search(r'(20\d{2})', line)
        if m:
            return int(m.group(1))
    return datetime.now().year


def _extract_commbank_pdf_text(filepath: str) -> list[dict]:
    """CommBank transaction/offset account PDF.

    Transactions start with a DDMon date prefix and end on the line whose last two
    tokens are AMOUNT BALANCE followed immediately by 'CR' (no dollar sign).
    A single transaction may span 1, 2, or 3 text lines across page breaks.
    Sign is determined from the running balance delta.
    """
    # Collect every line from every page upfront (handles page-spanning transactions)
    all_lines: list[str] = []
    with pdfplumber.open(filepath) as pdf:
        for page in pdf.pages:
            all_lines.extend((page.extract_text() or "").splitlines())

    # Extract opening balance and starting year
    opening_balance: float | None = None
    year_base: int = _detect_cb_year(all_lines)
    for line in all_lines:
        if re.search(r'OPENINGBALANCE', line, re.IGNORECASE):
            m_ob = re.search(r'([\d,]+\.\d{2})CR', line, re.IGNORECASE)
            if m_ob:
                opening_balance = _to_float(m_ob.group(1))
            break

    # Lines to skip: page headers, barcode rows, balance lines, column headers
    _skip = re.compile(
        r'OPENINGBALANCE|CLOSINGBALANCE|^Statement\d|^AccountNumber|'
        r'^Date\s+Transaction|^Openingbalance|^\d{2}\.\d{2}\.\d{2}VO\.',
        re.IGNORECASE
    )

    # Parse transactions into blocks: (day, month_num, desc_parts, raw_amount, balance)
    blocks: list[tuple] = []
    current: dict | None = None   # {day, month_num, desc_parts}
    prev_month: int | None = None
    year_offset = 0

    for raw_line in all_lines:
        line = raw_line.strip()
        if not line or _skip.search(line):
            continue

        m_start = _CB_START_RE.match(line)
        m_end = _CB_END_RE.match(line)

        if m_start:
            day = int(m_start.group(1))
            month_num = _CB_MONTHS[m_start.group(2).lower()]
            rest = m_start.group(3).strip()

            # Year rollover: e.g. Dec→Jan
            if prev_month is not None and month_num < prev_month and (prev_month - month_num) > 2:
                year_offset += 1
            prev_month = month_num

            if m_end:
                # Single-line transaction: date prefix + description + amount + balance all on one line
                desc = re.sub(r'^\d{2}[A-Za-z]{3}\s*', '', m_end.group(1)).strip()
                blocks.append((day, month_num, [desc],
                               _to_float(m_end.group(2)), _to_float(m_end.group(3)),
                               year_offset))
                current = None
            else:
                current = {"day": day, "month_num": month_num,
                           "desc_parts": [rest], "year_offset": year_offset}

        elif current is not None:
            if m_end:
                if m_end.group(1):
                    current["desc_parts"].append(m_end.group(1).strip())
                blocks.append((current["day"], current["month_num"], current["desc_parts"],
                               _to_float(m_end.group(2)), _to_float(m_end.group(3)),
                               current["year_offset"]))
                current = None
            else:
                # Middle continuation line
                if line:
                    current["desc_parts"].append(line)

    if not blocks:
        return []

    # Build rows with sign determined from balance delta
    rows = []
    prev_bal = opening_balance if opening_balance is not None else None

    for day, month_num, desc_parts, raw_amount, balance, yr_off in blocks:
        date_str = f"{year_base + yr_off}-{month_num:02d}-{day:02d}"
        desc = " ".join(p for p in desc_parts if p)

        if prev_bal is not None:
            delta = round(balance - prev_bal, 2)
            if abs(delta - raw_amount) < 0.02:
                signed = raw_amount       # credit: balance went up
            elif abs(delta + raw_amount) < 0.02:
                signed = -raw_amount      # debit: balance went down
            else:
                signed = delta            # fallback: use delta directly
        else:
            signed = raw_amount           # first row, no prior balance

        prev_bal = balance
        rows.append({"date": date_str, "description": desc,
                     "amount": round(signed, 2), "balance": balance})
    return rows


def _extract_with_pdfplumber(filepath: str) -> list[dict]:
    rows = []
    with pdfplumber.open(filepath) as pdf:
        for page in pdf.pages:
            table = page.extract_table()
            if not table or len(table) < 2:
                continue

            header = [str(h).strip().lower() if h else "" for h in table[0]]
            date_col = _find_col(header, ["date", "transaction date", "posted"])
            desc_col = _find_col(header, ["description", "details", "transaction", "narrative", "particulars"])
            debit_col = _find_col(header, ["debit", "withdrawal", "payment", "charge"])
            credit_col = _find_col(header, ["credit", "deposit", "payment received"])
            amount_col = _find_col(header, ["amount"]) if debit_col is None else None
            balance_col = _find_col(header, ["balance", "closing"])

            if date_col is None or desc_col is None:
                continue

            for row in table[1:]:
                if not row or not row[date_col] or not str(row[date_col]).strip():
                    continue
                try:
                    date_str = dparser.parse(str(row[date_col]).strip(), dayfirst=True).strftime("%Y-%m-%d")
                except Exception:
                    continue

                if amount_col is not None:
                    amount = _to_float(row[amount_col])
                else:
                    debit = _to_float(row[debit_col] if debit_col is not None else None)
                    credit = _to_float(row[credit_col] if credit_col is not None else None)
                    # ING stores withdrawals as negative values; avoid double-negation
                    amount = credit + debit if debit < 0 else credit - debit

                rows.append({
                    "date": date_str,
                    "description": str(row[desc_col]).strip(),
                    "amount": round(amount, 2),
                    "balance": _to_float(row[balance_col]) if balance_col is not None else None,
                })

    return rows


def _extract_with_claude_vision(filepath: str, client) -> list[dict]:
    """Send each PDF page as an image to Claude and ask it to extract transactions as JSON."""
    import os
    from pdf2image import convert_from_path

    vision_model = (
        os.environ.get("ANTHROPIC_DEFAULT_HAIKU_MODEL")
        or "claude-haiku-4-5-20251001"
    )
    images = convert_from_path(filepath, dpi=150)
    rows = []

    for page_num, img in enumerate(images, 1):
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        img_b64 = base64.standard_b64encode(buf.getvalue()).decode()

        resp = client.messages.create(
            model=vision_model,
            max_tokens=4096,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {"type": "base64", "media_type": "image/jpeg", "data": img_b64},
                    },
                    {
                        "type": "text",
                        "text": (
                            "Extract all transactions visible on this bank or credit card statement page. "
                            "Return ONLY a JSON array of objects with these exact keys:\n"
                            "  date (string, YYYY-MM-DD format)\n"
                            "  description (string)\n"
                            "  amount (float: negative for debits/charges, positive for credits/payments received)\n"
                            "  balance (float or null)\n"
                            "Skip header rows, totals, summaries, and non-transaction text. "
                            "If no transactions appear on this page, return []."
                        ),
                    },
                ],
            }],
        )

        text = resp.content[0].text.strip()
        # Strip markdown code fences if Claude wrapped the JSON
        if "```" in text:
            parts = text.split("```")
            text = parts[1] if len(parts) > 1 else text
            if text.startswith("json"):
                text = text[4:]

        try:
            page_rows = json.loads(text.strip())
            if isinstance(page_rows, list):
                rows.extend(page_rows)
        except json.JSONDecodeError:
            print(f"    Warning: could not parse Claude vision response for page {page_num}")

    return rows


def _find_col(headers: list[str], candidates: list[str]) -> int | None:
    for i, h in enumerate(headers):
        if any(c in h for c in candidates):
            return i
    return None


def _to_float(val) -> float:
    if val is None:
        return 0.0
    # strip currency symbols, thousands separators, and NAB's CR/DR balance suffix
    s = re.sub(r'\s*(CR|DR)\s*$', '', str(val), flags=re.IGNORECASE)
    s = s.replace(',', '').replace('$', '').strip()
    if not s or s in ('-', '\u2013'):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0
