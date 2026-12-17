# Issue 95 Implementation Log: pattern cards (adjective endings)

## What was achieved

- **Pattern cards also ask for an adjective's ending**: *mit einer ___ Frau
  (gut)*, Dativ, after the indefinite article → *guten*. 48 patterns: weak,
  mixed and strong × four cases × masculine, feminine, neuter and plural,
  introduced in that order after the 24 article patterns.
- **The words change.** Noun and adjective are a collocation Wörter lists when
  the learner's vocabulary has both, else a noun of the vocabulary with *gut,
  neu, alt, groß, klein* or *schön*. They stay until answered right.
- **Each waits for its article pattern**: the same case and gender answered
  right once. The nominative, which has none, waits for nothing.
- **Graded by the imported declension**, so *hohen*, *dunklen* and *teuren*
  are right and *hochen* isn't.
- **Part of the option *Form cards***, whose text now says so. With it off,
  review is unchanged: no existing review test was changed but #94's end to
  end test, in how it reads the server's answer (below).

## How it was implemented

- **Patterns** (`learning/adjective-patterns.ts`): the 48 keys and
  `askAdjectivePattern(key, noun, adjective)`.
- **Pairs** (`learning/adjective-cards.ts`): which nouns and adjectives go
  together, the next pair of a card, the article pattern it waits for.
- **Engine** (`review-engine.ts`): adjective cards take the slots the article
  patterns leave; an answer is for exactly the pair shown.
- **Repositories**: `PayloadPatternAdjectives` reads the adjectives in one
  query; cards and log entries store the adjective beside the noun.
- **Screen** (`pattern-card.tsx`): the phrase with its gap; the checked answer
  with the English and word page of both words.
- **Migration** `issue_95_adjective_cards`: a nullable column and a check on
  both tables. Its `down` removes the adjective cards and their answers, which
  can't be asked or read without the adjective.

The design is in `docs/architecture.md`, "Adjective endings (#95)".

## Decisions

- **Which article pattern comes first**: the definite one for weak and for
  strong endings (*dem Wein → gutem Wein*), the indefinite one for mixed.
- **A pattern that waits is skipped**, and later ones that don't wait come.
- **The gender isn't shown in the question.** *der Wein* would give *guter
  Wein* away. The checked answer shows it.
- **A basic form that is the answer is not asked** (*die ___ Frau (müde)*).
- **Adjectives left out**: *rosa, lila, orange, pink, okay, sexy, super*, which
  standard German leaves undeclined although Wörter gives them endings, and
  *leid, entzwei*, which never stand before a noun. *verschieden, zahlreich,
  unzählig* and the like are asked in the plural only.
- **Nouns left out**: those declined like adjectives (*Beamter*), and for the
  strong genitive those without an -s of their own (*wegen guten Jungen*).
- **The dative shown is the usual one**: 13 nouns list an old or a wrong form
  first (*dem Verbe*, *dem Same*).
- **The six usual adjectives needn't be in the vocabulary.** A collocation
  Wörter marks as weak doesn't count as one.
- **A check of its own** for the adjective, so #94's checks stay as they are.

## Tests added

| File | What it proves |
| --- | --- |
| `learning/adjective-patterns.test.ts` | all 48 patterns with *gut*; *hoch, dunkel, teuer, egal, rosa*; no question shows its answer; unsafe cells; nouns and adjectives left out |
| `learning/adjective-cards.test.ts` | order, condition and limit of new cards; collocations first; the pair's changes; checking and rating |
| `learning/adjective-cards-postgres.test.ts` | what the database refuses; sessions and submits at the same time; the log; the query count |
| `learning/adjective-card-view.test.ts` | the card sent to the browser has no answer; another adjective is refused |
| `learning/adjective-card.test.tsx` | the question and the checked answer, English and Bangla |
| `learning-options/adjective-card-option.test.tsx` | the option says what it brings, in both languages |
| `lib/payload/migration-issue-95.test.ts` | up, down with adjective cards and answers present, up again, on real Postgres |
| `tests/e2e/adjective-cards.spec.ts` | English: one right, one wrong, the log; Bangla: a right answer |

## Verification

On a database made from scratch, on a production build:

- `pnpm lint`: 0 errors, 24 warnings.
- `pnpm test:unit`: 398 files, 5,122 tests passed, none skipped.
- `pnpm build` and `pnpm seed`: passed.
- `pnpm test:e2e --workers=1`: 345 passed; both pattern card specs 20 times in
  a row.
- Over the 8,761 nouns of the Wörter snapshot: each pattern fits 1,818 to 7,717
  of them; 213 fit none.
- Database queries of the review preview in the Postgres test: 7 with the
  option off, as before; with it on 9 where the adjectives are read (8 in
  #94), 10 when the review log is asked too.
- Time with all 10,860 nouns and adjectives as the vocabulary (median of 7, on
  a busy machine): reading the nouns 129 ms, the adjectives 101 ms, choosing
  the pairs of all 48 patterns 4 ms. The preview, before and after:

| Vocabulary of 10,860 words | Before | After |
| --- | --- | --- |
| option off | 207 ms | 216 ms |
| article patterns still missing | 427 ms | 400 ms |
| 3 article cards due; after also 5 adjective cards | 420–441 ms | 397–420 ms |
| all 24 article cards due | 739–796 ms | 782–818 ms |
| 24 article cards answered, adjective patterns missing | 219 ms | 382 ms |
| 48 adjective cards due | – | 394–461 ms |
| all 72 cards due | – | 698–880 ms |

## What can be learned

- **A response's body can be gone before a Playwright test reads it**
  (`Network.getResponseBody: No data found`), which failed #94's spec now and
  then. `tests/e2e/support/sent.ts` keeps the text in a `page.route` handler,
  on its way to the browser.
- **Read generated language aloud before shipping it.** The table test of 48
  patterns passed while *für den unzähligen Stern* and *mit dem Verbe* could
  still be asked; random examples from the full import showed them.
- **A generated `down` only undoes the schema.** Rows that make sense only with
  the new column stay behind unless the migration deletes them.

## Known follow-ups

- Some collocations read oddly with *ein*, without an article or in the plural
  (*das ist vergangener Februar*): right in grammar, not in use.
- With all 24 article cards due and 8,761 nouns, choosing their nouns (#94)
  takes most of the review page's time.
