# Issue 108 Implementation Log: security headers

## What was achieved

- **Every page loads only what the site uses**: its own scripts, styles, fonts
  and images, and recordings from Wikimedia and Tatoeba. No inline script runs
  without the request's nonce, and no `eval`.
- **No other site can frame Vashabid**, content types are not guessed, other
  sites learn only the origin as the referrer, and camera, microphone and
  location are off.
- **The admin area has a looser policy, only under `/admin`**: Payload's theme
  script and the editor of JSON fields from jsDelivr.
- **No Gravatar in the admin**: Payload's default sent it a hash of every
  editor's email address. The admin shows its own icon instead.
- **HTTPS only for a year, if the deployment asks for it** with
  `HTTPS_ONLY=true`, said to visitors who came over HTTPS.
- `X-Powered-By` is gone.

## How it was implemented

- `src/lib/security-headers` has all of it. `recording-hosts.ts` is the one list
  of hosts recordings play from; the admin's recording fields name them too.
- `next.config.ts` puts the fixed headers on every response, with a policy that
  allows nothing. `proxy.ts` replaces that policy on pages. So a page the proxy
  misses is closed, and API answers, also those to bodies too large for the
  proxy, are covered.
- The proxy's matcher now takes in addresses with a dot: Next.js answers
  `/en/no.such` with a page. They are still not localized.
- **Nonce**: one per request. The proxy puts the policy on the request, where
  Next.js finds the nonce, which also replaces one a visitor sent. `'self'`
  stays next to it instead of `'strict-dynamic'`: that would let the site's
  scripts load others from anywhere.
- **`'unsafe-inline'` for styles**: the progress bars have their length in a
  `style` attribute, and the image component sets one. A style attribute can't
  carry a nonce.
- **Strict transport security** is off by default: it holds for the host name on
  every port, so it would cut off anything else served there over plain HTTP.
  `proxy.ts` sends it, not `next.config.ts`, whose headers are fixed at build:
  one image serves several deployments. It goes by `x-forwarded-proto` (README,
  "HTTPS only"). Next.js's own static files don't pass the proxy and don't have
  it; the pages that load them do.
- **The microphone for #50 and #87**: add the page to `microphonePages` in
  `security-headers.ts`, and link to it with a plain `<a>`. The browser keeps
  the policy of the page it loaded while `Link` moves on from there.

## The cost of nonces

The production builds before and after, side by side: 400 requests to each per
page, one at a time and alternating, so other work on the machine slows both.
Medians, and the median of the paired differences:

| Page | Before | After | Median difference | Size |
|---|---|---|---|---|
| `/en` | 39.3 ms | 38.8 ms | 0.1 ms | 172.3 → 174.8 kB |
| `/en/words` | 28.8 ms | 29.2 ms | 0.3 ms | 177.9 → 180.2 kB |
| `/en/words/der-mann` | 84.0 ms | 83.8 ms | -1.2 ms | 295.8 → 297.6 kB |
| `/bn/grammar/articles` | 52.1 ms | 51.7 ms | -0.9 ms | 334.2 → 336.0 kB |
| `/en/login` | 10.8 ms | 10.7 ms | 0.1 ms | 113.1 → 114.5 kB |

No difference beyond the noise: pages were rendered per request already. A
page grows by 1 to 3 kB, the nonce on each script.

## Tests added

- `recording-hosts.test.ts`: the seed's recordings, and those of the Wörter
  snapshot where there is one, come from the hosts on the list.
- `https-only.test.ts`: the setting's values, which are refused, and how the
  visitor came.
- `security-headers.test.ts`: both policies; what the admin has on top; Payload's
  theme script and JSON editor as installed now; the permissions.
- `tests/e2e/security-headers.spec.ts`, on the production build: the headers of
  every page in both languages, the not-found pages, redirects, files, the API
  and the admin; nonces; HTTPS only, one build with three settings and a refused
  one. In the browser, failing on any policy error
  in the console: every page in both languages, sign-up, review, progress, a
  drag exercise, recordings, the admin with rich text, a JSON field and an
  upload, and the uploaded image on a page. The admin asks no other site but
  jsDelivr. Another site can't frame them.
- The Wörter test databases no longer wait for the disk (`synchronous = OFF`): on
  a busy machine `prepare-sources.test.ts` went from 24 s to 2 s.

## What can be learned

- **A test that something is refused has to be seen failing when it is allowed.**
  The first test of framing also passed with framing allowed: the browser
  refused the frames because the outer page was mocked.
- The admin was already loading from two other sites. Only
  the policy made that visible.
- A CDN on a policy's list is worth only as much as its path: jsDelivr serves
  every npm package, so the policy names the editor's folder and version.
- Chromium tells Payload the theme on the first request, so its theme script
  never shows up in a Chromium test. Comparing its hash with the policy covers
  the other browsers.
- An uploaded image opened on its own needs inline styles: the browser's own
  view of it has them.

## Known follow-ups

- Next.js answers `/en/` (308 to `/en`) and an address it can't decode (500)
  before any header rule. Neither has a page in it.
- An editor can still enter a recording link to another host; the field says it
  won't play. Refusing it would also stop an import that brings a new host.
