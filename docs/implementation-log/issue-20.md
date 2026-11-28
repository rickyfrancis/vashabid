# Issue 20 Implementation Log: noun, adjective and preposition forms, and gender rules

## What was achieved

- **Learners see how a word changes.** The word page has a section per part of
  speech, each shown only when the word has the data:
  - **nouns**: article, gender, every article of the spelling (*der / das
    Band*), plural, genitive, plural only / singular only, the four cases in
    both numbers with their article, the plural pattern and plural issue, and
    the **gender rule** the ending follows (linked to it, with its
    reliability), or that the noun is an exception to it, or that no ending
    rule predicts its gender;
  - **adjectives**: comparative, superlative and one table per declension
    (strong, weak, mixed) of case × gender; the three adverbs with a
    comparative (*gar*, *eben*, *bloß*) get comparison too;
  - **prepositions**: the case they take (both for a two-way preposition) and
    the case note; **contractions**: what they contract (*im = in dem*).
- **Gender Rules**: a new imported collection (Wörter's `gender_rules`, 30
  endings, import key: the ending) with article, examples, exceptions, note,
  whether Wikipedia lists the rule, and Wörter's measured figures
  (reliability, nouns measured, reliability by word family, families and their
  exceptions, list words and their exceptions), read-only in the admin.
- **Overview page** `/[locale]/gender-rules`: every rule, the endings most list
  words have first, each with an anchor the word pages link to
  (`/gender-rules#rule-chen`), and the Wikipedia article as the reference.
- **The re-import rules apply** to the new fields and the new collection:
  fingerprint, edited documents, import conflicts, archiving, version rows.
- **Editable in the admin**: a Noun forms, Adjective forms and Preposition
  forms group on the word's German identity tab, each shown for its part of
  speech.
- **The seed fixture** adds *die Frau* (all four cases, no ending rule), *das
  Mädchen* (follows -chen) and *der Moment* (an exception to -ment) to batch 1
  and *das Okay*, and carries every gender rule. *gut*, *mit*, *im* are in
  batch 1.

## How it was implemented

- **prepare**: `word-forms.ts` reads the form columns of `words` and the
  tables `noun_cases`, `noun_patterns` and `adjective_declension` by rank;
  `gender-rules.ts` reads `gender_rules`. Wörter's German case names, numbers,
  declensions and gender codes map to stable values (`features/words/forms.ts`);
  an unknown one stops prepare, as unknown parts of speech do. A prepared word
  carries `noun`, `adjective` and `preposition` only when it has them; the
  gender rule is named by its ending. Wikipedia's listing (`rule: die` /
  `not listed`) becomes a flag.
- **Forms are stored one row per form** (arrays `noun.cases` and
  `adjective.declension`, the `form` column indexed), as Wörter writes them,
  with their article. Search by any form (#29) can match the column; it has to
  split alternatives (*die Männer / die Mannen*) and strip articles itself. No
  derived bare form was stored: splitting by heuristic would lose Wörter's
  data.
- **Relations between imported collections**: `bundleCollections` is in load
  order (`gender-rules`, then `words`), and `createData` / `updateData` get the
  import key → id maps of the collections loaded before (`ImportReferences`).
  The word writes the rule's id; its fingerprint hashes the id.
- **Growing the imported fields without false conflicts**: `wordFormsValues`
  projects a group only when it holds something. A word imported before #20
  (no forms) still hashes to its stored fingerprint, stays unedited and gets
  its forms as an ordinary update.
- **Every update writes every form group** (`wordFormsData`), empty where
  Wörter has no such forms, so forms or a gender-rule link that a newer Wörter
  version dropped are cleared (review round 1).
- **The plural** goes into the existing `pluralForm` field; the gender stays in
  `gender`. Wörter's own `article` is kept too, because a plural-only noun (*die
  Leute*, 33 in Wörter) has an article but no gender.
- **A run lists only collections with something to report** (nothing in the
  bundle and nothing stored gives no counts row), so a bundle without a
  collection doesn't clutter the run.
- **Word page**: `forms-view-model.ts` maps the word (and its rule, loaded by
  `GenderRuleRepository` only for a noun that has one) to the sections;
  `word-forms-sections.tsx` renders them. The four cases come in grammar order
  (Nominativ, Akkusativ, Dativ, Genitiv) whatever the stored order. The
  sections replace the aside "Noun notes" card, which repeated article and
  plural.
- **Gender rules page**: `features/gender-rules/` (repository → service →
  view model → page content), route `app/(frontend)/[locale]/gender-rules`.
- **Migration** `issue_20_word_forms_gender_rules`, purely additive in `up`.
  Its generated `down` had the known Payload ordering bug (constraints dropped
  after `DROP TABLE … CASCADE`) and could not shrink the collection enums back
  to `('words')` once runs named `gender-rules`; both fixed.

