# Issue #225: warn about false friends on the word page

## What was achieved

- The page of a word that is a false friend now shows a note under its meanings: what the word means, which English
  word it is not, and what that English word is in German, with a link to the false friends page.
- A word with no published, active false friend shows nothing. No migration and no import change.

## How it was implemented

- `FalseFriendRepository` finds the published, active word for the slug, then its published, active false friends by
  the indexed `word` column. `FalseFriendService.getForWord` returns the false friends page's view model, so both
  pages read Wörter's alternatives (`a|b`) the same way. The false friends page is unchanged.
- `WordFalseFriend` (`src/features/false-friends/word-false-friend.tsx`) is a `role="note"` with its own heading. Each
  entry is written as whole sentences whichever parts are missing. An entry without a look-alike is still shown ("X
  means …", or "X looks like an English word but means something else"), since editors keep it as a false friend.

## Tests added

- Service and repository: the word's entries only, none, unknown word, two entries, missing parts, alternatives,
  archived and draft entries, archived word.
- Component: every combination of meaning, look-alike and German counterpart in English and Bangla, the `lang` of the
  German and English words, the link, nothing when there is no entry.
- End to end (`tests/e2e/word-false-friend.spec.ts`): the seeded *also*, a word without a note, Bangla, 360 px and axe
  in light and dark.

## What can be learned

- A sentence built from optional imported fields is easiest to keep whole with one message per combination rather than
  joined fragments, which would not survive Bangla word order.

## Known follow-ups

- Some stored German counterparts hold English asides (`Billion (BE 'billion')`); both pages show them as stored.
  (Wörter's bracketed letters, `reali[sz]e`, are read as "realise / realize" on both pages.)
