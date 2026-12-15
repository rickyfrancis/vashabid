# Issue 115 Implementation Log: late pages as fast as the first

## What was achieved

- **Every page of the word list takes about as long as the first**, on the
  site, in the admin and over the API. The last page took seconds before.
- **Phrases, the reading pool and the examples too**, with their drafts and
  versions: they had the same cause, with fewer lists per document.
- **The same documents in the same order**, with every filter. Where a sort
  leaves documents undecided, each is now on exactly one page; before, one
  could be on two pages and another on none.

## The cause

Payload's Postgres adapter reads a page in one query with an `OFFSET`.
`EXPLAIN (ANALYZE, BUFFERS)` shows that Postgres then builds the skipped
documents too: the subquery for each list in a word (meanings, synonyms, …)
ran 15,025 times for a page of 24. Reading only the ids of that page takes
20 ms.

## How it was implemented

- `withPagesReadByID` (`src/lib/paged-reads`) wraps the adapter in
  `payload.config.ts`. A page after the first reads its ids, then those
  documents. It covers the adapter's three reads of a list: documents,
  versions, and the latest drafts (the admin's lists).
- It calls only methods of Payload's adapter interface. Both reads are the
  adapter's own, in the same transaction and with the same conditions. First
  pages stay one query, and reads without a limit are passed on unchanged.
- **The order is always decided**: the sort, then the newest first (Payload
  adds that itself), then the id.
- **Two indexes for the examples**, in the order of their list, for the
  documents and for their latest versions. Sorting 133,417 ids took longer
  than the rest of the page.
- **No index for the word list**: Postgres does not use one with the site's
  filters, and sorting 15,033 ids takes 18 ms.

## Measured on the full content

A copy of the live database; median of five requests after two to warm up,
on a machine with other work (first / middle / last page, in ms):

| List | Before | After |
| --- | --- | --- |
| Site: words, English | 44 / 2,002 / 2,363 | 44 / 55 / 51 |
| Site: words, Bangla | 41 / 1,842 / 2,383 | 42 / 50 / 56 |
| Site: nouns | 51 / 1,452 / 1,614 | 34 / 44 / 47 |
| Site: phrases | 24 / 49 / 82 | 24 / 26 / 42 |
| Admin: words | 81 / 4,259 / 6,003 | 88 / 98 / 88 |
| Admin: words, 100 a page | 280 / 4,285 / 5,133 | 299 / 281 / 121 |
| Admin: phrases | 63 / 151 / 466 | 42 / 56 / 65 |
| Admin: reading pool | 43 / 61 / 79 | 46 / 69 / 64 |
| Admin: examples | 46 / 452 / 773 | 73 / 64 / 66 |
| API: words, 1 a page | 27 / 3,874 / 5,258 | 21 / 38 / 32 |
| API: words, 10 a page | 39 / 4,450 / 5,561 | 35 / 52 / 38 |
| API: words with drafts | 33 / 3,752 / 5,557 | 35 / 57 / 45 |
| API: versions of words | 41 / 8,364 / 12,296 | 39 / 47 / 49 |
| API: phrases | 13 / 124 / 399 | 10 / 16 / 24 |
| API: reading pool | 9 / 22 / 33 | 11 / 19 / 28 |
| API: examples | 43 / 417 / 666 | 58 / 67 / 46 |
| API: examples with drafts | 43 / 470 / 821 | 50 / 65 / 36 |
| API: versions of examples | 41 / 765 / 965 | 31 / 220 / 180 |

The API's "before" ran while the machine was busier than in the other runs.

- **Pages that are not a late page** stay as they were, within the noise:
  word page 115 and 157, home 44 and 44, reading 88 and 101, review 287 and
  316, progress 241 and 260, search 196 and 216 ms.
- **A repeat import** took 144 s before, 136 and 154 s after, and changed no
  document.
- **The migration** takes 0.2 s on the full content. Each index is 6 MB.
- **All pages of each list, put together,** are the list as Payload reads it
  without pages: words, nouns, phrases, reading pool and examples, with and
  without drafts (up to 2,506 pages).

## Tests added

- `paged-reads-postgres.test.ts`, on a real Postgres:
  - a late page reads each child table once per document it shows. It counts
    scans, so it does not depend on the clock;
  - every page next to the one Payload's own read gives: 12 sorts with 5
    conditions, as a visitor, as an editor and with drafts; versions; chosen
    fields; a transaction with changes of its own;
  - sorts that leave documents undecided, created at the same moment;
  - a word unpublished between the two reads is not shown;
  - the examples' ids come from the index alone.
- `word-browse.spec.ts`: all pages of the word list in both languages.

## What can be learned

- **A `select` does not reach into groups it leaves out**: the adapter still
  reads their lists. Naming the group with nothing in it does.
- **Drizzle's `desc()` in an index means `NULLS LAST`**, but `DESC` in a query
  puts nulls first. Without `nullsFirst()` the index fits the order only in
  part, and Postgres sorts again.
- **An index has to hold every column a read takes**, or Postgres goes to the
  table for each skipped row. With `parent_id` missing it sorted instead.

## Known follow-ups

- Payload 3.96.0 is the newest release, and its main branch reads a page the
  same way. If a later version reads the ids first, the wrapper can go.
- The versions of all examples (338,971, over the API only; no screen lists
  them) still sort their ids: 0.2 s for a late page.
- The versions of the globals are read as before. There are at most 50 each.
