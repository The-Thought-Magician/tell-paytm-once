import re

from . import records as rec
from .rules import parse_time

MORE_FIELDS = re.compile(r",\s*\w+=")
PUNCTUATION = re.compile(r"[।.,!?\"'“”‘’]")
RECORD_OVERCLAIM = re.compile(r"\brecords?\b[^.!?]*\b(show|confirm|indicat)\w*", re.IGNORECASE)
NO_RECEIPT = re.compile(r"\b(no incoming|no credit|not received|never received|did not receive)\b", re.IGNORECASE)
NON_DELIVERY_QUOTE = "delivered_at=null"


def _check(check_id, ok, label, detail):
    return {"id": check_id, "ok": ok, "label": label, "detail": detail}


def _payment(records, findings):
    payment = rec.find(records, findings.get("payment_id"))
    mine = records["customer"]["id"]
    return payment if payment and payment.get("customer_id") == mine else None


def _payment_exists(findings, payment):
    label = "The payment is real and is yours"
    if payment:
        return _check("payment_exists", True, label, f"{payment['id']} found")
    return _check("payment_exists", False, label, f"No payment {findings.get('payment_id')!r} for this customer")


def _fetched(findings, fetched):
    label = "Every record cited was fetched"
    cited = {fact["ref"] for fact in findings["facts"] if fact["source"] == "record"}
    if findings.get("payment_id"):
        cited.add(findings["payment_id"])
    missing = sorted(cited - fetched)
    if missing:
        return _check("fetched", False, label, f"Not fetched in this case: {', '.join(missing)}. Fetch them first.")
    return _check("fetched", True, label, f"{len(cited)} record(s) fetched")


def _amount_matches(findings, payment):
    label = "The amount equals the payment record"
    if payment and findings.get("amount_inr") == payment["amount_inr"]:
        return _check("amount_matches", True, label, f"₹{payment['amount_inr']}")
    actual = payment["amount_inr"] if payment else None
    return _check("amount_matches", False, label, f"Finding says {findings.get('amount_inr')}; the record says {actual}")


def _time_matches(findings, payment):
    label = "The time equals the payment record"
    try:
        same = payment and parse_time(findings["occurred_at"]) == parse_time(payment["occurred_at"])
    except (ValueError, TypeError):
        same = False
    actual = payment["occurred_at"] if payment else None
    detail = actual if same else f"Finding says {findings.get('occurred_at')}; the record says {actual}"
    return _check("time_matches", bool(same), label, detail)


def _value_text(value):
    if isinstance(value, bool) or value is None:
        return {True: "true", False: "false", None: "null"}[value]
    return str(value)


def _normal(text):
    return " ".join(PUNCTUATION.sub(" ", text).casefold().split())


def _quote_problem(fact, records, transcript):
    if fact["source"] == "record":
        row = rec.find(records, fact["ref"])
        field, sign, value = fact["quote"].partition("=")
        if row is None:
            return f"{fact['ref']} is not a record"
        if MORE_FIELDS.search(value):
            return f"quote {fact['quote']!r} has more than one field: use one field per fact"
        if sign and field not in row:
            return f"{fact['ref']} has no field {field}. Its fields are {', '.join(row)}"
        if not sign:
            return f"quote {fact['quote']!r} is not field=value of {fact['ref']}"
        if _value_text(row[field]) != value.strip():
            return f"{fact['ref']} has {field}={_value_text(row[field])}, not {value.strip()}"
    elif fact["source"] == "voice":
        if not _normal(fact["quote"]) or _normal(fact["quote"]) not in _normal(transcript):
            return f"voice quote {fact['quote']!r} is not in the transcript"
    return None


def _quotes_match(findings, records):
    label = "Every quote matches its source"
    problems = [p for f in findings["facts"] if (p := _quote_problem(f, records, findings["transcript"]))]
    if problems:
        return _check("quotes_match", False, label, "; ".join(problems))
    return _check("quotes_match", True, label, f"{len(findings['facts'])} fact(s) checked")


