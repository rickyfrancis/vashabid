# Issue 206 Implementation Log: a Learning tab under Practise

## What was achieved

- Practise has a **Practise / Learning** switch at the top, in the redesigned page and the older one. Each side has its
  own address, so a link and the back button work.
- **Learning** (`/exam/practise/learning`) lists the exam's parts that have learning material. Today that is
  *Schreiben*; a part without material is not shown.
- **Learning → Schreiben** (`…/learning/writing`) holds the strategy page and the **Letters** list with "n of m
  studied". The study pages live under it: `…/writing/how` and `…/writing/letters/[key]`.
- The Practise list keeps a short link "Learning: Schreiben" with the studied count in place of the study row.
- The old `…/practise/writing/study…` addresses answer 308 to the new ones, the recordings' too.
- Back links follow the order Learning → Schreiben → Letters → letter.

## How it was implemented

- `src/features/exam-area/learning/`: `parts.ts` (the small list of parts; a part is added there with its material),
  `learning-screens.tsx` (both renders), `practise-switch.tsx`, `redirects.ts` (read by `next.config.ts`, so it uses no
  path aliases).
- The study components stay in `study/`; `progress.ts` now holds every study address in one place.
- The switch is two links that look like the design system's segmented control (`.ds-seg-links`). The radio-based
  `SegmentedControl` chooses a value, and these are two pages.
- The route groups `(overview)` keep a loading state away from its sibling pages' gates, so that a missing letter still
  answers 404.
- Revalidation after a studied mark covers the whole `learning` folder and the Practise page. The letter pages' media
  policy and the always-fresh set follow the new addresses. The service worker names no study address.
- No migration and no content change.

## Tests added

The redirects through Next.js's own config testing helper; the switch and short link in both Practise renders; the
Learning list in both renders, in English and Bangla; headings and back links of the study pages; the revalidated
paths; the always-fresh and security-header addresses. Playwright: `exam-study.spec.ts` (switch, back button, new
addresses, redirects, axe and overflow of Practise and Learning at 360 px), `private-hosts.spec.ts`.

## What can be learned

- `next/experimental/testing/server` answers for `redirects()` without a server.
- A redirect of `next.config.ts` runs before the proxy: an address without a language gets its language first and is
  redirected on the next request.

## Known follow-ups

- A page kept by the installed app under an old address is not shown offline under the new one until it is visited.

## After the review

- "Schreiben" is marked as German in the short link and the strategy page's back link (`AppFrame`'s back label now
  takes more than a string).
- A letter's back link leads to the Letters heading (`…/learning/writing#letters`).
- The redesigned Learning page has the settings button, built by `newLearning` beside the other redesigned pages.
- The Practise short link shows whenever Learning lists Schreiben; without letters it has no count.
