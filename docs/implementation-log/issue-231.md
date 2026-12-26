# Issue 231 Implementation Log: how compounds are put together

Word page. No migration, no import, collection or seed change.

## What was achieved

- The "Compounds" section has up to three groups: compounds that end in the word, compounds that start with it, and the
  rest (middle or no position). Empty groups are left out; every compound shown before is still shown.
- A noun's end group says that compound nouns ending in it usually take its gender and plural (not *der Kaufmann, die Kaufleute*).
- A compound with linking letters shows them ("Frauenarzt · linking letters -en-"), after the link, so the link's name
  stays the compound.

## How it was implemented

- The compound view model carries `position` and `linking` (null when blank).
- `word-compounds.tsx` does the grouping; `word-relations.tsx` passes it the headword and word type.
- Texts are in a new `WordCompounds` namespace.

## Tests added

- View model: position and linking letters are kept.
- `word-compounds.test.tsx`: the groups and their order, empty groups, no position, the gender note, linking letters,
  Bangla.
- `tests/e2e/word-compounds.spec.ts`: the groups on *die Frau*, 360 px and axe in light and dark, English and Bangla.

## What can be learned

- The seed's *die Frau* has compounds at both positions and linking letters, so no seed change was needed.

## Known follow-ups

- None.
