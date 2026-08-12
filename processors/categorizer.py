import json
import re

from utils.storage import load_category_cache, save_category_cache

_SYSTEM_PROMPT = """You are a financial transaction categoriser for an Australian personal bank account.
Classify each transaction description into exactly one of these categories:

Income, Housing, Groceries, Dining, Transport, Travel, Entertainment, Shopping,
Health, Utilities, Subscriptions, Insurance, Investments, Inter-account Transfer,
PayID Transfer, Credit Card Payment, Other

Classification rules:
- Salary, wages, payroll, Centrelink → Income
- Rent, mortgage, strata, body corporate → Housing
- Woolworths, Coles, Aldi, IGA, Harris Farm, supermarkets → Groceries
- Restaurants, cafes, takeaway, McDonald's, UberEats, DoorDash, Menulog → Dining
- Opal card, petrol, BP, Shell, Caltex, parking, Uber, taxi, bus, train, toll → Transport
- Flights, Qantas, Virgin, Jetstar, hotels, Airbnb, Booking.com, travel → Travel
- Cinema, Event Cinemas, Netflix, Spotify, Apple TV, gaming → Entertainment
- Online shopping, Amazon, eBay, clothing, JB Hi-Fi, Harvey Norman, IKEA → Shopping
- Doctor, GP, pharmacy, Chemist Warehouse, dentist, hospital, pathology → Health
- AGL, Origin, Sydney Water, NBN, Optus, Telstra, Vodafone → Utilities
- Adobe, Microsoft 365, iCloud, gym membership (recurring) → Subscriptions
- NRMA, insurance premium, life insurance → Insurance
- CommSec, Vanguard, ETF, crypto, share purchase, term deposit, managed fund → Investments
- Transfer between own accounts (same person different bank) → Inter-account Transfer
- Personal payment to another individual via PayID (shows as a person's name, initial+surname, or known contact) → PayID Transfer
- Credit card bill payment (pay off card balance) → Credit Card Payment

Return ONLY a valid JSON array with one object per input transaction.
Each object must have exactly these keys: description (string), category (string).
Do not include explanations, markdown, or any text outside the JSON array."""

