# Issue #173: account flows in the new design

## What was achieved

Where the `frame` preview area is on, sign-in, sign-up, forgotten password, reset, invitation, address confirmation,
onboarding and a new sign-out confirmation are one card, centred on wide screens and full width on phones, in all four
themes. From 1024 px a side panel stands beside the card, and the legal links and the other language are below it.
Where the area is off, everybody gets today's pages. Sign-in, sign-up and forgotten password decide without a session,
so an admin cannot preview them while the area is off.

- Password fields have show/hide; password managers get `username`, `current-password` and `new-password`.
- A refused submit shows an error summary that takes the focus and links to each field; each error is tied to its field.
- The lock, pause and failure messages are notices. Buttons show a working state.
- `/sign-out` asks before it signs out. It exists only as part of the new frame.

## How

- New components in `src/features/account-flows/`, built from `src/components/ds/`; the server actions and their rules
  are the existing ones. Each page route asks `newDesign('frame', …)` and renders the old or the new content.
- `src/components/frame/signed-out-frame.tsx` is a stand-in for the frame lane's component of the same signature.
- Exam setup (exam date, minutes a day) is in the exam area's settings (#174), not here.

- The card takes its surface from the theme's `--auth-*` tokens and stands in its own `ds-root`, so fonts and the
  Bangla line height hold whichever frame is around it. Inside the new frame, that frame's logo and footer are hidden on
  these pages: the flow has its own.
- As on today's pages since #170, the invitation and reset forms show the masked address of the account and sign it in.
- The dead-link texts and done pages are shared with today's pages (`account-links/link-texts.ts`).
- Two fixes to the foundation: the password button has one name and says its state with `aria-pressed`; the segmented
  control passes `aria-describedby` and `aria-invalid` to its group.

## Tests added

Component tests beside each form; `tests/e2e/account-flows.spec.ts` (old pages with the area off, keyboard journeys for
sign-in, reset, invitation and sign-out, password-manager attributes, 360 px with the keyboard's height, axe in four
themes, light and dark, at 440 and 1536 px for each flow and its error state). The spec runs a second server with
`SIGNUP=invitation`, as only there does a new account get an invitation.

## What can be learned

- A server component module that imports several client forms gives every page that imports it all their server
  actions. The onboarding form carries the placement test's action, so its page has a module of its own; the
  private-installation spec caught it.
- A stand-in frame has to paint its own background and text colour: the body still has today's ink, which is unreadable
  on a dark card.
- The preview switches are cached per server process: a test with two servers saves them through both.

## Follow-ups

- Point the new frame's sign-out button at `/sign-out`.
- The loading skeletons of these routes are still today's.
- With today's header above the new card, axe reports low contrast in the header's language switch; the new frame
  replaces that header, and the spec leaves it out of the check until then.
