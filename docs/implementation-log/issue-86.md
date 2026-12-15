# Issue 86 Implementation Log: memory hooks and gender images

## What was achieved

- **A learner's own memory hook**: on the page of a word in their vocabulary, a learner writes a keyword and a scene,
  edits and removes them, and can keep the editors' image. No other learner sees it. It shows on the word page and
  with the answer of the word's review cards.
- **Editors' memory hooks**: one per word, in English and Bangla, with one optional image. They show while the learner
  has none of their own; Bangla only once marked reviewed. With both support languages on, both show. A learner with
  support in Bangla only sees no English hook in its place: it works by how the word sounds to an English ear.
- **Gender images**: every noun with one gender and a singular shows its gender's scene (masculine explodes, feminine
  freezes, neuter shatters) on its page and with its review answers. Editors can change the texts and images; until
  then three drawings from the repo show. A learner can switch them off in the settings.
- **Nothing before the answer**: neither is in the review page, seen or read out, until the answer shows.
- **Images need a license**: a hook or gender image is not published with an image without a license name, and the
  license name of an image in use can't be emptied. Wherever an image shows, so do its author and license.
- **Imports and retired words**: hooks live outside `words`, so a Wörter import neither touches nor conflicts with
  them. Moving a retired word's cards to its successor takes the learner's hook along unless the successor has one.

## How it was implemented

- Collections `learner-hooks` (unique on learner and word) and `memory-hooks` (unique on word, drafts), global
  `gender-images`, profile field `genderImages`. One migration, `issue_86_memory_hooks`.
- `collections/hooks/learner-hooks.ts`: the learner is the requester, the word must be in their vocabulary. The rules
  hold over REST too, where a learner may write their own hooks like their own vocabulary.
- `collections/hooks/memory-hooks.ts` and `image-license.ts`: what publishing needs. Publishing a hook and emptying a
  license both take the image's advisory lock first, so the two can't pass each other.
- Payload validates no global when a version is restored, so the gender images check a restored version's images in
  `beforeOperation`, before anything is written and under the same locks.
- `src/features/memory-hooks/`: `service.ts` chooses what a word shows, `repository.ts` reads and writes it in Payload
  under the reader's access, the components show it. The word page, the review's answer and the settings form each get
  one component.
- Review: `ReviewService.start` adds the hooks to its cards in three queries for the whole session, whatever the
  number of cards. For 80 cards a session start takes 13 queries instead of 10, and a median of 65 ms instead of 54 to
  62 ms on the development machine. The preview, and so the review page itself, reads no hooks.
- A form card (#93) has an answer component of its own (`FormCardAnswer`), which shows the verb's hook once the typed
  forms are checked. `ReviewService` gives it the hook like any card that is not a collocation card.
- `PayloadRetiredWords.moveToSuccessor` moves the hook in the same SQL statement as the cards.

## Tests added

- Real Postgres: both collections and the global over REST for visitor, owner, other learner, editor and admin;
  publishing, licenses and their race (`memory-hooks-postgres.test.ts`, `learner-hooks-postgres.test.ts`); an import
  over a word with a hook, and the move to a successor (`hooks-and-words-postgres.test.ts`); reading and writing as
  the site does (`repository-postgres.test.ts`); a session's queries (`review-memory-hooks-postgres.test.ts`); the
  migration up, down and up (`migration-issue-86.test.ts`).
- `service.test.ts`, `review-memory-hooks.test.ts`: what shows, on which cards.
- `review-screen-memory-hooks.test.tsx`: nothing in the page before the answer, the gender-and-plural card by name.
- `word-memory-hook.test.tsx`, `gender-images-option.test.tsx`, `actions.test.ts`, `seedMemoryHooks.test.ts`.
- `tests/e2e/memory-hooks.spec.ts`: a hook from the form to the revealed card, Bangla, the switch, and publishing an
  image without a license in the admin.

## What can be learned

- **A `ValidationError` thrown in a hook loses its messages in a production build** (seen on Payload 3.85). The bundle holds the class twice,
  Payload's `instanceof` fails, and the answer names only the invalid field. Unit tests run unbundled and pass. Use
  `refuse()` (`collections/hooks/refuse.ts`, an `APIError`) for a message someone must read.
- Restoring a version of a global runs neither `beforeValidate` nor `beforeChange` (a collection runs both). A rule on
  what a global may hold needs `beforeOperation` too, which runs before the access check.
- On Payload 3.85, restoring a version gives hooks a copy of the request whose headers can't be read; a nested Local API call with it
  fails. Pass only `context` and `transactionID`.
- Payload's generated `down` drops a new collection's tables before its links, and fails. Run `down` on a database, or
  reorder it as earlier migrations do.

## Known follow-ups

- The three seed hooks are examples. Editors start with the most frequent nouns for things one can picture.
- The gender images' texts have no drafts and no Bangla review flag: saving the global publishes it.
- A word that learners have hooks on can't be deleted, as with a word in a vocabulary. Archive it instead.
