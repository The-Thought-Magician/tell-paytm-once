import http.client
import json
import os
import re
import socket
import threading
import unittest

import run
from tellonce import agent
from tellonce.gemini import GeminiModel, ReplayModel
from tests.helpers import FIXTURES, RECORDS, ROOT, ScriptedModel, StubGemini, fetch_turn, good_findings, submit_turn

KEY = "SECRET-KEY-VALUE-123"
WAIT = 10


class ApiBase(unittest.TestCase):
    key = KEY
    factory = None

    def setUp(self):
        os.environ["REPLAY_DELAY"] = "0"
        self.addCleanup(os.environ.pop, "REPLAY_DELAY", None)
        self.app = run.App(ROOT / "data", FIXTURES / "web", FIXTURES / "cases", self.key, "m", self.factory or GeminiModel)
        self.server = run.make_server(self.app, 0)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.stop)
        self.bodies = []

    def stop(self):
        self.server.shutdown()
        self.server.server_close()

    def request(self, method, path, body=None, raw=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=WAIT)
        data = raw if raw is not None else (json.dumps(body) if body is not None else None)
        connection.request(method, path, body=data, headers={"Content-Type": "application/json"} if data is not None else {})
        response = connection.getresponse()
        payload = response.read()
        connection.close()
        self.bodies.append(payload)
        return response.status, payload

    def api(self, method, path, body=None, raw=None):
        status, payload = self.request(method, path, body, raw)
        return status, json.loads(payload)

    def start(self, **body):
        status, data = self.api("POST", "/api/runs", body)
        self.assertEqual(status, 200, data)
        return data["run_id"]

    def wait(self, run_id, status):
        self.assertTrue(self.app.store.get(run_id).wait_status(status, WAIT), f"never reached {status}")

    def run_data(self, run_id):
        return self.api("GET", f"/api/runs/{run_id}")[1]


class ReplayFlowTest(ApiBase):
    def test_full_flow(self):
        run_id = self.start(mode="replay", case="police-call")
        self.wait(run_id, "waiting_customer")
        waiting = self.run_data(run_id)
        self.assertEqual(waiting["question"]["suggested_answer"], "हाँ, मैं डर गई थी।")
        self.assertEqual(waiting["mode"], "replay")
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/answer", {"text": "something else"})[0], 200)
        self.wait(run_id, "confirm")
        confirm = self.run_data(run_id)
        answer = [t for t in confirm["trace"] if t["kind"] == "answer"][0]
        self.assertEqual(answer["text"], "हाँ, मैं डर गई थी।")
        self.assertEqual([t["n"] for t in confirm["trace"]], list(range(1, len(confirm["trace"]) + 1)))
        self.assertEqual(confirm["route"]["route"], "fraud_report")
        self.assertEqual(set(confirm["route"]), {"route", "label", "wording"})
        self.assertTrue(all(c["ok"] for c in confirm["checks"]))
        self.assertIsNone(confirm["question"])
        self.assertEqual(confirm["reports"], {})

        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/confirm", {"ok": True})[0], 200)
        staff = self.run_data(run_id)
        self.assertEqual(staff["status"], "staff")
        self.assertEqual(set(staff["reports"]), {"bank", "cyber"})
        self.assertEqual(staff["compensation"]["wording"], "May qualify for up to ₹15,300. The bank decides.")
        self.assertEqual(staff["tracker"][0]["ref"], "")
        self.assertEqual(self.run_data(run_id)["case_hash"], staff["case_hash"])

        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/approve", {"reviewer": "Asha", "ok": True})[0], 200)
        done = self.run_data(run_id)
        self.assertEqual(done["status"], "done")
        self.assertEqual([i["ref"] for i in done["tracker"]], ["DEMO-BANK-0001", "DEMO-1930-0001", ""])
        self.assertEqual({r["state"] for r in done["approvals"][0]["references"]}, {"simulated, not sent"})
        self.assertNotEqual(done["case_hash"], staff["case_hash"])
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/test-checks", {})[0], 200)
        self.assertEqual(self.run_data(run_id)["case_hash"], done["case_hash"])
        self.assertRegex(done["case_hash"], r"^[0-9a-f]{64}$")

    def test_test_checks_rejects_every_false_claim_and_changes_nothing(self):
        run_id = self.start(mode="replay", case="police-call")
        self.wait(run_id, "waiting_customer")
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/test-checks", {})[0], 409)
        self.api("POST", f"/api/runs/{run_id}/answer", {"text": "ok"})
        self.wait(run_id, "confirm")
        before = self.run_data(run_id)
        self.assertEqual(before["category_plain"]["en"], "You approved this payment because someone threatened or pressured you.")
        status, data = self.api("POST", f"/api/runs/{run_id}/test-checks", {})
        self.assertEqual(status, 200)
        self.assertEqual(len(data["tests"]), 3)
        for test in data["tests"]:
            self.assertEqual(set(test), {"title", "changed", "checks"})
            self.assertTrue(any(not c["ok"] for c in test["checks"]), test["title"])
        self.assertEqual(self.run_data(run_id), before)
        self.assertEqual(self.api("POST", "/api/runs/abcdefabcdef/test-checks", {})[0], 404)

    def test_customer_can_decline_to_confirm(self):
        run_id = self.start(mode="replay", case="police-call")
        self.wait(run_id, "waiting_customer")
        self.api("POST", f"/api/runs/{run_id}/answer", {"text": "ok"})
        self.wait(run_id, "confirm")
        self.api("POST", f"/api/runs/{run_id}/confirm", {"ok": False, "note": "amount is wrong"})
        data = self.run_data(run_id)
        self.assertEqual((data["status"], data["route"]["route"], data["reports"]), ("staff", "staff_review", {}))
        self.api("POST", f"/api/runs/{run_id}/approve", {"reviewer": "Asha", "ok": True})
        self.assertEqual(self.run_data(run_id)["approvals"][0]["references"], [])

    def test_wrong_state_is_a_conflict(self):
        run_id = self.start(mode="replay", case="police-call")
        self.wait(run_id, "waiting_customer")
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/confirm", {"ok": True})[0], 409)
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/approve", {"reviewer": "A", "ok": True})[0], 409)
        self.api("POST", f"/api/runs/{run_id}/answer", {"text": "ok"})
        self.wait(run_id, "confirm")
        self.assertEqual(self.api("POST", f"/api/runs/{run_id}/answer", {"text": "late"})[0], 409)

    def test_at_most_four_live_runs(self):
        ids = [self.start(mode="replay", case="police-call") for _ in range(4)]
        for run_id in ids:
            self.wait(run_id, "waiting_customer")
        status, data = self.api("POST", "/api/runs", {"mode": "replay", "case": "police-call"})
        self.assertEqual((status, "error" in data), (429, True))
        self.api("POST", f"/api/runs/{ids[0]}/answer", {"text": "ok"})
        self.wait(ids[0], "confirm")
        self.start(mode="replay", case="police-call")


