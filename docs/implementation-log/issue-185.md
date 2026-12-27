# Issue 185 Implementation Log: deleting an answered exam task

## What was achieved

- **An exam task a learner has answered can't be deleted.** The admin and the API answer 400 with a message that names
  the task (title, and its import key when it has one), says why, and says to unpublish it instead. It never says who
  answered.
- A task nobody has answered is deleted as before. In a bulk delete the answered tasks are refused one by one and the
  others go.
- Before this, the delete either failed with a 500 (speaking answers, handwritten letters, dictations) or, worse,
  succeeded and silently emptied the task of an attempt or a letter.

## How it was implemented

- **`keepAnsweredExamTask`** (`collections/hooks/exam-tasks.ts`), a `beforeDelete` hook, asks Postgres whether any
  attempt, submission, handwriting, spoken answer or dictation names the task, or a mock exam holds it in `formTasks`.
  Recordings and conversation turns hang on a spoken answer, letter photos on a handwriting, so those cover them.
- **The task's row is locked (`FOR UPDATE`) before the look.** An answer being written is waited for and then seen; one
  that comes later waits and fails on its foreign key. So no answer is ever stored against a task that is going.
- **A mock exam has no foreign key to its tasks** (`formTasks` is JSON), so beginning or typing in a mock now holds the
  form's tasks (`FOR KEY SHARE`) until the mock is stored, and stops if one is gone.
- **The database stays the last guard.** Should Postgres refuse the delete itself (not null, foreign key), an
  `afterError` hook answers with the same message instead of a 500.
- **The hook that removed a task's dictations (#146) is gone.** A dictation is what a learner wrote, so it now keeps the
  task, and there is nothing left to remove from a task that may go.

## Tests added

- `src/lib/payload/exam-task-delete-postgres.test.ts`: one test per kind of answer (nothing in the database changes),
  an unanswered task, the bulk delete, both races, the two ways of storing a mock, the database's own refusal, and a
  list of every table with a foreign key to `exam-tasks`, so that a new one is decided on.
- `tests/e2e/exam-task-delete.spec.ts`: the message in the admin.
- Browser tests that delete the tasks they made now unpublish those somebody answered (`removeExamTask`).

## What can be learned

- `ON DELETE SET NULL` is not a guard: on a nullable column it quietly breaks the row that points at the deleted one.
- A test of a race that waits a fixed time can pass without ever racing. Waiting until Postgres reports a lock wait
  (`pg_stat_activity`) makes the test fail when the lock is taken away.

## Known follow-ups

- An answered task can still be edited, and its items changed under an answer. That is a different issue.