# ---------------------------------------------------------------------------
# Free local rule engine — no API tokens spent
# Each entry: (compiled regex, category string)
# Ordered most-specific first.
# ---------------------------------------------------------------------------
_RULES: list[tuple[re.Pattern, str]] = [
    # Income
    (re.compile(r"salary|payroll|payslip|wages?\b|centrelink|staff.depart|employer.pay", re.I), "Income"),

    # Housing
    (re.compile(r"rent\b|mortgage|strata|body.corp|real.estate|property.mgmt", re.I), "Housing"),

    # Groceries
    (re.compile(r"woolworths|coles\b|aldi\b|iga\b|harris.farm|costco|foodworks|drakes|supa.iga|fresh.food", re.I), "Groceries"),

    # Dining
    (re.compile(r"restaurant|cafe\b|coffee|mcdonald|hungry.jack|kfc\b|subway\b|domino|pizza|ubereats|uber.eats|doordash|menulog|deliveroo|bakery|starbucks|gloria.jean|sushi|noodle|thai|vietnamese|kebab|fish.&.chip|milk.bar|canteen", re.I), "Dining"),

    # Transport
    (re.compile(r"opal\b|transport.nsw|sydney.trains|bus\b|toll\b|e-toll|linkt|uber\b(?!.?eat)|taxi|cab\b|petrol|caltex|shell\b|bp\b|7.eleven|ampol|parking|wilson.park|care.park|secure.park|auto.fuel|carpark", re.I), "Transport"),

    # Travel
    (re.compile(r"qantas|virgin.australia|jetstar|emirates|airbnb|booking\.com|expedia|hotels?\.com|trivago|wotif|agoda|flight|airport|international.atm|intl.atmpurchase", re.I), "Travel"),

    # Entertainment
    (re.compile(r"netflix|stan\b|disney\+?|binge\b|foxtel|paramount\+?|spotify|apple.music|amazon.music|youtube.premium|playstation|nintendo|xbox|steam\b|epic.games|cinema|event.cinemas|hoyts|reading.cinemas|village.cinema|google.play|apple.store|app.store", re.I), "Entertainment"),

    # Shopping
    (re.compile(r"amazon|ebay|kmart\b|target\b|big.w|myer\b|david.jones|jb.hi.fi|harvey.norm|officework|bunnings|ikea|uniqlo|h&m\b|zara\b|cotton.on|the.iconic|asos\b|rebel.sport|anaconda|bcf\b|spotlight\b|babyme|baby.bunting", re.I), "Shopping"),

    # Health
    (re.compile(r"chemist.warehouse|priceline|pharmacy|chemist\b|doctor|gp\b|medical.centre|pathology|radiology|dentist|dental|optom|physio|chiro|hospital|medibank|bupa\b|hcf\b|ahm\b|nib\b(?!.?bank)", re.I), "Health"),

    # Utilities
    (re.compile(r"agl\b|origin.energy|energy.aust|endeavour.energy|ausgrid|sydney.water|yarra.valley|water.corp|optus|telstra|vodafone|tpg\b|aussie.broadband|iinet|nbn\b|internode", re.I), "Utilities"),

    # Subscriptions (recurring digital services + gym)
    (re.compile(r"adobe\b|microsoft.365|office.365|icloud|google.one|google.storage|dropbox|canva\b|1password|lastpass|apple.one|anytime.fitness|fitness.first|goodlife|f45\b|gym\b", re.I), "Subscriptions"),

    # Insurance
    (re.compile(r"nrma\b|allianz|suncorp|aami\b|budget.direct|real.insur|qbe\b|zurich\b|insurance.prem|life.insur|car.insur|home.insur|income.prot", re.I), "Insurance"),

    # Investments
    (re.compile(r"commsec|nabtrade|stake\b|superhero\b|betashares|vanguard|spaceship\b|raiz\b|comsec|etf\b|share.purchase|term.deposit|managed.fund|crypto|bitcoin|ethereum|coin", re.I), "Investments"),

    # Inter-account Transfer
    (re.compile(r"osko\b|pay.?id|transfer\b|tfr\b|internal.transfer|osko.deposit|osko.payment|bpay.biller\b", re.I), "Inter-account Transfer"),

    # Credit Card Payment
    (re.compile(r"credit.card.pay|card.payment|mastercard.pay|visa.pay|amex.pay|card.bill", re.I), "Credit Card Payment"),

    # Insurance — OVHC/OSHC (student/visitor health cover), general patterns
    (re.compile(r"ovhc|oshc|bupa.health|medibank.priv|ahm.health|nib.health|health.insur|visitor.health|overseas.health", re.I), "Insurance"),

    # Utilities — council rates/fees (bank often truncates "council" → "counci")
    (re.compile(r"city.?counci|shire.?counci|counci.rates?|rockhampton.regional|water.rates?|stormwater|waste.service", re.I), "Utilities"),

    # Transport — government motor registry, tolls, licences
    (re.compile(r"service.nsw|service.vic|service.qld|vicroads|transport.for.nsw|rego\b|motor.registry|driver.licen", re.I), "Transport"),

    # Income — tax refunds, government credits, cricket umpire fees
    (re.compile(r"tax.refund|gst.refund|tourist.refund|ato.refund|gov.payment|government.payment|umpire.fee", re.I), "Income"),

    # Dining — food court stall codes like "GJ06" (anywhere in description), food courts
    (re.compile(r"\bgj\d{2}\b|food.court|foodcourt", re.I), "Dining"),

    # Entertainment — sport/recreation/cricket nets
    (re.compile(r"cricket.nets?|sport.centre|recreation.cent|leisure.cent|gym.nets?", re.I), "Entertainment"),

    # Own-name transfers: ING quarterly PDF shows raw sender name (no "Osko Deposit" prefix);
    # spouse transfers tagged with PayID reference "HUBBY"
    (re.compile(r"\bmr\s+hardik\b|\bmrs?\s+upasana\b|\bhubby\b", re.I), "Inter-account Transfer"),

    # CommBank offset PDF: pdfplumber joins column text without spaces, producing
    # fused words like "DirectCredit412062" or "Transfertoxx0956NetBank"
    (re.compile(r"directcredit|direct.credit\d", re.I), "Income"),
    (re.compile(r"loanrepayment|lnrepay\d", re.I), "Housing"),
    (re.compile(r"transfertoxx|fasttransferfrom|fasttransfer", re.I), "Inter-account Transfer"),

    # PayID Transfer — personal payments to other individuals.
    # Pattern 1: single initial + surname (e.g. "p raina", "P GUDALA", "S KHATTAR")
    (re.compile(r"^[a-z]\s+[a-z]{3,}$", re.I), "PayID Transfer"),
    # Pattern 2: known names that appear without corporate suffix
    (re.compile(r"\bnitin\s+saini\b|\bp\s+gudala\b|\bshree\s+swaminarayan\b|\bs\s+khattar\b|\bpratikkumar\s+patel\b", re.I), "PayID Transfer"),
]


