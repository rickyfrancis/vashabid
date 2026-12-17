# Issue 94 Implementation Log: pattern cards (articles by case)

## What was achieved

- **Cards about a grammar pattern instead of a word.** With the learning
  option *Form cards* on, review also asks the article and noun in one case:
  *mit ___ (die Frau)*, Dativ, definite → *der Frau*. 24 patterns: accusative,
  dative and genitive × masculine, feminine, neuter and plural × definite and
  indefinite (*kein* in the plural), introduced in that order.
- **The noun changes.** It comes from the learner's vocabulary, known words
  included, stays until it is answered right, and is then another one when
  another fits. A pattern gets its card once three nouns fit it.
- **Typed and graded on the server**, as form cards are: a wrong answer is
  recorded as again, a right one is rated hard, good or easy. Every form
  Wörter lists is right (*dem Mann*, *dem Manne*); nouns with forms of their
  own (*den Jungen*, *des Namens*, *dem Herzen*) are graded by them.
- **They belong to no word**: no word's learning stage changes. Their answers
  are in the review log, the reviews per day and the streak, in the learner's
  download, and go with the account.
- **With the option off, review is unchanged**: no existing test was changed,
  and the preview makes the same 7 database queries as before.

## How it was implemented

- **Patterns** (`learning/patterns.ts`): the keys and `askPattern(key, noun)`,
  which gives the question and the right answers, or null.
- **Cards** (`learning/pattern-cards.ts`): which patterns get a card, and which
  noun a card asks with next.
- **Engine** (`review-engine.ts`): new cards within the form cards' limit, in
  turns with the verbs' cards; the questions of a session; checking.
- **Repositories**: `patterns-repository.ts` reads the nouns;
  `review-repository.ts` makes the cards, stores their next noun (`setNouns`)
  and records answers by noun.
- **Collections**: `pattern` and `noun` on review cards and the review log
  (`patternFields`), the word required for every other card only.
- **Screen** (`pattern-card.tsx`), on the fields and answer of `form-card.tsx`.
- **Migration** `issue_94_pattern_cards`.

The design is in `docs/architecture.md`, "Pattern cards (#94)".

## Decisions

- **The same table, with a nullable word**, not a table of its own. A review
  log entry has to point at its card, so a second table would have needed a
  second log or a log that points at two, and with it new code for the streak,
  the reviews per day, the download, account deletion, the due list and the
  answer transaction. What it costs is that a reader could take a pattern card
  for a word's: those readers already went by card type since #88 and #93.
- **The word stays `required` in the collection, with a condition.** Payload
  then makes the column nullable and asks for a word on every other card. The
  database check keeps what the `NOT NULL` did: a word that cards or answers
  name can't be deleted.
- **The noun is stored on the card, not derived.** A noun worked out from the
  vocabulary would change when the vocabulary does, between the question and
  the answer.
- **The next noun is chosen when a session starts**, not when the answer is
  recorded, so answering reads no vocabulary. It is picked at random.
- **A noun with two genders** (*der / die Trüffel*) is asked in the gender its
  question shows, and only that gender's forms are right.
- **Nouns whose article Wörter brackets** (*(das) Deutsch*, *(der) Odin*) are
  not used: they mostly go without an article. In the snapshot 51 of 8,761
  nouns fit no pattern, all languages, names and words like *Übersee*.
- **A noun declined like an adjective** has the endings Wörter lists after
  *ein*: *für ein Bestes*, not *ein Beste*. Only the neuter accusative differs
  from the form after *der*.
- **The question says "plural"** for the plural patterns, besides the case and
  the article the issue asks for, and names the articles: *indefinite article
  (kein)*.
- **The question is read out with the field** (`aria-describedby`), since the
  field takes the focus when the card appears.
- **The noun's English and word page** show with the checked answer; memory
  hooks and gender images don't: the card is not about the noun.
- **New pattern cards count as new form cards** in the preview line.

## Tests added

| File | What it proves |
| --- | --- |
| `learning/patterns.test.ts` | all 24 patterns on regular nouns; *Junge*, *Name*, *Herz*; plural-only and singular-only; two genders; adjectival nouns; names |
| `learning/pattern-cards.test.ts` | which patterns get a card, when and how many; off; the noun's changes; checking and rating; the learning stage |
| `learning/pattern-cards-postgres.test.ts` | what the database refuses; sessions and submits at the same time; the log, the day's reviews, a retired noun, the download, deletion; a learner can't choose the noun; the query count |
| `learning/pattern-card-view.test.ts` | the card sent to the browser has no answer; the preview with shared-sentence cards on |
| `learning/pattern-card.test.tsx` | the question in words and for screen readers, English and Bangla; verdict, rating, keyboard |
| `learning-options/pattern-card-option.test.tsx` | the option says what it brings, in both languages |
| `lib/payload/migration-issue-94.test.ts` | up, down with pattern cards and their answers present, up again, on real Postgres |
| `tests/e2e/pattern-cards.spec.ts` | English: on, one wrong, one right, log, streak, off; Bangla: on and a right answer |

## Verification

On a database made from scratch, on a production build:

- `pnpm lint`: 0 errors, 24 warnings.
- `pnpm test:unit`: 386 files, 4,966 tests passed.
- `pnpm build` and `pnpm seed`: passed.
- `pnpm test:e2e --workers=1`: 332 passed.
- `askPattern` over all 8,761 nouns of the Wörter snapshot: each pattern fits
  1,879 to 7,866 of them.
- Database queries of the review preview: 7 with the option off, as measured
  on the commit before this issue; 8 with it on and pattern cards due.
- Time with the snapshot's nouns as the vocabulary (median of 7, on a busy
  machine), reading the nouns and choosing new patterns: 100 nouns 4 + 5 ms,
  1,000 nouns 16 + 53 ms, all 8,761 nouns 130 + 403 ms. The second part falls
  away once the learner has all 24 cards.
- The Bangla card's checked answer, looked at on a screen 375 px wide.

## What can be learned

- **`required` with an admin condition** is how a Payload column is nullable
  for some documents and required for the rest; a database check then says
  which.
- **A check constraint may cast an enum to text**, where an index predicate
  may not, so it can name an enum value that the same migration adds.

## Known follow-ups

- #95 adds adjective endings: its keys join `patterns.ts`; its cards also need
  the adjective stored, beside the noun.
- Two pattern cards of one session can ask with the same noun.
