import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from tellonce import agent, records as rec  # noqa: E402
from tellonce.gemini import GeminiModel, ModelError, RecordingModel  # noqa: E402


def run_case(case_id, emit):
    key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not key:
        sys.exit("Set GEMINI_API_KEY in the environment first.")
    path = rec.case_dir(ROOT / "data" / "cases", case_id)
    if path is None:
        sys.exit(f"Unknown case {case_id!r}")
    case = rec.load_json(path / "case.json")
    answers = []

    def ask(question_hi, question_en):
        answer = rec.pick_answer(case["customer_answers"], question_hi, question_en)
        answers.append(answer)
        return answer

    model = RecordingModel(GeminiModel(key))
    result = agent.investigate(rec.case_inputs(path), rec.load_records(ROOT / "data" / "records.json"), emit, ask, model)
    return case, result, model, answers


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/record.py <case>")
    try:
        case, result, model, answers = run_case(sys.argv[1], lambda kind, text, detail=None: print(f"[{kind}] {text}"))
    except ModelError as err:
        sys.exit(f"Model error: {err}")
    if not result["passed"]:
        sys.exit("The run did not pass its checks; nothing was written.")
    target = ROOT / "data" / "cases" / case["id"] / "replay.json"
    recording = {"case": case["id"], "model": model.model, "turns": model.turns, "answers": answers}
    target.write_text(json.dumps(recording, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {target}")


if __name__ == "__main__":
    main()
