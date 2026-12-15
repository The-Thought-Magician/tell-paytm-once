from datetime import timedelta

from . import records as rec
from . import rules

SIMULATED = "SIMULATED, NOT SENT. Demo prototype on made-up data, not a Paytm product."


def _inr(amount):
    return f"₹{amount:,}"


def _source(fact):
    if fact["source"] == "record":
        return f"record {fact['ref']}, {fact['quote']}"
    return f"{fact['source']}: \"{fact['quote']}\""


def _facts(findings):
    return [f"{i}. {f['text_en']} ({_source(f)})" for i, f in enumerate(findings["facts"], 1)]


def _context(findings, records):
    payment = rec.find(records, findings["payment_id"])
    payee = rec.find(records, payment["payee_id"])
    occurred = rules.parse_time(payment["occurred_at"])
    due = rules.due_date(occurred)
    return {
        "payment": payment,
        "payee": payee,
        "occurred": occurred,
        "due": due,
        "left": rules.days_left(due),
        "precheck": rules.compensation_precheck(payment["amount_inr"], occurred),
        "customer": records["customer"],
    }


def compensation_for(findings, records):
    if rules.route_for(findings["category"]) != "fraud_report":
        return None
    ctx = _context(findings, records)
    return {"wording": rules.compensation_wording(ctx["precheck"], findings["category"])}


def _category_line(findings):
    evidence = findings.get("category_evidence")
    if findings["category"] == "unclear" or not evidence:
        return f"Category: {findings['category']}"
    basis = "voice note" if evidence["source"] == "voice" else "screenshot"
    return f"Category: {findings['category']}; basis: \"{evidence['quote']}\" ({basis})"


def _transaction_lines(ctx):
    payment, payee = ctx["payment"], ctx["payee"]
    when = ctx["occurred"].strftime("%Y-%m-%d %H:%M IST")
    return [
        f"Transaction: {payment['id']}, {_inr(payment['amount_inr'])} by {payment['method']} on {when}",
        f"Paid to: {payee['name']} ({payee['id']}, {payee['upi_id']})",
    ]


def _header(findings, ctx, to):
    who = ctx["customer"]
    return [
        SIMULATED,
        f"To: {to}",
        f"From: {who['name']} (customer {who['id']}, {who['bank']})",
        f"Simulated date: {rules.NOW.strftime('%Y-%m-%d %H:%M IST')}",
        "",
    ]


def _story(findings):
    return ["What happened:", findings["summary_en"], findings["summary_hi"], "", "Facts the customer confirmed:", *_facts(findings)]


def _deadline(ctx):
    return f"Reporting deadline: {ctx['due'].isoformat()} ({ctx['left']} days left, five calendar days from the transaction)."


def _fraud_bank(findings, ctx):
    return "\n".join([
        *_header(findings, ctx, f"{ctx['customer']['bank']}, fraud and disputes team"),
        f"Subject: report of a suspected fraudulent transaction {ctx['payment']['id']}",
        *_transaction_lines(ctx),
        _category_line(findings),
        "",
        *_story(findings),
        "",
        f"Position: {rules.wording_for(findings['category'])}",
        _deadline(ctx),
        f"Compensation pre-check: {rules.compensation_wording(ctx['precheck'], findings['category'])}",
        f"Please answer this complaint within {rules.BANK_REPLY_DAYS} calendar days of receiving it (RBI/2026-27/167).",
    ])


def _fraud_cyber(findings, ctx):
    return "\n".join([
        *_header(findings, ctx, "National Cyber Crime Helpline 1930 or its portal"),
        f"Subject: online financial fraud report for {ctx['payment']['id']}",
        *_transaction_lines(ctx),
        f"Bank: {ctx['customer']['bank']}",
        _category_line(findings),
        "",
        *_story(findings),
        "",
        f"Position: {rules.wording_for(findings['category'])}",
        _deadline(ctx),
        "Request: please note the payee account so the bank can act on it.",
    ])


def _merchant(findings, records):
    payment = rec.find(records, findings["payment_id"])
    order = rec.find(records, payment["order_id"])
    ctx = _context(findings, records)
    return "\n".join([
        *_header(findings, ctx, order["merchant"]),
        f"Subject: refund request for order {order['id']}",
        f"Order: {order['item']}, paid {_inr(payment['amount_inr'])} on {ctx['occurred'].strftime('%Y-%m-%d')} ({payment['id']})",
        f"Delivery was promised by {order['promised_by']}. The order has not been marked delivered.",
        _category_line(findings),
        "",
        *_story(findings),
        "",
        f"Position: {rules.wording_for(findings['category'])}",
        "Request: please deliver the order, or refund the amount, and reply in writing.",
    ])


def build_reports(route, findings, records):
    if route == "fraud_report":
        ctx = _context(findings, records)
        return {"bank": _fraud_bank(findings, ctx), "cyber": _fraud_cyber(findings, ctx)}
    if route == "merchant_refund":
        return {"merchant": _merchant(findings, records)}
    return {}


def _item(label, ref, due, left, state):
    return {"label": label, "ref": ref or "", "due": due, "days_left": left, "state": state}


def _states(approval):
    if approval is None:
        return "waiting for staff approval", "starts when the bank gets the report"
    if approval["ok"]:
        return "simulated, not sent", "simulated, waiting for the bank"
    return "not approved, nothing sent", "not started"


def _reference(approval, kind):
    refs = approval["references"] if approval and approval["ok"] else []
    return next((r["ref"] for r in refs if r["to"] == kind), "")


def build_tracker(route, findings, records, approval):
    sent, reply = _states(approval)
    if route == "fraud_report":
        ctx = _context(findings, records)
        due, left = ctx["due"].isoformat(), ctx["left"]
        bank_due, bank_left = "", None
        if approval and approval["ok"]:
            bank = rules.local_date(rules.NOW) + timedelta(days=rules.BANK_REPLY_DAYS)
            bank_due, bank_left = bank.isoformat(), rules.days_left(bank)
        return [
            _item(f"Report to {ctx['customer']['bank']}", _reference(approval, "bank"), due, left, sent),
            _item("Report to 1930 or its portal", _reference(approval, "cyber"), due, left, sent),
            _item("Bank answer to the complaint", "", bank_due, bank_left, reply),
        ]
    if route == "merchant_refund":
        order = rec.find(records, rec.find(records, findings["payment_id"])["order_id"])
        return [_item(f"Refund request to {order['merchant']}", _reference(approval, "merchant"), "", None, sent)]
    return []
