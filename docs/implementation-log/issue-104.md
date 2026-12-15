# Issue 104 Implementation Log: admin area and API only on private addresses

## What was achieved

- **`PRIVATE_HOSTS`** lists the host names that may use the admin area and the
  API. Unset or empty, both answer on every host, as before.
- **On any other host** `/admin` is the site's not-found page, in the
  visitor's language and with status 404, and `/api` a plain 404, whatever the
  method. Nothing redirects to the private address or names it.
- **Uploaded images** load on every host, directly and through the image
  optimizer. Every learner page, sign-up, login, settings, review and feedback
  work there too: they read through Payload's Local API, not over HTTP.
- **A value that names no host**, or has anything else in it, stops the app at
  start with the reason in the log.

## How it was implemented

- `src/lib/private-hosts`: reads the setting and decides. Only the `Host`
  header counts; `X-Forwarded-Host` is whatever the visitor sent.
- `proxy.ts` answers first. Its matcher now also takes `/admin` and `/api`.
  For the not-found page it uses next-intl with the prefix "never", which shows
  `/admin` as `/en/admin` instead of redirecting there.
- **The route files check again**: `api/[...slug]/route.ts` around every
  handler; the admin's layout, page, metadata and server function through
  `requirePrivateHost`. A change to the matcher does not open them.
- `instrumentation.ts` checks the setting when the server starts.

## Tests added

- `private-hosts.test.ts`: the decision by host, header, setting, method and
  path; which values are refused.
- `admin-route.test.tsx`: the admin's route files on their own, as if a
  request had passed the proxy.
- `tests/e2e/private-hosts.spec.ts`, on the production build with servers of
  its own, called as `localhost` (private) and `127.0.0.1` (public): admin and
  API on both; 38 spellings of four addresses; Next.js's own request forms;
  forwarded headers; an admin's cookie; the admin's server actions; images;
  every page of the site signed out and signed in; one build with three
  settings; refused values.

## What can be learned

- **A server action can be posted to any page.** Next.js passes it on to the
  page that has it, in a request of its own to `localhost`. With `localhost` on
  the list, the admin's actions answered on the public host until the check
  also refused such passed-on requests (`x-action-forwarded`).
- **Next.js cuts a body the proxy sees at 10 MB.** An upload of 12 MB then
  failed with a 500 instead of "up to 5 MB". The matcher leaves large and
  chunked bodies out; the API's route file checks those.
- An error thrown in `register` does not stop `next start`: it stays up and
  answers with 500. The check ends the process itself.
- `/_next/data/<build>/admin.json`, `/en/../admin` and `/_next/../api/words`
  all reach Payload. The matcher sees the tidied path, so it covers them.
- A test that something is absent needs the same check to succeed where it is
  present: the first marker for Payload's pages matched nothing at all.

## Known follow-ups

- The setting goes by name, not by network. Keeping the private name and the
  app's port off the internet is the proxy's job (README, "Admin area on
  private addresses").
- The site's other unknown pages (`/en/no-such-page`) show the not-found page
  with status 200, because the loading screen is sent first.
- Every page names Payload in `X-Powered-By`; #108 is about headers.
