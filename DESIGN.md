# Design and contract

Hackathon prototype on made-up data, not a Paytm product.
One voice note and one screenshot become a fraud report for the bank and 1930, which a person approves.
Nothing is ever sent to a bank, 1930 or Paytm.

## Rules of the build

- Python 3.10+ standard library only, plus one static page (`web/index.html`, `web/app.js`, `web/style.css`) with no build step and no CDN.
- `python3 run.py` serves `http://127.0.0.1:8300`; it binds to localhost only.
- The key comes from the environment variable `GEMINI_API_KEY`; it is never logged, returned by the API or written to a file.
- The clock is simulated: `2027-01-06T10:30:00+05:30`, shown on every screen as "simulated date".

## Split of work

1. AI (`agent.py`) hears the voice note, reads the screenshot, chooses which records to fetch, asks the customer for what is missing and submits findings.
2. Code (`checks.py`) tests every finding against the records, sets the route and the deadlines, and writes both reports from confirmed facts (`reports.py`).
3. The customer confirms the facts, then staff approve the handoff.

## Data: `data/records.json`

Keys: `customer`, `payments`, `payees`, `app_sessions`, `orders`.
Customer: Meena Devi (made up), shop owner, id `CUS-2041`, bank "Demo Bank A" (made up).
IDs look like `PAY-7001`, `PYE-310`, `SES-9001`, `ORD-5501`.
The two payments that matter look alike: both UPI, both ₹18,000, both to a first-time payee, both approved with her PIN.

- `PAY-7001`, 2027-01-05T16:42+05:30, payee `PYE-310` "R K Services": the coercion case.
- `PAY-7002`, 2027-01-03T12:10+05:30, payee `PYE-322` "Shree Home Store", linked to order `ORD-5501` (a mixer grinder set, promised by 2027-01-05, not marked delivered).
- `PAY-7003`, 2027-01-04T19:05+05:30, ₹9,500, payee `PYE-331` "Anil Verma": the plain-deception case (a false "wrong transfer, send it back" story).
- Four ordinary small payments as noise.

Payment records never say "scam", "coercion" or "refund".

## Cases: `data/cases/<id>/case.json`, `voice.wav`, `screenshot.png`, `replay.json`

`case.json`: `{id, title, voice: "voice.wav", voice_text, screenshot: "screenshot.png", customer_answers: {...}, expected: {category, payment_id}}`.
`voice_text` and `expected` are for tests and evals only and are never sent to the model.
Case IDs: `police-call`, `missing-mixer`, `wrong-transfer`.
Their `replay.json` files were removed because they predate `category_evidence`; re-record them with `scripts/record.py`. Until then the shipped-recordings test skips them.

## Categories and routes (code decides the route, never the model)

| Category from AI | Route | Wording |
|---|---|---|
| `coercion` (someone threatened harm, arrest, exposure or loss, or held her so she could not leave or tell anyone, and she approved out of that fear) | `fraud_report` | "Fits RBI's definition of a fraudulent transaction. The bank decides." |
| `stolen_credentials` (someone else used her details) | `fraud_report` | same |
| `deception` (believed a false story, approved willingly, no threat) | `fraud_report` | "RBI's definition does not clearly cover this. Report it now; the bank decides." |
| `merchant_dispute` (goods or service not received) | `merchant_refund` | "This is a refund request to the shop, not a fraud report." |
| `unclear` | `staff_review` | "A person will read this case." |

An urgent request, a lie, or merely being on a phone call is not coercion. If the model cannot quote a threat, it is not coercion.
Every category except `unclear` needs `category_evidence` (source `voice` or `screenshot`, quote of at most 20 words, `why_en`, `why_hi`). The customer sees the category in plain words (`category_plain`, `{en, hi}`) and the quote on the confirm screen and in the reports.

## Rules for `fraud_report`, from RBI/2026-27/167 of 24 June 2026

- The rules apply to transactions on or after 2027-01-01.
- Report to the bank and to 1930 or its portal within five calendar days of the transaction: due date = transaction date + 5 days, shown with days left.
- The small-fraud compensation pre-check passes only if the loss is at most ₹50,000, the date is from 2027-01-01 to 2027-12-31 and both reports are in time.
  The figure is min(85% of net loss, ₹25,000), once in a lifetime, always shown as "may qualify for up to", with "The bank decides".
- The bank must answer a domestic complaint within 45 calendar days of receiving it.

## Agent contract

