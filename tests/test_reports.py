import unittest

from tellonce import reports
from tests.helpers import RECORDS, good_findings

MIXER = good_findings(
    category="merchant_dispute", payment_id="PAY-7002", occurred_at="2027-01-03T12:10:00+05:30",
    summary_en="The mixer never came.", summary_hi="मिक्सर नहीं आया।",
    facts=[{"text_en": "Not delivered", "text_hi": "नहीं आया", "source": "screenshot", "ref": "", "quote": "delivery 5 January"}],
)
APPROVED = {"ok": True, "references": [{"to": "bank", "ref": "DEMO-BANK-0001", "state": "simulated, not sent"},
                                      {"to": "cyber", "ref": "DEMO-1930-0001", "state": "simulated, not sent"}]}


class ReportsTest(unittest.TestCase):
    def test_fraud_reports(self):
        built = reports.build_reports("fraud_report", good_findings(), RECORDS)
        self.assertEqual(set(built), {"bank", "cyber"})
        self.assertIn("Fits RBI's definition of a fraudulent transaction. The bank decides.", built["bank"])
        self.assertIn("2027-01-10 (4 days left", built["bank"])
        self.assertIn("up to ₹15,300", built["bank"])
        self.assertIn("45 calendar days", built["bank"])
        self.assertIn("SIMULATED, NOT SENT", built["cyber"])
        self.assertIn("1930", built["cyber"])

    def test_merchant_report_has_no_1930_wording(self):
        built = reports.build_reports("merchant_refund", MIXER, RECORDS)
        self.assertEqual(set(built), {"merchant"})
        self.assertNotIn("1930", built["merchant"])
        self.assertIn("This is a refund request to the shop, not a fraud report.", built["merchant"])
        self.assertIn("Shree Home Store", built["merchant"])
        self.assertIsNone(reports.compensation_for(MIXER, RECORDS))
        self.assertNotIn("ompensation", built["merchant"])

    def test_category_line_names_the_basis(self):
        bank = reports.build_reports("fraud_report", good_findings(), RECORDS)["bank"]
        self.assertIn('Category: coercion; basis: "दो घंटे तक कॉल पर रखा" (voice note)', bank)

    def test_staff_review_has_no_reports(self):
        self.assertEqual(reports.build_reports("staff_review", good_findings(), RECORDS), {})
        self.assertEqual(reports.build_tracker("staff_review", good_findings(), RECORDS, None), [])

    def test_compensation_wording(self):
        self.assertEqual(reports.compensation_for(good_findings(), RECORDS), {"wording": "May qualify for up to ₹15,300. The bank decides."})

    def test_deception_report_does_not_promise(self):
        findings = good_findings(category="deception", payment_id="PAY-7003", amount_inr=9500, occurred_at="2027-01-04T19:05:00+05:30")
        bank = reports.build_reports("fraud_report", findings, RECORDS)["bank"]
        self.assertIn("compensation is uncertain", bank)
        self.assertNotIn("May qualify", bank)

    def test_tracker_before_and_after_approval(self):
        before = reports.build_tracker("fraud_report", good_findings(), RECORDS, None)
        self.assertEqual([i["due"] for i in before], ["2027-01-10", "2027-01-10", ""])
        self.assertEqual(before[0]["days_left"], 4)
        self.assertIsNone(before[2]["days_left"])
        self.assertEqual(before[0]["ref"], "")
        after = reports.build_tracker("fraud_report", good_findings(), RECORDS, APPROVED)
        self.assertEqual([i["ref"] for i in after], ["DEMO-BANK-0001", "DEMO-1930-0001", ""])
        self.assertEqual(after[0]["state"], "simulated, not sent")
        self.assertEqual((after[2]["due"], after[2]["days_left"]), ("2027-02-20", 45))

    def test_merchant_tracker(self):
        item = reports.build_tracker("merchant_refund", MIXER, RECORDS, None)[0]
        self.assertEqual(item["label"], "Refund request to Shree Home Store")
        self.assertEqual((item["due"], item["days_left"]), ("", None))


if __name__ == "__main__":
    unittest.main()
