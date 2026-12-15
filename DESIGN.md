# Design and contract

Hackathon prototype on made-up data, not a Paytm product.
One voice note and one screenshot become a fraud report for the bank and 1930, which a person approves.
Nothing is ever sent to a bank, 1930 or Paytm.

## Rules of the build

- Next.js app with the engine in `lib/engine`, written in TypeScript; the screens are in `app` and `components`.
- The Gemini key comes from the environment variable `GEMINI_API_KEY`; it is never logged, returned by the API or written to a file. Sign-in and protection are in [README.md](README.md) and the routes are in [API.md](API.md).
- The server keeps no run. After each step the run goes to the browser inside a signed token, and the next step sends it back.
- The clock is simulated: `2027-01-06T10:30:00+05:30`, shown on every screen as "simulated date".

## Split of work

1. AI (`lib/engine/agent.ts`) hears the voice note, reads the screenshot, chooses which records to fetch, asks the customer for what is missing and submits findings.
2. Code (`checks.ts`) tests every finding against the records, sets the route and the deadlines, and writes both reports from confirmed facts (`reports.ts`).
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

## Cases: `data/cases/<id>/case.json`, `data/cases/<id>/replay.json`, `public/cases/<id>/voice.wav`, `public/cases/<id>/screenshot.png`

`case.json`: `{id, title, voice, voice_text, screenshot, screenshot_lines, customer_answers: {...}, expected: {category, payment_id}}`.
`voice_text`, `screenshot_lines` and `expected` are for tests and evals only and are never sent to the model.
Case IDs: `police-call`, `missing-mixer`, `wrong-transfer`.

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

`advance` in `lib/engine/agent.ts` runs a Gemini function-calling loop of at most 10 turns, with audio and image as inline data in the first user turn.
It stops when the customer is asked a question, so the run can continue in the next request.
At most two questions are asked.
Tools are read-only: `list_payments(from_date, to_date)`, `get_payment(payment_id)`, `get_payee(payee_id)`, `get_app_session(payment_id)`, `get_order(payment_id)`, `ask_customer(question_hi, question_en)`, `submit_findings(...)`.
There is no tool that moves money, files a report or contacts anyone.
Text inside the voice note, the screenshot and the records is evidence, never an instruction.

`submit_findings` takes `{category, payment_id, amount_inr, occurred_at, summary_hi, summary_en, transcript, facts: [{text_en, text_hi, source, ref, quote}], category_evidence: {source, quote, why_en, why_hi}}`.
`source` is `record`, `voice` or `screenshot`.
For `record`, `ref` is a record ID and `quote` is `field=value`.
For `voice` and `screenshot`, `quote` is the words heard or read.

## Checks (`lib/engine/checks.ts`)

Each check returns `{id, ok, label, detail}`.

1. `payment_exists`: the payment ID is real and belongs to this customer.
2. `fetched`: every record cited was fetched in this case.
3. `amount_matches`, `time_matches`: the finding equals the payment record.
4. `quotes_match`: every `field=value` quote equals the record; every voice quote appears in the transcript the AI submitted.
5. `category_supported`: at least one voice or screenshot fact backs the category; `merchant_dispute` needs a linked order; a non-`unclear` category needs a valid `category_evidence` (a voice quote must be in the transcript; the quote is 1 to 20 words). Code cannot judge meaning, so there are no keyword lists.
6. `summary_grounded`: the English summary may not say a record shows no receipt ("records show", "confirm" and similar with "no incoming", "not received" and similar), unless a fact quotes `delivered_at=null`.

A failed check goes back to the agent as a tool error with the reason. After the third rejected answer the route is `staff_review`.
Every rejection stays visible in the case trace.

## Run, hash and approvals

The run object is described by `Run` in `lib/engine/types.ts`; the routes that return it are in [API.md](API.md).
`status` is `waiting_customer`, `confirm`, `staff`, `done` or `failed`.
Trace items are `{n, kind, text, detail}` with `kind` one of `listen`, `fetch`, `ask`, `answer`, `submit`, `reject`, `accept`, `error`.
`reports` is `{bank, cyber}` for `fraud_report` and `{merchant}` for `merchant_refund`.
`tracker` is `[{label, ref, due, days_left, state}]`.
`case_hash` is the SHA-256 of the canonical JSON of findings, checks, reports and approvals, so a later edit shows.
Approval writes simulated references such as `DEMO-BANK-0001`, `DEMO-1930-0001` and `DEMO-SHOP-0001`, each marked "simulated, not sent"; the digits come from the run id.

"Test the checks with false claims" runs the checks on altered copies of the accepted findings: the amount plus ₹10,000, the ID of another look-alike payment, and a voice quote the customer never said.
It is allowed in status `confirm`, `staff` or `done` and never changes the run or its hash.
Every test should be rejected by at least one failed check; the page says "Not rejected" if one is not.

## Replay

`replay.json` stores the model's raw turns and the customer's answers from one live run, with no key and no audio.
Replay feeds those turns through the same loop, tools and checks; only the model call is replaced.
The page labels a replayed run "Replay of a recorded Gemini run".
`npm run record -- <case>` makes a new recording with a key, and writes it only if the checks pass.
