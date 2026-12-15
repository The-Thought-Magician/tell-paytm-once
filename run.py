import argparse
import base64
import binascii
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from tellonce import records as rec
from tellonce import rules, runs
from tellonce.gemini import GeminiModel, ReplayModel, model_name

ROOT = Path(__file__).resolve().parent
MAX_BODY = 8 * 1024 * 1024
DISCLAIMER = "Hackathon prototype on made-up data, not a Paytm product. Nothing is sent to any bank, 1930 or Paytm."
AUDIO_MIMES = ("audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/webm", "audio/mp4", "audio/aac", "audio/flac")
IMAGE_MIMES = ("image/png", "image/jpeg", "image/webp")
CASE_FILES = {"voice.wav": "audio/wav", "screenshot.png": "image/png"}
STATIC_TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon",
}
CSP = "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:"
RUN_ID = r"([0-9a-f]{12})"


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def _text(body, field, limit, required=True):
    value = body.get(field, "" if not required else None)
    if not isinstance(value, str) or (required and not value.strip()) or len(value) > limit:
        raise ApiError(400, f"{field} must be text of 1 to {limit} characters" if required else f"{field} must be text up to {limit} characters")
    return value.strip()


def _bool(body, field):
    if not isinstance(body.get(field), bool):
        raise ApiError(400, f"{field} must be true or false")
    return body[field]


def _upload(body, kind, mimes):
    data, mime = body.get(f"{kind}_b64"), body.get(f"{kind}_mime")
    if mime not in mimes:
        raise ApiError(400, f"{kind}_mime must be one of {', '.join(mimes)}")
    try:
        if not isinstance(data, str) or not base64.b64decode(data, validate=True):
            raise ValueError
    except (ValueError, binascii.Error):
        raise ApiError(400, f"{kind}_b64 must be non-empty base64") from None
    return {f"{kind}_b64": data, f"{kind}_mime": mime}


