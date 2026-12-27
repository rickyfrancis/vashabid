# Several exams: one registry, and the exam's key on content and attempts

The site was built for one exam, DTZ B1. It is to hold several (#212), the first beside it being the test "Leben in
Deutschland". We decided that code and data name an exam by a short key from one registry,
`src/features/exams/registry.ts` (`dtz-b1`, `lid`). Keys are stored in data, so none is ever renamed.

Every exam content collection and every exam attempt has a required, indexed `exam`. Reads of content and attempts take the
exam's key and filter by it, so two exams with tasks of their own never mix. Writes set it: a learner's attempt is of the
exam it was made for. An import brings the content of one exam (the exam bundle names it in `bundle.json`, the question
catalogue is `lid`), and retires, compares and keeps edits only within that exam. Import keys are therefore unique within
an exam, not across them.

The exam of an imported document cannot be changed in the admin area, as the import would bring a second copy; on a
document written there it can. A test "Leben in Deutschland" is of the exam `lid` whoever writes it, by a database trigger
and a hook, so that code from before the exams may keep serving while a deploy migrates. The migration's way down deletes
nothing: a document of an exam other than DTZ B1 (among the catalogue questions, other than `lid`) gets its import key
with its exam before it (`lid:form-1`), as do its versions and import conflicts, so that two exams can have held one key.
The way up takes exam and key from there again, and attempts, audio and dictations their exam from their task or form.
A document of another exam **without** an import key, written in the admin area, has nowhere to carry its exam: after
down and up it is DTZ B1's (`lid`'s among the catalogue questions). All of the SQL is in the migration itself.

## What stays shared

The learner's account, exam profile (dates, minutes, settings), daily plan, review cards and their reviews, and study
marks have no exam key. The plan covers every exam a learner prepares for, so what it counts from, readiness and the tasks
finished today, reads the exam's attempts and the "Leben in Deutschland" tests. Letters, spoken answers and recordings
belong to an exam through their task.

## What a new exam needs

1. An entry in the registry, and a migration that adds its key to the columns' enums.
2. Content with its key: a bundle whose `bundle.json` names it, or an import of its own.
3. Pages under its address that pass the key to the readers (they default to DTZ B1).
4. Access for the accounts that may use it.

An exam with other parts, topics or scoring than DTZ B1 also needs those (`src/features/exam/parts.ts`), and study marks
keyed by the letter's key then need the exam too.

## Considered Options

- A collection or a database per exam: no key to filter by, but every feature and migration twice.
- An `exams` collection that content relates to: editable, but an exam is mostly code (parts, rules, pages), so a new one
  is a change to the code anyway.
- A registry in code and a key on the data (chosen).
