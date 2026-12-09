"""Bank statement import: CSV or Excel from any bank.

1. `preview()` reads the file, finds the header row (banks put a few lines of account info
   before the table) and guesses which column is the date, the concept and the amount.
2. The app shows the guess; the user fixes it if needed.
3. `commit()` turns the rows into movements: auto-category, and duplicates skipped, so
   importing the same statement twice adds nothing.
"""

import csv
import hashlib
import io
import re
import unicodedata
from datetime import date, datetime, timedelta

import pandas as pd

from src.finance import service
from src.finance.service import FinanceError
from src.storage import finance as repo

MAX_ROWS = 5000
HEADER_WORDS = ("fecha", "concepto", "importe", "descripcion", "movimiento", "cargo", "abono", "saldo",
                "detalle", "operacion", "valor", "cantidad", "debe", "haber")


def _fold(text):
    return unicodedata.normalize("NFD", str(text)).encode("ascii", "ignore").decode().lower().strip()


def _read(content, filename):
    name = filename.lower()
    if name.endswith((".xlsx", ".xlsm")):
        df = pd.read_excel(io.BytesIO(content), header=None, dtype=object)
        return [[("" if pd.isna(v) else v) for v in row] for row in df.itertuples(index=False)]
    if name.endswith(".xls"):
        raise FinanceError("Formato .xls antiguo: ábrelo en Excel y guárdalo como .xlsx o CSV.")
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=";,\t|")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ";" if text.count(";") > text.count(",") else ","
    return [row for row in csv.reader(io.StringIO(text), delimiter=delimiter)]


def _header_row(rows):
    for i, row in enumerate(rows[:40]):
        hits = sum(1 for cell in row if any(w in _fold(cell) for w in HEADER_WORDS))
        if hits >= 2:
            return i
    return 0


def _guess(headers):
    folded = [_fold(h) for h in headers]

    def find(*words, exclude=()):
        for i, h in enumerate(folded):
            if any(w in h for w in words) and not any(x in h for x in exclude):
                return i
        return None

    mapping = {"date": find("fecha operacion", "fecha", "date"),
               "concept": find("concepto", "descripcion", "detalle", "movimiento", "beneficiario"),
               "amount": find("importe", "cantidad", "amount", exclude=("saldo",)),
               "amount_out": find("cargo", "debe", "gasto"), "amount_in": find("abono", "haber", "ingreso")}
    if mapping["amount"] is not None:
        mapping["amount_out"] = mapping["amount_in"] = None
    return mapping


def _cell(value):
    if isinstance(value, (datetime, date)):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def preview(content, filename):
    rows = [r for r in _read(content, filename) if any(str(c).strip() for c in r)]
    if not rows:
        raise FinanceError("El archivo está vacío.")
    h = _header_row(rows)
    headers = [_cell(c) or f"Columna {i + 1}" for i, c in enumerate(rows[h])]
    body = [[_cell(c) for c in r] + [""] * (len(headers) - len(r)) for r in rows[h + 1:h + 1 + MAX_ROWS]]
    return {"headers": headers, "rows": body, "mapping": _guess(headers), "total_rows": len(rows) - h - 1}


def parse_amount(text):
    if text is None:
        return None
    s = str(text).strip().replace("€", "").replace("EUR", "").replace(" ", "").replace(" ", "")
    if not s:
        return None
    negative = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    elif re.fullmatch(r"[-+]?\d{1,3}(\.\d{3})+", s):  # 1.234 / 12.345.678: thousands, Spanish style
        s = s.replace(".", "")
    try:
        value = float(s)
    except ValueError:
        return None
    return -value if negative else value


def parse_date(text):
    s = str(text).strip()
    if not s:
        return None
    if re.fullmatch(r"\d{5}(\.0)?", s):  # Excel serial number
        return (date(1899, 12, 30) + timedelta(days=int(float(s)))).isoformat()
    s = re.split(r"[ T]", s)[0]  # some banks add the time after the date
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d/%m/%y", "%d-%m-%y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def commit(household_id, username, account_id, mapping, rows):
    """Create movements from mapped rows. Returns counts for the summary screen."""
    if not repo.get_row("fin_accounts", household_id, account_id):
        raise FinanceError("Cuenta no encontrada.")
    if mapping.get("date") is None or mapping.get("concept") is None or (
            mapping.get("amount") is None and mapping.get("amount_out") is None and mapping.get("amount_in") is None):
        raise FinanceError("Indica qué columna es la fecha, el concepto y el importe.")
    if len(rows) > MAX_ROWS:
        raise FinanceError(f"Como mucho {MAX_ROWS} filas por importación.")

    def col(row, key):
        i = mapping.get(key)
        return row[i] if i is not None and i < len(row) else ""

    seen_hashes = repo.import_hashes(household_id, account_id)
    learned = repo.category_by_concept(household_id)
    known_categories = {c["category_id"] for c in service.categories(household_id)}
    created_at = datetime.now(service.LOCAL_TZ).replace(tzinfo=None).isoformat()
    occurrences, new_rows, skipped, invalid = {}, [], 0, 0
    for row in rows:
        d = parse_date(col(row, "date"))
        concept = re.sub(r"\s+", " ", str(col(row, "concept"))).strip()[:120]
        if mapping.get("amount") is not None:
            amount = parse_amount(col(row, "amount"))
        else:
            out, inc = parse_amount(col(row, "amount_out")), parse_amount(col(row, "amount_in"))
            amount = (inc or 0) - abs(out or 0) if (out or inc) else None
        if not d or not concept or not amount:
            invalid += 1
            continue
        amount = round(amount, 2)
        base = f"{account_id}|{d}|{amount:.2f}|{concept.lower()}"
        n = occurrences[base] = occurrences.get(base, 0) + 1  # two identical coffees the same day are two
        digest = hashlib.sha1(f"{base}|{n}".encode()).hexdigest()
        if digest in seen_hashes:
            skipped += 1
            continue
        category = service.guess_category(concept, learned)
        new_rows.append({"movement_id": service.new_id("mov"), "account_id": account_id, "date": d,
                         "amount": amount, "concept": concept,
                         "category_id": category if category in known_categories else None,
                         "paid_by": username, "note": None, "source": "import", "import_hash": digest,
                         "created_at": created_at})
    repo.save_rows("fin_movements", household_id, new_rows)
    return {"imported": len(new_rows), "duplicates": skipped, "invalid": invalid,
            "categorized": sum(1 for r in new_rows if r["category_id"])}
