# Issue 190 Implementation Log: native navigation

Part of the interface redesign (spec #167). No migration.

## What was achieved

- A page seen in the last five minutes shows at once; it is then fetched again and replaced in place, without a
  skeleton, keeping scroll position and focus. The same happens when the app comes back to the foreground.
- Never refreshed in place: the exercise, clock and hand-in pages (their screens hold their own place in the data; a
  timed attempt brings itself up to date), and any page once a newer build answers `/build-id.txt`, which would load it
  anew and lose unsent work. The update notice tells of the new build.
- The frame's tabs are fetched in full once the app is idle, each at most once in five minutes or again after a write (opening Today builds the
  day's plan).
- A page that has to be waited for leaves the current screen where it is, and the tapped tab or link says it is busy.
  The skeleton is for a cold load.
- Exercise pages, attempts, mock exams and the admin never come from the client cache, also not by Back or Forward.
- After anything is written to the server nothing kept is shown, also when the reply was an error or was lost; the tabs
  are fetched ahead again with the next step. Once another tab has signed out or in as somebody else,
  the screen stays as it is and the next step away is a page load. Tabs tell each other by `BroadcastChannel`, which
  keeps nothing in the browser.

## How it was implemented

- `experimental.staleTimes` (300 s).
- `export const unstable_dynamicStaleTime = 0` on every page that must be fresh; `always-fresh.test.ts` lists them.
- `src/features/native-navigation/`: `SeenPages` (root layout: the background refresh, forgetting after a write, the
  account), `FrameNavigation` (in `FrameShell`: tabs ahead of time, the current screen stays, busy links), `LinkBusy`.
- `patches/next@16.5.1.patch`, because Next.js 16.5.1 has no public way to do these:
  1. `router.refresh({ keepCache: true })` fetches only the page segment again and keeps every other page. The stock
     `refresh()` empties the whole client cache.
  2. `router.forget()` makes everything held stale without fetching.
  3. The event `next:shown-from-cache`, not sent for the page a server action's redirect brings with it.
  4. `window.__NEXT_KEEP_SCREEN`: a loading boundary made from then on has no skeleton.
  5. A response of a page with `unstable_dynamicStaleTime = 0` is not kept for Back and Forward either.
  6. A full refresh (`router.refresh()`, or a refresh after a server action) takes nothing from prefetched data: it
     skips the segment cache, so what was fetched ahead is not put back over the fresh answer.
  7. The page a server action brings (a redirect, or a revalidation) is kept only as long as its own
     `unstable_dynamicStaleTime` says: the action reducer passes the answer's `d` on, which Next.js 16.5.1 drops.

**Upgrading Next.js:** the patch applies to exactly 16.5.1, so `pnpm install` fails on another version. Port it, then
run `tests/e2e/native-navigation.spec.ts`, which covers what the app does with them.

## Tests

- Unit: `may-refresh`, `seen-pages`, `frame-navigation`, `always-fresh`, `mock-clock`.
- `tests/e2e/native-navigation.spec.ts`: one test per acceptance criterion, against the production build.

## What can be learned

- `useRouter()` from `next/navigation` lists the router's methods one by one: a method added to the router instance
  alone is missing there.
- A refresh that re-fetches shared layouts holds up every step made while it is on its way.
- A new page with an exercise, a clock or a hand-in needs `unstable_dynamicStaleTime = 0`, a line in
  `always-fresh.test.ts` and its address in `always-fresh.ts`; the test fails where the two disagree.

## Known follow-ups

- Payload logs a warning at start about `staleTimes.dynamic`, and for any such value has its admin refresh itself on
  every step, which empties an upload form being filled in. `next.config.ts` switches that refresh off again; the
  admin's pages are never kept, by their export. The admin walk in `security-headers.spec.ts` fails if it comes back.
- The mock exam's sitting loads itself anew once (its audio policy), as before; a click in that moment is lost.
- Right after a write the first tap waits, with the current screen in place.
