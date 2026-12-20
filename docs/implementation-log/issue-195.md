# Issue 195 Implementation Log: study section for the writing part

## What was achieved

- **Study letters for *Schreiben*** under Practise: a "Study letters" row with "n of m studied" in the redesigned
  Practise list and in the older page, a list page (the strategy page first, then the letters in order with topic,
  register and studied or not), the strategy page, and the study letter page. All of them are live for accounts with the
  exam feature; everyone else gets "not found".
- **The letter page**: the task (situation and four points), the letter **point by point** (default) or as the **full
  letter** (a segmented control; the choice is kept on the device and is on the page before it is painted), a point's
  badge that highlights its sentences in both views, **A2 against B1** under each point with why the B1 version is better,
  English and Bangla switches for the whole letter and a tap for one sentence (Bangla marked "AI translation"), exam
  phrases marked in the sentences with a sheet and "Practise this phrase", the phrase table, why the letter is B1 per
  criterion, "Mark as studied" and previous/next with "n / m".
- **Studied marks**: the collection `exam-study-marks` (learner and study letter key, unique), written only by the server,
  part of the account export, deletion and the privacy page.

## How it was implemented

- `src/features/exam-area/study/`: `source.ts` (the `StudySource` seam: `letters()`, `letterView(key)`,
  `strategyPage(part, language)`), `fixture.ts` (invented letters, until the reader of #193 is merged),
  `marks.ts` (port, service, in-memory), `marks-repository.ts` (Payload), `practise-phrase.ts`, `letter-reader.tsx`
  (the one client island), `study-screens.tsx`, `strategy-markdown.tsx`, `view.ts`, `study-actions.ts` (server actions).
- **One DOM for both views.** The point by point view and the full letter are the same sentences; the style sheet
  (`src/styles/study.css`) lays them out by `html[data-study-view]`. A small script in the page (with the request's
  nonce) sets that attribute from `localStorage` before paint, so nothing jumps and nothing mismatches on hydration.
  The highlight is `data-highlight` on the letter and CSS, so it works in both views without state in two places.
- **"Practise this phrase"** makes the learner's phrase card through the existing review repository (`addMany`, one
  card per learner and phrase) and brings an existing card forward (`makePhraseCardDue`, new on
  `ReviewCardRepositoryPort`). It is made outside the engine's daily slots, so an explicit tap may exceed the daily
  limit of new cards by that one card. Learners cannot read exam phrases through the API: the phrase is found by its
  German text with `overrideAccess`, after the feature check, as the review does.
- Pages are plain GET pages (no `unstable_dynamicStaleTime`), so the installed app keeps them after one visit; a
  studied mark refreshes the router.
- Named places for the next issues: the `modes` prop above the letter (#196) and the `tools` prop beside the
  translation switches (#197); there is no dead UI.

## Tests added

Strategy Markdown, studied marks (service, collection, account data, Postgres), the phrase service (in memory and
Postgres), the letter reader (view, highlight, A2/B1, translations in both interfaces, phrase sheet, phrase table,
studied mark, previous/next), the entry rows (both Practise renders), the exam-area guards (not found without the
feature, loading states), and Playwright `exam-study.spec.ts` (360 px; every theme and mode; axe 0; both views).

## What can be learned

- A learner cannot read `exam-phrases` through the API: a lookup through `findPublished` found nothing and the e2e test
  showed it, while the in-memory test could not.
- A radio of the design system's segmented control lies over its label: Playwright must `check()` the radio.

## Known follow-ups

- The pages read the invented letters of `fixture.ts` until #193's reader is in; then `studySource()` changes.
- The strategy page is requested in English; a German or Bangla page exists only if the bundle has one.
- A studied mark made offline is not queued (the page is readable offline; the mark needs the connection).
