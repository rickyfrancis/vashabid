# Issue 122 Implementation Log: privacy policy, legal notice and terms

## What was achieved

- **Three pages in English and Bangla**: privacy policy (`/privacy`), legal notice (`/legal-notice`) and terms of use
  (`/terms`), linked in the footer of every page. Each shows when it last changed and that the English text applies.
- **Sign-up links to the terms and the privacy policy** in one sentence, without a box to tick.
- **The operator's name, address and email come from settings.** Without them the pages say that they have not been
  entered yet. A half-filled set stops the app at start.
- **The privacy policy says what the code does**: what is stored, why and for how long, who sees it, each cookie, the
  emails, each outside host, and how to download or delete the data.

## How it was implemented

- `src/lib/operator` reads the three settings; `instrumentation.ts` checks them at start, as it does the email settings.
- `src/features/legal` has the pages. `legal-page.tsx` is their common frame, `last-changed.ts` their dates.
- `browser-contacts.ts` lists the cookies and outside hosts; the privacy policy shows that list with a text for each.
- **The browser gets the interface's messages with every page**, but not these long texts: `client-messages.ts` leaves
  them out, as only server components show them.
- **`telemetry: false` in `payload.config.ts`**: Payload reported each start to its maker, and who opens the admin area
  as a hash.

## Tests added

- `operator.test.ts`: all, none, half-filled, and values that can't be right.
- `privacy-page-content.test.tsx`: the page against the code. **Cookies**: every file that touches cookies or browser
  storage is known, with the cookie of each write in it, and so are those of the installed Payload and of next-intl;
  their lifetimes.
  **Hosts**: those of the content security policy, which blocks all others. **Account data**: every collection in
  `account-data.ts`. Also the rights, and the operator's details or the notice.
- `telemetry.test.ts`: the installed Payload sends its maker nothing with this config.
- `legal-notice-page-content.test.tsx`, `terms-page-content.test.tsx`, `footer.test.tsx`, `signup-form.test.tsx`.
- `tests/e2e/legal.spec.ts`: all pages from the footer in both languages, on a desktop and a phone; headings and
  regions; sign-up by keyboard; the cookies a browser really has after using the site and the admin area; details set,
  missing and half-filled on the production build; the long texts are sent with their own page only.

## What can be learned

- **A content security policy that starts with `'none'` is a complete list of outside hosts**, so a test can compare a
  privacy policy with it.
- **Reading the code for every sentence finds things no one had listed**: Payload reported to its maker, and a sign-in
  limit per visitor exists as a constant that nothing uses.
- **A list of files is no list of cookies.** The first cookie test only knew the files that set some, so a second cookie
  in one of them passed. It now reads each write, and fails where it can't tell the name.
- The e2e check of real cookies and the search through the code complement each other: one misses a cookie nobody
  triggers in the test, the other one that a package sets.
- **Every message is in every page.** The first version put the whole privacy policy into each page of the site.
  `private-hosts.spec.ts` noticed: it takes the word "Payload" on a public page for the admin area.

## Known follow-ups

- The texts need a check by a lawyer, and the Bangla one by a native speaker.
- #87 adds recordings of the learner and the microphone: the privacy policy has to say so.
- The date of a page is set by hand.
