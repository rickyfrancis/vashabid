# Issue 228: reading sentences on the word page

## What was achieved

- A word page has a section "In the reading sentences" after the examples (and news sentences): up to three reading
  sentences that contain the word, from the earliest batches, each with its English translation, its recording with
  credit where it has one, its word links and a link to its batch's reading page.
- A sentence the word's examples already show is not repeated, and "hide vulgar and offensive words" leaves sentences
  out; both before the limit of three.
- With comprehensible input on, the three are sorted and marked as the examples are, the page's word being learnt.
- A word in no reading sentence has no section.

## How

- One query (`word-reading-sentences-repository.ts`): the sentences whose token links contain the word
  (`token_links @> '[{"word": n}]'`), with the words they link to. It starts in the page's `Promise.all`.
- A new GIN index on the reading pool's token links, declared with the examples' in `collections/schema-indexes.ts`;
  its migration creates only that index.
- The comprehensible input note is shown once per page: under the examples where they have it, else in this section.
- One sentence's view is shared with the reading page (`toReadingSentence`).

## Speed on the full data

Median execution time of the query on a copy of the 15,100 reading sentences (the machine was loaded, so take the
figures as upper ones):

| Query | Word | Without index | With index |
|---|---|---|---|
| first version | frequent (`sein`, `die`) | about 1,300 ms | 220–280 ms |
| first version | middle (`neu`, 100 sentences), rare (`verdammt`, 1) | 950–1,400 ms | 60 ms |
| final | frequent | 41–48 ms | 26–32 ms |
| final | middle, rare | 31–35 ms | 1 ms |

With hidden words the final query takes, with the index, 26–36 ms (frequent) and 13–15 ms (others).

## Tests added

- Postgres: order, published and active only, the limit after duplicates and hidden words, the index.
- Service: the view of each sentence, none, comprehensible input. Component: the section.
- `tests/e2e/word-reading-sentences.spec.ts` on the seeded reading sentences, also at 360 px in Bangla with axe, and
  with words of its own for the hidden-word and news-sentence cases, which the fixture lacks.
- `comprehensible-input.spec.ts` reads its note and marks within the examples section.

## What can be learned

- A filter that reads JSON should run after the sort where a `LIMIT` follows: in a subquery with `OFFSET 0`, it stops at
  the third sentence that passes instead of reading thousands.
- Postgres estimates the same few rows for every `@>` with a value from a join, so it preferred walking the batch index
  and never used the new index; `ORDER BY "batch" + 0` takes that walk away.
- A high cost estimate alone can switch JIT on and add tens of milliseconds.

## Known follow-ups

- The query returns the three earliest sentences; comprehensible input sorts those three, it does not look for easier
  ones further on.
