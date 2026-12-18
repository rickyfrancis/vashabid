# Issue 147 Implementation Log: phrase cards and mistake cards

## What was achieved

- **Exam phrases come with the exam bundle.** A `phrases/` folder holds lists of phrases, each with a key, a purpose, the
  German, the English, formal or informal (or both) and an example sentence. They follow the re-import rules: a phrase that
  leaves the bundle is retired, not deleted. `docs/exam-bundle.md` describes them with an invented example.
- **Phrase cards.** An account with the exam area gets 5 new phrase cards a day, unless the learner chooses another number in
  the settings, where each purpose can be turned off. New phrase cards take slots of the daily new-word limit, as collocation
  cards do. The purposes take turns: the one with the fewest cards comes first. The front shows the purpose and to whom it is said, in the interface's language, with
  the English. The back shows the German phrase, the example and the register. A retired phrase's card no longer comes up.
- **Mistake cards.** Each correction of a letter's grade has "Practise this", which can be taken back. The front shows the
  learner's own wrong passage. The back shows the better version, why (in English and simple German) and the grammar topic's
  link. A card stays when the letter is written again. Taking it back deletes the card and its review log.
- **The grammar topic of a correction.** After a grade is stored, one background request with the purpose `explanation`
  names a published A2 or B1 topic for each correction, or none. An unknown topic counts as none. The grading request is as
  it was. Where the AI named no topic, the learner may choose one from a list or leave it empty.
- **Exam items may name a grammar topic.** The import warns about unknown ones. After a reading or listening item is checked,
  its topic's link shows. Every topic link opens the topic page at its exercises (`#exercises`).
- **The plan for the day** suggests the not-done topic with the most mistake cards of the last 14 days, or else the grammar
  path's next one.
- **The download, the deletion and the privacy policy** cover mistake cards and their review log.

## How it was implemented

See "Exam phrase", "Phrase card", "Mistake card" and "Correction" in the glossary. In short:

- **One card model for all.** `review-cards` has two more subjects, `phrase` and the `mistake` group (a copy of the
  correction). A check constraint (`review_cards_subject_check`) names, for each card type, the one subject it has. Two
  partial unique indexes keep one card per learner and phrase, and one per learner and correction (`mistake_source`,
  `letter:<letter id>:<number of the correction>`). The review log names exactly one subject too.
- **The same engine, scheduler, review page and ratings.** `phrase-cards.ts` picks new phrase cards. The engine gives them
  slots beside collocation and form cards (`shareSlots`), and takes them only while the account has the exam area
  (`review.exam`). For these cards, `wordId` is the phrase, or the card itself.
- **The server reads the correction.** The browser sends only the letter and the number of the correction. The service
  reads both from the learner's own stored grade (`gradeOf`), so nothing reaches the card that the grade has not shown.
- **The topics are stored on the letter** (`exam_submissions.correction_topics`, in the grade's order). Cards that were made
  before the answer came, without a topic the learner chose, get their topic then. A card's topic is the one the page
  shows.
- **Phrase card options** are stored on the learner profile (`dailyNewPhraseCardLimit`, `phrasePurposesOff`). The purposes are
  fixed in code (`src/features/exam/phrases.ts`), so the interface can name them in both languages.
- **One link component** (`src/features/grammar/topic-link.tsx`) for the review, the letter page and checked items.
- **One migration**, `20261218_025607_issue_147_phrase_and_mistake_cards`, after #145's. Its `down` first deletes
  phrase and mistake cards, their logs and exam phrases' import conflicts and locks. It drops the foreign keys to exam
  phrases only if they are still there, and makes the card-type indexes again around the old enum, as #94's does.

## Tests added

- `bundle`, `schema`, `exam-import-postgres`: phrases read, checked, imported, retired; grammar topics of items and the
  warning about unknown ones.
- `phrase-cards`, `review-engine` (in-memory): 5 a day, purposes in turn and turned off, the shared slots, the exam area
  only, a retired phrase.
- `exam-cards-postgres` (real Postgres): the subject rule for every card type and the review log, the uniques beside the
  older ones, one session with word, pattern, phrase and mistake cards answered into one review log, and taking a mistake
  card back with its log.
- `correction-topics` and `writing-postgres` (fake provider): one `explanation` request, a topic that isn't in the list,
  no answer, choosing a topic, only the learner's own graded letters, and a card that stays after rewriting.
- `item-tasks-postgres`, `reading-screen`, `writing-screen`, `exam-cards-screen`, `phrase-card-options`: what is shown,
  in both languages, with `lang="de"` and with the keyboard.
- `next-topic`, `today-source-postgres`: the topic with the most recent mistake cards.
- `account-download-postgres`, `account-deletion-postgres`: mistake cards and their log.
- Review 1: purposes in turn over three days, reads of exam phrases counted, an answer kept while a card is taken back
  (two connections), a topic chosen before the AI's answer, retired topics, controls described by their passage, and
  the page asking for a grade without reading cards.
- `tests/e2e/exam-writing.spec.ts` at 360 px on the production build: a card from a grade, its topic, then the review
  with Space and 3.

## What can be learned

- **A partial unique index is only used by `ON CONFLICT` with the same predicate.** The insert names it word for word.
- **A card that copies the correction is simpler than a card that points into the grade.** A grade can be replaced, and a
  letter written again. The copy stays as it was when the learner chose it.
- **Take back locks the card before it deletes anything.** One statement with a data-modifying `WITH` reads the logs as
  they were when it began. An answer kept meanwhile left a log behind it. `SELECT … FOR UPDATE` waits for that answer,
  and the next statement sees its log.
- **Purposes take turns by the cards the learner already has, not by the day.** Starting each day at the first purpose
  starves the last ones once there are more purposes than daily slots.
- **A card has one topic, and the page shows it.** A topic the learner chose while the AI was still naming them is kept,
  and the AI's later answer fills only cards without one.
- **Learners read grammar topics only while they are published and active.** Every query that offers, names or links a
  topic filters on both.
- **A migration's `down` removes the rows it can't keep first.** Restoring the old checks and card types fails on
  phrase and mistake cards and their logs otherwise.
- **The AI stand-in for e2e answers by the data it is sent.** A second purpose needs only a second branch there.

## Known follow-ups

- The topics come a few seconds after the grade. The letter page shows them when it is looked at again, not by itself.
- Once the second version is handed in, the first version's corrections are no longer on the page; they can be practised
  while the second version is written, and later from the earlier letters after the task is begun anew.
- Cards from wrong reading items, speaking cards and Bangla explanations are out of scope (#147).
- While a grade is on its way, the page asks for it without what is practised, and keeps what it shows. A page loaded
  then shows the earlier letters' controls; one asked for by the poll shows them again once the grade is there.
