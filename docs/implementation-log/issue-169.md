# Issue 169 Implementation Log: the installable app

## What was achieved

- The site can be installed as an app: a web manifest (`/manifest.webmanifest`, named in the learner's language for its
  shortcuts, using the icons of the design foundation, #168), the tags Apple needs, `viewport-fit=cover` with safe-area padding,
  and an "Install app" entry in settings (a button where the browser offers it, the steps for Safari on iOS where it
  does not).
- A hand-written service worker (`public/sw.js`): it precaches two offline pages (English and Bangla), keeps the hashed
  files of the app, and keeps the pages a learner has visited so they can be read offline. A page that was not visited
  shows the offline page.
- Pages are kept **only for the account they were shown to**, and every page cache goes when the account changes or the
  learner signs out.
- An outbox in IndexedDB (one store per kind, `text` and `recording`) that sends in order, one at a time, with a growing
  wait, and only for the account an item belongs to. Spoken answers that cannot be sent wait in it, with "Saved on this
  device, sends when you're online" and then "Sent".
- A calm offline banner, and a "New version ready" notice with an Update button; a waiting version also takes over
  when the app goes out of sight. A queued recording that the server refuses is said, not dropped silently.
- A letter typed without a connection is there again after the page is loaded again, still without one, and is sent
  when the connection is back.

## How it was implemented

- **The worker is tested as it runs.** `src/features/installable-app/test-support/worker-harness.ts` runs
  `public/sw.js` in a `vm` context with a fake cache storage and a fake network, and the tests dispatch `fetch`,
  `install`, `activate` and `message` events. No build step, no Workbox.
- **Who a page was shown to.** The server gives the layout a marker, an HMAC of the account id with `PAYLOAD_SECRET`
  (`account-marker.ts`: one-way, `none` for a visitor). The page (`AppRuntime`) tells the worker the marker and its own
  address once it has loaded. The worker does not file a page it fetched until the page has said whose it is, so a
  page that arrives while the account changes can never land in the wrong cache. A page reached by a link of the app
  (which the browser does not load as a page) is fetched once more by the worker, for the cache. A change of marker
  deletes every page cache; static, hashed files are shared.
- **Never kept**: `/api`, `/admin`, sign-in, sign-up, password and invitation pages, the pages that hold a secret
  (`Referrer-Policy: no-referrer`), the learner's data and voice files, anything that is not a GET, and anything that
  is not a page. Pages are kept even though Next.js sends `no-store` on dynamic pages: the account cache is the
  place `private` content may go; the route handlers that answer `private, no-store` are not pages and not kept.
- **Outbox.** `Outbox` takes any store (memory in tests, IndexedDB in the browser) and one sender per kind. It stops at
  the first item that cannot be sent, because later items would arrive before it. Text keeps only the newest per task;
  recordings are all kept. Items older than the days a letter stays in the browser are forgotten.
- **Letters keep their own mechanism.** The letter keeper already keeps a text in this browser and sends it with
  revisions that the server checks; a second copy in IndexedDB would be two sources of truth. What was missing was the
  reload without a connection: the keeper now takes over a text another window of this browser left when the letter
  cannot be read, and the usual protocol sorts out what the server has when the connection is back.
- The policy of the site gained `manifest-src 'self'` and `worker-src 'self'`; a site for members only lets the browser
  fetch `sw.js`, the manifest, the icons and the offline pages without a session.

## Tests added

- `service-worker.test.ts` (worker in a vm), `manifest.test.ts`, `account-marker.test.ts`, `outbox/outbox.test.ts`,
  `app-runtime.test.tsx`, `install-entry.test.tsx`; additions to `practice-screen.test.tsx`, `letter-keeper.test.ts`,
  `security-headers.test.ts`, `members-only.test.ts`.
- `tests/e2e/installable-app.spec.ts` on the production build at 360 px: manifest and icons, offline shell and pages,
  banner, a letter typed offline and reloaded, two accounts and sign-out, an update.

## What can be learned

- With a service worker in control, Playwright's `page.route` can miss the page's requests: specs that hang or drop
  requests block service workers. `setOffline` does not flip `navigator.onLine`, hence the worker's own report.
- A value that differs between server and browser during hydration (a browser-only store read while rendering) made
  React render the pages not yet hydrated again and show their content twice.

- A page rendered for one account must not enter any cache before the page itself says whose it is: two events (a
  navigation and a sign-in) are not ordered, the page's own message is.
- `Cache-Control: no-store` on every dynamic page of Next.js leaves no header to tell a private page from a public
  one; the account marker, not the header, is what separates pages here.
- A service worker script carries its own content security policy: a closed policy on `sw.js` would stop the worker's
  own requests.

## Known follow-ups

- The offline banner and the update notice use today's styles; slice 9 restyles them.
- Offline, only a letter's "Hand in" is disabled with a reason. Other actions that need the server fail with their
  own messages; the exercise players (slices 7 and 8) know which ones they are.
- A letter is sent by its own page: one typed offline and left goes when that page is opened again. Recordings are sent
  from any page.
- The `text` kind of the outbox is ready but only the recording kind is wired: letters keep their own backup.
- Voice samples do not use the outbox.
- "New version ready" appears when `sw.js` itself changes, not on every deploy of the app.
- The `start_url` is `/`, which does not yet lead an exam account to its Today page.
- The worker does not keep the self-hosted fonts of the new design, so offline pages fall back to system fonts.
- The install button is missed if the browser offers installing before settings is open, and does not notice
  `appinstalled`.