class App:
    def __init__(self, data_dir, web_dir, cases_dir=None, api_key=None, model=None, model_factory=GeminiModel):
        self.records = rec.load_records(Path(data_dir) / "records.json")
        self.web_dir = Path(web_dir).resolve()
        self.cases_dir = Path(cases_dir or Path(data_dir) / "cases")
        self.api_key = api_key or None
        self.model_name = model or model_name()
        self.model_factory = model_factory
        self.store = runs.RunStore()

    def config(self):
        return {"now": rules.NOW.isoformat(), "live": bool(self.api_key), "model": self.model_name,
                "cases": rec.list_cases(self.cases_dir), "disclaimer": DISCLAIMER}

    def case_file(self, case_id, name):
        path = rec.case_dir(self.cases_dir, case_id)
        if path is None or name not in CASE_FILES or not (path / name).is_file():
            raise ApiError(404, "Not found")
        return (path / name).read_bytes(), CASE_FILES[name]

    def static_file(self, url_path):
        relative = unquote(url_path).lstrip("/") or "index.html"
        try:
            path = (self.web_dir / relative).resolve()
            if not path.is_relative_to(self.web_dir) or not path.is_file():
                raise ApiError(404, "Not found")
            return path.read_bytes(), STATIC_TYPES.get(path.suffix, "application/octet-stream")
        except (ValueError, OSError):
            raise ApiError(404, "Not found") from None

    def create_run(self, body):
        mode = body.get("mode")
        if mode == "replay":
            return self._start_replay(body.get("case"))
        if mode == "live":
            return self._start_live(body)
        raise ApiError(400, "mode must be replay or live")

    def _case_path(self, case_id):
        path = rec.case_dir(self.cases_dir, case_id)
        if path is None:
            raise ApiError(404, "Unknown case")
        return path

    def _start_replay(self, case_id):
        path = self._case_path(case_id)
        if not (path / "replay.json").is_file():
            raise ApiError(404, "There is no recording for this case")
        model = ReplayModel(rec.load_json(path / "replay.json"))
        return self._launch("replay", case_id, model, {}, replay=model)

    def _start_live(self, body):
        if not self.api_key:
            raise ApiError(400, "Live mode needs GEMINI_API_KEY on the server")
        if "audio_b64" in body or "image_b64" in body:
            inputs = {**_upload(body, "audio", AUDIO_MIMES), **_upload(body, "image", IMAGE_MIMES)}
            case_id = None
        else:
            case_id = body.get("case")
            path = self._case_path(case_id)
            if not all((path / name).is_file() for name in CASE_FILES):
                raise ApiError(404, "This case has no voice note or screenshot")
            inputs = rec.case_inputs(path)
        return self._launch("live", case_id, self.model_factory(self.api_key, self.model_name), inputs)

    def _launch(self, mode, case_id, model, inputs, replay=None):
        try:
            run = self.store.create(mode, case_id, self.records, replay)
        except runs.TooManyRuns as err:
            raise ApiError(429, str(err)) from None
        runs.launch(run, model, inputs)
        return {"run_id": run.id}

    def run(self, run_id):
        run = self.store.get(run_id)
        if run is None:
            raise ApiError(404, "Unknown run")
        return run

    def answer(self, run_id, body):
        text = _text(body, "text", 1000)
        self._guard(lambda: self.run(run_id).submit_answer(text))
        return {"ok": True}

    def confirm(self, run_id, body):
        ok = _bool(body, "ok")
        note = _text(body, "note", 500, required=False)
        self._guard(lambda: self.run(run_id).confirm(ok, note))
        return {"ok": True}

    def test_checks(self, run_id, body):
        return self._guard(lambda: self.run(run_id).test_checks())

    def approve(self, run_id, body):
        reviewer, ok = _text(body, "reviewer", 80), _bool(body, "ok")
        self._guard(lambda: self.run(run_id).approve(reviewer, ok, self.store.next_ref))
        return {"ok": True}

    @staticmethod
    def _guard(action):
        try:
            return action()
        except runs.Conflict as err:
            raise ApiError(409, str(err)) from None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def do_GET(self):
        self._serve(self._get)

    def do_POST(self):
        self._serve(self._post)

    def _serve(self, route):
        try:
            status, payload, content_type = route(urlsplit(self.path).path)
        except ApiError as err:
            status, payload, content_type = err.status, {"error": err.message}, None
        except Exception:
            status, payload, content_type = 500, {"error": "Something went wrong on the server"}, None
        self._send(status, payload, content_type)

    def _send(self, status, payload, content_type):
        if content_type is None:
            payload, content_type = json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8"
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if content_type in STATIC_TYPES.values():
            self.send_header("Content-Security-Policy", CSP)
        if status in (403, 411, 413):
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        self.wfile.write(payload)

    @property
    def app(self):
        return self.server.app

    def _get(self, path):
        if path == "/api/config":
            return 200, self.app.config(), None
        if match := re.fullmatch(r"/api/cases/([^/]+)/([^/]+)", path):
            data, content_type = self.app.case_file(*match.groups())
            return 200, data, content_type
        if match := re.fullmatch(rf"/api/runs/{RUN_ID}", path):
            return 200, self.app.run(match.group(1)).snapshot(), None
        if path.startswith("/api/"):
            raise ApiError(404, "Not found")
        data, content_type = self.app.static_file(path)
        return 200, data, content_type

    def _own_origin(self):
        port = self.server.server_address[1]
        hosts = (f"127.0.0.1:{port}", f"localhost:{port}")
        origin = self.headers.get("Origin")
        if self.headers.get("Host") not in hosts or (origin is not None and origin not in [f"http://{h}" for h in hosts]):
            raise ApiError(403, "This request did not come from this page")

    def _post(self, path):
        self._own_origin()
        body = self._read_json()
        if path == "/api/runs":
            return 200, self.app.create_run(body), None
        match = re.fullmatch(rf"/api/runs/{RUN_ID}/(answer|confirm|approve|test-checks)", path)
        if not match:
            raise ApiError(404, "Not found")
        action = getattr(self.app, match.group(2).replace("-", "_"))
        return 200, action(match.group(1), body), None

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise ApiError(411, "Content-Length is required") from None
        if length < 0 or length > MAX_BODY:
            raise ApiError(413, "The request body is over the 8 MB limit")
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "The body must be JSON") from None
        if not isinstance(body, dict):
            raise ApiError(400, "The body must be a JSON object")
        return body


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def make_server(app, port):
    server = Server(("127.0.0.1", port), Handler)
    server.app = app
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8300)
    args = parser.parse_args()
    app = App(ROOT / "data", ROOT / "web", api_key=(os.environ.get("GEMINI_API_KEY") or "").strip())
    server = make_server(app, args.port)
    print(f"Serving on http://127.0.0.1:{args.port} (live mode {'on' if app.api_key else 'off'})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
