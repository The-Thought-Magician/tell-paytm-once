import json
import os
import socket
import time
import urllib.error
import urllib.request

DEFAULT_MODEL = "gemini-3.5-flash-lite"
BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
TIMEOUT_SECONDS = 60
BACKOFF_SECONDS = (5.0, 20.0, 35.0)
RETRY_CODES = (429, 500, 502, 503, 504)


class ModelError(Exception):
    pass


def model_name():
    return os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL


def _new_usage():
    return {"model_turns": 0, "prompt_tokens": 0, "output_tokens": 0}


class GeminiModel:
    def __init__(self, api_key, model=None, base_url=BASE_URL, sleep=time.sleep):
        self._key = api_key
        self.model = model or model_name()
        self._base_url = base_url
        self._sleep = sleep
        self.usage = _new_usage()

    def _safe(self, text):
        return text.replace(self._key, "[key hidden]") if self._key else text

    def _post(self, body):
        request = urllib.request.Request(
            f"{self._base_url}/models/{self.model}:generateContent",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": self._key},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.loads(response.read().decode("utf-8"))

    def _call(self, body):
        for attempt in range(len(BACKOFF_SECONDS) + 1):
            try:
                return self._post(body)
            except urllib.error.HTTPError as err:
                err.close()
                retry = err.code in RETRY_CODES and attempt < len(BACKOFF_SECONDS)
                if not retry:
                    raise ModelError(f"Gemini returned HTTP {err.code}") from None
                self._sleep(BACKOFF_SECONDS[attempt])
            except (socket.timeout, TimeoutError):
                raise ModelError("Gemini did not answer in 60 seconds") from None
            except (urllib.error.URLError, OSError, ValueError):
                raise ModelError("Could not reach Gemini") from None

    def generate(self, history, system, tools):
        body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": history, "tools": tools}
        data = self._call(body)
        self._count(data.get("usageMetadata") or {})
        candidates = data.get("candidates") or []
        content = candidates[0].get("content") if candidates else None
        if not content or not content.get("parts"):
            reason = (candidates[0].get("finishReason") if candidates else None) or (data.get("promptFeedback") or {}).get("blockReason")
            raise ModelError(self._safe(f"Gemini gave no answer ({reason or 'empty reply'})"))
        return content

    def _count(self, meta):
        self.usage["model_turns"] += 1
        self.usage["prompt_tokens"] += meta.get("promptTokenCount", 0)
        self.usage["output_tokens"] += meta.get("candidatesTokenCount", 0) + meta.get("thoughtsTokenCount", 0)


class RecordingModel:
    def __init__(self, inner):
        self._inner = inner
        self.model = inner.model
        self.turns = []

    @property
    def usage(self):
        return self._inner.usage

    def generate(self, history, system, tools):
        content = self._inner.generate(history, system, tools)
        self.turns.append(content)
        return content


class ReplayModel:
    def __init__(self, recording, delay=None):
        self._turns = recording["turns"]
        self._answers = recording["answers"]
        self._next_turn = 0
        self._next_answer = 0
        self.delay = float(os.environ.get("REPLAY_DELAY", "1.2")) if delay is None else delay
        self.usage = _new_usage()

    def generate(self, history, system, tools):
        time.sleep(self.delay)
        if self._next_turn >= len(self._turns):
            raise ModelError("The recording ended before the case finished")
        content = self._turns[self._next_turn]
        self._next_turn += 1
        self.usage["model_turns"] += 1
        return content

    def suggested_answer(self):
        return self._answers[self._next_answer] if self._next_answer < len(self._answers) else ""

    def take_answer(self):
        answer = self.suggested_answer()
        self._next_answer += 1
        return answer
