# Issue 224 Implementation Log: a mini quiz at the end of the word page

## What was achieved

- **A quiz, "Practise this word"**, last in the word page's main column before the outside links, with at most one
  question each of: meaning (four English meanings), article, fill the gap (one of the shown examples) and listening
  (write the word of the recording). A question appears only where the word has the data for it.
- **Practice only**: nothing is sent or stored, so visitors use it too. Each question is checked on its own, says in
  words whether the answer is right and what the right answer is, and can be tried again; a sum follows the last one.
- **The same quiz for everyone with the same settings**, also after a reload.
- With "hide vulgar and offensive words" on, no sentence and no wrong option comes from a hidden word.

## How it was implemented

- `src/features/word-quiz/`: `questions.ts` (a pure function from the word page's view model and the candidates for
  wrong options), `candidates-repository.ts` (the 15 published, active words of the same type on each side of the
  word's rank), `service.ts`, `word-quiz.tsx`.
- Choice and order come from a hash of the word's slug, never from chance or the clock.
- Written answers use the exact grading of the grammar exercises.
- The ä ö ü ß buttons moved to `features/learning/german-letters.tsx`, shared with the form cards.

## Decisions

- **A wrong option must not also be right.** A candidate is left out when any of its English (its meanings and each
  meaning's terms) is one of the word's, or when either names the other as a synonym; an option is also left out when
  its words are all among those of one of the word's terms or the other way round ("idiot", "complete idiot").
- **Without a rank, no meaning question**: only the Wörter import writes ranks.
- **No article question** for a plural-only noun or where Wörter lists two articles.
- **The gap** takes only a shown example in which the word is marked in exactly one place as a whole written word; a
  separable verb only where its prefix is part of that word. News sentences are not used.
- **The meaning question shows the word without its article**, which the next question asks.
- **"die Eltern (pl.)" and "kein / keine"**: every form named is accepted, with or without "die" for a plural.

## Tests added

- `questions.test.ts`, `word-quiz.test.tsx`, `service.test.ts`, `candidates-postgres.test.ts`.
- E2E `word-quiz.spec.ts`: a noun, a verb, a word without data, a visitor, hidden words, Bangla, 360 px in light and
  dark, and that answering sends no request.

## Full data

15,033 published, active words; questions exist for: meaning 14,647, article 8,316, gap 14,800, listening 14,956. No
word is without a question. Of 43,941 wrong options offered, none shares an English term with its word and none is a
listed synonym in either direction. The stricter comparison costs 4 words their meaning question. Reading 25 more
candidates per side would win back one, so it stays at 15. The candidates query is two reads; on the full data they ran
in 15 ms and 3 ms.

## What can be learned

- Frequency neighbours are often near synonyms: comparing only the short list of meanings let "refuel" stand next to
  "fill up". Compare all the English and the synonym lists, and check the result over the whole vocabulary.
- Headwords carry notes ("(pl.)", "/"): a learner's written answer must not be compared with them as they are.

## Known follow-ups

- A sentence can allow another form than the one it has ("aus diesem Grund" / "Grunde"); exact grading takes only
  the sentence's.
- A case quiz and putting a sentence in order (SRS) are not built.
