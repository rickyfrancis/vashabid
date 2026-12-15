# Issue 97 Implementation Log: credits of Wörter's text sources

## What was achieved

- **A sources page** (`/en/sources`, `/bn/sources`), linked in the footer of
  every page. It lists the 28 outside sources of Wörter's content, each with its
  link, its license, whom to credit and what Vashabid uses it for, and says that
  the content was adapted.
- **A source of a later Wörter version appears after the next import**, without
  a code change, with a general description until one is written. A source Wörter
  drops leaves the page.
- **Grammar explanations are credited under their text**: "Adapted from: Der
  Akkusativ – The accusative case · License: CC BY 4.0".
- **Grammar exercises are credited at the foot of the exercise player**: author,
  source page and license. The page of a Tatoeba sentence shows the answer, so
  its link appears only once the exercise is answered.
- Wörter's own texts show no credit. English and Bangla UI.
- **The seed fixture has a license note** (`fixture/LICENSE.md`), and `README.md`
  says that the MIT License does not cover the fixture.
- **ADR 0007** replaces spec #15's "attribution stays in Wörter" for texts.

## How it was implemented

- **Sources** (`src/lib/worter-import/sources.ts`, `collections/Sources.ts`): a
  collection that takes part in re-imports like the others. Its import key is
  the source's name as a slug, without dates, versions and years.
- **Readable texts** (`source-texts.ts`): ten of Wörter's license, attribution
  and author texts name its tables or files. They are replaced by texts written
  by hand, kept by Wörter's exact words. A new text of that kind loses the
  bracket with the name, or is left out.
- **Text credits** (`source-credits.ts`, `source-credit-fields.ts`): title, link
  and license on each explanation row; author, link and license on each
  exercise. Fingerprinted only where they hold something, as in #54.
- **Pages**: `src/features/sources/` (the page) and `src/features/credits/` (the
  credit line, which recordings now use too).
- **License links** (`src/lib/content/licenses.ts`): a license text is shown word
  for word; each license it names links to its canonical deed and each address to
  itself. It replaces the fixed map of #54.
- **Migration** `20261215_115654_issue_97_sources`. Its `down` was corrected by hand: the
  generated one fails after an import (rows of the new collection in the import
  runs) and drops constraints the CASCADE already dropped.

## Decisions

- **Wörter's own texts by rule**: no link, and a license that starts with "Own
  text" or "Own list". The names may change.
- **A renamed source is a new source.** Wörter's table has no id. The old one is
  archived, and the new one has the general description until its key has one.
- **Descriptions are messages**, not a database field: they are interface text in
  two languages, and a test fails while a source of the fixture has none.
- **The license and attribution stay in Wörter's English** in the Bangla UI,
  marked `lang="en"`: a license text is quoted, not translated.
- **One link is corrected**: Wörter's address of OPUS OpenSubtitles answers 404
  since OPUS rearranged its site, so `MOVED_PAGES` links the page's new address.
- **OpenSubtitles asks for a link to opensubtitles.org**, so addresses inside a
  license text are links.

## Tests added or updated

- `prepare-sources.test.ts` (16), `load-sources.test.ts` (6),
  `sources-collection.test.ts` (5): the list, the keys, the texts; a later
  version with an added, a changed and a removed source; a repeat; an edited one.
- `load-source-credits.test.ts` (5), `source-credit-fields.test.ts` (4), the
  prepare and load tests of grammar topics and exercises.
- `licenses.test.ts` (23), `credits/` (14), `sources/` (13), `footer.test.tsx` (2).
- The grammar page, service, exercise player, view-model and repository tests.
- `fixture-license.test.ts` (29): the note names every source of the fixture.
- `issue-97-migration.test.ts` (3): the rollback.
- E2E `sources.spec.ts` (4): the page from the footer in English and, on a phone,
  in Bangla; a credited explanation and one of our own; a credited exercise,
  before and after the answer.

## Verification

- **Full data** (the snapshot `local:589528229615`, `DATABASE_PUSH=false`,
  `NODE_OPTIONS=--max-old-space-size=4096`), over a copy of a database imported
  before, with this migration:

  | Run | Created | Updated | Conflicts | Wall time | Peak RSS |
  | --- | --- | --- | --- | --- | --- |
  | first | 28 sources | 64 grammar topics, 1,642 exercises | 1 (known) | 4 min 6 s | 2.96 GB |
  | again | **0** | **0** | 1 (the same) | 2 min 33 s | 2.94 GB |

  The conflict is the topic tag *food*, which every import over a seeded
  database has. After it 82 of 103 explanations have a title, link and license
  (the other 21 are Wörter's own) and all 1,642 exercises a link and a license,
  1,639 an author (Wörter has none for three).
- **Links** (2026-12-15): 25 of the 28 source pages answer 200; OPUS answered
  404 and is corrected; Boise State and Goethe answer 403 to a script, so they
  were not confirmed, nor were the 59 explanation links to Boise State's book.
  The 132 other pages of explanations and exercises answer 200 (Tatoeba's
  sentence pages were not requested one by one).
- **Migration** rolled back and applied again over the imported database.
- **On a fresh, migrated database**: `pnpm lint` 0 errors, 337 files / 2,956
  unit tests passed (four workers, `--testTimeout=30000`, as in #54), `pnpm
  build` and `pnpm seed` passed, e2e against the production build with one
  worker: 267 passed.
- **After #86, #104 and #109** (memory hooks, private hosts, editors' drafts),
  all of it again on a fresh, migrated database, now at Vitest's default limits:
  353 files / 4,440 unit tests and 292 e2e tests passed. The migration was made
  again on top of #86's and rolled back and applied on the seeded database. The
  full import was not repeated.

## What can be learned

- Test the links of imported data once with real requests: one of 28 was dead.
- Read the terms, not only the license name: OpenSubtitles asks for a link to
  its own site, which the source's address is not.

## Known follow-ups

- **Before any commercial use**, besides the recordings of #54: the film and TV
  lines (OpenSubtitles, non-commercial terms) and the DAFlex levels (CC BY-NC-SA)
  must be cleared or removed; Leipzig asks for written confirmation.
- **Wörter** could correct the OPUS address and give its sources an id; then
  `MOVED_PAGES` and the keys made from names can go.
- **Rolling back past this migration after an import**: the fingerprints then
  cover credits the older code does not know, so it counts the credited
  documents as edited (as in #54). Applying the migration again does not bring
  the credits back either: the next import leaves edited documents alone.
  Restore the backup instead.
