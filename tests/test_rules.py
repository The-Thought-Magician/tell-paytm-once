import unittest
from datetime import date, timedelta

from tellonce import rules


def precheck(amount, stamp):
    return rules.compensation_precheck(amount, rules.parse_time(stamp))


class RulesTest(unittest.TestCase):
    def test_due_date_is_five_days_later(self):
        self.assertEqual(rules.due_date(rules.parse_time("2027-01-05T16:42:00+05:30")), date(2027, 1, 10))

    def test_days_left_counts_from_simulated_today(self):
        self.assertEqual(rules.days_left(date(2027, 1, 10)), 4)
        self.assertEqual(rules.days_left(date(2027, 1, 5)), -1)

    def test_routes_and_wording(self):
        self.assertEqual(rules.route_for("coercion"), "fraud_report")
        self.assertEqual(rules.route_for("deception"), "fraud_report")
        self.assertEqual(rules.route_for("merchant_dispute"), "merchant_refund")
        self.assertEqual(rules.route_for("unclear"), "staff_review")
        self.assertEqual(rules.route_for("invented"), "staff_review")
        self.assertIn("does not clearly cover", rules.wording_for("deception"))

    def test_start_boundary(self):
        self.assertFalse(precheck(1000, "2026-12-31T23:59:00+05:30")["passes"])
        self.assertTrue(precheck(1000, "2027-01-01T00:00:00+05:30")["passes"])

    def test_end_boundary(self):
        self.assertTrue(precheck(1000, "2027-12-31T23:59:00+05:30")["passes"])
        self.assertFalse(precheck(1000, "2028-01-01T00:00:00+05:30")["passes"])

    def test_loss_limit(self):
        self.assertTrue(precheck(50000, "2027-01-05T10:00:00+05:30")["passes"])
        self.assertFalse(precheck(50001, "2027-01-05T10:00:00+05:30")["passes"])

    def test_late_report_fails(self):
        later = rules.NOW + timedelta(days=2)
        result = rules.compensation_precheck(1000, rules.parse_time("2027-01-01T10:00:00+05:30"), later)
        self.assertFalse(result["passes"])
        self.assertIn("five-day", result["reasons"][0])

    def test_figure_is_85_percent(self):
        self.assertEqual(precheck(18000, "2027-01-05T16:42:00+05:30")["up_to_inr"], 15300)
        self.assertEqual(precheck(9500, "2027-01-04T19:05:00+05:30")["up_to_inr"], 8075)

    def test_figure_is_capped_at_25000(self):
        self.assertEqual(precheck(30000, "2027-01-05T10:00:00+05:30")["up_to_inr"], 25000)
        self.assertEqual(precheck(50000, "2027-01-05T10:00:00+05:30")["up_to_inr"], 25000)

    def test_wording_never_promises(self):
        text = rules.compensation_wording(precheck(18000, "2027-01-05T16:42:00+05:30"), "coercion")
        self.assertEqual(text, "May qualify for up to ₹15,300. The bank decides.")

    def test_deception_wording_is_not_a_promise(self):
        text = rules.compensation_wording(precheck(9500, "2027-01-04T19:05:00+05:30"), "deception")
        self.assertEqual(text, "RBI's definition does not clearly cover this, so compensation is uncertain. "
                               "If the bank accepts it as fraud, the limit would be ₹8,075. The bank decides.")


class CategoryPlainTest(unittest.TestCase):
    def test_every_category_has_english_and_hindi(self):
        for category in rules.CATEGORIES:
            plain = rules.category_plain(category)
            self.assertTrue(plain["en"] and plain["hi"], category)
        self.assertEqual(rules.category_plain("coercion")["en"], "You approved this payment because someone threatened or pressured you.")


if __name__ == "__main__":
    unittest.main()
