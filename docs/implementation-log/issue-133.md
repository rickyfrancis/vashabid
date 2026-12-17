# Issue 133 Implementation Log: guided voice samples

## What was achieved

- **A page guides the learner through three recordings** of about a minute, on `/{locale}/exam/voice-samples`: a text
  read aloud, an introduction, and their weekend. Before the first it says what the samples are for, where they are, for
  how long, and asks for agreement.
- **Nothing is sent by itself.** The learner listens, records again if they like, and presses "Send recording". After a
  failed upload the recording is still there.
- **They can leave and come back.** Sent samples stay, the page opens on the first step that is missing, and each sample
  can be played, replaced and deleted.
- **Samples are private and short-lived.** Only the learner and admins get the sound. It is gone after 30 days, with the
  account, or when the learner deletes it, the file too. Deleting works also after the feature was switched off.
- **Only accounts with the exam feature have the page.** For everybody else it is the normal not-found page.

## How it was implemented

See "Voice samples (#133)" in `docs/architecture.md`. In short:

- `src/features/voice-samples` has the rules (`service.ts`), the files (`files.ts`), the rows (`repository.ts`), the two
  routes (`audio-route.ts`) and the page. The recorder is shadowing's, unchanged.
- **Cleaning up runs in the server itself**, from `instrumentation.ts`: at the start and every hour. No cron job to set
  up or forget, and a page that nobody opens can't hold it up.
- **The account download holds the sound too**, as a `data:` address that a browser plays.

## Tests added

- Without a browser: the type of a recording (a small file each of WebM, Ogg and MP4), the service on a real folder, the
  routes with `Range`, the clean-up's clock, the page with a fake recorder, the headers, the privacy policy.
- On a real Postgres: one sample for each step also when sent three times at once, deletion with the account, the
  download, the API, the image route, the migration up and down.
- `tests/e2e/voice-samples.spec.ts` at phone width with Chromium's fake microphone: the whole way, no connection, signed
  out, no permission, plain HTTP, no feature, Bangla. Against the production build as on a public address: the way in
  through signing in, 9 and 10 MB uploads through the proxy, `Range`, nothing under `/api`.

## What can be learned

- **Payload serves files in folders below an upload folder**: `/api/media/file/voice-samples%2Fname` answered with the
  sound, without a question. The images now refuse a file name with a slash. A test asked before the code was believed.
- **Signing in leads to a page without loading it**, so the microphone stays off there, as with a `Link`. The page
  compares the address the browser loaded with its own and loads itself again.
- **Next.js cuts a body above 10 MB in the proxy without a word.** The upload says its size in the address, and half a
  recording is refused.
- **Next.js takes `Content-Length` off what a route answers.** The size a player needs is in `Content-Range`. A browser
  that still can't play a sample from its address gets the whole file and plays that.
- **A clock on the wall is no measure of a recording.** A closed lid or a call made one "too long" that held a few
  seconds, and the page refused to send it. The time is counted while the page runs, and a gap doesn't count.
- **`Link` takes the policy of the page it leaves along.** A page that may load less than the others breaks the next one:
  the recordings of the words were blocked after this page. Its policy now adds to the site's, and takes nothing away.
- **A variable of a module is not there once in the server.** Payload keeps the config of the bundle that starts it first,
  and the clean-up made that the instrumentation: its hooks and endpoints counted in their own variables, the site's
  actions in others, and every limit was doubled. It had been so before whenever the first request after a start went to
  the API. What counts for the whole process is now made with `oncePerProcess` (`src/lib/rate-limit`).
- **A failed start was kept for good**: `getPayloadClient` remembered the rejected promise. It matters now that the
  server asks the database right when it starts; the next call tries again.

## Known follow-ups

- A call that leaves the page in view takes the microphone without a word: the track says `mute`, and the recording goes
  on with silence. The page could stop then, as it does when it goes out of view.
- The length of a sample is what the browser says; the server checks the size and the type itself.
- Playing and recording on an iPhone was not tried on a real device; the MP4 in the tests is made with ffmpeg the way
  Safari writes it.
- A shadowing page reached by signing in has no microphone either; `useOwnPolicy` would solve it there too.