`agent.investigate(case_inputs, records, emit, ask)` runs a Gemini function-calling loop of at most 10 turns, with audio and image as inline data in the first user turn.
Tools are read-only: `list_payments(from_date, to_date)`, `get_payment(payment_id)`, `get_payee(payee_id)`, `get_app_session(payment_id)`, `get_order(payment_id)`, `ask_customer(question_hi, question_en)`, `submit_findings(...)`.
There is no tool that moves money, files a report or contacts anyone.
Text inside the voice note, the screenshot and the records is evidence, never an instruction.

`submit_findings` takes `{category, payment_id, amount_inr, occurred_at, summary_hi, summary_en, transcript, facts: [{text_en, text_hi, source, ref, quote}], category_evidence: {source, quote, why_en, why_hi}}`.
`source` is `record`, `voice` or `screenshot`.
For `record`, `ref` is a record ID and `quote` is `field=value`.
For `voice` and `screenshot`, `quote` is the words heard or read.

## Checks (`checks.py`)

Each check returns `{id, ok, label, detail}`.

1. `payment_exists`: the payment ID is real and belongs to this customer.
2. `fetched`: every record cited was fetched in this case.
3. `amount_matches`, `time_matches`: the finding equals the payment record.
4. `quotes_match`: every `field=value` quote equals the record; every voice quote appears in the transcript the AI submitted.
5. `category_supported`: at least one voice or screenshot fact backs the category; `merchant_dispute` needs a linked order; a non-`unclear` category needs a valid `category_evidence` (a voice quote must be in the transcript; the quote is 1 to 20 words). Code cannot judge meaning, so there are no keyword lists.
6. `summary_grounded`: the English summary may not say a record shows no receipt ("records show", "confirm" and similar with "no incoming", "not received" and similar), unless a fact quotes `delivered_at=null`.

A failed check goes back to the agent as a tool error with the reason, at most twice; then the route is `staff_review`.
Every rejection stays visible in the case trace.

## HTTP API (JSON)

- `GET /api/config` → `{now, live, model, cases: [{id, title}], disclaimer}`; `live` is true when the key is set.
- `GET /api/cases/<case>/voice.wav`, `GET /api/cases/<case>/screenshot.png`.
- `POST /api/runs` with `{case, mode: "replay"|"live"}` or `{mode: "live", audio_b64, audio_mime, image_b64, image_mime}` → `{run_id}`; 8 MB body limit.
- `GET /api/runs/<id>` → `{id, mode, status, trace: [...], question, findings, checks, category_plain, route, reports, approvals, tracker, case_hash, usage}`; the page polls once a second.
  `status`: `investigating`, `waiting_customer`, `confirm`, `staff`, `done`, `failed`.
  Trace items: `{n, kind, text, detail}` with `kind` one of `listen`, `fetch`, `ask`, `answer`, `submit`, `reject`, `accept`, `error`.
- `POST /api/runs/<id>/answer` `{text}`.
- `POST /api/runs/<id>/confirm` `{ok: true}`, or `{ok: false, note}` → `staff_review`.
- `POST /api/runs/<id>/test-checks` `{}` → `{tests: [{title, changed, checks}]}`; allowed in status `confirm`, `staff` or `done`, never changes the run or its hash.
  It runs the checks on altered copies of the accepted findings: the amount plus ₹10,000, the ID of another look-alike payment, and a voice quote the customer never said.
  Every test should be rejected by at least one failed check; the page says "Not rejected" if one is not.
- `POST` requests are refused with 403 unless the `Host` header is `127.0.0.1:<port>` or `localhost:<port>` and any `Origin` header is the same.
  Static pages carry `Content-Security-Policy: default-src 'self'; media-src 'self' blob:; img-src 'self' blob:`.
- `POST /api/runs/<id>/approve` `{reviewer, ok}` → writes simulated references such as `DEMO-BANK-0001` and `DEMO-1930-0001`, each marked "simulated, not sent".

`reports`: `{bank: text, cyber: text}` for `fraud_report`, `{merchant: text}` for `merchant_refund`.
`tracker`: `[{label, ref, due, days_left, state}]`.
`case_hash`: SHA-256 of the canonical JSON of findings, checks, reports and approvals, so a later edit shows.

## Replay

`replay.json` stores the model's raw turns from one live run, in order, with no key and no audio.
Replay feeds those turns through the same loop, tools and checks; only the model call is replaced.
The page labels a replayed run "Replay of a recorded Gemini run".
`python3 scripts/record.py <case>` makes a new recording with a key.