class LiveFlowTest(ApiBase):
    def factory(self, key, model):
        return ScriptedModel([fetch_turn(), submit_turn(good_findings())])

    def test_live_run_from_case_files(self):
        run_id = self.start(mode="live", case="police-call")
        self.wait(run_id, "confirm")
        data = self.run_data(run_id)
        self.assertEqual(data["mode"], "live")
        self.assertEqual(data["usage"]["model_turns"], 2)

    def test_live_run_from_uploads(self):
        run_id = self.start(mode="live", audio_b64="QQ==", audio_mime="audio/wav", image_b64="QQ==", image_mime="image/png")
        self.wait(run_id, "confirm")

    def test_bad_uploads(self):
        good = {"mode": "live", "audio_b64": "QQ==", "audio_mime": "audio/wav", "image_b64": "QQ==", "image_mime": "image/png"}
        for change in ({"audio_b64": "not base64!"}, {"audio_b64": ""}, {"audio_mime": "text/html"}, {"image_mime": 5}, {"image_b64": None}):
            self.assertEqual(self.api("POST", "/api/runs", {**good, **change})[0], 400, change)


class NoKeyTest(ApiBase):
    key = None

    def test_live_needs_a_key(self):
        self.assertEqual(self.api("POST", "/api/runs", {"mode": "live", "case": "police-call"})[0], 400)
        self.assertFalse(self.api("GET", "/api/config")[1]["live"])


