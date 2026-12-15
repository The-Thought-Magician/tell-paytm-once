# Tell Paytm once

A person who has been scammed on UPI sends one voice note and one screenshot.
AI investigates, code checks, people approve, and the reports for the bank and the 1930 helpline are ready.

This is a hackathon prototype by Team Shadow Monarch (Chiranjeet Mishra) for the Paytm Build for India AI Hackathon, Bengaluru.
It uses made-up data, it is not a Paytm product, and it sends nothing to any bank, 1930 or Paytm.

[Watch the demo](https://github.com/The-Thought-Magician/tell-paytm-once/raw/main/demo/Tell-Paytm-Once-Demo.mp4) (1 min 44 s, narrated, with captions).
It shows recorded Gemini runs.

## Run it

You need Python 3.10 or later and nothing else.

```sh
git clone https://github.com/The-Thought-Magician/tell-paytm-once
cd tell-paytm-once
python3 run.py
```

Open http://127.0.0.1:8300, pick a case and press Start.
Without a key, the page replays recorded Gemini runs through the same tools and checks.
To run the AI live, or to use your own voice note and screenshot, set a Gemini key first:

```sh
export GEMINI_API_KEY=...
python3 run.py
```

A live run sends the voice note and the screenshot to Google's Gemini API, so use made-up data.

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

| AI (`tellonce/agent.py`) | Code (`checks.py`, `rules.py`, `reports.py`) | People |
|---|---|---|
| Hears the voice note and reads the screenshot | Rejects an answer that fails any of seven checks | The customer confirms the facts and the category |
| Chooses which records to open | Sets the route, the deadlines and the compensation pre-check | Staff read the reports and approve |
| Asks for a missing fact | Writes the reports from confirmed facts | The bank decides |

The AI has read-only tools.
It cannot move money, file a report or contact anyone.
After three rejected answers, the case goes to a person.
On the Confirm screen, "Test the checks with false claims" feeds the code a wrong amount, a wrong payment and words she never said, and shows each one being rejected.

## Results

Two of the three sample voice notes first had an English instruction to the voice generator spoken at their start, which could have hinted at the category.
They were replaced on 15 December 2026 and the cases were recorded again, so results from before that date are withdrawn.
An earlier version once labelled the wrong-transfer case as coercion.
That is why the AI must now quote the words behind its category, and why the customer confirms the category in plain language.

```sh
python3 scripts/evaluate.py 5                          # needs a key
python3 -m unittest discover -s tests -t .             # no key, no network
```

## Limits

- Code can prove that an amount, a time or a record field is right. It cannot prove that the AI understood the story, so the customer confirms it.
- Voice quotes are checked against the AI's own transcript, not against the audio.
- Screenshot quotes are not checked by code. A screenshot can also be faked.
- The voices, chats, names, payments and bank are all made up, and the voices are computer-generated.
- The date is fixed at 6 January 2027 so that the new RBI rules apply.
- The case hash shows whether a case file changed. It is not a signature.
- There is no sign-in, storage or consent screen. A real pilot would need all three.

The full contract is in [DESIGN.md](DESIGN.md).