def _apply_rules(description: str) -> str | None:
    """Return a category if any local rule matches, else None (→ needs API)."""
    for pattern, category in _RULES:
        if pattern.search(description):
            return category
    return None


# Each output item ≈ 80 chars → 50 items ≈ 4000 chars ≈ ~1500 tokens, well within 8192
_BATCH_SIZE = 50
_MAX_TOKENS = 8192


def categorise(transactions: list[dict], client, model: str, db_path: str) -> list[dict]:
    """Categorise transactions — rules first (free), then cache, then API as last resort."""
    cache = load_category_cache(db_path)

    unique_descs = list({
        t["description"] for t in transactions
        if t.get("description", "").strip()
    })

    # Pass 1: apply local rules — completely free, no tokens spent
    rule_hits: dict[str, str] = {}
    needs_lookup: list[str] = []
    for desc in unique_descs:
        if desc in cache:
            continue  # cache wins
        cat = _apply_rules(desc)
        if cat:
            rule_hits[desc] = cat
        else:
            needs_lookup.append(desc)

    cache_hits = len(unique_descs) - len(needs_lookup) - len(rule_hits)
    if cache_hits > 0:
        print(f"    {cache_hits} description(s) from cache (free).")
    if rule_hits:
        print(f"    {len(rule_hits)} description(s) matched local rules (free).")
    if not needs_lookup:
        print("    Zero API calls needed.")

    # Pass 2: API only for descriptions that neither cache nor rules could handle
    newly_categorized: dict[str, str] = {}
    if needs_lookup:
        total_batches = (len(needs_lookup) - 1) // _BATCH_SIZE + 1
        for i in range(0, len(needs_lookup), _BATCH_SIZE):
            batch = needs_lookup[i:i + _BATCH_SIZE]
            batch_num = i // _BATCH_SIZE + 1
            print(f"    API call: batch {batch_num}/{total_batches} ({len(batch)} descriptions)...")
            newly_categorized.update(_call_api(batch, client, model))

        # Only cache confident categories; leave "Other" uncached so future runs can re-try
        save_category_cache(db_path, {k: v for k, v in newly_categorized.items() if v != "Other"})

    # Persist rule hits (but not "Other" — we want to re-try those as rules improve)
    save_category_cache(db_path, {k: v for k, v in rule_hits.items() if v != "Other"})

    cache.update(rule_hits)
    cache.update(newly_categorized)

    for t in transactions:
        t["category"] = cache.get(t.get("description", ""), "Other")

    return transactions


def _call_api(descriptions: list[str], client, model: str) -> dict[str, str]:
    payload = json.dumps([{"description": d} for d in descriptions], ensure_ascii=False)

    resp = client.messages.create(
        model=model,
        max_tokens=_MAX_TOKENS,
        system=_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": payload}],
    )

    text = resp.content[0].text.strip()
    if "```" in text:
        parts = text.split("```")
        text = parts[1] if len(parts) > 1 else text
        if text.startswith("json"):
            text = text[4:]

    try:
        items = json.loads(text.strip())
        return {
            item["description"]: item["category"]
            for item in items
            if "description" in item and "category" in item
        }
    except (json.JSONDecodeError, KeyError, TypeError):
        print(f"    Warning: could not parse API response for batch of {len(descriptions)}; defaulting to Other")
        return {d: "Other" for d in descriptions}
