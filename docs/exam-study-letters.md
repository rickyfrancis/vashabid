# Making study letters

Study letters (#192) are model letters that learners read before they write their own. They are **private exam content**
(ADR 0008): made offline with the AI provider, kept in the private bundle, never in this repository. Two commands make them
and check them. The format of the files is in [`exam-bundle.md`](exam-bundle.md); the terms are in
[`GLOSSARY.md`](../GLOSSARY.md).

In the Write mode a learner can have their own letter checked by AI against the level B1, not against the study letter (#264):
`docs/implementation-log/issue-264.md`.

```bash
pnpm exam:study:generate <bundle folder>             # says the highest cost of each step; sends nothing
pnpm exam:study:generate <bundle folder> --yes       # situations, then a letter for each: writes study/<key>.json
pnpm exam:study:verify <bundle folder>               # says the highest cost of grading; sends nothing
pnpm exam:study:verify <bundle folder> --yes         # the grader gate: grades every letter, writes study-report.json
pnpm exam:study:verify <bundle folder> --yes --rewrite
```

**A dry run** needs the AI settings, as it prices each request with the provider's models. With `AI_PROVIDER=fake` it shows
**made-up prices**, good for the shape only; a real dry run needs the provider's key in the environment, and it sends nothing.
If the highest cost is above `--max-usd` it says so.

Like `pnpm exam:calibrate` ([`exam-calibration.md`](exam-calibration.md)), both commands build the provider straight from the
settings (`AI_PROVIDER` and the provider's key, [AI](../README.md#ai)). They use **no `AiService`, no account and none of the
site's limits** (ADR 0009 is for requests of learners): the limit is `--max-usd`. The key comes from the environment and is
never printed or logged. What is sent is the task, the exam phrases and the letters; no learner's text.

Both commands, and calibration, send, repeat and read answers through one module,
[`src/lib/ai/offline.ts`](../src/lib/ai/offline.ts): an answer of the wrong form is asked for once more, a request that the
provider did nothing with is sent again up to three times, a wrong key stops everything.

## Options

| Option | |
| --- | --- |
| `--yes` | Sends. Without it a command says what it would do and what it would cost at most, and stops. |
| `--max-usd` | Default **40 for `generate`** (writing costs more) and **30 for `verify`**. Stops before a request that could pass this amount: what the answers cost so far (an answer's cost is its highest possible one where nobody can tell) plus the highest cost of the next request. A request that was sent again because the provider was busy reserves nothing more. It is a limit, not an estimate: the real cost is lower. What was done by then is kept (letters written, the report of what was graded); a letter that was stopped in the middle is `STOPPED` in the report, not passed. Exit code 1. |
| `--only <key>` | One letter. `generate --only`: writes that letter again from its stored task (situation, points, register) and keeps its key and order. `verify --only`: grades that one; the report keeps the other letters' entries. |
| `--count 10` | `generate`: how many new letters. More situations than that are asked for, as some repeat a task. |
| `--rewrite` | `verify`: a letter that fails goes back to the letter step with the grader's corrections, at most 3 rounds, graded again each time. |
| `--words <file>` | The exam word list file ([`exam-word-list.md`](exam-word-list.md)): the letter step gets the words of the letter's topic. Optional. |

## What generate does

1. **Situations.** One request for more candidates than wanted: topic, register, recipient, situation, four points, spread
   over the exam topics. A candidate that is much like a *Schreiben* task of the bundle, a study letter already in `study/`
   or an earlier candidate (situation and four points compared together, without the words that every task has) is left out (it says which and why); the first `--count`
   that remain are kept.
2. **Letter.** One request for each, as structured output in the format: the B1 letter split into its four points, the A2
   version of each point, why-B1 notes per point and per criterion, links to the bundle's exam phrases, 0 to 2 variants per
   sentence, the phrase table (the model names a sentence by its German; the command writes its id, and drops and names an entry that matches no B1 sentence), English and Bangla for everything. The command gives sentences their ids (`g`, `o1`, `p1s1`,
   `p1a1`, `c1`, `so`), the letter its `order` (after the letters that are there) and a `key` from the title (kebab-case,
   unique); it takes the task (situation, points, register, topic) from the candidate.
3. **Checks.** The rules of the format, by the checker that the import uses (`src/lib/exam-import`), and the generator's
   stricter ones: 100 to 125 words (the format takes 90 to 150), a phrase table of B1 sentences only, and phrase links (the
   key must be a phrase of the bundle for the letter's register, its text must stand in the sentence once, and share no
   words with a variant or another link). And the small letter after the greeting: where
   the greeting ends with a comma, German goes on with a small letter (*Sehr geehrte Damen und Herren,* then *ich schreibe
   Ihnen …*), so a first opening sentence, or an option of a variant at its start, that begins with a capitalised word from a
   list of non-nouns (*Ich, Wir, Vielen, Leider, Heute, …*) is a problem. Nouns, names, *Sie*, *Ihnen*, *Ihr* and *Ihre* are
   not on the list, nor *Du* and *Dein*, which a letter may capitalise. A phrase or variant text copied with the capital no
   longer stands in the sentence, which the checks above find. A letter that breaks a rule is asked for once more with what is wrong; links that
   are still wrong are dropped and named in the output; a letter that still breaks a rule of the format is **not written**, and the command
   says why (exit code 1). Then `study/<key>.json` is written.

The instructions ([`src/lib/exam-study/instructions.ts`](../src/lib/exam-study/instructions.ts)) are generic: they carry the
rules of the issue, the grader's own criteria (imported, not copied) and a short invented example. The topic's words, the
phrases and the task are data in the request. Raise `STUDY_VERSION` with every change to them.

## What verify does: the grader gate

It grades with the site's own grader: the same request, form and point rules as a learner's letter and as `exam:calibrate`
(`gradingRequest`, `gradeOf`), always with the grader of the site: its model and plan (`AI_MODEL_GRADING` as for the site). There is no setting for another model.

| Letter | Runs | Passes when |
| --- | --- | --- |
| B1 letter (the B1 sentences, greeting to signature) | 3 | every run is level B1 with **16 of 20 points or more**, the **task criterion is B1-good**, and the letter is about the task |
| A2 letter (the A2 sentences joined with the same greeting, opening, closing and sign-off) | 3 | every run is level A2 (not B1, not below A2) |
| Variants at their first option | 1 | level B1 |
| Variants at their second option | 1 | level B1 |

A run with no grade (an answer cut off, refused, or not of the right form twice) is a failed run. A letter without variants
has no variant letters. The decision is a pure function of the runs ([`gate.ts`](../src/lib/exam-study/gate.ts)).

### Rewrites

A rewrite **never overwrites a letter before it passes**. Each rewrite is written to `study/.rewrites/<key>.<n>.json` (outside
the letters the bundle reader sees), graded as a whole, and **replaces the original only when it passes the gate**; the
audio of sentences that say the same is kept. A letter that still fails after three rewrites stays as it was, with the last
rewrite's problems in the report. Before it pays for a rewrite (and again
after grading each rewrite), the gate grades once more the runs that came back with no grade (a cut-off or invalid answer):
where that was the only trouble, no rewrite is written.

### The report

Each entry carries a **hash of the letter file**, `GRADING_VERSION` and `STUDY_VERSION`. An entry whose hash or versions are not
those of now is **stale** (not passed): a letter you edited, or one graded with older instructions. A run that does not grade
it (`--only` another letter) says `STALE`; a run that grades it grades it again.

`study-report.json` at the root of the bundle (not in `study/`), the same in words in `study-report.txt` beside it and at the end of the output. For each letter and each run: the level, the points and
the points per criterion (task, communication, correctness, vocabulary, each of 5), then *passed* or *FAILED* with the rule that
a run broke (`B1 letter, run 2: 15 of 20 points, at least 16 are needed`). It holds no text of any letter. After the letters:
how many passed and failed, and, with `--rewrite`, which letters **still fail after three rewrites**: *replace the situation of
…* (delete the file and run `generate` again). Without `--rewrite` it says which letters could be written again.


## What it costs

The dry run says the **highest** cost: each request's own highest cost (`maxCostUsd`: its input and the most output the plan
allows), times the most requests it can take (an answer of the wrong form is asked for twice; a letter, once more after a rule).
With
`--rewrite` the total has, for each letter, the runs with no grade graded once more (one grading), and three rewrites: each a
letter request with the most it can hold, the grading of a letter as large as one can be, and that grading once more. The real
cost is lower, usually by a wide margin. The writing steps run at high effort with room for 32,000 tokens of output, as
a letter with Bangla and English for every sentence is long; grading is as on the site (12,000 tokens at most).

As a guide, until the first real run has measured it: a letter takes a few tenths of a dollar to write, and eight gradings of it
about as much. Ten letters with `generate` and `verify` is a matter of a few dollars to ten, more with `--rewrite`. Read the
dry run, set `--max-usd`, and read the usage line at the end (tokens and cost).

## Settings

| Setting | |
| --- | --- |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY` | As for the site. `AI_PROVIDER=fake` makes up answers for a dry run of the numbers or a rehearsal. |
| `STUDY_MODEL_SITUATIONS`, `STUDY_MODEL_WRITING` | Model of the situations step and of the letter step. Default `claude-opus-5-5` at effort high, 32,000 output tokens. |

Only a model whose price is known (`src/lib/ai/anthropic/models.ts`) can be set; the writing steps use the *plan change* of a
request (`ProviderRequest.plan`), which only offline commands set, so the purposes of the site's features (ADR 0009) are the
same as before.

## Waiting

Each request is given the time the site gives its grading (5.5 minutes, one constant in `src/lib/ai/patience.ts`); the writing
steps get more in step with their room for output (15 minutes for 32,000 tokens). Where the provider says when to try again,
a command waits at most a minute. Calibration uses the same module: it has the grading time as before, and the cap on waiting.

## Where the files go

`<bundle folder>/study/<key>.json`, one file for each letter (private, like the rest of the bundle), and
`study-report.json` and `study-report.txt` at the root. Audio for the sentences is made later, by its own command.
