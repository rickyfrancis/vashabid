# Issue 131 Implementation Log: the AI layer

## What was achieved

- **Features can ask an AI for a purpose**: grading, handwriting, explanation or conversation. They get an answer, or a
  typed reason why there is none. Which provider and model answers is a setting.
- **No feature uses it yet, and no account may**: who may is a function that refuses everybody for now.
- **Nothing is sent without consent** to exactly this provider. It has its date and can be withdrawn.
- **Two limits in money hold before a request is sent**: for an account and day, and for the installation and month.
- **Usage is kept without content**, and is in the account's download, its deletion and the privacy policy.
- **Without settings everything works as before.**

## How it was implemented

See ADR 0008, "Provider interfaces" in `docs/architecture.md` and "AI" in the README. In short:

- `src/lib/ai/service.ts` has the checks and the failures, `spending.ts` the limits, `consent.ts` the consent.
- An adapter only translates: a request into its provider's format, and every failure into an outcome.
- The highest possible cost is reserved under one lock and replaced by the real one. The month's sum has a table of its
  own without accounts, so deleting an account doesn't give its money back.
- What learners write goes into the messages as JSON under a name, never into the instructions.

## Tests added

- The contract tests run against both adapters. Anthropic's talks to a local server that can refuse, cut off, stall, or
  reject a key.
- On a real Postgres: 20 requests at once against each limit, a reservation left by a crash, an account deleted while
  its request runs, consent, usage, the migration up and down.
- A key is looked for in every log line, error and result.
- `src/test/setup.ts` takes the AI settings out of the environment and refuses calls to Anthropic, in every unit test.

## What can be learned

- **The SDK's own time-out is per try, and a timed-out request is tried again**, although the first may be charged for.
  One deadline through the abort signal ends all tries.
- **The SDK reads more than the key from the environment**: address, log level and traces. The adapter sets all three.
- **A test of "20 at once" proves nothing unless it fails without the lock.** It was tried: 12 requests got through
  instead of 5.
- **The generated `down` fails** when a table goes with `CASCADE` before its constraints, as in #87.

## Known follow-ups

- Connect `src/lib/ai/access.ts` to the accounts' features when those exist (#130).
- The first feature needs the page for consent, and a text for each failure.
- The fake provider doesn't run in production builds, so browser tests of a feature with AI need a way of their own.
