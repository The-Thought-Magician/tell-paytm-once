# API

Every request and page needs the signed-in cookie, except `/login`, `POST /api/login` and the static build files.
The server keeps no state: after each step it returns the run plus a signed `token`, and the next step sends that token back.
A changed or expired token is refused, so the browser cannot alter findings, checks or reports.
Types are in `lib/engine/types.ts`.

- `POST /api/login` `{password}` returns `{ok: true}` and sets the cookie, or 401.
- `POST /api/logout` clears it.
- `GET /api/config` returns `Config`.
- `POST /api/runs` takes `{mode, case}`, or `{mode: "live", audio_b64, audio_mime, image_b64, image_mime}` with a body of at most 4 MB.
  It streams `application/x-ndjson`, one `StreamEvent` per line, and the last line is always the `run` event.
  `wait` means Gemini is busy and the server retries after that many seconds.
  Problems found before the stream starts return an `ApiError` with a 4xx or 5xx status.
- `POST /api/runs/answer` `{token, text}` continues a run that asked a question and streams the same way; uploaded cases send the same audio and image again.
- `POST /api/runs/confirm` `{token, ok, note?}` returns `{run, token}`.
- `POST /api/runs/test-checks` `{token}` returns `{tests: FalseClaim[]}`.
- `POST /api/runs/approve` `{token, reviewer, ok}` returns `{run, token}`.
- Sample files: `/cases/<id>/voice.wav` and `/cases/<id>/screenshot.png`.
