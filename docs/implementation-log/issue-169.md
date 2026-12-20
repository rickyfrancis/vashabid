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
- **Who a page was rendered for.** The layout renders a marker, an HMAC of the account id with `PAYLOAD_SECRET`
  (`account-marker.ts`: one-way, `none` for a visitor), and the session's end into the head of every page
  (`AccountStamp`). The worker reads it from the answer and files the page only under that account. A page reached by a
  link of the app (which the browser does not load as a page) is fetched once more, at most every ten minutes. Another
  account, nobody, or an ended session deletes every page cache; hashed files are shared between accounts.
- **Never kept**: `/api`, `/admin`, sign-in, sign-up, password and invitation pages, the pages that hold a secret
  (`Referrer-Policy: no-referrer`), the learner's data and voice files, anything that is not a GET, and anything that
  is not a page. Pages are kept even though Next.js sends `no-store` on dynamic pages: the account cache is the
  place `private` content may go; the route handlers that answer `private, no-store` are not pages and not kept.
- **Outbox.** `Outbox` takes any store (memory in tests, IndexedDB in the browser) and one sender per kind. It stops at
  the first item that cannot be sent, because later items would arrive before it. Text keeps only the newest per task;
  recordings are all kept. Items older than the days a letter stays in the browser are forgotten.
- **Letters.** The letter keeper keeps the text in this browser and stays the one that writes to the server. The outbox
  holds only which letter waits; its sender runs a keeper for it, with the same rules for conflicts.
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
- Two events (a navigation and a sign-out) are not ordered, so whose a page is has to travel in the page itself, and
  an answer asked for before a change of account may not bring the earlier account back.
- `Cache-Control: no-store` on every dynamic page of Next.js leaves no header to tell a private page from a public
  one; the account marker, not the header, is what separates pages here.
- A service worker script carries its own content security policy: a closed policy on `sw.js` would stop the worker's
  own requests.

## After the first review

- Every page is rendered with who it was rendered for and when that session ends; the worker files a page only under
  that account and reads none after the session's end. A recording that waited names its account to the server.
- The installed app starts at `/start`, which leads to the account's home; offline, the worker leads to the home last seen.
- A navigation waits 4 seconds for the network before the kept page is shown. Caches are per build, pages capped at 60.
- A letter that could not be saved also waits in the outbox, and the letter keeper sends it from any page of the app.
- Signing out deletes the recordings and unsent letter texts of the account from the device, after a warning, once the
  sign-out has succeeded; a session that ends otherwise deletes nothing. After a 409 for another account, nothing more
  is sent for that account until a page reports it.

## Known follow-ups

- The offline banner and the update notice use today's styles; slice 9 restyles them.
- Offline, only a letter's "Hand in" is disabled with a reason. Other actions that need the server fail with their
  own messages; the exercise players (slices 7 and 8) know which ones they are.
- Voice samples do not use the outbox.
- The manifest has one theme colour; a colour per light and dark mode comes from the page's own meta tag only.
- The worker does not keep the self-hosted fonts of the new design, so offline pages fall back to system fonts.
- Not tried on a real phone: installing, the standalone start, safe areas.