## Tests added or updated

- `prepare-forms.test.ts` (new): noun forms (Frau's 8 cases, rule and
  exception, plural-only noun, no forms on a verb, unknown case), adjective
  forms (gut's declension, a comparing adverb, unknown declension),
  preposition forms (mit, two-way in, contraction im).
- `prepare-gender-rules.test.ts` (new): rules keyed by ending, every rule in
  the fixture whatever the batches, unknown article.
- `load-forms.test.ts` (new): gender rules created with their figures; their
  re-import rules (untouched, conflict, archived); no count row for an absent
  collection; a noun's forms and its rule link; Postgres read-back untouched;
  a noun imported before its forms updated, not conflicted; an edited case
  form, declension form or governed case makes a conflict.
- `gender-rules-collection.test.ts`, `word-forms-collection.test.ts` (new):
  fields, read-only measured figures, access, edited flag.
- `forms-view-model.test.ts`, `word-forms-sections.test.tsx`,
  `gender-rules/service.test.ts`, `gender-rules/page-content.test.tsx` (new).
- `migrations.test.ts` (issue 20 section).
- Updated: `prepare.test.ts`, `load.test.ts`, `bundle-files.test.ts`
  (gender rules in the bundle), `import-runs` and `import-conflicts`
  collection tests (relation targets), `cli-args.test.ts`,
  `seedFixtureWords.test.ts`, `detail-page-content.test.tsx`.
- E2E `word-forms.spec.ts` (new): Frau, Mädchen, Moment, gut, mit, im, the
  overview in English and Bangla, the public API.

## Verification

- **Full import** of the snapshot into a fresh database: 30 gender rules and
  15,033 words created in **6 min 48 s** (load; 6 min 54 s wall time; #18: 4 min
  0 s without forms). Stored: 66,350 case forms, 92,304 declension forms,
  1,694 nouns with a gender rule (36 exceptions), 1,509 comparatives, 22
  contractions, all matching Wörter's tables; one version row per document;
  none edited. **Re-import** of the same bundle: all 30 rules and 15,033 words
  untouched in **17.5 s** (23.8 s wall time; #18: 4.6 s; hashing the forms
  costs the rest). The snapshot's SHA-256 was the same afterwards.
- **Seed on Postgres**: 104 words created, then 104 untouched on a repeat.
- **Migration** on Postgres with push off: main's migrations as batch 1, this
  one as batch 2, seed, down (gender-rules run rows removed, words kept), up,
  seed (untouched).
- `pnpm run ci` and the e2e run as GitHub CI runs it: see the report.

## Review round 1

- **Forms Wörter no longer has were kept.** When a newer Wörter version had no
  comparison, declension, case forms, preposition data or gender rule for a
  word, the update omitted the group, left the old forms stored and saved the
  new fingerprint: learners kept seeing obsolete forms, and the word later
  counted as edited. Updates now write every group, empty where Wörter has
  none. Test: `load-forms.test.ts` › "are cleared on an unedited word…" (forms
  present → removed → cleared with a valid fingerprint → a third import
  untouched).
- **Merged `origin/main` (#27, batches and coverage).** Load order is now
  gender rules, words, batches (then the CEFR milestones global). The seed
  fixture, types and this issue's migration were regenerated on top of #27's;
  the migration's `down` needed the same two fixes again.
- Re-timed after the merge: full import 6 min 51 s (load; 6 min 59 s wall),
  re-import 19.5 s (23.3 s wall), every document untouched, same counts.

## What can be learned

- Adding imported fields changes the fingerprint projection. Projecting a new
  group only when it holds something keeps every stored fingerprint valid; the
  alternative (all stored words "edited" after the deploy) would have turned the
  next import into 15,000 conflicts.
- Omitting empty values is right for the fingerprint projection (it keeps old
  fingerprints valid) but wrong for the data an update writes: there, "absent"
  must be written as empty, or the update keeps what Wörter dropped.
- Payload's generated `down` shrinks enums with a cast; rows holding a removed
  value make it fail, so the rows have to go first.
- `payload migrate:down` rolls back the last batch, which on a fresh database
  is every migration; check a migration's `down` as a batch of its own.

## Known follow-ups

- #29 (search by any form): match `noun.cases.form` and
  `adjective.declension.form`; split on ` / `, strip articles and the
  parenthesised ones (`(das)`), and use `pluralForm` and `adjective.comparative`.
- Rolling this migration back drops the forms; after migrating up again the
  import sees those words as edited but unchanged and leaves them without forms.
  A re-import after a rollback would need their fingerprints reset.
- The verb forms (#21) go on the same tab; their projection should follow the
  same "only when it holds something" rule.
- The gender rules page has no navigation entry yet; it is reached from noun
  pages.