class ValidationTest(ApiBase):
    def test_config(self):
        status, data = self.api("GET", "/api/config")
        self.assertEqual(status, 200)
        self.assertEqual(set(data), {"now", "live", "model", "cases", "disclaimer"})
        self.assertEqual(data["now"], "2027-01-06T10:30:00+05:30")
        self.assertTrue(data["live"])
        self.assertEqual([c["id"] for c in data["cases"]], ["missing-mixer", "police-call"])

    def test_bad_requests(self):
        cases = [
            ({"mode": "other"}, 400), ({}, 400), ({"mode": "replay"}, 404), ({"mode": "replay", "case": "../data"}, 404),
            ({"mode": "replay", "case": "nope"}, 404), ({"mode": "replay", "case": "missing-mixer"}, 404),
            ({"mode": "live", "case": "missing-mixer"}, 404),
        ]
        for body, status in cases:
            self.assertEqual(self.api("POST", "/api/runs", body)[0], status, body)
        for raw in ("not json", "[1]", '"x"', "\xff"):
            self.assertEqual(self.api("POST", "/api/runs", raw=raw)[0], 400, raw)

    def test_unknown_run_and_routes(self):
        self.assertEqual(self.api("GET", "/api/runs/abcdefabcdef")[0], 404)
        self.assertEqual(self.api("GET", "/api/runs/zzz")[0], 404)
        self.assertEqual(self.api("POST", "/api/runs/abcdefabcdef/answer", {"text": "x"})[0], 404)
        self.assertEqual(self.api("POST", "/api/other", {})[0], 404)

    def test_action_input_is_validated(self):
        run_id = self.start(mode="replay", case="police-call")
        base = f"/api/runs/{run_id}"
        for path, body in ((f"{base}/answer", {"text": "  "}), (f"{base}/answer", {"text": 5}), (f"{base}/answer", {"text": "x" * 1001}),
                           (f"{base}/confirm", {"ok": "yes"}), (f"{base}/confirm", {"ok": True, "note": 3}),
                           (f"{base}/approve", {"reviewer": "", "ok": True}), (f"{base}/approve", {"reviewer": "A"})):
            self.assertEqual(self.api("POST", path, body)[0], 400, (path, body))

    def test_body_limit(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=WAIT) as sock:
            sock.sendall(f"POST /api/runs HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Length: {run.MAX_BODY + 1}\r\n\r\n".encode())
            self.assertIn(b" 413 ", sock.recv(4096).split(b"\r\n")[0])

    def test_missing_length_is_refused(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=WAIT) as sock:
            sock.sendall(f"POST /api/runs HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n\r\n".encode())
            self.assertIn(b" 411 ", sock.recv(4096).split(b"\r\n")[0])


class OriginTest(ApiBase):
    def post(self, host, origin=None):
        with socket.create_connection(("127.0.0.1", self.port), timeout=WAIT) as sock:
            lines = [f"POST /api/runs HTTP/1.1", f"Host: {host}", "Content-Length: 2", "Connection: close"]
            if origin:
                lines.append(f"Origin: {origin}")
            sock.sendall(("\r\n".join(lines) + "\r\n\r\n{}").encode())
            return int(sock.recv(4096).split(b" ", 2)[1])

    def test_own_page_is_allowed(self):
        own = f"127.0.0.1:{self.port}"
        self.assertEqual(self.post(own), 400)
        self.assertEqual(self.post(own, f"http://{own}"), 400)
        self.assertEqual(self.post(f"localhost:{self.port}", f"http://localhost:{self.port}"), 400)

    def test_other_origin_or_host_is_refused(self):
        own = f"127.0.0.1:{self.port}"
        self.assertEqual(self.post(own, "http://evil.example"), 403)
        self.assertEqual(self.post(own, "null"), 403)
        self.assertEqual(self.post("evil.example", None), 403)
        self.assertEqual(self.post("127.0.0.1:1", None), 403)

    def test_static_pages_carry_a_csp(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port)
        connection.request("GET", "/")
        csp = connection.getresponse().getheader("Content-Security-Policy")
        self.assertEqual(csp, "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:")


class FilesTest(ApiBase):
    def raw_get(self, path):
        with socket.create_connection(("127.0.0.1", self.port), timeout=WAIT) as sock:
            sock.sendall(f"GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n".encode())
            chunks = []
            while chunk := sock.recv(4096):
                chunks.append(chunk)
        reply = b"".join(chunks)
        return int(reply.split(b" ", 2)[1]), reply

    def test_static_page(self):
        status, payload = self.request("GET", "/")
        self.assertEqual((status, b"fixture" in payload), (200, True))
        self.assertEqual(self.request("GET", "/index.html")[0], 200)
        self.assertEqual(self.request("GET", "/missing.js")[0], 404)

    def test_path_traversal_is_refused(self):
        paths = ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/%2e%2e%2fsecret.txt", "/static/../../secret.txt",
                 "//etc/passwd", "/..%5csecret.txt", "/%00", "/api/cases/../../secret.txt", "/api/cases/police-call/..%2fcase.json",
                 f"/{'../' * 8}etc/passwd"]
        for path in paths:
            status, reply = self.raw_get(path)
            self.assertEqual(status, 404, path)
            self.assertNotIn(b"outside web", reply)
            self.assertNotIn(b"root:", reply)

    def test_case_files(self):
        status, payload = self.request("GET", "/api/cases/police-call/voice.wav")
        self.assertEqual((status, payload), (200, b"RIFFtest"))
        self.assertEqual(self.request("GET", "/api/cases/police-call/screenshot.png")[0], 200)
        self.assertEqual(self.request("GET", "/api/cases/missing-mixer/voice.wav")[0], 404)
        self.assertEqual(self.request("GET", "/api/cases/police-call/case.json")[0], 404)
        self.assertEqual(self.request("GET", "/api/cases/nope/voice.wav")[0], 404)


