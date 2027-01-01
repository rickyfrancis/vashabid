# Issues 235, 236 and 237: topics per meaning, detailed word types, rare compounds

Three additions to the Wörter import, built together: they change the same files and share one migration and one
re-import. The commits are one per issue.

## What was achieved

- **Topics per meaning (#235).** A meaning shows the topics it has of its own, linked like the word's topics
  (*machen*, meaning 20: Sport). 8,047 labels on 7,517 meanings of 5,334 words.
- **Detailed word types (#236).** "At a glance" has a row "In detail" with everything the word is (*während*:
  Subordinating conjunction, Preposition) or its exact type (*deshalb*: Conjunctive adverb). 381 words, 131 of them with
  more than one.
- **Rare compounds (#237).** A word without a common compound shows its most frequent ones. 2,164 of the 4,815 words
  without one now have some (4,775 rows); the 3,107 words with common compounds are unchanged.

## The rules, and the samples behind them

### Topics per meaning

Wörter's `votes` counts how many kinds of evidence agree. Labels with two votes or more were sound in a sample of 25.
For the 12,384 with one vote a reading of about 45 per kind of evidence (30 of `head`) counted the clearly wrong ones:

| Evidence | What it is | Labels | Clearly wrong in the sample | Alone enough |
|---|---|---|---|---|
| `de-label` | Wiktionary's subject label of the meaning | 1,582 | about 1 in 45 | yes |
| `map` | Wörter's hand-made map | 249 | about 1 in 45 | yes |
| `de` | superordinate terms | 4,231 | 3 to 4 in 45 | yes |
| `en` | category of the English entry | 3,685 | 5 to 6 in 45 | no |
| `def` | a word in the definition | 2,502 | about 7 in 45 | no |
| `head` | last part of a compound | 135 | about 5 in 30 | no |

The counts are one reader's judgement, so they rank the kinds rather than measure them. Typical errors of the kinds left
out: *Dickkopf* (stubborn person) → body, *Kuckuck* (bird family) → family, *gleich* (equal) → time. They count when a
second kind agrees. A missing topic costs a learner little; a wrong one misleads.

**A meaning's topic is not the word's topic.** Among the 900 words without a topic, the frequent ones would get a
misleading one: *können* → crime and law, *stark* → sport, *schön* → clothes.

### Detailed word types

- Imported only where the list says more than the word type: not *Substantiv* for a noun.
- A single entry is shown too when it is more exact.
- Wörter's list sometimes leaves the main type out (*gegen*: only *Gradpartikel*). The page then puts the main type
  first; the stored list stays Wörter's.
- An unknown term stops prepare, as for word types and usage labels.

### Rare compounds

At most **five**, each seen at least **0.1** times per million words in spoken or news German (two occurrences), in
Wörter's order. In a sample of 90 words nearly all were useful (*Sorgfaltspflicht*, *Staubsaugerroboter*, *Tabuthema*),
with a few odd ones (*Kopfballungeheuer*). A bar of 0.05, one occurrence, would reach 730 more words but lets curiosities in.

## How it was implemented

- Topics are a relationship inside the `meanings` array (`topicTags`), so they need no new table. Word lists filter on the
  word's own `topicTags` and don't see them.
- Detailed types are a many-valued select with its own tables: the migration creates two tables and changes no stored data.
- New fields are left out of the fingerprint's values when empty, so words imported earlier stay unedited.
- Rolling the migration back clears the fingerprints of the words that have the new data and removes the meanings' topic
  links, so an older import adopts them again. Such a word that also got rare compounds (1,014 words) then becomes an
  import conflict, because nothing stored tells rare compounds from common ones. Nothing is lost; the conflicts need
  accepting.

## Checked against the Wörter snapshot

- **Nothing else changes.** The full bundles of `main` and of this branch (15,033 words each) differ only in the three
  additions: 6,860 words get something new, and none of the 2,164 words with rare compounds had any before.
- **Upgrade.** 797 words (200 drawn at random per addition, 200 that get nothing, *während* and *schon*) were imported
  with `main`'s code into a scratch database, which was then migrated and imported with this branch's: 597 updated, 200
  untouched, as the bundles predict; no import conflict, no edited document. A second run left all 797 untouched.
- **Rollback.** Migrated down and imported with `main`'s code again, the same database took 650 words back without a
  conflict; 147 words became conflicts, for the reason above.

## Tests added

- `prepare-meanings.test.ts`, `prepare-word-relations.test.ts`, `detailed-word-types.test.ts`: each rule, at and under
  its bar.
- `load-meanings.test.ts`, `detailed-word-types.test.ts`: a word imported earlier is updated, not edited, and untouched
  on the next run; an editor's topic on a meaning makes it edited.
- `detailed-types.test.ts`, `meanings-view-model.test.ts`, `service.test.ts`, `word-meanings.test.tsx`,
  `detail-page-content.test.tsx`: what the page shows; every type has an English and a Bangla name.
- `migration-issue-235.test.ts`; `word-meanings.spec.ts` in the browser.

## Known follow-ups

- The Bangla names of the 40 detailed types, "In detail" and "Topics of this meaning" need a native speaker's check.
