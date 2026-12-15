import unittest

from tellonce import checks
from tests.helpers import RECORDS, good_findings

FETCHED = {"PAY-7001", "PYE-310"}


def run(findings, fetched=FETCHED):
    return {c["id"]: c for c in checks.run_checks(findings, RECORDS, fetched)}


def fact(source, ref, quote):
    return {"text_en": "x", "text_hi": "x", "source": source, "ref": ref, "quote": quote}


class ChecksTest(unittest.TestCase):
    def test_good_findings_pass_every_check(self):
        result = run(good_findings())
        self.assertEqual(set(result), {"payment_exists", "fetched", "amount_matches", "time_matches", "quotes_match", "summary_grounded", "category_supported"})
        self.assertTrue(all(c["ok"] for c in result.values()), result)
        self.assertTrue(all({"id", "ok", "label", "detail"} == set(c) for c in result.values()))

    def test_payment_exists_fails_for_unknown_payment(self):
        self.assertFalse(run(good_findings(payment_id="PAY-9999"))["payment_exists"]["ok"])

    def test_payment_exists_fails_for_another_customer(self):
        other = {**RECORDS, "customer": {**RECORDS["customer"], "id": "CUS-0001"}}
        result = {c["id"]: c for c in checks.run_checks(good_findings(), other, FETCHED)}
        self.assertFalse(result["payment_exists"]["ok"])

    def test_fetched_fails_when_a_cited_record_was_not_fetched(self):
        result = run(good_findings(), fetched={"PAY-7001"})
        self.assertFalse(result["fetched"]["ok"])
        self.assertIn("PYE-310", result["fetched"]["detail"])

    def test_fetched_fails_when_payment_itself_was_not_fetched(self):
        self.assertFalse(run(good_findings(), fetched={"PYE-310"})["fetched"]["ok"])

    def test_amount_matches_fails_on_wrong_amount(self):
        self.assertFalse(run(good_findings(amount_inr=10000))["amount_matches"]["ok"])

    def test_time_matches_accepts_other_offset_and_fails_on_other_time(self):
        self.assertTrue(run(good_findings(occurred_at="2027-01-05T11:12:00+00:00"))["time_matches"]["ok"])
        self.assertFalse(run(good_findings(occurred_at="2027-01-05T17:42:00+05:30"))["time_matches"]["ok"])
        self.assertFalse(run(good_findings(occurred_at="yesterday"))["time_matches"]["ok"])

    def test_record_quote_must_equal_the_record(self):
        findings = good_findings()
        findings["facts"][0]["quote"] = "amount_inr=10000"
        self.assertFalse(run(findings)["quotes_match"]["ok"])

    def test_record_quote_needs_field_and_value(self):
        findings = good_findings()
        findings["facts"][0]["quote"] = "eighteen thousand"
        self.assertFalse(run(findings)["quotes_match"]["ok"])

    def test_two_fields_in_one_quote_are_refused_with_a_hint(self):
        findings = good_findings()
        findings["facts"][0]["quote"] = "amount_inr=18000, method=UPI"
        result = run(findings)["quotes_match"]
        self.assertFalse(result["ok"])
        self.assertIn("use one field per fact", result["detail"])

    def test_quote_naming_a_missing_field_lists_the_record_fields(self):
        findings = good_findings()
        findings["facts"][1]["quote"] = "payee_name=R K Services"
        result = run(findings)["quotes_match"]
        self.assertIn("PYE-310 has no field payee_name. Its fields are id, name, upi_id", result["detail"])

    def test_summary_claiming_records_show_a_missing_receipt_fails(self):
        findings = good_findings(summary_en="The records show no incoming credit for her.")
        self.assertFalse(run(findings)["summary_grounded"]["ok"])

    def test_summary_claiming_non_receipt_passes_with_a_null_delivery_fact(self):
        findings = good_findings(summary_en="The records confirm the order was never received.")
        findings["facts"].append(fact("record", "ORD-5501", "delivered_at=null"))
        self.assertTrue(run(findings, FETCHED | {"ORD-5501"})["summary_grounded"]["ok"])

    def test_customer_only_summary_about_non_receipt_passes(self):
        findings = good_findings(summary_en="You told us that the item was never received.")
        self.assertTrue(run(findings)["summary_grounded"]["ok"])

    def test_category_needs_evidence(self):
        findings = good_findings()
        del findings["category_evidence"]
        result = run(findings)["category_supported"]
        self.assertFalse(result["ok"])
        self.assertIn("category_evidence", result["detail"])

    def test_evidence_voice_quote_must_be_in_the_transcript(self):
        findings = good_findings()
        findings["category_evidence"]["quote"] = "मुझे कुछ नहीं पता"
        self.assertFalse(run(findings)["category_supported"]["ok"])

    def test_evidence_quote_is_at_most_twenty_words(self):
        findings = good_findings()
        findings["category_evidence"]["source"] = "screenshot"
        findings["category_evidence"]["quote"] = " ".join(["word"] * 21)
        self.assertFalse(run(findings)["category_supported"]["ok"])
        findings["category_evidence"]["quote"] = " ".join(["word"] * 20)
        self.assertTrue(run(findings)["category_supported"]["ok"])

    def test_passing_detail_names_the_category_and_quote(self):
        detail = run(good_findings())["category_supported"]["detail"]
        self.assertEqual(detail, 'coercion: "दो घंटे तक कॉल पर रखा"')

    def test_unclear_needs_no_evidence(self):
        findings = good_findings(category="unclear", payment_id=None, amount_inr=None, occurred_at=None)
        del findings["category_evidence"]
        self.assertTrue(run(findings)["category_supported"]["ok"])

    def test_false_claims_are_all_rejected(self):
        tests = checks.false_claims(good_findings(), RECORDS, FETCHED)
        self.assertEqual(len(tests), 3)
        for test in tests:
            self.assertTrue(test["title"] and test["changed"])
            self.assertTrue(any(not c["ok"] for c in test["checks"]), test["title"])
        self.assertIn("₹28,000", tests[0]["changed"])
        self.assertIn("PAY-7002", tests[1]["changed"])
        self.assertFalse(next(c for c in tests[2]["checks"] if c["id"] == "quotes_match")["ok"])

    def test_false_claims_do_not_change_the_findings(self):
        findings = good_findings()
        checks.false_claims(findings, RECORDS, FETCHED)
        self.assertEqual(findings, good_findings())

    def test_voice_quote_must_be_in_the_transcript(self):
        findings = good_findings()
        findings["facts"][2]["quote"] = "मुझे कुछ नहीं पता"
        self.assertFalse(run(findings)["quotes_match"]["ok"])

    def test_category_needs_a_voice_or_screenshot_fact(self):
        findings = good_findings(facts=good_findings()["facts"][:2])
        self.assertFalse(run(findings)["category_supported"]["ok"])

    def test_merchant_dispute_needs_a_linked_order(self):
        findings = good_findings(category="merchant_dispute")
        self.assertFalse(run(findings)["category_supported"]["ok"])
        mixer = good_findings(
            category="merchant_dispute", payment_id="PAY-7002", occurred_at="2027-01-03T12:10:00+05:30",
            facts=[fact("record", "PAY-7002", "amount_inr=18000"), fact("screenshot", "", "delivery 5 January")],
        )
        self.assertTrue(run(mixer, {"PAY-7002"})["category_supported"]["ok"])

    def test_unclear_without_payment_skips_payment_checks(self):
        result = run(good_findings(category="unclear", payment_id=None, amount_inr=None, occurred_at=None,
                                   facts=[fact("voice", "", "दो घंटे तक कॉल पर रखा")]))
        self.assertEqual(set(result), {"fetched", "quotes_match", "summary_grounded", "category_supported"})
        self.assertTrue(all(c["ok"] for c in result.values()))


if __name__ == "__main__":
    unittest.main()
