# Issue 194 Implementation Log: study letter generator and grader gate

## What was achieved

- **`pnpm exam:study:generate <folder>`** makes study letters offline with the AI provider: it asks for situations across
  the exam topics, leaves out those that repeat a letter task of the bundle, a study letter already there or another
  candidate, writes one letter for each in the study letter format, gives sentences their ids and the letter its order and
  key, and writes `study/<key>.json`.
- **`pnpm exam:study:verify <folder>`** is the grader gate: it grades the B1 letter three times, the A2 letter three times
  and each variant letter once with the site's own grader, decides pass or fail by rule, writes `study-report.json` (at the bundle root) and a
  readable summary, and with `--rewrite` writes a failing letter again with the grader's corrections, at most three rounds.
- **Both commands** have a dry run that says the highest cost of each step and the total and sends nothing without `--yes`,
  `--max-usd` (default 30) that stops before a request that could pass it, `--only <key>`, a model per step by setting, and
  print their usage at the end. The key is read from the environment and never printed.
- **Calibration and the gate share one sending and parsing module** (`src/lib/ai/offline.ts`).
- A how-to: `docs/exam-study-letters.md`. No migration, no page.

## How it was implemented

- **Shared module** (`src/lib/ai/offline.ts`): `send` (again where the provider did nothing, a wrong key stops everything),
  `askStructured` (once more for an answer of the wrong form), `Spent` with the cost, the tokens and the *reserved* highest
  costs that `--max-usd` counts, and `OverBudget`. `exam:calibrate` was moved onto it with its tests unchanged.
- **A plan change per request** (`ProviderRequest.plan`): the Anthropic adapter takes model, effort and output room from it
  over the purpose's plan. Only offline commands set it. The writing steps use `claude-opus-5-5` at high effort with 32,000
  output tokens (streaming is what the adapter does already). The site's purposes and plans are unchanged (ADR 0009), and
  `models.ts` needed no new entry.
- **The grader's criteria are shared as text** (`gradingCriteriaText` in the writing instructions), so the brief of the author
  imports them. A test pins the hash of the grading instructions: `GRADING_VERSION` stays valid.
- **Pure parts** (`src/lib/exam-study/`): `assemble.ts` (B1, A2 and variant letters), `gate.ts` (the decision of the runs),
  `check.ts` (rules of the format and phrase links, until the checker of the format lands), `finish.ts` (ids, key),
  `situations.ts` (repeat detection by shared words), `feedback.ts` (the grader's corrections for a rewrite), `report.ts`.
- **The commands** (`generate.ts`, `verify.ts`, `command.ts`, `cli.ts`) take the provider and the printing as parameters, so
  the tests run them end to end on the fake provider.

## Tests added

`offline.test.ts`, `adapter.test.ts` (plan change), `instructions.test.ts` (both places), `assemble.test.ts`, `gate.test.ts`,
`check.test.ts`, `finish.test.ts`, `situations.test.ts`, `schemas.test.ts`, `settings.test.ts`, `generate.test.ts`,
`verify.test.ts`: the dry run, `--max-usd`, `--only`, `--rewrite`, each threshold of the gate (15 and 16 points, B1 and B1-good
task, an A2 run that comes out B1, a cut-off answer), a retry for wrong phrase links.

## What can be learned

- The cost limit counts what *could* have been spent. A request that is sent again, or asked twice for a wrong form, reserves
  its highest cost each time, so the limit is safe and the real bill is lower.
- A quote the grader must give has to stand in the graded text: a test that quotes the greeting works for all four assembled
  letters; a quote from a sentence that a variant changes does not.
- A phrase's *key* is what the model can name safely; its German text is checked against the sentence by the command, not by
  trust.

## Known follow-ups

- When the checker of the format (#193) is merged, replace `check.ts`'s rules with it for every written letter.
- The instructions have never met a real model: the first real run decides whether the situations repeat, whether A2 letters
  come out A2, and what the real cost is.
