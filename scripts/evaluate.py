import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from record import ROOT, run_case  # noqa: E402
from tellonce import records as rec  # noqa: E402
from tellonce.gemini import ModelError  # noqa: E402

CASES = ("police-call", "missing-mixer", "wrong-transfer")


def evaluate(case_id, runs):
    rows = []
    for number in range(1, runs + 1):
        try:
            case, result, _, _ = run_case(case_id, lambda *args: None)
        except ModelError as err:
            rows.append((case_id, number, "model error", str(err), "FAIL"))
            continue
        findings = result["findings"] or {}
        expected = case["expected"]
        same = result["passed"] and findings.get("category") == expected["category"] and findings.get("payment_id") == expected["payment_id"]
        rows.append((case_id, number, str(findings.get("category")), str(findings.get("payment_id")), "ok" if same else "FAIL"))
    return rows


def main():
    args = sys.argv[1:]
    runs = int(args[0]) if args and args[0].isdigit() else 3
    cases = [a for a in args if not a.isdigit()] or list(CASES)
    for case_id in cases:
        if rec.case_dir(ROOT / "data" / "cases", case_id) is None:
            sys.exit(f"Unknown case {case_id!r}")
    rows = [row for case_id in cases for row in evaluate(case_id, runs)]
    print(f"{'case':<16}{'run':<5}{'category':<20}{'payment':<12}result")
    for row in rows:
        print(f"{row[0]:<16}{row[1]:<5}{row[2]:<20}{row[3]:<12}{row[4]}")
    print(f"{sum(r[4] == 'ok' for r in rows)} of {len(rows)} matched `expected`")


if __name__ == "__main__":
    main()
