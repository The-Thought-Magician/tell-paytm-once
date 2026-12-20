# Tell Paytm once

A person who has been scammed on UPI sends one voice note and one screenshot.
AI investigates, code checks, people approve, and the reports for the bank and the 1930 helpline are ready.

This is a hackathon prototype by Team Shadow Monarch (Chiranjeet Mishra) for the Paytm Build for India AI Hackathon, Bengaluru.
It uses made-up data, it is not a Paytm product, and it sends nothing to any bank, 1930 or Paytm.

[How it works](docs/how-it-works.html): one page with a diagram, the checks, results and plan.

[Watch the demo](https://github.com/The-Thought-Magician/tell-paytm-once/raw/main/demo/Tell-Paytm-Once-Demo.mp4) (2 min 49 s, narrated, with captions).
It shows recorded Gemini runs.

## Run it

You need Node.js 22.18 or later.

```sh
git clone https://github.com/The-Thought-Magician/tell-paytm-once
cd tell-paytm-once
npm ci
cp .env.example .env.local
```

Open `.env.local` and set two values:

- `SITE_PASSWORD`: the password you will type on the sign-in page.
- `SESSION_SECRET`: at least 32 random characters. Make one with `openssl rand -base64 48`.

```sh
npm run build
npm start
```

Open http://localhost:3000, sign in, pick a case and press "Send report".
`GEMINI_API_KEY` is optional.
Without it, the page replays recorded Gemini runs through the same tools and checks.
With it, you can run the AI live, or use your own voice note and screenshot.
A live run sends them to Google's Gemini API, so use made-up data.
`GEMINI_MODEL` is optional too and changes the model.

The hosted demo is at https://shadow-monarch-demo.vercel.app.
It is password protected, and judges get the password from the team.

## How the site is protected

- Every page and API call needs a sign-in, except `/login` and the static build files. The password is checked on the server and compared in constant time.
- A correct password sets a signed, `HttpOnly` cookie that lasts seven days. After ten wrong passwords from one address in ten minutes, that address waits.
- The server keeps no run. After each step it sends back the run and a signed run token, and the next step must send the token back. A changed or expired token (two hours) is refused, so the browser cannot alter findings, checks or reports.
- The Gemini key stays on the server. It is never sent to the browser, logged or written to a file.
- Live runs are limited to 12 a day per browser, held in a signed cookie, and to 30 an hour and 2 at once per server instance, held in that instance's memory. A person can clear the cookie and each instance counts for itself, so these are soft limits.
- Other protections: same-origin checks on every POST, a 4 MB body limit, a strict Content-Security-Policy and `no-store` on API replies.

## Why it matters

From 1 January 2027, RBI compensates eligible victims of small frauds (loss up to ₹50,000) with 85% of the net loss, up to ₹25,000, once in a lifetime.
The victim must report to both the bank and 1930 or its portal within five calendar days.
Source: [RBI/2026-27/167, 24 June 2026](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=13543&Mode=0).

## The three cases

| Case | What she says | AI's category | What code prepares |
|---|---|---|---|
| Police call | A man in uniform threatened arrest until she paid ₹18,000 | Coercion | Bank report and 1930 report |
| Missing mixer | She paid a shop ₹18,000 and nothing came | Shop dispute | Refund request to the shop |
| Wrong transfer | She "returned" ₹9,500 that never arrived | Deception | Both reports, with a note that RBI's definition does not clearly cover this |

The first two payments look alike: same amount, same method, both to a first-time payee and both approved with her PIN.
The customer's story is what sends them down different routes, and that is the AI's job.

## Who does what

| AI (`lib/engine/agent.ts`) | Code (`checks.ts`, `rules.ts`, `reports.ts` in `lib/engine`) | People |
|---|---|---|
| Hears the voice note and reads the screenshot | Rejects an answer that fails any of seven checks | The customer confirms the facts and the category |
| Chooses which records to open | Sets the route, the deadlines and the compensation pre-check | Staff read the reports and approve |
| Asks for a missing fact | Writes the reports from confirmed facts | The bank decides |

The AI has read-only tools.
It cannot move money, file a report or contact anyone.
After three rejected answers, the case goes to a person.
On the staff desk, "Try to fool the checks" feeds the code a wrong amount, a wrong payment and words she never said, and shows each one being rejected.

## Results

On 15 December 2026, 15 of 15 live runs with `gemini-3.5-flash-lite` gave the right category and payment, five runs for each case.
The set before it scored 9 of 15.
Three of those six misses were Gemini errors, and in the other three no answer passed the checks within three tries.
The AI often left out the payment time, and the error it got back did not say so.
Now the error names the missing field, and dropped connections are retried.
The checks did not change.
I improved the instructions on these same three cases, so this does not show how the AI would do on new complaints.

Two of the three sample voice notes first had an English instruction to the voice generator spoken at their start, which could have hinted at the category.
They were replaced on 15 December 2026, the cases were recorded again, and results from before that are withdrawn.
An earlier version once labelled the wrong-transfer case as coercion.
That is why the AI must now quote the words behind its category, and why the customer confirms the category in plain language.

```sh
npm test                                   # no key, no network
npm run evaluate -- 5                      # needs GEMINI_API_KEY; 5 live runs per case
npm run evaluate -- 5 police-call          # one case
npm run record -- police-call              # needs a key; rewrites that case's replay.json if the checks pass
```

## Plan

These are proposals; the pilot, its targets and the budget match the submitted pitch.

**First 30 days.**
Find a sponsor in risk or customer care and one partner bank's fraud desk.
Run the AI offline on 200 closed cases with personal details removed, and go ahead only if it picks the right payment and category in at least 9 of 10 and code catches every wrong amount, time or record.
Agree with the bank whether a report sent through Paytm counts as notice from the customer, and add a consent screen in line with the DPDP Act.

**Six-week pilot.**
One partner bank, Hindi and English, 500 scam complaints.
Weeks 1 and 2 run in shadow to measure today's baseline; weeks 3 to 6 run live, with staff approving every report.
One metric: the share of cases with both bank and 1930 references within 24 hours of first contact.
The target is 70%; below 50% we stop.
Budget about ₹12 lakh (estimate).

**Months 4 to 12.**
More partner banks, then direct filing to 1930 with I4C.
More languages after Hindi and English, and a call-in option for people who would rather talk.
Target: 30% of Paytm's estimated scam cases by month 12 (about 40,000), and 60% by month 24.

**Measured all year.**
Cases reported to both bank and 1930 within five days, how often code rejects the AI and staff overrule it, and customers who stay after a scam.

## Limits

- Code can prove that an amount, a time or a record field is right. It cannot prove that the AI understood the story, so the customer confirms it.
- Voice quotes are checked against the AI's own transcript, not against the audio.
- Screenshot quotes are not checked by code. A screenshot can also be faked.
- The voices, chats, names, payments and bank are all made up, and the voices are computer-generated.
- The date is fixed at 6 January 2027 so that the new RBI rules apply.
- The case hash shows whether a case file changed. It is not a signature.
- The sign-in is one shared password, not accounts. There is still no storage and no consent screen, and a real pilot would need all three.
- Nothing is saved on the server. The run lives in the signed token that the browser holds, so a lost token is a lost run.
- Reference numbers such as `DEMO-BANK-0001` come from the run id, are marked "simulated, not sent", and are not unique.
- Live run limits are soft, as described above.
- The engine was first written in Python and then moved to TypeScript.

The full contract is in [DESIGN.md](DESIGN.md).
