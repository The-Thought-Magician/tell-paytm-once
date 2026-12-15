import copy
import hashlib
import json
import sys
import threading
import uuid

from . import agent, checks, reports, rules
from .gemini import ModelError

MAX_LIVE = 4
MAX_KEPT = 200
ANSWER_TIMEOUT_SECONDS = 600
LIVE_STATUSES = ("investigating", "waiting_customer")
REPORT_ROUTES = ("fraud_report", "merchant_refund")
SIMULATED_NOTE = "simulated, not sent"
REFERENCES = {
    "fraud_report": (("bank", "DEMO-BANK"), ("cyber", "DEMO-1930")),
    "merchant_refund": (("merchant", "DEMO-SHOP"),),
}


class Conflict(Exception):
    pass


class TooManyRuns(Exception):
    pass


class Run:
    def __init__(self, run_id, mode, case_id, records, replay=None):
        self.cond = threading.Condition()
        self.id = run_id
        self.mode = mode
        self.case_id = case_id
        self.records = records
        self.replay = replay
        self.status = "investigating"
        self.trace = []
        self.question = None
        self.findings = None
        self.accepted = False
        self.checks = []
        self.fetched = set()
        self.route = None
        self.reports = {}
        self.approvals = []
        self.usage = {}
        self.error = None
        self._answer = None

    def _set_status(self, status):
        self.status = status
        self.cond.notify_all()

    def wait_status(self, status, timeout):
        with self.cond:
            return self.cond.wait_for(lambda: self.status == status, timeout)

    def is_live(self):
        with self.cond:
            return self.status in LIVE_STATUSES

    def emit(self, kind, text, detail=None):
        with self.cond:
            self.trace.append({"n": len(self.trace) + 1, "kind": kind, "text": text, "detail": detail})

    def ask(self, question_hi, question_en):
        with self.cond:
            self.question = {"question_hi": question_hi, "question_en": question_en}
            if self.replay:
                self.question["suggested_answer"] = self.replay.suggested_answer()
            self._answer = None
            self._set_status("waiting_customer")
            self.emit("ask", question_en, {"question_hi": question_hi})
            if not self.cond.wait_for(lambda: self._answer is not None, ANSWER_TIMEOUT_SECONDS):
                raise TimeoutError("No answer from the customer in time")
            text = self.replay.take_answer() if self.replay else self._answer
            self.question = None
            self._set_status("investigating")
            self.emit("answer", text)
            return text

    def submit_answer(self, text):
        with self.cond:
            if self.status != "waiting_customer" or self._answer is not None:
                raise Conflict("The run is not waiting for an answer")
            self._answer = text
            self.cond.notify_all()

    def finish(self, result):
        with self.cond:
            self.findings, self.checks = result["findings"], result["checks"]
            self.fetched = set(result["fetched"])
            self.accepted = bool(result["passed"])
            self.route = rules.route_for(self.findings["category"]) if self.accepted else "staff_review"
            self._set_status("confirm" if self.route in REPORT_ROUTES else "staff")

    def fail(self, message):
        with self.cond:
            self.error = message
            self._set_status("failed")
            self.emit("error", message)

    def confirm(self, ok, note):
        with self.cond:
            if self.status != "confirm":
                raise Conflict("The run is not waiting for the customer to confirm")
            if ok:
                self.reports = reports.build_reports(self.route, self.findings, self.records)
            else:
                self.route = "staff_review"
                self.emit("answer", f"The customer did not confirm. Note: {note or 'none'}")
            self._set_status("staff")

    def approve(self, reviewer, ok, next_ref):
        with self.cond:
            if self.status != "staff":
                raise Conflict("The run is not waiting for staff approval")
            references = []
            for kind, prefix in REFERENCES.get(self.route, ()) if ok else ():
                references.append({"to": kind, "ref": next_ref(prefix), "state": SIMULATED_NOTE})
            self.approvals.append({"reviewer": reviewer, "ok": ok, "at": rules.NOW.isoformat(), "references": references})
            self._set_status("done")

    def test_checks(self):
        with self.cond:
            if self.status not in ("confirm", "staff", "done") or not self.accepted or not all(c["ok"] for c in self.checks):
                raise Conflict("There are no accepted findings to test")
            findings, fetched = copy.deepcopy(self.findings), set(self.fetched)
        return {"tests": checks.false_claims(findings, self.records, fetched)}

    def set_usage(self, usage):
        with self.cond:
            self.usage = dict(usage)

    def snapshot(self):
        with self.cond:
            body = {
                "id": self.id, "mode": self.mode, "status": self.status,
                "trace": copy.deepcopy(self.trace), "question": copy.deepcopy(self.question),
                "findings": copy.deepcopy(self.findings), "checks": copy.deepcopy(self.checks),
                "route": self._route_body(), "compensation": self._compensation(),
                "reports": dict(self.reports), "approvals": copy.deepcopy(self.approvals),
                "tracker": self._tracker(), "usage": dict(self.usage), "error": self.error,
                "category_plain": rules.category_plain(self.findings["category"] if self.accepted else "unclear"),
            }
        body["case_hash"] = _case_hash(body)
        return body

    def _route_body(self):
        if not self.route:
            return None
        category = self.findings["category"] if self.route != "staff_review" else "unclear"
        return {"route": self.route, "label": rules.ROUTE_LABELS[self.route], "wording": rules.wording_for(category)}

    def _compensation(self):
        if self.route != "fraud_report":
            return None
        return reports.compensation_for(self.findings, self.records)

    def _tracker(self):
        if self.route not in REPORT_ROUTES:
            return []
        approval = self.approvals[-1] if self.approvals else None
        return reports.build_tracker(self.route, self.findings, self.records, approval)


def _case_hash(body):
    canonical = json.dumps(
        {k: body[k] for k in ("findings", "checks", "reports", "approvals")},
        sort_keys=True, separators=(",", ":"), ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class RunStore:
    def __init__(self):
        self._lock = threading.Lock()
        self._ref_lock = threading.Lock()
        self._runs = {}
        self._counters = {}

    def create(self, mode, case_id, records, replay=None):
        with self._lock:
            if sum(1 for r in self._runs.values() if r.is_live()) >= MAX_LIVE:
                raise TooManyRuns("Too many runs are in progress. Try again in a minute.")
            self._evict()
            run = Run(uuid.uuid4().hex[:12], mode, case_id, records, replay)
            self._runs[run.id] = run
            return run

    def _evict(self):
        for run_id in [i for i, r in self._runs.items() if not r.is_live()]:
            if len(self._runs) < MAX_KEPT:
                break
            del self._runs[run_id]

    def get(self, run_id):
        with self._lock:
            return self._runs.get(run_id)

    def next_ref(self, prefix):
        with self._ref_lock:
            self._counters[prefix] = self._counters.get(prefix, 0) + 1
            return f"{prefix}-{self._counters[prefix]:04d}"


def launch(run, model, inputs):
    thread = threading.Thread(target=_work, args=(run, model, inputs), daemon=True)
    thread.start()
    return thread


def _work(run, model, inputs):
    try:
        run.finish(agent.investigate(inputs, run.records, run.emit, run.ask, model))
    except (ModelError, TimeoutError) as err:
        run.fail(str(err))
    except Exception as err:
        print(f"run {run.id} stopped: {type(err).__name__}", file=sys.stderr)
        run.fail("The investigation stopped unexpectedly.")
    finally:
        run.set_usage(model.usage)
