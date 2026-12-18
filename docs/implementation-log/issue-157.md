# Issue 157 Implementation Log: handwritten letters, and a letter for a person

## What was achieved

- **"Write by hand"** on the first version of a letter that is being written. The page then asks for up to three photos
  of the pages, from the camera or from a file, and shows them as "Page 1 of your letter" and so on; a photo can be
  removed while the letter is written. JPEG and PNG are taken (an iPhone converts HEIC to JPEG for a web page); a photo
  in HEIC that comes anyway is refused in plain words, as is anything that is not a photo or is over 10 MB.
- **The reading.** With the AI feature and consent, "Read my letter" asks the AI once, in the background, to write down
  what is on the photos: every mistake kept, nothing corrected, `[?]` for a word it cannot read. The page never waits:
  it says the letter is being read and looks again every few seconds, and the learner may leave and come back. The text
  goes into the letter only while the letter is empty; otherwise it is shown beside it to copy. The learner corrects it
  beside the photos, told that the reading may be wrong and that their correction counts, and hands it in like a typed
  letter, with the same letter keeper (revisions, the browser's backup, the choice between two windows). A reading that
  failed says why and can be asked again, or the learner types the letter.
- **Without AI** the learner types the letter from the photos, which stay beside the editor.
- **The photos are private**: only their learner gets them, through a checked route, never from the media library.
  They are deleted at the hand-in, or after 7 days. The account download has them (as data addresses) and what was read;
  deleting the account deletes them.
- **"Give it to a person"** on a handed-in letter: a page to print (its own HTML page with print styles) or text to
  copy, with the task, the letter and an empty rating table of the four official criteria and their levels. The AI's
  grade is on it only if the learner ticks it; their name only if they write it in.
- **"Enter a person's points"**: 0 to 5 for each criterion, a note each if they like, and whether a teacher, an examiner
  or somebody else rated it, never a name. They are shown beside the AI's grade with the difference for each criterion,
  and they count as the letter's points where they exist: in the list of letter tasks ("from a person") and on Results,
  which now lists the latest points of each letter task and says which are an AI's practice estimate.
- **For admins**, `/api/exam-submissions/ratings.csv`: the letters a person gave points, with both points and the
  differences, without the learners. `pnpm exam:calibrate` takes that file in place of a folder of rated texts.
- **The privacy policy** says that the photos go to Anthropic only to be read into text, how long they are kept, and
  that a person's points with their notes and role are kept.

## How it was implemented

See "Handwritten letter", "Sheet for a person" and "A person's points" in the glossary. In short:

- **Two collections**: `exam-handwritings` (one per letter: its state, what the AI read, whether it went into the letter,
  why it failed, when the photos went) and `exam-letter-photos` (learner, place, size, a key of the browser's take, the
  file's name). The files are in `MEDIA_DIR/letter-photos` (`VoiceSampleFiles`, as recordings are), outside the public
  media library; only the server reads and writes them.
- **A photo comes as bytes** (`application/octet-stream`) with the letter, its size and a key of the take; the same take
  twice is one photo. The route checks the exam feature, the size, one photo at a time per account and 30 an hour. Then
  sharp makes a JPEG of it: turned upright, at most 2,576 pixels on the long side (the most Claude reads at full
  resolution), on white, without its metadata. HEIC is told apart from other files by its `ftyp` brand.
- **The reading is a desk of the grading runner** (`readingDesk`, purpose `handwriting`), so it gets the lease, the
  taking back of an interrupted request, the AI limits and the booking of costs (`exam_handwritings:<id>`) of grading.
  The runner learned to look up the purpose of its desk. The photos are sent with their page numbers, images first;
  the task is not sent, so that the AI has nothing to correct towards. The answer is `{ readable, text }`; the text goes
  into an empty letter in the same statement that stores it, with a new revision, so an open page sees the change as
  any other window's.
- **Handwritten letters have no clock**, even under exam conditions: the time was spent on paper.
- **A person's points are a JSON field on the letter** (`personPoints`): points, notes, role and when. The server takes
  only whole points 0 to 5 for all four criteria, a known role, notes of at most 300 characters and nothing else, for a
  handed-in letter of the learner's own. Entering them again replaces them.
- **The sheet** is a route that answers a whole HTML page, with no script, every learner text escaped. The copy as text
  is made in the browser by `sheetText`, beside `sheetHtml`.
- **The CSV** is an endpoint of `exam-submissions` for admins only. Written text that begins like a formula is
  prefixed with `'`, so a spreadsheet does not run it.
- **One migration**, `20261218_175117_issue_157_handwritten_letters`, after #152's: the two tables, the column
  `person_points` and the lock columns. Its `down` first deletes the locks of the documents that go, then drops the
  lock columns and their constraints before the tables (the generated order dropped the tables first, and the
  constraints with them, and then failed). Photo files still on disk are left to the server; none is older than 7 days.

## Tests added

- `handwriting-postgres`: photos taken up to three, resized, without metadata, the same take once, seen by nobody else;
  HEIC, a non-photo and a too large file refused; photos only for a letter written by hand and only while it is written;
  removed; gone at the hand-in and after 7 days, with stray files; in the download; gone with the account (by the
  learner and by an admin). The reading with a fake AI: one request with the photos and the instructions, booked as
  `handwriting`; into an empty letter only; corrected and handed in, graded without photos; unreadable; not without AI,
  consent or photos, with the reason; asked again only by the learner.
- `routes.test.ts` (photos): one at a time, the limits, the answers, `private, no-store`.
- `handwriting-screen.test.tsx`: write by hand, the camera and the file, a refused HEIC, three at most and remove, the
  reading with its progress and the correction beside the photos, consent first, without AI, a failed reading, Bangla.
- `person-postgres`: points entered and shown beside the grade with the differences; counted where they exist; entered
  again; refused for a draft, another's letter, wrong points, an unknown role, a long note, a name; the sheet only for
  the learner's handed-in letter; the CSV with both points and no learner, for admins only.
- `sheet.test.ts`, `sheet-route.test.ts`: the task, the letter, the four criteria with their levels, escaped text, the
  grade and the name only when chosen, Bangla, nobody else's.
- `for-a-person.test.tsx`: the print link with the choices, the copy, entering points without a name, the differences,
  Bangla.
- `results-page-content.test.tsx`, `practise-page-content.test.tsx`: a person's points count and are named.
- `calibrate.test.ts`: the admin's export calibrates as a folder does.
- `migration-issue-157.test.ts`: up, down with a handwriting, a photo, a person's points and locks, and up again.
- The account fixture fills a handwritten letter, its photo and a person's points, so the deletion and download tests
  cover them.
- `exam-writing.spec.ts` at 360 px with the stand-in for Anthropic: a photo, the reading, the correction, the hand-in,
  the photo gone; the sheet with the grade; a person's points with the difference; Results.

## Review 1

- **A reading can be done again.** While the letter is a draft, adding or removing a photo puts a reading that was done
  back to `draft` (what it read goes; what it filled into the letter stays, as the learner's text), and "Read my letter"
  is there again: a new request, asked by the learner.
- **Photos within a phone's size, one at a time.** At most 50 megapixels for JPEG and 25 for PNG and WebP, read from the
  header before any pixel is decoded; one decode at a time in the process (`OneAtATime`), the next waits 15 seconds at
  most and then hears "try again"; a full letter refuses a photo before it is decoded. The body is read as it arrives,
  only up to the size the address says, with or without a length. Errors of the photo routes are logged by their kind.
- **The photos of a letter go together**, 7 days after the first was sent, so no page goes on its own and the AI never
  reads a letter from its middle.
- **Hand-in calls off a reading that has not begun**; one that runs ends and fills in nothing.
- **The editor stays**: before any photo, with a text, and after "Type it myself", which is kept for the letter on the
  server (`typesItself`).
- **The sheet is German** for the person who rates it, with the level names in the column headers and a label on every
  box; the hint around it is in the learner's language. No name goes through its address: the sheet has a box for one.
  The copy as text is German too.
- **A person's points everywhere they count**: also on an earlier round, and entering them keeps the letter's date and its
  place in the list. A rater's note has no language set.
- **The consent** says that the photos of a handwritten letter are read into text.
- **The export** has only letters the AI graded and that were not too short, of learners whose AI consent holds; its
  description says the text may contain names. `exam:calibrate` takes off the `'` the export put before a formula and
  leaves out a row it can't use with a line, instead of stopping.
- Tests: `handwriting-postgres` (7 more), `one-at-a-time.test.ts`, `routes.test.ts` (2 more), `handwriting-screen.test.tsx`
  (4 more), `sheet.test.ts` (rewritten), `sheet-route.test.ts`, `for-a-person.test.tsx` (2 more), `person-postgres` (2
  more), `csv.test.ts`, `calibrate.test.ts` (from the export's own output), and the e2e asks for the CSV at its address.

## Fix 2

- **"Type it myself" can be undone**: while it holds, "Read my letter instead" is offered beside the editor (what is
  read goes beside the text, which stays). Adding or removing a photo, or asking for a reading, undoes the choice.
- **A set of photos past its 7 days is gone at once**, not only at the next hourly clean-up: adding a photo deletes it
  first, so the new page begins a set with 7 days of its own; asking for a reading deletes it, and nothing is sent.
- **The consent before a reading** says so in its title and its button too ("May an AI read and grade your letter?").
  A typed letter keeps the plain wording.
- **One decode at most 30 seconds**: sharp stops it, and the turn is freed in any case; the upload answers "try again".
  A "busy" answer gives its place among the photos of the hour back.
- Tests: the CSV's ungraded letter has a learner who agreed, so only the missing grade keeps it out (without the filter
  the export fails); `handwriting-postgres` (3 more), `handwriting-screen` (1 more, 1 changed), `one-at-a-time` (2
  more), `routes.test` (1 more).

## After the mock exams (#151)

- A mock exam's letter is written under exam conditions and has the mock's result: it can't be written by hand, and a
  person's points can't be entered for it (`mock_id IS NULL` in both statements; two Postgres tests). `toLetterView`
  takes the handwritings as an optional third argument, as a mock's letter has none.
