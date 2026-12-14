# Issue 65 Implementation Log: seed scenario relink reverses consecutive vocabulary links

## What was achieved

- **Restored scenario links keep their order.** When the Wörter import
  replaces the old seed words, Postgres drops every scenario's links to them;
  the relink puts the imported words back where the old ones were. Two or
  more consecutive dropped links now come back in their captured order
  (`im-cafe-bestellen` keeps `[das-brot, trinken, essen]`; before, it became
  `[essen, trinken, das-brot]`). Every other link stays where it is, an
  editor's link added or removed during the run included.

## When the relink runs

Since #42 the seed loads the fixture through `loadPreparedBundle`, which,
like `pnpm import:worter` and `pnpm import:worter:load`, goes through
`loadReplacingSeedContent`. So the capture and the relink run on every seed
and every import, and change something only when a scenario links to an old
seed word or grammar topic (a legacy slug without an import key):

- **upgrade of a database seeded before the Wörter import** (seed or import):
  relinks;
- **fresh seed**: no old seed content, nothing to relink (`seedScenarios`
  links the scenarios to the fixture words afterwards);
- **seed over a full import**: the import already replaced the old seed
  content, nothing to relink.

## How it was implemented

- `relinked` (`src/lib/worter-import/seed-replacement.ts`) walks the captured
  links once with an insertion point: a captured link still there moves it to
  just after that link; a dropped old seed link's replacements go in at it,
  and it moves past them. Before, each dropped link looked up the preceding
  surviving link independently, so every link of a run went in at the same
  place, each before the one restored before it.
- Grammar topic links are unchanged: the old seed topics are deleted after
  the relink, so their links are still there and are replaced in place.

## Tests added

At the load seam (`loadReplacingSeedContent` with the fake Payload), in
`seed-replacement.test.ts`, "restoring the scenario links the cascade
dropped". The fake Payload doesn't cascade deletes, so the tests wrap its
`delete` to drop the deleted words' links from the scenarios and their
versions, as Postgres does.

- consecutive dropped links at the start, in the middle, at the end and in
  several runs come back in their captured order;
- an editor who adds a link next to a dropped run, or removes the link before
  it, during the run keeps their links in place.

## What can be learned

- Splicing several items into one list one by one at a position computed
  from the original list reverses them; keep an insertion point that moves
  past what was inserted.
- The fake Payload's missing cascade hid this bug: most existing relink tests
  kept the old seed links in place, and the one that modelled the dropped
  links by hand restored a single link. A test that depends on a database
  behaviour should model it.

## Known follow-ups

- None in scope. The cascade wrapper is local to the seed-replacement tests;
  if another test needs Postgres's on-delete behaviour, it could move into the
  fake Payload as an option.
