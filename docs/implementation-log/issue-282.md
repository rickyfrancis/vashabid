# Issue 282: topic credit, further strategy pages, tables and folded answers

## What it does

- A study letter and a task of Schreiben may name where the idea for their topic came from (`topicIdea`). A small badge
  shows it on the letter's row and page and with the task in letter practice, never in a mock exam.
- A part may have further strategy pages beside its main one, listed under it in Learning → Schreiben, each with its own
  address and the choice of English or German.
- Strategy pages may hold tables and folded sections (`## + Answers`), and `***bold and italic***`.

## How

- The bundle: `topicIdea` in both schemas; `page` and `order` in a strategy page's front matter, the file being
  `<part>.<page>.<language>.md`. The checker names the line of a malformed table (`src/features/exam/strategy-markdown.ts`
  holds the table and heading rules that the checker and the page share).
- The import leaves an empty `topicIdea`, `page` or `order` out of what it compares, so documents imported before the
  change keep their fingerprints and re-import without a conflict.
- The page: a real `table` with column headers in a scroll region; a folded section is `details`. In a list or table a
  German example stands upright, as nearly all of them are italic there; italic text in an English page has `lang="de"`.
- The main strategy page moved into a route group so that `how/[page]` can answer 404 before its loading state.
- One migration, new nullable columns only. Its `down` also removes further pages, which would otherwise pass for the main
  page, and clears fingerprints that cover the dropped field.

## Tests

- Unit: the schemas, checker, bundle reader, the page's Markdown, the screens.
- Postgres: the import and its re-import rules, the reader, `migration-issue-282.test.ts`.
- Browser: `tests/e2e/exam-study-further.spec.ts` (360 px, keyboard, every theme, light and dark, unknown page).

## What can be learned

- A new optional field must be left out of the imported values when empty, or every old document counts as changed.
- `pnpm start` leaves its server running when only pnpm is stopped: a script must stop the whole process group, or the
  next run tests the old server.

## Known follow-ups

- The titles of further pages in the list are English; the choice of language is on the page itself.
- A literal `|` inside a table cell is not supported.
