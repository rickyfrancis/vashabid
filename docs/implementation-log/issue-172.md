# Issue #172: app frame, navigation, public pages and Home

## What was achieved

Where the `frame` area of the preview switch is on (admins always):

- A signed-in account gets bottom tabs below 600 px, a rail from 600 px and a sidebar from 1024 px. Accounts with the
  exam goal have Today, Practise, Words, LiD and Progress; other accounts the site's main sections.
- A visitor gets a header (logo, sections from 1024 px, sign in, account sheet) instead of app navigation.
- The account sheet holds the account, settings, language, appearance (the theme picker of #168), the sections of the
  site and sign out.
- The public start page and the personal Home (continue, today's review, recent activity, sections) are new; the legal
  pages keep their content and take the theme's colours. A footer with the legal links and the language.

With the switch off nothing changes.

## How

- `src/components/frame/`: `frameNavigation(user)` decides the places; `FrameShell` replaces `AppShell` in the root
  layout; `AppFrame` and `SignedOutFrame` are what pages of other slices render into.
- The old components inside the frame take the theme through the variables they already read (`src/styles/frame.css`).
- `personalHome()` is pure; `personalHomeForSession()` feeds it from two small queries (`PayloadHomeFigures`: due cards,
  and reviews per day over 400 days). If they fail, Home shows its links without figures.
- The design gallery is left bare by the layout and brings the old shell itself, so one shell is made per request.

## Tests added

- `components/frame/navigation.test.ts`, `frame.test.tsx`, `frame-css.test.ts`
- `features/home/personal-home.test.ts`, `features/home/new-home.test.tsx`
- `features/home/home-figures-postgres.test.ts`, `personal-home.server.test.ts`, `features/design/actions.test.ts`
- `tests/e2e/frame.spec.ts`: switch off and on, sheet focus, sign out, axe, 360 px, layout shift, snapshots.

## What can be learned

- A shell chosen in the root layout restyles every page at once; mapping the old CSS variables onto the new tokens
  keeps pages that are not redesigned yet readable.
- A shell around every page meets every other spec: admins always see it, the design gallery keeps its own shell, and
  the account test ids stay where existing specs look for them.
- Class names under `ds-` are shared with the components; `frame-css.test.ts` keeps the frame from restyling one.
- The theme picker in the account sheet makes `saveDesignChoice` an action of the open pages of a members-only site.

- A frame around every page has to keep what single headers did: the full page load to Shadowing (the microphone
  policy comes with the document) and the support-mode switch were both lost at first.
- A page's own preview service is rarely fit for a summary on a start screen: it builds what the page needs.

- Style sheets outside a CSS layer beat every Tailwind utility. A shell around pages that are not redesigned must keep
  its resets in `@layer base`, and its `dark:` variant and status colours must follow the chosen mode.
- A client hook called from a server component passes jsdom tests and fails only on the server: read the server log of
  an e2e run.

## Known follow-ups

- The sign-in pages have no header in the frame until they render through `SignedOutFrame`.
- Snapshots are taken on Linux Chromium only.
- The "bar" page title of the Coded theme on phones (title in the top bar) is not built; the logo stands there.
- Home counts due cards a little more generously than the review: it does not ask Wörter whether a pair or form is
  still there, or hide words the learner hides.
