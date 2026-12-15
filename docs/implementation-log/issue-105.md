# Issue 105 Implementation Log: limits for the content API

## What was achieved

- **One API request reads at most 100 documents** and two levels of related
  documents. A request for more gets that much, not an error, and the answer
  says how many documents there are and that more pages follow.
- **A client may send 120 API requests a minute.** Above that it gets a 429
  with `Retry-After` and the same JSON as the sign-up limit. Visitors and
  signed-in learners are counted; editors, admins and uploaded images are not.
- **Nothing else changes**: the import, the seed, the site's pages and hooks
  read through the Local API and still get all they ask for. In the admin,
  lists, pickers and changes to a whole selection work as before.

## How it was implemented

- `src/lib/api-limits/limits.ts` holds the four numbers.
- **What a request reads**: `withContentLimits` wraps every endpoint of the
  built Payload config, its own ones included. Only HTTP requests pass an
  endpoint, so that is what tells them from the Local API; a hook that reads
  with the `req` of an API request is not limited either. It covers lists,
  versions, globals, joins, reads sent as a POST, and unusual spellings.
- **A change to many documents** acts on the whole selection. Its answer has
  one page of whole documents and the rest by id: the admin counts them.
- **A document sent along with a read** (`data`, for a live preview the site
  does not have) is left out: Payload would answer with it.
- **How many requests**: `createRequestLimit` in the API's route file, after
  the check of #104. It looks up the session first; that costs a query only
  when the request carries a valid one.
- `API_RATE_LIMIT` and `API_RATE_LIMIT_WINDOW_MS` override the request limit,
  like those of sign-up and feedback. `positiveIntFromEnv` moved to
  `src/lib/rate-limit`.

## Why these numbers

- **100 documents** is the largest page the admin's lists offer. No field
  stores more than 16 links today, so the pickers stay far below it.
- **Two levels** is what Payload gives a request that does not ask.
- **120 requests**: the browser suite, all from one address, counts 64 in its
  busiest minute.

## Measured on the full content

A copy of the live database (15,033 words, 133,417 examples), one request at a
time:

| | Time | Size |
| --- | --- | --- |
| All words in one read, as before | 25 s | 203 MB |
| First page of words, 100 documents | 0.3 s | 1.5 MB |
| Largest allowed answer | 0.3 s | 33 MB |
| Slowest allowed request | 10 s | 1.4 MB |

The slowest request is slow in the database, not because of its page size or
depth. See the follow-ups.

A repeat import into that copy changed no document (3 min).

## Tests added

- `api-limits-postgres.test.ts`, through the route file on a real Postgres:
  every collection, every list of versions and every global from the Payload
  config; 16 ways to ask for too much; depth on a chain of linked topics;
  changes to 105 documents at once; Local API reads, also in a hook.
- `request-limit-postgres.test.ts`: the 429 and its form, who is counted,
  every method, images.
- `content-limits.test.ts`: joins, which no collection has yet.
- `tests/e2e/api-limits.spec.ts`: the word picker past its first page, the
  largest list page, deleting a selection of 103, a 429 on the production
  build while the site still answers.
- `src/test/rest-api.ts` now calls the API's route file instead of Payload's
  handlers.

## What can be learned

- **Payload's `maxDepth` holds for the Local API too**, and it has no setting
  for the page size. A `beforeOperation` hook cannot tell the two apart
  safely: a read inside a hook carries the request of the API call.
- **`limit` reaches the database unchecked.** Payload passes on what is not a
  number, so a limit has to say what is allowed, not what is too much.
- The admin remembers the page size of a list for each account. A test that
  changes it has to set its own start.

## Known follow-ups

- The slowest allowed requests still take several seconds. That needs a change
  to how lists are read from the database, for the admin too.
- The window is in the memory of one process, like the other rate limits.
- The login is counted with all other API requests; Payload's lock after five
  wrong passwords stays as it was.
