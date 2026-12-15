# API

Every page and call needs the sign-in cookie, except `/login`, `POST /api/login` and the static build files.
Without it, pages redirect to `/login` and API calls return 401.
Every POST must come from the same origin.
The server keeps no state: after each step it returns the run plus a signed `token`, and the next step sends that token back.
A changed token is refused, and a token older than two hours returns 410.
Types are in `lib/engine/types.ts`; errors are `{error, code}`.

- `POST /api/login` `{password}` returns `{ok: true}` and sets the cookie, or 401.
- `POST /api/logout` clears it.
- `GET /api/config` returns `Config`, including how many live runs are left today.
- `POST /api/runs` takes `{mode: "replay", case}`, `{mode: "live", case}`, or `{mode: "live", audio_b64, audio_mime, image_b64, image_mime}`.
  The body is at most 4 MB, the audio at most 3 MB and the image at most 1.5 MB.
  Live mode needs `GEMINI_API_KEY` on the server and is limited; over the limit returns 429.
  It streams `application/x-ndjson`, one `StreamEvent` per line, and the last line is the `run` event.
  `wait` means Gemini is busy and the server retries after that many seconds.
  Problems found before the stream starts return an error with a 4xx or 5xx status.
- `POST /api/runs/answer` `{token, text}` continues a run that asked a question and streams the same way; an uploaded live run sends the same audio and image again.
- `POST /api/runs/confirm` `{token, ok, note?}` returns `{run, token}`; `ok: false` sends the case to staff.
- `POST /api/runs/test-checks` `{token}` returns `{tests: FalseClaim[]}`.
- `POST /api/runs/approve` `{token, reviewer, ok}` returns `{run, token}`.
- Sample files: `/cases/<id>/voice.wav` and `/cases/<id>/screenshot.png`.
