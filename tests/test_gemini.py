import unittest

from tellonce.gemini import GeminiModel, ModelError, RecordingModel, ReplayModel
from tests.helpers import StubGemini, fetch_turn

KEY = "SECRET-KEY-VALUE-123"
GOOD = {"candidates": [{"content": fetch_turn()}], "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 4, "thoughtsTokenCount": 2}}
LEAKY = {"error": {"message": f"bad key {KEY}", "status": "RESOURCE_EXHAUSTED"}}


class GeminiTest(unittest.TestCase):
    def setUp(self):
        self.sleeps = []

    def model(self, stub, name="gemini-test"):
        return GeminiModel(KEY, name, base_url=stub.url, sleep=self.sleeps.append)

    def test_request_shape_and_verbatim_content(self):
        stub = StubGemini([(200, GOOD)])
        self.addCleanup(stub.close)
        model = self.model(stub)
        content = model.generate([{"role": "user", "parts": [{"text": "hi"}]}], "system", [{"functionDeclarations": []}])
        self.assertEqual(content, fetch_turn())
        request = stub.requests[0]
        self.assertEqual(request["path"], "/models/gemini-test:generateContent")
        self.assertEqual(request["key"], KEY)
        self.assertEqual(request["body"]["systemInstruction"]["parts"][0]["text"], "system")
        self.assertNotIn(KEY, str(request["body"]))
        self.assertEqual(model.usage, {"model_turns": 1, "prompt_tokens": 10, "output_tokens": 6})

    def test_retries_twice_then_succeeds(self):
        stub = StubGemini([(429, LEAKY), (503, LEAKY), (200, GOOD)])
        self.addCleanup(stub.close)
        self.model(stub).generate([], "s", [])
        self.assertEqual(len(stub.requests), 3)
        self.assertEqual(self.sleeps, [5.0, 20.0])

    def test_gives_up_after_three_retries_without_leaking_the_key(self):
        stub = StubGemini([(500, LEAKY)])
        self.addCleanup(stub.close)
        with self.assertRaises(ModelError) as caught:
            self.model(stub).generate([], "s", [])
        self.assertEqual(len(stub.requests), 4)
        self.assertEqual(self.sleeps, [5.0, 20.0, 35.0])
        self.assertEqual(str(caught.exception), "Gemini returned HTTP 500")
        self.assertNotIn(KEY, str(caught.exception))

    def test_client_errors_are_not_retried(self):
        stub = StubGemini([(400, LEAKY)])
        self.addCleanup(stub.close)
        with self.assertRaises(ModelError):
            self.model(stub).generate([], "s", [])
        self.assertEqual(len(stub.requests), 1)

    def test_empty_answer_is_an_error(self):
        stub = StubGemini([(200, {"candidates": [{"finishReason": "SAFETY"}]})])
        self.addCleanup(stub.close)
        with self.assertRaisesRegex(ModelError, "SAFETY"):
            self.model(stub).generate([], "s", [])

    def test_default_model_name(self):
        self.assertEqual(GeminiModel(KEY).model, "gemini-3.5-flash-lite")


class ReplayTest(unittest.TestCase):
    def test_replay_returns_turns_in_order_and_answers(self):
        replay = ReplayModel({"turns": [{"a": 1}, {"b": 2}], "answers": ["x"]}, delay=0)
        self.assertEqual(replay.suggested_answer(), "x")
        self.assertEqual(replay.generate([], "", []), {"a": 1})
        self.assertEqual(replay.take_answer(), "x")
        self.assertEqual(replay.generate([], "", []), {"b": 2})
        with self.assertRaises(ModelError):
            replay.generate([], "", [])
        self.assertEqual(replay.suggested_answer(), "")

    def test_recording_model_keeps_turns(self):
        stub = StubGemini([(200, GOOD)])
        self.addCleanup(stub.close)
        recorder = RecordingModel(GeminiModel(KEY, "m", base_url=stub.url))
        recorder.generate([], "s", [])
        self.assertEqual(recorder.turns, [fetch_turn()])
        self.assertEqual(recorder.usage["model_turns"], 1)


if __name__ == "__main__":
    unittest.main()