class MalformedFindingsTest(ApiBase):
    def setUp(self):
        bad = [
            submit_turn({"category": "nonsense", "facts": "not a list"}),
            submit_turn({"category": None, "facts": 5, "category_evidence": "x"}),
            submit_turn({"facts": [None], "summary_en": 3}),
        ]
        model = ScriptedModel(bad)
        self.factory = lambda key, name: model
        super().setUp()

    def test_three_bad_submissions_go_to_staff_and_can_be_approved(self):
        run_id = self.start(mode="live", case="police-call")
        self.wait(run_id, "staff")
        status, data = self.api("GET", f"/api/runs/{run_id}")
        self.assertEqual(status, 200)
        self.assertEqual((data["status"], data["route"]["route"]), ("staff", "staff_review"))
        self.assertEqual(data["category_plain"]["en"], "We could not tell what kind of problem this is.")
        status, data = self.api("POST", f"/api/runs/{run_id}/approve", {"reviewer": "R", "ok": True})
        self.assertEqual(status, 200)
        self.assertEqual(self.run_data(run_id)["status"], "done")


class KeyNeverLeaksTest(ApiBase):
    def setUp(self):
        self.stub = StubGemini([(429, {"error": {"message": f"bad key {KEY}"}})])
        self.addCleanup(self.stub.close)
        stub = self.stub
        self.factory = lambda key, model: GeminiModel(key, model, base_url=stub.url, sleep=lambda s: None)
        super().setUp()

    def test_no_response_contains_the_key(self):
        run_id = self.start(mode="live", case="police-call")
        self.wait(run_id, "failed")
        data = self.run_data(run_id)
        self.assertIn("429", data["error"])
        self.assertEqual(self.stub.requests[0]["key"], KEY)
        self.request("GET", "/api/config")
        self.request("GET", "/")
        self.request("GET", "/api/cases/police-call/voice.wav")
        self.request("POST", "/api/runs", raw="{bad")
        self.request("GET", "/api/runs/abcdefabcdef")
        self.assertTrue(self.bodies)
        for payload in self.bodies:
            self.assertNotIn(KEY.encode(), payload)


class ShippedRecordingsTest(unittest.TestCase):
    def test_every_recording_still_replays_to_the_expected_answer(self):
        for case_id in ("police-call", "missing-mixer", "wrong-transfer"):
            folder = ROOT / "data" / "cases" / case_id
            with self.subTest(case=case_id):
                if not (folder / "replay.json").is_file():
                    self.skipTest(f"{case_id} has no replay.json")
                case = json.loads((folder / "case.json").read_text(encoding="utf-8"))
                model = ReplayModel(json.loads((folder / "replay.json").read_text(encoding="utf-8")), delay=0)
                result = agent.investigate({}, RECORDS, lambda *a: None, lambda hi, en: model.take_answer(), model)
                self.assertTrue(result["passed"], case_id)
                self.assertEqual(result["findings"]["category"], case["expected"]["category"], case_id)
                self.assertEqual(result["findings"]["payment_id"], case["expected"]["payment_id"], case_id)


class ShippedDataTest(unittest.TestCase):
    def test_case_files_follow_the_contract(self):
        for case_id in ("police-call", "missing-mixer", "wrong-transfer"):
            case = json.loads((ROOT / "data" / "cases" / case_id / "case.json").read_text(encoding="utf-8"))
            self.assertEqual(case["id"], case_id)
            self.assertTrue(45 <= len(case["voice_text"].split()) <= 70, case_id)
            self.assertIn(len(case["screenshot_lines"]), range(5, 8))
            self.assertTrue(all(set(l) == {"from", "time", "text"} and l["from"] in ("them", "me") for l in case["screenshot_lines"]))
            self.assertEqual(set(case["expected"]), {"category", "payment_id"})
            self.assertTrue(any(re.search("[ऀ-ॿ]", t) for t in [case["voice_text"]]))

    def test_records(self):
        ids = {p["id"] for p in RECORDS["payments"]}
        self.assertTrue({"PAY-7001", "PAY-7002", "PAY-7003"} <= ids)
        self.assertEqual(RECORDS["customer"]["id"], "CUS-2041")


if __name__ == "__main__":
    unittest.main()
