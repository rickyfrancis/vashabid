# Tests from outside are linked with their key, never copied

Much of the practice material for the exam is on the web and in books (#255). It is somebody else's, and ADR 0008 keeps
exam content we have no right to off the site. We decided that the site offers only what a learner lacks while doing such
a test: an **answer sheet**, its **check** and its score.

Of an **outside test** the site keeps a name, the address or the book's name (and a video's id), the parts it was done in
and its **key**: per question number the right letter, or letters known to be wrong. Never a question, an option's text, a
reading text, a transcript or a recording. A key of letters says nothing about the test without the test.

The learner brings the key: they compare their sheet with the solutions that came with the test and mark what was wrong.
So nothing is fetched from the other site, and no solution is typed by us. A **prepared test** is one an admin has entered
with its key; learners can't change that key, and its right answers reach no page before the hand-in.

A test on YouTube plays inside its sheet in YouTube's own player (#257), from YouTube, once the learner taps play or replay. The one
thing the server itself asks YouTube for is a video's title, to suggest the name of the test. Nothing of the test is
copied or kept.

## The one exception: the learner's own letter task

An AI can't grade a letter without its task, and a person reading it needs the task too. So a learner who writes the
letter of an outside test on their answer sheet **pastes the task themselves**: the situation and its four points, for A
and, where the test has two, B. It is kept with their sheet and their outside test, so that a repeat has it, and it is
only theirs: in no list of tasks, shown to nobody else, never part of a prepared test, and gone with the sheet, the test
and the account. It is plain text, and goes to the AI marked off as data, never as instructions. The site itself still
copies nothing: no one but the learner puts a task in, and no model letter is made for it.

## Consequences

- An outside test is its learner's own. Its key is learned from their checks, so a mistake in a check is theirs to
  correct, and correcting it scores every sheet of that test again.
- The same video or page written another way has to be recognised, or a repeat would not know its key.
- A test that is gone from the other site leaves its sheets and scores, and nothing to read.
- A sheet counts for readiness as the site's own tasks do (#259), its *Hören* and *Lesen* each by their own questions, at
  the **first try** of each *Teil*: no sheet of the same test finished before had that *Teil*. So a sheet can count in
  part, such as the whole test after its first *Teil* alone. An area with a new *Teil* counts by the questions of its new
  *Teile*; an area with none is a repeat, shown and not counted. This is worked out when read, from when each sheet was
  finished, which a correction keeps. We can't judge a test from outside, so the learner can: a sheet they **leave out**
  counts nowhere, though its *Teile* were still tried.
- The **letter** of a sheet counts for *Schreiben* in the same way (#260): with its points of 20, a person's before the
  AI's, at its first try, which is the first written letter on a finished sheet of that test: written on the lines, or on
  paper and given a person's points. An empty, ungraded or too short letter without them gives nothing. A sheet left out
  takes its letter with it, also out of the mistakes that come back.

## Considered Options

- Copying the tests into exam tasks: not ours to copy (ADR 0008).
- Fetching solutions from the linked page: breaks with the page, and copies what is not ours.
- A plain score field, typed in after doing the test on paper (the site already has this for practice exams): no check per
  question, no repeat that scores itself, and nothing to learn mistakes from.
