# Issue #227: mostly spoken or mostly written

## What was achieved

The word page's "At a glance" says "More common in speech" or "More common in writing" for a flagged word, with the
line "Measured by comparing film and TV subtitles with the news.", in English and Bangla. A neutral word and a word
without a flag show nothing.

## How

- The Wörter import already stored `measures.registerFlag`; no migration and no import change.
- The detail view model carries `moreCommonIn: 'spoken' | 'written' | null`.
- `WordFrequencyFacts` adds one row after the coverage rows. It is plain text among the measured figures, not a usage
  label, and avoids the usage labels' words.
- What the flag compares was checked against the Wörter snapshot: frequency per million in film and TV subtitles
  against the news. A flagged word is at least four times as frequent on one side (about 3.8 times for the least
  marked written word in the snapshot).

## Tests added

- `service.test.ts`: spoken, written, neutral, missing.
- `word-frequency-facts.test.tsx`: both rows, and none.
- `tests/e2e/word-register-flag.spec.ts`: both lines, the neutral word, Bangla, 360 px, axe on the figures list in light and dark.

## What can be learned

The seed fixture has words flagged spoken but none flagged written. The e2e spec flags one seeded word in the database
and takes the flag back, rather than regenerating the fixture, whose word counts many tests share.

## Known follow-ups

None.
