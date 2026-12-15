import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).resolve().parent / "fixtures"
RECORDS = json.loads((ROOT / "data" / "records.json").read_text(encoding="utf-8"))
TRANSCRIPT = json.loads((ROOT / "data" / "cases" / "police-call" / "case.json").read_text(encoding="utf-8"))["voice_text"]


def good_findings(**changes):
    findings = {
        "category": "coercion",
        "category_evidence": {"source": "voice", "quote": "दो घंटे तक कॉल पर रखा", "why_en": "Someone kept you on a call and threatened you.",
                              "why_hi": "किसी ने आपको कॉल पर रखा और धमकाया।"},
        "payment_id": "PAY-7001",
        "amount_inr": 18000,
        "occurred_at": "2027-01-05T16:42:00+05:30",
        "summary_hi": "वीडियो कॉल पर डराकर पैसे भेजवाए गए।",
        "summary_en": "She approved ₹18,000 out of fear during a video call.",
        "transcript": TRANSCRIPT,
        "facts": [
            {"text_en": "Paid ₹18,000", "text_hi": "18,000 रुपये दिए", "source": "record", "ref": "PAY-7001", "quote": "amount_inr=18000"},
            {"text_en": "Paid R K Services", "text_hi": "आर के सर्विसेज़ को", "source": "record", "ref": "PYE-310", "quote": "name=R K Services"},
            {"text_en": "Kept on a video call", "text_hi": "वीडियो कॉल पर रखा", "source": "voice", "ref": "", "quote": "दो घंटे तक कॉल पर रखा"},
            {"text_en": "Told not to cut the call", "text_hi": "कॉल न काटने को कहा", "source": "screenshot", "ref": "", "quote": "Do not cut the call"},
        ],
    }
    findings.update(changes)
    return findings


def call(name, **args):
    return {"functionCall": {"name": name, "args": args, "id": f"id-{name}"}, "thoughtSignature": f"sig-{name}"}


def turn(*parts):
    return {"role": "model", "parts": list(parts)}


def fetch_turn():
    return turn({"text": TRANSCRIPT}, call("get_payment", payment_id="PAY-7001"), call("get_payee", payee_id="PYE-310"))


def submit_turn(findings):
    return turn(call("submit_findings", **findings))


class ScriptedModel:
    def __init__(self, turns):
        self.turns = list(turns)
        self.histories = []
        self.usage = {"model_turns": 0, "prompt_tokens": 0, "output_tokens": 0}

    def generate(self, history, system, tools):
        self.histories.append(copy.deepcopy(history))
        self.usage["model_turns"] += 1
        return self.turns.pop(0)


class Recorder:
    def __init__(self, answer="उसने मुझे डराया"):
        self.events = []
        self.questions = []
        self.answer = answer

    def emit(self, kind, text, detail=None):
        self.events.append((kind, text, detail))

    def ask(self, hi, en):
        self.questions.append((hi, en))
        return self.answer

    def kinds(self):
        return [kind for kind, _, _ in self.events]


class StubGemini:
    def __init__(self, replies):
        self.replies = list(replies)
        self.requests = []
        stub = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"]))
                stub.requests.append({"path": self.path, "key": self.headers.get("x-goog-api-key"), "body": json.loads(body)})
                status, payload = stub.replies.pop(0) if len(stub.replies) > 1 else stub.replies[0]
                data = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()
