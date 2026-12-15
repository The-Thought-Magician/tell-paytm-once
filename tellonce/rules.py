from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
NOW = datetime(2027, 1, 6, 10, 30, tzinfo=IST)

RULES_START = date(2027, 1, 1)
RULES_END = date(2027, 12, 31)
REPORT_DAYS = 5
BANK_REPLY_DAYS = 45
LOSS_LIMIT_INR = 50000
CAP_INR = 25000

FRAUD_WORDING = "Fits RBI's definition of a fraudulent transaction. The bank decides."
ROUTES = {
    "coercion": "fraud_report",
    "stolen_credentials": "fraud_report",
    "deception": "fraud_report",
    "merchant_dispute": "merchant_refund",
    "unclear": "staff_review",
}
WORDINGS = {
    "coercion": FRAUD_WORDING,
    "stolen_credentials": FRAUD_WORDING,
    "deception": "RBI's definition does not clearly cover this. Report it now; the bank decides.",
    "merchant_dispute": "This is a refund request to the shop, not a fraud report.",
    "unclear": "A person will read this case.",
}
CATEGORIES = tuple(ROUTES)
CATEGORY_PLAIN = {
    "coercion": ("You approved this payment because someone threatened or pressured you.",
                 "किसी ने धमकाया या दबाव डाला, इसलिए आपने यह भुगतान किया।"),
    "stolen_credentials": ("Someone else made this payment using your details.",
                           "किसी और ने आपकी जानकारी से यह भुगतान किया।"),
    "deception": ("You approved this payment yourself because you were told something false.",
                  "आपको झूठी बात बताई गई, इसलिए आपने खुद यह भुगतान किया।"),
    "merchant_dispute": ("You paid for something that did not arrive.",
                         "आपने जिस चीज़ के पैसे दिए, वह नहीं मिली।"),
    "unclear": ("We could not tell what kind of problem this is.",
                "हम नहीं बता सकते कि यह किस तरह की समस्या है।"),
}


def parse_time(text):
    moment = datetime.fromisoformat(text)
    return moment if moment.tzinfo else moment.replace(tzinfo=IST)


def route_for(category):
    return ROUTES.get(category, "staff_review")


def category_plain(category):
    en, hi = CATEGORY_PLAIN.get(category if isinstance(category, str) else "unclear", CATEGORY_PLAIN["unclear"])
    return {"en": en, "hi": hi}


def wording_for(category):
    return WORDINGS.get(category, WORDINGS["unclear"])


def local_date(moment):
    return moment.astimezone(IST).date()


def due_date(occurred_at):
    return local_date(occurred_at) + timedelta(days=REPORT_DAYS)


def days_left(due, now=NOW):
    return (due - local_date(now)).days


def compensation_precheck(amount_inr, occurred_at, now=NOW):
    day = local_date(occurred_at)
    reasons = []
    if amount_inr > LOSS_LIMIT_INR:
        reasons.append("The loss is above ₹50,000.")
    if not RULES_START <= day <= RULES_END:
        reasons.append("The transaction is outside 2027-01-01 to 2027-12-31.")
    if days_left(due_date(occurred_at), now) < 0:
        reasons.append("The five-day reporting window has passed.")
    up_to = min(amount_inr * 85 // 100, CAP_INR)
    return {"passes": not reasons, "up_to_inr": up_to if not reasons else None, "reasons": reasons}


ROUTE_LABELS = {
    "fraud_report": "Fraud report to the bank and 1930",
    "merchant_refund": "Refund request to the shop",
    "staff_review": "Staff review",
}


def compensation_wording(precheck, category):
    if not precheck["passes"]:
        return "Does not pass the pre-check: " + " ".join(precheck["reasons"]) + " The bank decides."
    limit = f"₹{precheck['up_to_inr']:,}"
    if category == "deception":
        return ("RBI's definition does not clearly cover this, so compensation is uncertain. "
                f"If the bank accepts it as fraud, the limit would be {limit}. The bank decides.")
    return f"May qualify for up to {limit}. The bank decides."
