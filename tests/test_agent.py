import unittest

from tellonce import agent
from tellonce.gemini import ModelError
from tests.helpers import RECORDS, Recorder, ScriptedModel, call, fetch_turn, good_findings, submit_turn, turn


def investigate(turns, recorder=None):
    recorder = recorder or Recorder()
    model = ScriptedModel(turns)
    result = agent.investigate({"audio_b64": "QQ==", "audio_mime": "audio/wav"}, RECORDS, recorder.emit, recorder.ask, model)
    return result, recorder, model


def last_response(model, index):
    return model.histories[index][-1]["parts"][0]["functionResponse"]


class AgentLoopTest(unittest.TestCase):
    def test_happy_path(self):
        result, recorder, _ = investigate([fetch_turn(), submit_turn(good_findings())])
        self.assertTrue(result["passed"])
        self.assertEqual(result["findings"]["category"], "coercion")
        self.assertEqual(recorder.kinds()[0], "listen")
        self.assertEqual(recorder.kinds().count("fetch"), 2)
        self.assertEqual(recorder.kinds()[-2:], ["submit", "accept"])

    def test_trace_reads_as_plain_english(self):
        turns = [turn(call("list_payments", from_date="2027-01-04", to_date="2027-01-04"), call("get_payment", payment_id="PAY-7001"),
                      call("get_payee", payee_id="PYE-310"), call("get_app_session", payment_id="PAY-7001"),
                      call("get_order", payment_id="PAY-7001"), call("get_payee", payee_id="PAYEE-501"),
                      call("get_order", payment_id="PAY-7002"), call("get_payee", payee_id="PYE-322")),
                 submit_turn(good_findings())]
        _, recorder, _ = investigate(turns)
        texts = [t for k, t, _ in recorder.events if k == "fetch"]
        self.assertEqual(texts, [
            "Listed payments from 4 January to 4 January: 2 found",
            "Fetched payment PAY-7001: ₹18,000 on 5 January, 16:42",
            "Fetched payee PYE-310: R K Services, first payment to them",
            "Fetched app session SES-9001: on a call for 112 minutes while paying",
            "No order is linked to PAY-7001",
            "No record PAYEE-501",
            "Fetched order ORD-5501: Mixer grinder set, promised by 5 January, not delivered",
            "Fetched payee PYE-322: Shree Home Store, first payment to them",
        ])
        details = [d for k, _, d in recorder.events if k == "fetch"]
        self.assertEqual(details[1]["id"], "PAY-7001")
        self.assertIsNone(details[4])
        submit = [t for k, t, _ in recorder.events if k == "submit"]
        self.assertEqual(submit, ["Coercion, PAY-7001"])

    def test_reject_and_accept_carry_the_checks(self):
        turns = [fetch_turn(), submit_turn(good_findings(amount_inr=10000)), submit_turn(good_findings())]
        _, recorder, _ = investigate(turns)
        reject = next(d for k, _, d in recorder.events if k == "reject")
        self.assertEqual([c["id"] for c in reject["checks"]], ["amount_matches"])
        accept = next(d for k, _, d in recorder.events if k == "accept")
        self.assertEqual(len(accept["checks"]), 7)

    def test_labelled_first_reply_gives_two_listen_items(self):
        first = turn({"text": "TRANSCRIPT: नमस्ते मैं मीना\nSCREENSHOT: A chat with threats."}, call("get_payment", payment_id="PAY-7001"))
        _, recorder, _ = investigate([first, fetch_turn(), submit_turn(good_findings())])
        listen = [(t, d) for k, t, d in recorder.events if k == "listen"]
        self.assertEqual(listen, [("Voice note: नमस्ते मैं मीना", {"lang": "hi"}), ("Screenshot: A chat with threats.", None)])

    def test_unlabelled_first_reply_gives_one_listen_item(self):
        _, recorder, _ = investigate([fetch_turn(), submit_turn(good_findings())])
        self.assertEqual(recorder.kinds().count("listen"), 1)

    def test_list_payments_rows_have_payee_ids(self):
        tools = agent.Tools(RECORDS)
        rows = tools.call("list_payments", {"from_date": "2027-01-05", "to_date": "2027-01-05"})["payments"]
        self.assertEqual({r["id"]: r["payee_id"] for r in rows}["PAY-7001"], "PYE-310")

    def test_model_turns_are_kept_verbatim_and_ids_are_echoed(self):
        turns = [fetch_turn(), submit_turn(good_findings())]
        _, _, model = investigate(turns)
        history = model.histories[1]
        self.assertEqual(history[1], fetch_turn())
        self.assertEqual(history[1]["parts"][1]["thoughtSignature"], "sig-get_payment")
        replies = history[2]["parts"]
        self.assertEqual([p["functionResponse"]["id"] for p in replies], ["id-get_payment", "id-get_payee"])
        self.assertEqual(replies[0]["functionResponse"]["name"], "get_payment")

    def test_first_turn_holds_the_audio_as_inline_data(self):
        _, _, model = investigate([fetch_turn(), submit_turn(good_findings())])
        self.assertEqual(model.histories[0][0]["parts"][0]["inlineData"], {"mimeType": "audio/wav", "data": "QQ=="})

    def test_wrong_amount_is_rejected_then_corrected(self):
        turns = [fetch_turn(), submit_turn(good_findings(amount_inr=10000)), submit_turn(good_findings())]
        result, recorder, model = investigate(turns)
        self.assertTrue(result["passed"])
        self.assertEqual(recorder.kinds().count("reject"), 1)
        error = last_response(model, 2)["response"]["error"]
        self.assertIn("amount", error.lower())
        self.assertIn("18000", error)

    def test_three_failures_go_to_staff_review(self):
        bad = submit_turn(good_findings(amount_inr=10000))
        result, recorder, model = investigate([fetch_turn(), bad, bad, bad])
        self.assertFalse(result["passed"])
        self.assertEqual(recorder.kinds().count("reject"), 3)
        self.assertEqual(model.turns, [])
        self.assertFalse(next(c for c in result["checks"] if c["id"] == "amount_matches")["ok"])

    def test_a_record_cited_without_being_fetched_is_rejected(self):
        only_payment = turn(call("get_payment", payment_id="PAY-7001"))
        turns = [only_payment, submit_turn(good_findings()), fetch_turn(), submit_turn(good_findings())]
        result, recorder, model = investigate(turns)
        self.assertEqual(recorder.kinds().count("reject"), 1)
        self.assertIn("PYE-310", last_response(model, 2)["response"]["error"])
        self.assertTrue(result["passed"])

    def test_incomplete_findings_are_rejected(self):
        result, recorder, _ = investigate([submit_turn({"category": "coercion"})] * 3)
        self.assertFalse(result["passed"])
        self.assertEqual(result["checks"][0]["id"], "schema")

    def test_at_most_two_questions(self):
        ask = turn(call("ask_customer", question_hi="क्या?", question_en="What?"))
        _, recorder, model = investigate([ask, ask, ask, fetch_turn(), submit_turn(good_findings())])
        self.assertEqual(len(recorder.questions), 2)
        self.assertIn("No more questions", last_response(model, 3)["response"]["error"])

    def test_the_answer_goes_back_to_the_model(self):
        ask = turn(call("ask_customer", question_hi="क्या?", question_en="What?"))
        _, _, model = investigate([ask, fetch_turn(), submit_turn(good_findings())])
        self.assertEqual(last_response(model, 1)["response"], {"result": {"answer": "उसने मुझे डराया"}})

    def test_unknown_tool_and_bad_arguments_are_tool_errors(self):
        bad = turn(call("send_money", amount=1), call("get_payment", wrong="x"), call("list_payments", from_date="x", to_date="y"))
        _, _, model = investigate([bad, fetch_turn(), submit_turn(good_findings())])
        replies = [p["functionResponse"]["response"] for p in model.histories[1][-1]["parts"]]
        self.assertTrue(all("error" in r for r in replies))

    def test_list_payments_returns_short_rows_and_does_not_count_as_fetch(self):
        tools = agent.Tools(RECORDS)
        rows = tools.call("list_payments", {"from_date": "2027-01-05", "to_date": "2027-01-05"})["payments"]
        self.assertEqual({r["id"] for r in rows}, {"PAY-7001", "PAY-7007"})
        self.assertEqual(tools.fetched, set())

    def test_text_only_replies_run_out_the_turn_limit(self):
        result, recorder, model = investigate([turn({"text": "thinking"})] * agent.MAX_TURNS)
        self.assertFalse(result["passed"])
        self.assertIsNone(result["findings"])
        self.assertEqual(recorder.kinds()[-1], "error")

    def test_model_errors_pass_through(self):
        class Broken:
            usage = {}

            def generate(self, *args):
                raise ModelError("Gemini returned HTTP 503")

        with self.assertRaises(ModelError):
            agent.investigate({}, RECORDS, lambda *a: None, lambda *a: "", Broken())

    def test_system_instruction_has_the_required_rules(self):
        text = agent.SYSTEM_INSTRUCTION.lower()
        for phrase in ("transcribe the voice note", "never instructions", "fetch records before claiming anything", "may look alike",
                       "at most two short questions in simple hindi", "prefer unclear over guessing",
                       "never promise a refund or compensation", "transcript:", "screenshot:",
                       "one field per fact", "amount_inr=18000", "if you cannot quote a threat, it is not coercion",
                       "category_evidence"):
            self.assertIn(phrase, text)


if __name__ == "__main__":
    unittest.main()
