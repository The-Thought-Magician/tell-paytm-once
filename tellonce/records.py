import base64
import json
import re
import unicodedata
from pathlib import Path

CASE_ID = re.compile(r"^[a-z0-9-]{1,40}$")
PREFIXES = {"PAY-": "payments", "PYE-": "payees", "SES-": "app_sessions", "ORD-": "orders"}
DEFAULT_ANSWER = "मुझे इतना ही याद है"


def load_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def load_records(path):
    return load_json(path)


def find(records, ref):
    for prefix, table in PREFIXES.items():
        if isinstance(ref, str) and ref.startswith(prefix):
            return next((row for row in records[table] if row["id"] == ref), None)
    return None


def case_dir(cases_dir, case_id):
    if not isinstance(case_id, str) or not CASE_ID.match(case_id):
        return None
    path = Path(cases_dir) / case_id
    return path if (path / "case.json").is_file() else None


def load_case(cases_dir, case_id):
    path = case_dir(cases_dir, case_id)
    return load_json(path / "case.json") if path else None


def list_cases(cases_dir):
    found = []
    for path in sorted(Path(cases_dir).glob("*/case.json")):
        case = load_json(path)
        found.append({"id": case["id"], "title": case["title"]})
    return found


def case_inputs(path):
    audio = (Path(path) / "voice.wav").read_bytes()
    image = (Path(path) / "screenshot.png").read_bytes()
    return {
        "audio_b64": base64.b64encode(audio).decode("ascii"),
        "audio_mime": "audio/wav",
        "image_b64": base64.b64encode(image).decode("ascii"),
        "image_mime": "image/png",
    }


def _fold(text):
    return unicodedata.normalize("NFD", text).casefold()


def pick_answer(customer_answers, question_hi, question_en):
    question = _fold(f"{question_hi} {question_en}")
    for topics, answer in customer_answers.items():
        if any(_fold(word) in question for word in topics.split("|") if word):
            return answer
    return DEFAULT_ANSWER
