# Issue 215: exams hub and one address per exam

## What was achieved

- Each exam has its own address: the DTZ B1 at `/exams/dtz-b1`, "Leben in Deutschland" at `/exams/lid`.
- Every old `/exam` address redirects permanently to its new one, in both languages, with its query. The old study pages
  get there in one step. Offline, the installed app maps an old address to the kept new page.
- A hub at `/exams` lists the exams of the account, each with its date while it is still to come. The header leads there
  for an account with more than one exam, and straight to the exam otherwise; the redesigned frame lists it among its
  other sections.

- A tab left open across the deploy keeps working: its requests to old addresses are answered at the new ones, for one
  release after #216.

## How

- `src/features/exams/paths.ts` builds every address from the registry. `literal-paths.test.ts` fails on an old address
  anywhere but where old ones are moved on, and on a new one spelled out in code.
- The route folders moved under `app/(frontend)/[locale]/exams/`. One not-found page and catch-all serve both exams.
- `next.config.ts` imports the redirects, and through the security headers the helper, so neither uses path aliases.
- No data holds an address: a day's plan keeps kinds and task ids, attempts keep task ids. No migration.

## Tests added

- The helper; every moved route folder redirected (the list comes from the file tree); the grep test.
- The worker: audio files never kept at the new address, old addresses offline, no old start page.
- The hub page, the header and frame links (unit); `tests/e2e/exams-hub.spec.ts` with axe at 360 px in four themes,
  light and dark.

## What can be learned

- The first version of the grep test skipped `/en/exam`: a rule that excluded "a word before the slash" also excluded
  the language. A guard test needs to be seen failing on each shape it should catch.
- An address also hides escaped in a regular expression, percent-encoded in a return address, and without its leading
  slash in a route glob.

## From the review

- A permanent redirect is right for a visitor and wrong for an open page: every `fetch` here asks with
  `redirect: 'manual'` and takes a redirect for the end of the session.
- When a folder moves, what a `layout` revalidation covered can shrink without any test noticing.

## Known follow-ups

- Remove `oldExamRewrites`, the redirects' `missing` and their copy for visits one release after #216.
- The grep test does not see an address assembled from parts (`['', locale, 'exam'].join('/')`).

- The navigation is still one bar for both exams (#216).
