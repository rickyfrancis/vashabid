# Issue 155 Implementation Log: Sprechen Teil 3 with an AI partner, by text or by voice, then feedback

## What was achieved

- **A learner plans something together with an AI partner**, on the page of a task of *Sprechen* Teil 3 that may use the
  microphone (`/exam/practise/speaking/<task>/record`, the same address as answering Teil 1 and 2 alone). The page shows the
  situation, the points on the sheet and what the examiner says, then the conversation. The learner chooses who begins:
  the task's script doesn't say. Partner mode links to it.
- **Each turn of the partner is one request through `src/lib/ai`** (purpose `conversation`) with the task, the conversation
  so far and the partner's rules: one or two short sentences, German at A2 to B1, at least one polite disagreement and one
  question back, never the learner's part, never a correction. The learner's turns go as data; a test proves that an
  instruction in them changes nothing.
- **By text or by voice.** A turn is typed, or recorded with the recorder of #149, written down by our speech service and
  corrected before it is sent; the sound goes as soon as the turn is sent, 7 days after recording at the latest. The partner
  answers in text only.
- **Kept as it goes.** A turn is stored before the partner is asked, in the background; the page asks now and then until
  the partner has spoken. A reload, a lost connection or a second window never loses a turn or keeps one twice (each turn
  carries the page's name for it), a failed partner's turn can be asked for again by the learner only, and a turn that was
  paid for is never paid again.
- **It ends** when the partner says every point is agreed, after about 6 minutes, after 20 turns of the partner, or when the
  learner ends it; the page says which. At most 5 conversations a day (UTC).
- **Limits** say what happened and offer partner mode: no `ai` feature, no consent, the account's or the site's AI budget,
  the conversations of the day.
- **Feedback**: the conversation and phrases for suggesting, agreeing, disagreeing and asking back (the exam's own from #147
  first, as phrase cards, with a link to the reviews; ours where it has too few). With AI and consent one grading request
  on the shared runner: a level per criterion of Teil 3 (task 20, fluency 10, grammar 15, words 15) with quotes from the
  learner's turns only; our code makes the points; pronunciation is not graded; a "practice estimate"; three better
  sentences to say again, as in #149.
- **Results** show Teil 3 next to Teil 1 and 2 (no speed: nothing of a conversation is timed). The plan for the day already
  offers Teil 3 among speaking; its page links to the partner.
- **Account download and deletion, the privacy policy, English and Bangla** cover it.

## How it was implemented

- **A conversation is an `exam-speaking-answers` row** of a Teil 3 task: `draft` while it goes on, then graded by the same
  desk (`speakingDesk`) and runner as spoken answers. Two fields are new: `endedAt` and `ending`. Its turns are a
  collection of their own, `exam-conversation-turns` (unique per conversation and index), with the lease fields of a
  runner. A turn said aloud is an `exam-recordings` row of the new kind `turn`, its index the turn's.
- **Sending a turn** (`ConversationRepository.send`) locks the conversation row, checks the index and the take, stores the
  learner's turn and, unless the conversation ends with it, a waiting partner's turn, in one transaction. A take already
  kept answers `sent` again. The voice turn's recording is confirmed and its file removed in the same step.
- **The partner's turns** are asked for by `PartnerRunner` after the request (`after()`), at start and every minute
  (`instrumentation.ts`): taken with a lease, renewed on the way; a lease that ran out means a stopped server, and the turn
  waits again if nothing was booked for its work (`exam_conversation_turns:<id>`) or fails as `interrupted` if it was. The
  `[FERTIG]` mark ends the conversation as `settled` and never reaches the page.
- **Grading** has its own instructions (`conversation/grading.ts`) and the same schema as Teil 1 and 2 with one task entry,
  `3`; quotes are checked against the learner's turns alone, so a quote of the partner makes the answer invalid. Fewer than
  10 words of the learner are too short to grade, and nothing is sent. The grading version is still `1`, shared with the
  desk.
- **The page** (`conversation-screen.tsx`) builds on the #149 parts: consent question, recorder, grade, say it again. The
  partner's newest turn is announced once in a live region; turns already there when the page opened are not.
- **Example bundle**: an invented practice task of Teil 3 ("Einen Ausflug mit dem Kurs planen"), shown in
  `docs/exam-bundle.md`. The import tests count it.

## Tests added

- `conversation/conversation-postgres.test.ts` (22): keeping turns (reload, double send, second window, own only, failed
  turn asked again, a stopped server), the rules and the injection, the end by agreement, time and turns, the limits
  (AI and consent, withdrawn consent, 5 a day), a turn by voice, and afterwards: one grading request with our points,
  quotes of the partner refused, say it again, too short, consent, useful phrases, results.
- `conversation/partner.test.ts` (5): the request, the mark, empty answers.
- `conversation/conversation-screen.test.tsx` (16): the page by text and voice, waiting, failures, limits, the end, the
  feedback with and without AI, practising again, Bangla.
- Changed: `speaking-screen.test.tsx` (link), `progress.test.ts`, `results-page-content.test.tsx`, the account data,
  download and deletion tests, `privacy-page-content.test.tsx`, the import tests (counts).
- e2e `exam-speaking-practice.spec.ts`: one conversation at 360 px, a turn typed and a turn said, a reload, the partner
  agreeing, then a practice estimate and the results; and the page without AI.

## What can be learned

- Reusing the spoken answer as the conversation kept the grading, the results and the account data almost unchanged; the
  price is a desk that branches by part.
- A draft turn kept in `sessionStorage` would have been a new kind of browser storage for the privacy policy. The box keeps
  its text while the page is open; a turn is safe once sent.
- The Anthropic stand-in has to tell plain partner turns (assistant messages) from JSON data.

## Known follow-ups

- The migration (one for the issue) comes last, when the coordinator says so.
- The "too short" text of the grade speaks of questions; for a conversation "turns" would fit better.
- Whether the partner keeps to its rules is proved for the request we send, not for a real model's answers: worth a
  look with a real key on a few conversations.

## Fix 1 (after the first review)

- **Asking again** is allowed twice per partner's turn, never for a lasting reason (a limit, no consent, no AI), and each
  request counts against the 20; at most 20 asks again per account and hour. The view says per turn whether it can be
  asked again (`canAskAgain`); otherwise the page offers partner mode, and after the end nothing.
- **The clock**: a conversation past its 6 minutes ends as `time` the next time anything touches it: a read of the page,
  a send, asking again, or the runner, which neither asks for nor pays a waiting turn past the time. The page ends it
  itself at 0:00.
- **Locks**: begin (count and insert, under a per-learner advisory lock), finish and ask again hold the conversation's
  row; finish and ask again touch Teil 3 only. A stopped server's turn of an ended conversation goes (unpaid) or fails
  (paid); a paid one keeps its lease, so the server that paid still stores its answer.
- **The partner's text**: `max_tokens` 1,000 with the thinking; at most 600 characters kept, cut after a sentence; the
  16 latest turns go with a request; the mark ends it only at the very end, and a learner's mark goes as `(FERTIG)`.
- **Sound** of a turn said and not sent goes when the turn is typed instead or the conversation ends.
- **The page** keeps the learner's text and the notice outside the box, so `other-copy` and `closed` are shown; a
  refused "Practise again" stays at the start and says why; "not available right now" when the site has no AI.

