# Issue 257: the answer sheet's video inside the page, replay, title and town

Part of #255, on top of #256.

## What it does

The sheet of a YouTube test shows the video in the page: beside the sheet on a computer or a phone on its side, at the
top on a phone, in view while the sheet scrolls. Each answer keeps the moment of the video it was given at, and on the
finished sheet a wrong answer has a button that plays the video again from before its question. Where the video can't
play, the sheet says why, offers it on YouTube and works as before. On the start page the video's title is suggested as
the test's name, and the town for the sheet's head can be taken from the device's location. Terms: `GLOSSARY.md`
(Answer sheet); what is asked of YouTube: ADR 0014.

## How

- **Player** (`sheets/video/`): YouTube's IFrame Player API, frame from `youtube-nocookie.com`, loaded at the tap alone.
  `SheetScreen` holds it above the three states of a sheet, so handing in neither stops nor reloads the video.
- **Policies** (`src/lib/security-headers/`): only `/sheets/<n>` allows YouTube's loader, player script and frame, and
  only `/sheets` allows `geolocation=(self)`. A browser keeps the policy of the page it loaded, so links to both are
  plain links (`SheetLink`), a new video sheet is loaded by its address, and `useOwnPolicy` reloads a page reached
  another way, once at most at an address.
- **Moment**: `getCurrentTime()` at the tap, whole seconds, in the same change as the mark; only while the video plays,
  is paused or buffers. The `sheet` JSON of #256 holds it: no migration. `replay.ts`: from the moment of the question
  answered before, in the same area, at most 90 seconds before the answer's own. An empty answer has a replay only where
  the question directly before it has a moment.
- **Steps** (`StepHeading`): check, score and correction each begin at their own heading, scrolled to at once after the
  step is there, and focused.
- **Title** (`video/title.ts`): a server action asks YouTube's oEmbed address, with the video's id alone, 4 s, 16 KB, no
  redirects; 60 an hour per learner.
- **Town** (`towns/`): a list of German places made from GeoNames `cities500` by `scripts/make-german-towns.ts`, read
  on the server only. The nearest by `distance / (1 + sqrt(population) / 90)` within 25 km. The browser rounds the
  position to two places and posts it; 30 an hour per learner.
- `logging.serverFunctions` is off: `next dev` would write every server action with its arguments.

## Tests

- Unit: replay, title (a fake `fetch`), the list of towns and the nearest town, the policies, `useOwnPolicy`, the config.
- Components: the player against a stand-in (`sheet-video.test.tsx`), the start page's title and location, the headings
  of the steps (`sheet-screen.test.tsx`).
- Postgres: the moment through a whole sheet; the two new actions and their limits.
- Browser: `tests/e2e/exam-answer-sheet-video.spec.ts` with stand-ins for YouTube in the browser and in the app: plays,
  not allowed, removed, no connection, the location, the computer's layout, and in the new design the player clear in
  four themes, light and dark, on two phones (one also sideways) and a computer. Headers: `security-headers.spec.ts`.

## What can be learned

- A CSS rule after an `@container` block with the same specificity wins over it. The one-column height of the video,
  written below the queries, made it a box of the wrong shape on a computer. The component tests can't see this; the
  screenshots did, and a browser test now measures the shape.
- `mouse.wheel` returns before the page has scrolled, so "still in view far down" passed at the top of the page. It hid
  a gap over the video on phones, where the sheet showed above it. Scroll, wait for the end, then check.
- Don't scroll before `router.refresh()` to what it will bring: with smooth scrolling on `html`, the render cuts the
  glide short. Scroll in the new content's layout effect, with `behavior: 'instant'`.
- A sticky element over a page hides what the keyboard moves to: the browser counts it as in view. `scroll-margin` on
  the control does not help, `scroll-padding-top` on `html` does. With smooth scrolling, a test must wait until the page
  stands still before it looks, or it judges the place the page is leaving.
- The server's page shows before React has it. A tap made then is lost, so a browser test waits for React before it
  taps: here the sheet was there first in 4 loads of 45, and the file failed two runs in five.
- A server-rendered form takes typing before React has it: the text stands in the field, no `onChange` comes, and the
  next render can wipe it. The start page reads its fields once in a layout effect. A browser test can show this by
  holding back `/_next/static/*.js`.
- An encoded address (`/%73heets`) is rewritten to the page it spells but gets the ordinary policy, so a hook that
  reloads for a missing policy must not reload the address the page was loaded at.
- YouTube answered for videos that no longer exist with the code of "not allowed here" (101/150), not with 100.
- The sheet's page is a player route (`playerRoute`): the frame's top bar is hidden there, so nothing keeps room for it.
- YouTube's loader marks the API as loading on `window.YT`. After a failed load, a second try needs that and the script
  it added taken out, or nothing happens.
- A tap on play that first has to load the player may not count as a tap any more on a phone. The player is then ready
  with its own play button, so the wanted moment is also given as `start`.

## Known follow-ups

- Not tried on a real iPhone, in Safari or as the installed app: whether the first tap and a replay start the video by
  themselves there, and the video at the top under the notch.
- GeoNames lists some quarters of cities as places of their own (Zündorf in Köln): there the quarter is suggested.
- Some outer quarters get a neighbouring town, as one point says little of a town's shape: Bad Godesberg gives
  Königswinter, Bremen-Vegesack Lemwerder, Bremen-Blumenthal Schwanewede, Mannheim-Seckenheim Ilvesheim. The learner can
  correct the field; matching quarters (`PPLX`) to their city would be the fix.
- A tap on play, on a box or on Start before the page is ready does nothing, or in Start's case loads the start page
  again, empty. Disabling them until the page can answer, as shadowing does, would say so.
- The moment is that of the latest cross. An answer changed long after its question was played replays from too late.
- `voice-samples/use-own-policy.ts` does the same as `exam-area/use-own-policy.ts` for the microphone, and
  `study-audio.tsx` has a third; one hook would do.