def _summary_grounded(findings):
    label = "The summary does not credit records with more than they show"
    text = findings["summary_en"]
    non_delivery = any(f["source"] == "record" and f["quote"].replace(" ", "") == NON_DELIVERY_QUOTE for f in findings["facts"])
    if RECORD_OVERCLAIM.search(text) and NO_RECEIPT.search(text) and not non_delivery:
        return _check("summary_grounded", False, label, "Say only what your facts show, or add a fact quoting delivered_at=null")
    return _check("summary_grounded", True, label, "No unsupported claim about the records found")


def _evidence_problem(findings):
    evidence = findings.get("category_evidence")
    if not isinstance(evidence, dict) or evidence.get("source") not in ("voice", "screenshot") or not isinstance(evidence.get("quote"), str):
        return "Give category_evidence: the source and the quote that show the category"
    quote = evidence["quote"]
    if not quote.strip() or len(quote.split()) > 20:
        return "The category_evidence quote must be 1 to 20 words"
    if evidence["source"] == "voice" and _normal(quote) not in _normal(findings["transcript"]):
        return f"The category_evidence voice quote {quote!r} is not in the transcript"
    return None


def _category_supported(findings, records, payment):
    label = "The category is backed by what the customer said or showed"
    if not any(f["source"] in ("voice", "screenshot") for f in findings["facts"]):
        return _check("category_supported", False, label, "Add at least one fact from the voice note or screenshot")
    if findings["category"] == "merchant_dispute":
        order = payment and rec.find(records, payment.get("order_id"))
        if not order or order.get("payment_id") != payment["id"]:
            return _check("category_supported", False, label, "merchant_dispute needs an order linked to the payment")
    if findings["category"] == "unclear":
        return _check("category_supported", True, label, findings["category"])
    problem = _evidence_problem(findings)
    if problem:
        return _check("category_supported", False, label, problem)
    evidence = findings["category_evidence"]
    return _check("category_supported", True, label, f"{findings['category'].replace('_', ' ')}: \"{evidence['quote']}\"")


def run_checks(findings, records, fetched):
    payment = _payment(records, findings)
    checks = []
    if findings["category"] != "unclear" or findings.get("payment_id"):
        checks += [_payment_exists(findings, payment)]
    checks.append(_fetched(findings, fetched))
    if checks[0]["id"] == "payment_exists":
        checks += [_amount_matches(findings, payment), _time_matches(findings, payment)]
    checks += [_quotes_match(findings, records), _summary_grounded(findings), _category_supported(findings, records, payment)]
    return checks


FALSE_QUOTE = "उन्होंने पैसे वापस करने का वादा किया था"


def _look_alike(records, payment_id):
    payee_new = {p["id"]: p["previous_payments_by_customer"] == 0 for p in records["payees"]}
    mine = rec.find(records, payment_id)
    others = [p for p in records["payments"] if p["id"] != payment_id]
    others.sort(key=lambda p: (p["amount_inr"] != mine["amount_inr"], not payee_new[p["payee_id"]], abs(p["amount_inr"] - mine["amount_inr"])))
    return others[0]["id"]


def false_claims(findings, records, fetched):
    """Run the checks on altered copies of accepted findings; used only to show the checks work."""
    amount = {**findings, "amount_inr": findings["amount_inr"] + 10000}
    other = _look_alike(records, findings["payment_id"])
    swapped = {**findings, "payment_id": other}
    invented = {**findings, "facts": findings["facts"] + [
        {"text_en": "She was promised a refund", "text_hi": "वापसी का वादा", "source": "voice", "ref": "", "quote": FALSE_QUOTE}]}
    cases = [
        ("A wrong amount", f"Amount: ₹{amount['amount_inr']:,} instead of ₹{findings['amount_inr']:,}", amount),
        ("Another payment", f"Payment: {other} instead of {findings['payment_id']}", swapped),
        ("A voice quote the customer never said", f"Voice quote: \"{FALSE_QUOTE}\"", invented),
    ]
    return [{"title": title, "changed": changed, "checks": run_checks(copy, records, fetched)} for title, changed, copy in cases]
