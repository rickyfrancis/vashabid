# Architecture

Vashabid is a German learning platform for English and Bangla speakers, built with Next.js App Router and Payload CMS 3 on PostgreSQL.

## Project structure

```
vashabid/
├── app/
│   ├── (frontend)/          # Public site — pages, layouts, loading, error
│   └── (payload)/           # Payload admin route + REST API route
├── collections/             # Payload collection configs
├── messages/                # Type-checked English and Bangla UI catalogs
├── migrations/              # SQL migrations (commit when schema stabilizes)
├── src/
│   ├── components/
│   │   ├── ui/              # Reusable UI components (shadcn/ui, custom)
│   │   └── layout/          # Header, footer, shell, nav
│   ├── features/
│   │   ├── words/           # Word browsing, word detail
│   │   ├── grammar/         # Grammar topic browsing and detail
│   │   ├── scenarios/       # Dialogue scenario browsing and detail
│   │   ├── search/          # Search UI and query logic
│   │   ├── translator/      # Translator UI, service, and provider layer
│   │   └── i18n/            # Locale config, navigation, message loading, support preferences
│   ├── lib/
│   │   ├── content/         # Shared text normalization for view-model mappers
│   │   ├── german/          # German-aware input normalization shared by features
│   │   └── payload/         # Payload Local API helpers
│   └── styles/
│       └── theme.css        # Design tokens reference
├── public/                  # Static assets
├── docs/                    # Architecture, decisions, guides
├── payload.config.ts        # Payload configuration
├── docker-compose.yml       # Local PostgreSQL
└── next.config.ts           # Next.js configuration
```

**Route groups:** `(frontend)` holds the public-facing site. `(payload)` holds the Payload admin (`/admin`) and REST API (`/api`). They share no layout.

**`src/` vs `app/`:** Application code lives in `src/`. Only Next.js route files (pages, layouts, loading, error, not-found) live in `app/`. This keeps file-system routing clean and separates concerns.

**Path alias:** `@/*` maps to `src/*` via `tsconfig.json`. Import as `import { getPayloadClient } from '@/lib/payload'`.

## Data access

All server-side data fetching uses **Payload Local API** through a singleton helper:

```ts
import { getPayloadClient, findPublished, findBySlug } from '@/lib/payload'
```

**Rule:** Do not import `getPayload` or `payload.find()` directly in page components. Use the helpers in `src/lib/payload/`.

### Helpers

- `getPayloadClient()` — Returns a cached Payload instance. Safe to call multiple times per request.
- `findPublished(collection, options?)` — Calls `payload.find()` with `_status: 'published'` pre-filtered. Accepts `depth`, `limit`, `page`, `sort`, `where`.
- `findBySlug(collection, slug, options?)` — Fetches a single published document by slug. Returns the document or `null`.
- `createDocument(collection, data, options?)` — The anonymous write path. Pins
  `overrideAccess: false`, which matters more here than on reads because the Local
  API defaults it to `true`. Accepts `headers` and forwards them as `req.headers`
  so collection hooks can identify the client.
- `createDocumentAs` / `updateDocumentAs` / `findOneAs` — The authenticated
  siblings, for writing and reading on behalf of a signed-in user. Each pins
  `user` **and** `overrideAccess: false`, so the caller's own policies apply.

### Publishing filter

All public pages must filter by `_status: 'published'`. Drafts must never appear to anonymous users. The `findPublished` helper enforces this automatically.

## Theme system

Tailwind CSS v4 with the canonical `@theme` and semantic color variables in
`src/styles/theme.css`, imported once by the public `globals.css`. Component
styles use semantic tokens such as `background`, `surface`, `foreground`,
`muted`, `border`, and `focus`; hardcoded colors belong only in the token file.

### Color tokens

| Token | Purpose |
|---|---|
| `brand-*` | Primary UI color (blue scale) |
| `accent-*` | Secondary UI color (warm gold, inspired by German flag) |
| `neutral-*` | Text, borders, backgrounds |
| `success` / `warning` / `error` / `info` | Semantic feedback colors |
| `cefr-a1` through `cefr-c2` | CEFR level badges (green → purple) |

### Other tokens

- **Border radius:** `radius-sm` through `radius-full`
- **Shadows:** `shadow-sm`, `shadow-md`, `shadow-lg`
- **Spacing:** Extends Tailwind defaults with `spacing-18`, `spacing-88`, `spacing-128`
- **Body typography:** Geist for Latin text and Noto Sans Bengali for Bangla.
- **Display typography:** Newsreader for Latin headings and Noto Serif Bengali
  for Bangla headings.

Light/dark mode uses semantic CSS custom properties with
`prefers-color-scheme`. There is no manual theme setting yet. Both modes must
be verified when adding shared UI.

## Shared public UI

The localized layout renders one `AppShell` around every public page. The shell
owns the skip link, header, main landmark, and footer so route components must
not add another `<main>`. `PageContainer` supplies consistent public gutters
and content widths.

Small accessible primitives live in `src/components/ui`. They use native HTML
semantics first: buttons stay buttons, the language selector stays a select,
and learning-support mode is a native radio group presented as a segmented
control. `Input`, `Textarea`, and `Select` share one border, focus ring, and
`aria-[invalid=true]` treatment so a form can mix them without visual drift.
`Select` takes a `size` prop rather than accepting a height through `className`,
because `cn` is a plain join with no conflict resolution: two competing height
utilities would resolve by stylesheet order instead of by intent. `lucide-react` is the shared icon source. Do not add shadcn, Radix, or
a second component framework without a feature-specific need.

Layout and presentational components remain server-compatible. Only components
that read browser state or handle interactive preferences use `'use client'`;
server layouts compose those client boundaries rather than becoming client
components themselves.

## Feature folder pattern

Each feature in `src/features/<name>/` follows this convention:

```
src/features/words/
├── page.tsx           # Optional — if feature has its own route
├── word-card.tsx      # Components colocated with feature
├── word-detail.tsx
├── types.ts           # Feature-specific types/interfaces
└── service.ts         # Service logic (queries, transforms)
```

Shared components that multiple features need go in `src/components/`.

## Layered feature architecture

Features should use a small layered structure when behavior grows beyond a simple component:

- **Payload collections** define persistence, admin forms, access rules, hooks, and draft/publish behavior.
- **Access-policy helpers** centralize reusable role and ownership checks.
- **Repository classes** perform Payload Local API reads and writes.
- **Service classes** hold business workflows and call repositories or provider interfaces.
- **DTO/view-model mappers** convert Payload documents into UI-safe data.
- **Provider interfaces** isolate replaceable systems such as translation, AI, search upgrades, media suggestions, and FSRS scheduling.

Use object-oriented classes where they make dependencies and workflows clearer, such as `WordRepository`, `WordService`, `SearchService`, `TranslatorService`, `LearningQueueService`, `ReviewSchedulerService`, and `AiDraftService`. Keep React components, Payload collection configs, Zod schemas, and simple utilities idiomatic TypeScript rather than forcing classes everywhere.

## Auth strategy

Payload CMS handles all authentication via the `users` collection with `auth: true`.

- User roles are `admin`, `editor`, and `learner`. Accounts are either `active`
  or `suspended`; only active accounts pass authenticated access policies.
- The first Payload user is forced to active admin. Later users default to active
  learners, while admins can explicitly assign editorial roles.
- Admins can manage all users. Editors can enter `/admin`, view themselves and
  learners, and update learner profile preferences, but cannot create or delete
  users or change learner credentials, roles, or status. Learners are scoped to
  their own account and cannot enter `/admin`.
- Role, account status, UI locale, and support mode are stored on each user.
  Suspended users receive the same generic error as invalid credentials at login.
- Reusable Payload policies live in `src/lib/payload/access/`. Local API calls
  made on behalf of a user must pass both `user` and `overrideAccess: false`;
  `createDocumentAs`, `updateDocumentAs`, and `findOneAs` pin both.
- No NextAuth/Auth.js unless social login becomes a requirement.

### Signup, login, and logout

Phase 16 opened `create` on `users` to anonymous callers, because signing up
cannot require an account. Payload mounts its REST API and cannot disable it per
collection, so **every signup rule lives in the collection hooks**, exactly as
the feedback rules do — see *Write path*. Three things make that safe:

- `role` and `accountStatus` carry admin-only *field* access. Field access
  deletes a value the caller may not write rather than raising, so an injected
  `role: 'admin'` is gone before any collection hook runs.
- `forceLearnerDefaults` then sets the trusted values, in the collection
  `beforeValidate` that runs after the field pass.
- `enforceSignupSubmission` re-validates with the shared Zod schema. Payload
  enforces **no minimum password length of its own**, so that bound exists only
  here, and it has to be here rather than in the server action to cover REST.

**There is no first-user promotion.** The old `promoteFirstUser` hook made the
first account created on an empty database an admin. That was harmless while
`create` was admin-only and a privilege-escalation hazard the moment signup went
public — on a fresh deploy the first stranger to sign up would have been promoted
by our own hook. Admin accounts are now provisioned by `pnpm seed`; nothing
reachable over HTTP can mint one. A new environment must therefore run the seed.

Sessions are enabled by default on an `auth` collection (`auth.useSessions`
defaults to `true`), so **clearing the cookie is not logging out**: the JWT stays
valid for its full lifetime and its `users_sessions` row stays live. `AuthService.logout`
revokes the session through Payload's `logoutOperation` first, then the cookie is
cleared. Verified against the database: after revocation the captured token
authenticates as nobody.

`payload.login()` returns a token but sets no cookie. `src/features/auth/cookies.server.ts`
builds it with Payload's own `generatePayloadCookie` / `generateExpiredPayloadCookie`
from the `payload/shared` subpath, so the cookie name, `httpOnly`, `sameSite`,
`secure`, and the expiry derived from `tokenExpiration` all follow the config
rather than a hardcoded copy.

**Failed logins are limited per visitor**, over all accounts (#125), besides Payload's lock of one account. Every
password check is Payload's login operation, so two hooks on `users` (`collections/hooks/login-limit.ts`) cover the
sign-in page, the admin area, the API and the deletion of an account. `limitFailedLogins` takes a place before the
password is checked, so attempts sent at once can't get past the limit; `forgetSuccessfulLogin` gives it back. A caller
of `payload.login()` that acts for a visitor must pass the request's headers on: without any, the call counts as our
own code's and is not limited.

Route protection of single pages lives in the page and layout server components, not in
`proxy.ts`. Only a site for members only is closed as a whole there; see [Private installations](#private-installations).

### Confirmed addresses and account links

`src/features/account-links` sends a person a link to confirm their address, to set a new password (#107) or to accept
an invitation (#130). It exists only
with email settings (`src/lib/email`); without them its pages are not found and nothing leads to them.

- **Neither Payload's `verify` nor its reset is used.** `verify` would shut learners out until they confirm. The reset
  keeps its token as it is, takes the link's host from the request and sends before it answers. `endpoints` on `users`
  replace both of its routes, so `/admin/forgot` sends our link too.
- **`account-links`** holds one link per account and kind: the SHA-256 of its token, when it expires and, for
  an invitation, whether the mail server took the email. No API reads it.
  A new link replaces the last one, and using one deletes it, in the transaction that does its work. Both lock the user
  first, so of two requests at once one finds the link gone.
- **Opening a link changes nothing**, as mail scanners open links too. The button on the page does the work and ends on
  the same page without the token. `proxy.ts` sends those pages with `no-referrer`, `noindex` and `no-store`.
- **`users.addressConfirmed`** is set by the link, or by an admin. Only confirmed, active accounts get a link for a new
  password: anybody can sign up with somebody else's address. A changed address is unconfirmed again and its links are
  deleted (`endOpenLinks`).
- **A new password** ends every session and the wrong-password lock. Payload's login and logout write a whole, possibly
  old copy of the user, which could bring the old password back. `passwordResetAt` marks the reset:
  `withoutOldCredentials` drops password and sessions from a copy read before it.
  The address with its confirmation, the role, the status, the features, the granted exams and the start page are only
  written by an update that changes them: `noteDecisions` notes it, `withoutOldDecisions` puts the current values into
  every other write.
- **Nobody learns whether an address has an account.** Looking for it starts after the answer (`after`), so the answer is
  the same and takes as long. A slow or broken mail server is nobody's problem either. Sign-up still names an address
  that is taken.
- **Limits**: `limits.ts`. The day's count is in `email-counts`, raised by one statement.
- **An invitation** (#130) is the third kind of link. Where sign-up is closed, `keepPasswordUnknown` gives every account
  an admin makes a random password, and `sendInvitation` makes the link in the same transaction and emails it after the
  answer. `POST /api/users/:id/invitation` sends another one and tells the admin what came of it. `delivery` on the link
  says whether the mail server took the email, and is empty until then; a refused one ends. An invitation also ends when
  the address is confirmed or the account suspended.
- **A password set with a link ends the session of that browser**, whoever it belongs to: the next person there is the
  one with the link. The page says so before.

### Private installations

`src/lib/private-installation` (#130) reads `SIGNUP` and `MEMBERS_ONLY`. See the README for what they do.

- **Closed sign-up** is one hook on `users` (`refuseClosedSignup`, `beforeOperation`), which every way to make an account
  goes through. The pages, links and the action only say so nicely.
- **Members only** is decided in `proxy.ts`, on every request, for every address that is not on the list in
  `members-only.ts`: a new page is closed without anybody thinking of it. The cookie is not enough. `isMember` checks
  its signature, version and end, and asks the database whether the session is still there and the account active. A
  database that does not answer within 5 seconds makes the request fail.
- **`isMember` has a small connection pool of its own.** `proxy.ts` is a bundle apart from the app; Payload in it would be
  a second Payload, with limits and caches the app does not share.
- **A server action** is refused with a 401 that Next.js turns into an error where the page called the action
  (`isSessionEnded`). Exercises, shadowing, a review and memory hooks keep what they hold and offer signing in, in
  another tab. What a page does not catch ends at `SessionEndBoundary`: in the layout it takes the place of the page;
  around a `part` of a page that holds more, only of that part. An action that belongs to another page than the one it is
  posted to goes through the proxy again.
- **The API** checks in its own route file (`closed-api.ts`), as large uploads pass the proxy by.
- **Features** are a field of `users` that only admins can read and change. They are not in the session token: ask
  `hasFeature(user, feature)` with the user of `getSession()` or `req.user`, who is read from the database on every
  request. A page or an action of a feature starts with `requireFeature(feature)`.
- **Exams** (#213) are listed once, in `src/features/exams/registry.ts`, and granted per account (`users.exams`, read and
  changed like the features). A page or an action of an exam starts with `requireExam(key)`, a route with
  `examSession(key)`, a layout with `examGate(key)` or `examPageGate(key, …)`; "Leben in Deutschland" pages ask for `lid`,
  everything else under `/exams/dtz-b1` for `dtz-b1`. `access.test.ts` walks the files and fails on one that asks for neither.
- **Exam addresses** (#215): each exam lives at `/exams/<key>`, its `home` in the registry, and `/exams` is the hub of
  the account's exams. `src/features/exams/paths.ts` builds every address; `literal-paths.test.ts` fails on one spelled
  out. The addresses of before (`/exam…`) redirect permanently (`redirects.ts`, in `next.config.ts`); offline, the
  service worker maps them. `public/sw.js` can import neither, so it spells out what it needs.
  **Temporary, until one release after #216:** a request of a page still open from before the move (it sends a body, or
  a script of it reads) is rewritten to the new address (`oldExamRewrites`) instead of redirected, which it would read as
  a session that ended. A visit (`Sec-Fetch-Mode: navigate`) is always redirected. A script's read is told apart by `Sec-Fetch-Dest`, so a
  browser that sends no `Sec-Fetch-*` headers (Safari before 16.4, or any browser over plain HTTP other than on
  `localhost`) gets only the saving half: whatever sends a body is rewritten, while an old tab's word lookups and
  listening audio are redirected and fail until it is reloaded. Then remove the rewrites, and the redirects' `missing`
  and their copy for visits.
- **Exam navigation** (#216): each exam declares its tabs in the registry; `examTabs` (`tabs.ts`) adds the hub for an
  account with more than one exam. Both navigations read it, the app frame and the older header, and show the tabs of the
  exam one is in. `ExamIdentity` names the exam and switches between them. A page opened from Today carries `?from=`
  (`origin.ts`: `today`, and `exam` of before), which gives it a way back; `keptFrom` keeps it on the pages that use it.
- **Start page** (#213): `users.startPage`, the regular home or an exam's. `startPageOf` answers which one counts (the
  home once the exam is taken away); sign-in, invitation, reset, `/login`, `/start`, the logo and the home links ask it.
  The page's account stamp states it (`data-home`), the service worker keeps that for `/start` offline and only checks it
  against `HOME` in `public/sw.js`, so a new exam home must match.

### Learner profiles

`users` is identity. `learner-profiles` is how one learner wants to study —
support languages, German level, goal, practice style, daily target. The split
keeps six learner-only fields off every admin and editor record, and gives that
data its own access surface: a learner owns their profile outright through a
`user`-keyed query scope, while `role` and `accountStatus` next door stay
admin-only. Editors keep the reach they already had over learner preferences.

`uiLocale` and `supportMode` stay on `users`, because every role has them.
Onboarding asks for a primary and an optional secondary support language, and
`deriveSupportMode` translates that pair into the three-valued `supportMode` —
one pure function, so the two representations cannot drift.

Ownership is never something a caller states: `forceProfileOwner` stamps `user`
from the authenticated request, `preventDuplicateProfile` refuses a second
profile, and a unique index backs both.

### Account data

Learners download their data and delete their account on the settings page
(#106, `src/features/account`).

- **`account-data.ts` decides for every field that can point at a user**:
  `accountData` goes with the account (and names the part of the download it
  is), `emptiedWithAccount` stays without the name. A test compares the two
  lists with the Payload config, so a new relationship to `users` fails until
  somebody decides about it.
- **Deleting** (`AccountService.deleteOwnAccount`) logs in with the password
  given and deletes, in one transaction: a wrong password counts toward the
  lock, and the session a login starts never outlives a deletion that fails.
  Whose account it is comes from the session. Deletions take turns within a
  process (`Turns`): each can need a second connection of the database pool.
- **The rules are hooks on `users`**, so the admin area's delete follows them
  too: `keepLastAdmin` refuses a deletion, of one or of many, that would leave no
  active admin, before anything has started (admins leaving at once wait for each
  other), then `removeAccountData` locks the user and
  deletes their data, one statement per collection. The foreign keys are `ON
  DELETE SET NULL` on `NOT NULL` columns, so the data has to go first.
  Feedback stays: that of this sender loses the sender and the address they
  gave, whatever the address is. An address alone proves nothing, because
  nobody has to own the one they sign up with, so other feedback is left alone.
- **A deleted user stays deleted** (`src/lib/payload/deleted-users.ts`): Payload
  writes sessions with an upsert, so a login that overlapped the deletion
  inserted the account again. Every update of a user now locks the row first
  and writes nothing when it is gone.
- **The download** (`own-data.ts`, `/{locale}/settings/data`) is sent while it
  is read, 1,000 documents at a time. It is a file, so `proxy.ts` leaves it the
  closed content security policy instead of a page's. The learner's feedback is
  in it by its sender, as they sent it: not how it was handled, nor by whom.

### Support-mode precedence

`resolveSupportMode` reads account, then cookie, then UI locale. A signed-in
learner's stored preference wins because it follows them between devices; the
cookie only describes one browser. Anonymous behaviour is unchanged. The cookie
is still written when a signed-in learner toggles the switcher, so the choice
survives a sign-out.

Two cache subtleties make this work, and both cost a red test to find:

- `SupportModeProvider` seeds `useState` from `initialMode`, which React ignores
  on re-render, so the root layout keys it on the resolved mode as well as the
  locale. Without that a preference changed on the server never reaches the
  switcher until a full page load.
- `getSession` is wrapped in React `cache()`, so a server action that changes the
  preference and then re-renders in the same request would still see the old
  value. `submitOnboarding` calls `revalidatePath('/', 'layout')` before
  redirecting.

### Learning options

`src/features/learning-options/` holds the learning options (ADR 0004:
options, never gates): the batch path, comprehensible input, the grammar
path, coverage tracking, and hiding vulgar and offensive words, plus a batch
(a learner's **starting batch**, a visitor's **current batch**).

- **One shape.** `learningSetupSchema` (Zod) parses `{ options, batch }` for
  the visitor cookie, the learner profile, onboarding and the settings page.
  `learningSetupFromForm` reads either form (a checked box posts `on`).
- **Stored on the profile.** `learner-profiles` gains a `learningOptions`
  group of five checkboxes (all off by default: the plain view) and
  `startingBatch` (default 1). Onboarding pre-checks the first four
  (`recommendedLearningSetup`); a profile created any other way stores the
  plain view.
- **Visitors** keep them in the one-year `vashabid_learning_options` cookie
  (`11110.3`: one digit per option, then the batch; cookie-safe, so nothing
  needs encoding). Missing or invalid reads as no cookie.
- **Precedence** is the support mode's: `resolveLearningSetup` reads the
  account's profile, then the cookie, then the plain view.
  `getLearningSetup()` (server, per-request `cache`) is what pages call.
- **Carry-over on signup.** Onboarding of an account without a profile shows
  the cookie's options and batch instead of the recommended ones, so a
  visitor who signs up keeps them. Behind that, the
  `carryOverVisitorLearningOptions` hook (collection `beforeOperation`, so it
  runs before the field pass fills in the defaults) gives any new profile
  that states no options of its own the requester's cookie values, through
  the same hook-enforced write path; it never applies to an admin creating
  someone else's profile.
- **Writes.** Onboarding and the settings page (`/[locale]/settings`, open to
  everyone) write the profile through `updateDocumentAs`; both also write the
  cookie, so the choice survives a sign-out, as the support mode does.
- **Hiding vulgar and offensive words.** One rule, in
  `src/features/learning-options/hidden-words.ts`: a word is hidden when the
  word or any of its meanings carries the usage label `vulgar` or
  `offensive` (`isHiddenWord`); `withoutHiddenWords` filters a list (with the
  option off it returns the list as it was); `hidesExample` hides an example
  that contains a hidden word, for the word page's examples (#23) and the
  learning engine (#36). Batch pages use it now. Nothing is locked: a hidden
  word's own page still opens.
- With an option off, pages render exactly as before: the plain view.

### Placement test

`src/features/placement-test/` suggests a starting batch from a short test (#56), as a dialog beside the batch field of
onboarding and settings. Accepting fills in the field; saving the form applies it as before.

- **The rules are pure.** `placement-test.ts` gets each batch's number of words and the answers so far, and returns the
  batch to ask about next or the suggestion. `placement-question.ts` builds a question from words and a random source.
- **How it searches.** Words come in groups of up to five from one batch; four of five right is a pass. Each group
  moves a weight on every batch that could be the starting batch, and the next group is asked where half the weight
  lies on either side. One lucky group far up is therefore asked about again instead of deciding. The suggestion is
  the batch after the highest passed group that later groups have not made unlikely.
- **Nothing is stored.** The browser sends all answers with every step, and the server checks them anew. It refuses
  answers the test could not have led to: over 30, a word twice, a word it never asks, a batch it did not ask about.
- **Which words it may ask** is decided in one place, the SQL of `repository.ts`: listed words with an English meaning,
  not hidden by the rule of `isHiddenWord`, and not spelt like their meaning (*das Hotel*).
- **Wrong options are of the same part of speech**, from the words nearest in rank. A word with too few of its own kind
  (*nicht*) is passed over for another of its batch. Options of other kinds are the last resort of a tiny word list.
- **Batches come from the words**, as in the learning engine, not from the batch list. On the full import the two are
  the same; the seed fixture lists only batch 1 but has words of seven batches.

### Learning engine and vocabulary

`src/features/learning/` is the learning engine (spec #15): one deep module
behind one interface, `LearningEngine`. Content and learner state come in
through ports (`ContentIndexPort`, `VocabularyRepositoryPort`,
`ReviewStatePort`); everything else is pure, so its tests run on in-memory
repositories (`in-memory.ts`).

- **Questions** are asked of a `LearnerState`, loaded once per request with
  `engine.load(learner)` (a learner with a vocabulary, or a visitor with the
  current batch of their cookie): `currentBatch()`, `batchProgress()`,
  `progressOf(batch)`, `todaysNewWords(now)`, `entryOf(wordId)`. Later issues
  add their questions here (comprehensible sentences #38, ready and done
  topics #39, coverage and CEFR shares #40, retired words #41).
- **Commands**: `addWord` (from a word page; idempotent; "known" only ever
  turns a word into a known word), `applyStartingBatch` (every word of the
  earlier batches as a known word; never removes anything), and
  `entryOf(learnerId, wordId)` for a single word page.
- **Vocabulary** (`collections/Vocabulary.ts`): one entry per learner and
  word (unique index on `learner` + `word`), with how it was added (batch
  path, added from a page, starting batch), `known`, `retired` (#41; not
  writable by learners) and `addedAt`. Owned like the learner profile:
  `forceVocabularyOwner` stamps the requester; reads and updates are scoped
  to `learner = me`; only admins delete. Deleting a user first deletes what
  belongs to them (see "Account data").
- **Learning stage**: a known word is learnt; a word in review is learnt from
  an FSRS stability of 21 days (`learningStageOf`). Review state comes from
  the review cards through `ReviewStatePort` (`PayloadReviewCards`).
- **Today's new words** (a UTC day, at most the profile's
  `dailyNewWordLimit`, default 20): words introduced today keep their slots
  (unless since marked known, or hidden now);
  then words the learner added themselves, in the order added; then, on the
  batch path, the current batch in rank order (on into the next batch).
  Known words take no slot; hidden words are left out.
- **Payload adapters** (`repository.ts`): vocabulary reads and single writes
  go through the Local API as the learner; a starting batch is one
  `INSERT … SELECT … ON CONFLICT DO NOTHING` for that learner only. The
  content index reads rank and batch of all words in one query and the usage
  labels only of the words the hide rule could hide. Words without a rank or
  batch (made by hand in the CMS) are in it too, outside every batch: a
  learner can add one from its page, and it then counts among today's new
  words but in no batch's progress.
- **Pages**: `getLearnerState()` (server, per-request) feeds the batch list
  ("64/100", current batch) and batch pages; word pages show "Add to my
  vocabulary" / "I know this word" (`addToVocabulary` server action) for a
  signed-in learner and a sign-up prompt for visitors. After a change the
  action calls `revalidatePath('/(frontend)/[locale]/batches', 'layout')`
  (the list and every batch page, both locales; it also drops the browser's
  cached copies, so Back shows the new progress). Onboarding and the
  settings page apply the starting batch after writing the profile.

### Grammar path

The grammar path (#39) is part of the learning engine, in files of its own:
`grammar-path.ts` (`GrammarPathEngine`, `GrammarPathState`,
`usesOnlyKnownWords`), its ports in `grammar-path-types.ts`, in-memory
repositories in `grammar-path-in-memory.ts` and the Payload adapters in
`grammar-path-repository.ts`.

- **Grammar index** (`PayloadGrammarIndex`, three plain queries): every
  published, active topic with its first batch, its prerequisites, the
  sentences labelled with it (its own grammar examples and the word examples
  whose "grammar topics in it" name it, #31) as the word ids of their token
  links (#24; unlinked tokens left out) and its exercises' ids and gradings.
- **Ready**: `LearnerState.isWithinVocabulary(wordId)` (in the vocabulary,
  known words too, not retired; for a visitor, a word of a batch up to their
  current batch) feeds `usesOnlyKnownWords`, the one "does this sentence use
  only known words" question (#38 can reuse it). A topic is ready with 10
  such sentences (a visitor: first batch ≤ current batch) and every known
  prerequisite ready, transitively; a topic in a prerequisite cycle is never
  ready (Wörter has none).
- **Done**: by the latest exercise results (every exercise answered, 80% of
  the exact-graded ones right, compared in integers) or the learner's done
  mark. `markOf` gives done, ready or not yet.
- **Exercise Results** (`collections/ExerciseResults.ts`): one document per
  learner and exercise (unique index), the latest result and an `attempts`
  array. **Grammar Done Marks**: one per learner and topic, `done` true or
  false. A learner reads only their own (`learner = me`) and writes neither
  through the API: the server actions write for the learner they checked.
  Admins read and write all. Both are removed with the user.
- **Pages**: `getGrammarPath()` (server, per request) is null with the option
  off (the plain view). With it on the grammar list marks each topic, and a
  topic page shows its mark, the learner's progress and the mark done / not
  done toggle, and sorts its examples and exercises within the vocabulary
  first (exercises are linked by the token linker when the page is read,
  `exerciseWordsOf`). The player's `onResult` sends the answer given to
  `recordExerciseResult` for signed-in learners; the server grades it with
  the players' own `gradeExercise` against the stored exercise, and saves
  the attempt and the latest result in one transaction (row made if
  missing, row lock, append by attempt id, latest updated): each attempt id
  is kept once, in the order the server first receives it. An answer that
  did not save is shown with Save again; one the server refuses for good
  (`invalid`) is said once, without it. Both
  actions revalidate `/(frontend)/[locale]/grammar` as a layout.

### Review cards and FSRS

Review (#37) sits in the same module, behind `ReviewEngine`
(`review-engine.ts`), on the same ports plus three of its own:
`ReviewCardRepositoryPort` (the cards and their answers; also the
`ReviewStatePort` the learning engine reads), `CardFactsPort` (what decides a
word's card types) and `SchedulerProvider` (`scheduler.ts`).

- **Card types** (`review-cards.ts`): a meaning card (German → English) for
  every word; a gender-and-plural card for a noun with a gender or a plural to
  ask (a plural-only noun has no gender and no other plural, so it gets none;
  a singular-only noun is asked its gender only); a principal-parts card for a
  verb that is strong, mixed or marked irregular and has both past forms.
- **Starting a session** (`start`): today's new words not yet in review are
  introduced; a batch-path word enters the vocabulary (added how: batch path)
  and every introduced word gets its cards (one bulk `INSERT … ON CONFLICT
  DO NOTHING` on the unique learner + word + card type index). The session is
  the cards due by now: those already answered first, by due time; then the
  new ones in the order made. Cards of known, retired or hidden words don't
  come up. `preview` counts the same without writing anything; the review
  page shows it, and only "Start review" (a server action) introduces words.
- **Answering** (`answer`): the scheduler gives the next state; the review
  log entry and the card's new state are written in one transaction, log
  first. The answer names the card's review count as it was shown; the log's
  unique card + review number index makes a second submit wait for the first
  and fail, so it rolls back whole and is reported as already answered. A
  card update that fails (Payload's bulk update reports it in `errors`, not
  by throwing) fails the answer, rolled back; the screen keeps the card for
  a retry.
- **Learnt**: a word's review state is introduced at its first card and has
  the lowest stability of its card set (one `GROUP BY` query over the card
  types of `wordCardTypes`: collocation, form and pattern cards don't count);
  `learningStageOf` makes it learnt from 21 days. The lowest, because a word is only solidly
  remembered when every part of it is (a noun whose meaning is at 30 days but
  whose plural is at 5 is still being learnt); a lapse brings it back to
  learning.
- **Scheduler provider**: `createFsrsScheduler()` (ts-fsrs 6, the FSRS-6
  model, default parameters, learning steps 1 and 10 minutes, no fuzz);
  `FakeScheduler` for the engine's tests. Both pass
  `describeSchedulerProviderContract()`.
- **Collections**: `review-cards` (owned like the vocabulary: owner stamped by
  `forceReviewOwner`, read and update own, only admins delete or repoint) and
  `review-logs` (append-only: learners add and read their own, nobody updates
  or deletes; `requireOwnCard` refuses an entry for another learner's card,
  which could otherwise block that learner's answers through the unique
  index). Deleting a user removes their log, cards, vocabulary and profile.
- **Review screen** (`/[locale]/review`, `review-screen.tsx`; linked from the
  account menu for signed-in users): prompt, Show answer (Space), Again / Hard
  / Good / Easy (1–4), a summary. German is marked `lang="de"`. The meaning
  card's example comes from `meaningCardExample` (#38 replaces it): the main
  meaning's first example whose other words' highest batch is below the
  current batch, else the word's, else the one reaching the lowest batch,
  preferring at each step an example whose meaning has English. The answer
  lists the example's own meaning first (the word's English when Wörter
  gives that meaning none), so it always says what the example shows.

### Review card options (#88)

Two learner-only options, off by default, stored on the learner profile
(`sharedSentenceCards`, `collocationCards`, `dailyNewCollocationCardLimit`,
5 by default, 1–50) and read into the learner context as `review`
(`src/features/learning-options/review-card-options.ts`). They sit on the
learning options page, apart from the five learning options, so the visitor
cookie and onboarding are unchanged; the daily cap is enabled only while
collocation cards are on (a disabled field is not posted, so the stored cap
stays).

- **Collocation cards** (`collocation-cards.ts`, `collocation-repository.ts`):
  card type `collocation` on `review-cards`, keyed by learner + word + partner
  (`word` the pair's lower id, `partner` the other, `gapped` which of the two
  is the gap). The plain unique learner + word + card type index became two
  partial unique indexes (`collections/schema-indexes.ts`, Payload's
  `afterSchemaInit`): one for word cards, one per pair for collocation cards.
  `PayloadCollocationPairs` reads #25's strong collocations and fixed
  prepositions of the asked words in one query; both words must be published,
  active and in the vocabulary (known words count), strongest pairs first (by
  sentences together, then score); a collocation's case falls back on its
  fixed case, as on the word page. `start` makes the new ones before the
  day's new words, up to `min(cap, floor(limit / 2))` less those made today
  (made today count against the limit even while the option is off),
  and each takes a slot of the daily new-word limit, so the batch path, which
  always fills the limit, leaves them room and they never take more than
  half. A collocation card comes up while the option is on, both its words
  count (`LearnerState.pairsWith`: in the vocabulary, not retired, not
  hidden) and #25 still has the pair, strong (`ReviewEngine.dueCards`, for
  `start` and the preview alike), so it retires with either word or the
  pair; switched off, it keeps its schedule. Word state, card types, card sets and
  `findByLearner` leave collocation cards out: they are about a pair, never a
  word. The screen shows the pair with the gap (#25's pattern text, else the
  other word's lemma) and answers the gapped word, with its case for a
  preposition. Its example is hidden, the pair and answer kept, when a word
  the import linked in it (`example_words`) is one the learner hides
  (`HiddenWordRepository`, the word page's, read once per session).
- **Shared-sentence cards** (`shared-sentences.ts`,
  `shared-sentences-repository.ts`): `start` adds to the session the
  learner's vocabulary, the words being learnt and every sentence shown today
  (`findSentencesShownSince`, from the review log's `example`, one per answer).
  The port also returns the text of those examples and of each card's last.
  `ReviewService` reads the session's candidate sentences in one query
  through the GIN `jsonb_path_ops` index on `examples.token_links`
  (`token_links @> [{"word": id}]` per meaning card's word) and the words
  they link to in a second. Before taking 24 per card word, the query leaves
  out what can be no candidate (a token outside the vocabulary, two or more
  other words being learnt, a hidden word when the learner hides them, the
  same normalised text again: the same `SENTENCE_SPACE` as
  `sentenceIdentity`, with `normalize(…, NFC)`) and ranks as the choice does. `chooseSentences` ranks a card's comprehensible
  sentences (`judgeSentence`, not forked) with at most one other word being
  learnt: shared sentences whose pair #25 links, other shared sentences, then
  sentences with no other word being learnt; ties go to the word's own
  examples, then Wörter's order. A sentence is its text (`sentenceIdentity`:
  NFC, trimmed, whitespace collapsed; case and punctuation kept): of examples
  with the same text the best placed stays, the word's own first. With none,
  the card keeps its usual example (`usualExample`, `meaningCardExample`),
  named so the review log records it.
  A shared sentence gaps the tested word (`SentenceSegment.gap`); the answer
  fills it in.
- **Sibling rule**: a queue rule in `chooseSentences`, by sentence text. A
  card whose chosen sentence is an earlier card's in this session, or was
  shown on another card at any answer today (a UTC day), is left out of the
  session; its due date is not touched. A card with no chosen sentence shows
  its usual example and is never left out for it, but the sentence is taken:
  a later card choosing it is left out. `ReviewService.preview` builds the
  cards of `ReviewEngine.previewSession`'s due cards through the same
  `sessionCards` as `start` and counts them, so the review page doesn't
  count a card left out.
- **Sentence rotation**: an answer names the example shown (`example`, only
  with the option on); the review log entry records it (the sibling rule) and
  the card stores it with the rating (`lastExample`, `lastRating`: rotation
  only). After anything but Again the next choice skips that sentence
  when another candidate exists; after Again it keeps it.

### Form cards (#93)

A third learner-only review card option, off by default: cards that ask a
verb's irregular present as typed answers. Stored on the learner profile
(`formCards`, `dailyNewFormCardLimit`, 5 by default, 1–50), read and saved
like the collocation ones (`profileFormCardOptions`,
`formCardOptionsFromForm`; optional on `ReviewCardOptions`, absent is off).

- **Card type** `present-forms` (`review-types.ts`). `wordCardTypes` is a
  word's **card set** (meaning, gender and plural, principal parts), made when
  the word is introduced; only these count for the learning stage, card types
  and `completeCardSets`, which therefore never makes a form card past the
  daily limit. `formCardTypes` is what the option brings; a later form card
  type joins it and shares the option and the limit. A partial unique index
  (`review_cards_form_card_unique`, `collections/schema-indexes.ts`) keeps one
  per learner, word and type.
- **Which verbs** (`form-cards-repository.ts`, `PayloadPresentForms`): one
  query gives, among the asked words, the published, active verbs with a
  `presentChange` and both the `second-singular` and the `third-singular`
  present cell. `formAlternatives` splits a cell into every form it lists
  (`wächst / wachst`; `kommst/kömmst hierher` becomes two).
- **New cards** (`ReviewEngine.nextExtraCards`): made at the start of a
  session, before the day's new words, for the words in review whose cards
  come up, in the order they were introduced, then by rank
  (`LearnerState.wordsInReview`). Form and collocation cards together take at
  most `floor(limit / 2)` of the daily new-word limit, each kind within its
  own limit, less those made today, whether or not their option is on now.
  `shareSlots` (`daily-share.ts`) lets the kind with fewer cards today go
  next, collocation cards first; a day starts with form cards only if
  collocation cards got more on the last day either was made, so one slot a
  day goes to each in turn.
- **When they come up**: while the option is on, the verb's cards come up and
  Wörter still gives it a present change (`dueCards`, for the session and the
  preview alike). Switched off, they keep their schedules.
- **Answering**: the card sent to the browser holds the infinitive and its
  English, never the forms. `checkFormCard` (server action,
  `ReviewEngine.check`) grades what was typed with the grammar exercises'
  exact grading (`gradeBlanks`). A wrong answer is recorded as again there,
  once, before the right forms are returned, so a reload can't turn it into a
  right one; an answer to a card that has moved on gives nothing away. A right
  one waits for hard, good or easy: `answer` takes the typed forms again,
  grades them again, and refuses any rating but again for a wrong answer and
  again for a right one. The typed forms are a list in the card's order, so a
  form card with one field fits.
- **Screen** (`form-card.tsx`): a field each for *du* and *er/sie/es*
  (`lang="de"`, no autocorrect, capitals or spell check) with ä, ö, ü and ß
  under it, one tab stop per field, writing at the cursor and keeping the
  focus. Enter checks; then 2–4 rate, or Space goes on.

### Pattern cards (#94)

The form cards' option also brings cards about a grammar **pattern** instead of
a word: the article and noun in one case (*mit ___ (die Frau)*, Dativ, definite
→ *der Frau*). They share the option, its daily limit and the typed grading.

- **Patterns** (`patterns.ts`): an open set of keys,
  `article:<case>:<definite|indefinite>:<gender or plural>`, 24 in all, in the
  order they are introduced. `askPattern(key, noun)` gives the question and
  every right answer, or null when the noun doesn't fit: definite forms are the
  imported cell's in the pattern's gender, indefinite ones the same noun form
  after a fixed article table (a noun declined like an adjective has its own
  after *ein*: *ein Bestes*). A noun whose article Wörter brackets
  (*(das) Deutsch*) fits none. The adjective endings (#95, below) are a second
  set of keys, introduced after these.
- **Stored in `review_cards`**: card type `pattern`, `word` null, `pattern` (the
  key, text) and `noun` (the noun it asks with now). A check
  (`review_cards_word_or_pattern_check`) refuses a card with both a word and a
  pattern, or neither; a partial unique index (`review_cards_pattern_unique`)
  keeps one per learner and pattern. The same table, so the review log, the
  reviews per day, the streak, the download and account deletion need nothing
  of their own. A log entry names the pattern and noun instead of a word, taken
  from the card by `requireOwnCard`, never from the request.
- **In the engine** a pattern card's `wordId` is its noun, the word it is shown
  for, as an answer names it. Whatever is about a *word's* cards therefore goes
  by the card type (`isWordCardType`): card sets, the learning stage, sentences,
  memory hooks.
- **New cards** (`pattern-cards.ts`, `newPatternCards`): the next patterns that
  at least three nouns of the vocabulary fit (known words too; not retired,
  hidden or archived ones), within the form cards' limit, in turns with the
  verbs' cards (`shareSlots`).
- **The noun** is chosen on the server and stored, so the answer is graded
  against what was asked: another noun in the answer is `not-found`. It stays
  until it is answered right (the card's `lastRating`); the next session then
  stores another at random, if one fits. `setNouns` changes only a card that is
  still as it was read, so of two sessions at once the first decides and both
  ask the same. The preview chooses without storing.
- **Reading the nouns** (`patterns-repository.ts`): one query per session or
  preview (two in a session that adds words to the vocabulary), for the whole
  vocabulary, only with the option on and a pattern card
  due or a pattern still without one. With the option off review makes the
  queries it made before.
- **Screen** (`pattern-card.tsx`): the typed fields and the checked answer of
  the form cards, with one field, described by the question for screen readers.

#### Adjective endings (#95)

Pattern cards also ask for an adjective's ending: *mit einer ___ Frau (gut)* →
*guten*. Card type, option, daily limit, grading and log are those above.

- **Patterns** (`adjective-patterns.ts`):
  `adjective:<weak|mixed|strong>:<case>:<gender or plural>`, 48 in all, after
  the article patterns. `askAdjectivePattern(key, noun, adjective)` takes the
  adjective's forms from its imported declension, the article taken off; a cell
  in which any listed form isn't one word after that article isn't used.
- **Nothing shows the ending.** The question has the noun without its
  nominative article (*der Wein* would give *guter Wein* away), and no English.
  Not asked: an adjective whose basic form is the answer (*die ___ Frau
  (müde)*), and nouns declined like adjectives (*ein ___ Beamter*).
- **No wrong German.** A strong genitive needs a noun with its own -s (*wegen
  guten Wetters*, not *guten Jungen*). Words Wörter gives endings that standard
  German doesn't (*rosa, orange, okay, leid* and the like) aren't asked, and
  *verschieden, zahlreich* and the like only in the plural.
- **The pair** (`adjective-cards.ts`, `AdjectivePairs`): a collocation (not a
  weak one, listed with either word) whose two words are in the vocabulary;
  else a noun of the vocabulary with one of six adjectives that suit most
  nouns, in the vocabulary or not. It changes after a right answer: another
  collocation first, and another noun before the same.
- **Stored**: `adjective` beside `noun`, on the card and its log entries. A
  check on both tables (`review_cards_adjective_check`,
  `review_logs_adjective_check`) wants one exactly where the pattern starts
  with `adjective:`. An answer names both words: another pair is `not-found`.
- **Introduction**: in the order of the keys, in the slots the article patterns
  leave, once three nouns fit. All but the nominative wait until an article
  pattern of the same case and gender was answered right once: the definite one
  for weak and strong, the indefinite one for mixed. The card says so while its
  last rating is still on it; else the review log is asked, in one query.
- **Reading the adjectives** (`PayloadPatternAdjectives`): one query more than
  the nouns', made only when an adjective card is due or one may be introduced,
  so not while the article patterns take every slot.

### Retired words and coverage

A word a later Wörter import archives (#41) stays in every learner's
vocabulary as a **retired word**, with its review cards and review log.

- **Marking** (`src/lib/worter-import/retired-words.ts`, run by the words
  loader after the words are loaded, in every run): reconciles the
  vocabulary with the words as stored. An entry whose word an import archived
  (`archivedByImport` and `lifecycleStatus: archived`) becomes retired; a
  retired entry whose word is active again (restored by a later import, or by
  an admin) is no longer retired, and its kept cards come up again. It reads
  the stored words rather than the run's archived list, so a run that stopped
  between archiving and marking is made good by the next. A word an admin
  archived is not retired. A run that changes nothing costs at most three
  reads and writes nothing. Only published words count: a word with an
  editor's unpublished draft is archived (or restored) on the draft and stays
  live as it was, so publishing a word runs the same reconcile for that one
  word, in the publishing transaction (Words `afterChange`,
  `retireOnPublish`; the import's own writes are left to its run's reconcile).
- **Engine** (`retired-words.ts`, `RetiredWords`, on the review ports plus
  `RetiredWordsRepositoryPort` and `WordLookupPort`): a retired word's cards
  don't come up, it counts for no batch progress, current batch, today's new
  words or coverage. `list` gives each retired word its **successor**: the
  active word with the same lemma (exact, case included) and another part of
  speech, when there is exactly one. It is computed when asked rather than
  stored, so it follows the words as they are now and needs no field.
- **Remove**: the entry is deleted (learners may delete only their own
  retired entries: `canDeleteVocabulary`); its cards stay, attached to the
  retired word, so every review log entry still points at its card. Cards
  without a vocabulary entry never come up, take no slot among today's new
  words, and the batch path doesn't bring their word back; added again from
  its page (once the word is active), its cards resume.
- **Move**: one SQL statement (`PayloadRetiredWords.moveToSuccessor`), whole
  or nothing: deletes the retired entry (only if still retired, so a double
  submit changes nothing), inserts the successor as the retired entry was
  (added how, added at, known) unless the learner has it, and repoints the
  retired word's cards to the successor for the card types the successor can
  have (`cardTypesFor`). A card type it can't have (gender and plural on a
  verb; a form card, since a verb's successor is never a verb), or one the learner already has for the successor (theirs is kept),
  stays with the retired word, out of review. A successor in review then gets
  the card types it was missing, new (best effort: should that fail, the next
  session makes them). The review log is never touched: each entry keeps the
  word it was answered for and points at its (moved) card.
- **Complete card sets** (`card-sets.ts`, `completeCardSets`): starting a
  session gives every word whose cards come up each card type it should have
  and lacks, new. A word back after a move (with only the cards that stayed
  behind) or a successor whose missing cards were not made gets its full set
  the next time one of its cards is due. Only the session's words are
  checked, so the cost follows the session, not the vocabulary.
- **Answers** name the word the card was shown for. `ReviewEngine.answer`
  refuses (as not found, nothing logged) a card now on another word (moved
  since a tab showed it) and a card whose word no longer comes up (removed,
  retired, known, hidden), checked for that one word
  (`LearningEngine.comesUpForReview`, `ContentIndexPort.findWord`). The shown
  word is checked again where the answer is written: the card's update
  requires it next to the review count, so a move landing between the check
  and the write leaves the update matching nothing, and the log entry rolls
  back with it.
- **Review screen**: the notice `RetiredWordsNotice` above the session lists
  the retired words (German as `lang="de"`) with Remove and, with a successor,
  Move to *successor*. Both are server actions for the session's learner; the
  successor is told again on the server.
- **Coverage** (`coverage.ts`, `LearnerState.coverage()`): the sums of the
  vocabulary words' `coverageShareSpoken` and `coverageShareWritten` (in %,
  from the content index), **seen** (every vocabulary word) and **learnt**
  (learnt words: known, or every card at 21 days), retired words left out of
  both. Null for a visitor: the progress view (#40) is for signed-in
  learners only.

### Progress view

`/[locale]/progress` (#40), linked from the header's account controls, shows a
signed-in learner how far they have come; a visitor gets a sign-in prompt.
Every figure comes from one function of the learning engine or its ports, and
the page's data from one view-model function, `ProgressService.getProgress`
(`src/features/progress/service.ts`), tested with in-memory repositories.

- **Figures**: the vocabulary by learning stage (`LearnerState.vocabularyByStage`:
  learning, learnt in review, known; retired words counted apart and only
  mentioned); coverage seen and learnt (`LearnerState.coverage`, #41) while
  coverage tracking is on, otherwise a note linking to the learning options;
  progress per batch (`batchProgress`, now with `learnt`) for the batches with
  words in the vocabulary and the current batch; per CEFR level the share of
  its words in the vocabulary (`LearnerState.cefrLevelShares`, from the
  content index's `cefr_level`; estimated levels count); grammar topics ready
  and done (`GrammarPathState.topicCounts`, #39's rules, whichever options are
  on); the example and reading sentences now comprehensible
  (`countComprehensibleSentences`: #38's `judgeSentence` with no word fixed,
  over the learner's `knownWordIds`); reviews per day for the last 30 days and
  the streak (`review-days.ts`, UTC days like the daily new-word limit).
- **Sentence index** (`PayloadSentenceIndex`): one plain query over every
  published, active example and reading sentence with token links, keeping
  only each token's word, one shared token object per word; cached per
  process for 5 minutes (`CachedSentenceIndex`), like the grammar index.
- **Progress snapshots** (collection `progress-snapshots`): one row per
  learner and UTC day with the day's coverage (seen and learnt, spoken and
  written) and vocabulary by stage. No scheduler exists, so rows are written
  lazily: `getProgress` keeps today's row before reading the history, and
  `getLearnerState` (word pages with comprehensible input on, batch and
  grammar pages, the review page) keeps it after the response (`after()`),
  so it costs the page nothing. Writes are optimistic, ordered by the row's
  own version (`SnapshotKeeper`): the day's row revision (Postgres `xmin`) is
  read before the learner state, and the write (`INSERT … ON CONFLICT DO
  NOTHING` for a new day, else `UPDATE … WHERE xmin = <revision>`) lands only
  if no other request wrote in between; otherwise the state is read again and
  the write retried (at most five attempts). Every write that lands was made
  from a state read after the write before it, so overlapping requests and
  deferred writes never take the history back. No lock: a lock would hold a
  pool connection while the state reads need others. Days without activity have no row; the coverage history (last 90
  days) carries the last value forward, starting from the latest row before
  the window. A learner reads only their own rows and writes none through the
  API; they are deleted with the learner.
- **Page** (`progress-page-content.tsx`): server-rendered; each chart (the
  coverage history's lines, the reviews' bars) is decorative and repeated as
  a table in a `<details>`, so the page reads without the charts and without
  JavaScript.

### Shadowing (#87)

`/[locale]/shadowing` plays recorded sentences for the learner to repeat. All of it is in `src/features/shadowing`.

- **The session is a pure state machine** (`session.ts`): an event in, the next state out, and `effectOf` says what is
  to be played, waited for or recorded in a state. Each new thing to do has a number (`run`); news that carries an older
  one is ignored, so a late `ended` or a microphone allowed too late changes nothing.
- **The player** (`player.ts`) carries it out with one audio element, a clock and a recorder, all passed in. The
  learner's attempt is an object URL inside it and nowhere else: it is revoked with the sentence, when another
  replaces it and when the learner leaves. `browser-recorder.ts` stops the microphone's tracks after every attempt
  and lets go of its sound.
- **The choice** (`choice.ts`) is pure too. One query reads every published, active sentence with a recording (about
  5,800 in the full import: a full read, no limit to get wrong), then the sentences are chosen in memory: a learner's
  current batch first, then what `judgeSentence` calls comprehensible; a visitor's batches 1 to their current one. Each
  German text once (`sentenceIdentity`), in each group new ones before those shadowed already, hidden words left out.
- **Shadowed Sentences** (`collections/ShadowedSentences.ts`): one document per learner, German text and UTC day,
  written by the server with `INSERT … ON CONFLICT`. The learner comes from the session, the day from the server's
  clock, and the sentence must be one a session can have. The progress view counts them per day. The answer names the
  record, and a rating goes to that record: it only changes one the learner has and never makes one, so a rating after
  midnight UTC counts no second day. A rating given before the sentence is kept waits for that (`use-kept-sentences.ts`).
- **The microphone** is open to this page alone (`recordingPages` in the security headers). A browser takes that from
  the page it loads, not from one `Link` moves to, so every link to it is a `ShadowingLink`, a plain `<a>`.

### Voice samples (#133)

`/[locale]/exams/dtz-b1/voice-samples` guides a learner through three recordings to test speech recognition with. All of it is
in `src/features/voice-samples`.

- **Who**: `access.ts` says whose account has the page (the DTZ). For everybody else it is the normal not-found
  page, and the sound answers 404. Admins get the sound too, by its address. When an admin switches the feature off, the
  page stays with the list and Delete as long as the account has samples: deleting needs only their learner.
- **The agreement** is stored with the time it was given, and stands as long as there are samples. Deleting the last one
  withdraws it, and the page asks again. The server refuses a sample without either (`not-agreed`), so a second tab that
  is still open can't go on with the old agreement: it keeps the recording and asks.
- **The recorder is shadowing's** (`BrowserRecorder`). `use-recording.ts` adds the limit of two minutes, the time really
  recorded (not while the device sleeps), and a wake lock, so the phone's screen stays on while the learner speaks. It
  stops when the page goes out of view, as with a call: what was recorded until then can be sent.
- **Upload and sound are routes of the page** (`audio/route.ts`, `audio/[sample]/route.ts`), not under `/api`, which
  public hosts don't answer, and not a server action, which takes 1 MB. The body is the sound alone; its size is in the
  address too, as Next.js cuts a body above 10 MB on its way through the proxy without a word. The sound is sent in the
  parts a browser asks for (`Range`), which iPhones need.
- **One upload at a time for each account**; the next one gets a 429. This limits the files, rows and work a script can
  cause on the server, not its memory: Next.js has read up to 10 MB before the route runs. Limiting that is up to the
  reverse proxy.
- **The type is what the first bytes say**: WebM, Ogg or MP4. The length is the browser's word; 10 MB is the hard limit.
- **Files and rows**: the sound is in `MEDIA_DIR/voice-samples` under a random name, everything else in
  `collections/VoiceSamples.ts`. The file is written first and the row deleted last. `deletedAt` says that a sample is
  gone for everybody while its file is still there.
- **Cleaning up** (`instrumentation.ts`, `clean-up.ts`): when the server starts and every hour it removes samples older
  than 30 days, deleted ones whose file is still there, and files without a row, such as a deleted account can leave.
- **The image route can't reach the folder**: Payload serves files in folders below an upload folder, so the images
  refuse every file name with a slash in it.
- **The microphone** follows the page the browser loaded. After signing in, the app moves here without loading;
  `use-own-policy.ts` notices and loads the page again.

## i18n approach

The public UI is bilingual from the first public UI phase.

- Public routes use locale prefixes: `/en` and `/bn`.
- `/` resolves the `NEXT_LOCALE` cookie first, then a matching English or Bangla
  browser language, and otherwise redirects to `/en`.
- Payload admin remains outside locale routing at `/admin`.
- The root proxy excludes `/admin`, `/api`, framework internals, and static files
  from locale handling.
- `src/features/i18n/` holds locale configuration, navigation wrappers, message
  loading, support-language preferences, and helper types. UI catalogs live in
  `messages/en.json` and `messages/bn.json` and must keep the same key structure.
- Content collections use separate fields for German source content (`de`), English learner explanations (`en`), and Bangla learner explanations (`bn`).
- UI locale is separate from learning support mode:
  - `uiLocale`: `en` or `bn`
  - `supportMode`: `en`, `bn`, or `both`
- German content remains visible as the learning target regardless of UI locale or support mode.
- English learner content is required for publishing.
- Bangla learner content can be entered from the first CMS phase, but public display is gated by Bangla review state.
- If Bangla content is missing or unapproved, public pages show approved English fallback.
- Anonymous support mode is stored in the one-year
  `vashabid_support_mode` cookie. A missing or invalid value defaults to the
  current UI locale; an explicit value remains independent when UI locale
  changes.

## Seed strategy

Seed data lives in `src/lib/payload/seed/`:

- **Data files:** `src/lib/payload/seed/data/` — TypeScript arrays of seed documents.
- **Seeders:** One file per collection (`seedTopicTags.ts`, `seedScenarios.ts`, etc.; words and grammar topics come from `seedFixtureWords.ts`).
- **Orchestrator:** `src/lib/payload/seed/seed.ts` — Runs collection seeders through Payload's Local API.
- **Execution:** Run `pnpm seed`; the command loads optional `.env` and `.env.local` files on host development while respecting injected dev-container variables.
- **Safety:** Seeders upsert canonical records by stable keys such as `slug`, compare before writing, preserve unrelated records, and must be safe to rerun.
- **Relationships:** Seed parent records before children and resolve stored relationship IDs from the first pass.
- **Words:** the **seed fixture** — batch 1 of the pinned Wörter release (ranks
  1–100), checked in at `src/lib/worter-import/fixture/` as a prepared bundle and
  loaded by `seedFixtureWords` through the Wörter import's own `load`, so CI
  never needs the Wörter database. Regenerate it with `pnpm import:worter:fixture`,
  after any change to the token linker too: its `form-lookup.json` records the
  forms the fixture's sentences asked Wörter's form lookup for, so a test runs
  the current linker over them and checks the fixture's agreement figures.
  The ten hand-written seed words of phases 6–16 are gone; loading deletes them
  by their fixed slugs (only while they carry no import key).
- **Grammar topics:** also from the seed fixture: every A1 topic and relative
  clauses (B1), each with the topics it builds on (32 topics). The eight
  hand-written seed topics of phase 12 are gone (#30). `seedGrammarTopicLinks`
  adds what Vashabid itself keeps on a topic and Wörter has no counterpart for
  (related words, topic tags), carried over from the old seed topics; those
  fields are not imported, so the topics stay unedited. The fixture carries
  the exercises of these topics too (867, every type and both gradings).
- **Topic tags:** 5 topic tags.

Phase 5 supplies the five topic tags. Phase 6 extended the same orchestrator with
hand-written words; issue #17 replaced them with the seed fixture, and #30 the
phase 12 grammar topics. Phase 13 adds eight scenarios last, because they
reference topic tags, words, and grammar topics by slug (Wörter's topic ids
since #30); one scenario keeps Bangla unapproved so public fallback and search
gating stay exercised. A seed scenario or topic link keeps only the word links
whose slug exists among the fixture words, and the seed prints each dropped
link. The imported grammar topics have no Bangla yet, so grammar's Bangla
gating is covered by unit tests only.

## Wörter import

`src/lib/worter-import/` brings Wörter's content into Vashabid (spec #15,
ADR 0002, 0003, 0005, 0006, 0007) behind two interfaces:

- **prepare** (`prepareBundle`): a Wörter database → a **prepared bundle**. It
  opens the database with Node's built-in `node:sqlite` in read-only mode and
  touches neither Payload nor the network. A bundle is a directory with
  `manifest.json` (Wörter version, source SHA-256, rows per collection) and one
  `<collection>.json` per target collection (`bundle-files.ts`). Slugs are
  derived here from the headword (`der-mann`, German letters spelt out); of two
  words with one headword the more frequent keeps the plain slug and the other
  gets its word type appended (`sein-article-determiner`).
- **load** (`loadBundle`): bundle + Payload → an **import run**. The commands
  go through `importWorter` (prepare, write the bundle, load) and
  `loadPreparedBundle` (read a bundle, load) in `import-worter.ts`, which time
  the phases before the load and record them on the run. It writes
  through the Local API with `overrideAccess: true` and
  `context: { worterImport: true }`; the publication check skips that flag,
  because imported content counts as reviewed (ADR 0005). Each collection has
  one loader keyed by its **import key** (words: lemma + word type), and the
  loader keeps the map import key → Payload id for later loaders' relations.
  After each collection a count check compares the bundle with what is stored.
  Every run is recorded in the read-only `import-runs` collection: its status
  (a load that throws part-way records a `failed` run with the error, then
  rethrows), how long each phase took (prepare, writing or reading the bundle
  files, the load), counts per collection (in bundle, loaded, created, updated,
  archived, untouched, conflicts, and how long the collection took), every import conflict with its document and
  the conflict, the archived documents (edited ones marked) and the warnings
  (what did not come in cleanly). The three lists are JSON fields: an array field writes all its rows in one INSERT, which
  fails past Postgres's 65,535 bind parameters (about 9,000 entries); a JSON
  value saves at any size. Each listed document is filterable in its own
  collection ("Archived by the import", the import conflicts list).
- **Subset bundles**: the seed fixture's manifest says `subset: true` (prepare
  sets it whenever any option narrows Wörter: `narrowsWorter`). Content missing from a subset
  says nothing about Wörter, so its load archives nothing; a real import does.
  Two guards keep a broken bundle from archiving a whole collection: prepare
  refuses an empty narrowing option, and load refuses a full bundle that holds
  nothing for a collection the database has active imported documents of.
  A subset's links (token links, a phrase's words, a mistake's words, a false
  friend's word) resolve against every stored imported document, not only the
  subset's own (#42): over a full import the seed then links the words the
  fixture leaves out as the full import did, and leaves those documents
  untouched instead of rewriting them on every deploy.

A later content issue adds a collection by adding one key to
`PreparedCollections`, one reader in prepare and one `ImportedCollection`
declaration whose loader is `loadImportedCollection`.

**Grammar topics** (#30; `prepare-grammar-topics.ts`, `grammar-explanations.ts`,
`grammar-topics.ts`). Import key and locked slug: Wörter's topic id
(`accusative`). Imported fields: learning order, CEFR level, category, English
and German title, summary, Wörter's rule name, links (title and URL; Wörter's
source names left out), the explanations and the prerequisites; the first batch
and the share of sentences are measured figures, read-only in the admin.
Explanations (`grammar_explanations.text_md`, in their order; their title,
link and license are their credit, see Text credits) are converted from
Markdown to Lexical rich text in prepare with Payload's
`convertMarkdownToLexical` and the grammar explanation editor's own features
(the learner features plus tables), sanitised without a Payload config. An
explanation whose tables come out with other rows than the Markdown has, or
that keeps Markdown as text (Wörter has 12, all emphasis that never closes), is
kept and listed as a warning on the import run (`warnings`, also printed).
Prerequisites are relationships: prepare puts every topic after the topics it
builds on (a missing prerequisite or a cycle stops prepare), so the load links
them when it creates each topic, one write per topic; they are written and
fingerprinted as the stored ids of the topics they point at. Grammar topics
have a `lifecycleStatus` like words, and public reads need it active.

**Grammar exercises** (#32; `prepare-grammar-exercises.ts`,
`grammar-exercises.ts`, `collections/GrammarExercises.ts`). Import key: Wörter's
set id and the exercise's position in it (`cas_03_01_fib:0`). Imported fields:
the topic (a relationship, written and fingerprinted as the topic's stored id,
so grammar topics load first), set, order (the place among the topic's
exercises: sets in Wörter's order, by their first row, then by position), type
(fill-in, multiple choice, drag text, mark words), grading (exact or model
answer), CEFR level, instructions, prompt, answers and options, and its credit (see
Text credits). Answers are rows: one per
blank (fill-in, drag text) with its alternatives (Wörter's `a|b`), one row for a
multiple choice (the right option, other right options as alternatives), each
word to mark in the prompt's order. An unknown type or grading, or an exercise
that cannot be played (blanks and answers that don't pair up, a right option
missing from the options, words to mark not in the prompt in order, a model
answer on anything but a fill-in), stops
prepare; the collection refuses the same on save (`exerciseProblems`, shared by
prepare, the collection and the player in `src/features/grammar/exercises/model.ts`).
The seed fixture has the exercises of its 32 topics (867, every type).

**Reading pool** (#34; `reading-pool.ts`, `collections/ReadingPool.ts`). Import
key: Wörter's id of the sentence. Imported fields: batch, order, German
sentence, English translation, kind (from Wörter's source, as examples map it:
Tatoeba → learner sentence, OpenSubtitles → film and TV line; an unknown source
stops prepare), recording link, token links (made in prepare with the same
linker and form lookup as examples) and the i+1 figures, read-only: all the
words' highest batch (`max_batch`, the grammar examples' figure: a reading
sentence has no own word), the new words (how many of its words are its
batch's) and the unknown words. `source_id` and `source_url` stay in Wörter;
the recording's credit is imported (see Recording credits). An editor's save relinks the
sentence and rescores it when the sentence or its batch changes, with #24's
hook (`createRelinkHook`, shared with examples). Batch → sentences is one query
on the `(batch, order)` index. The seed fixture holds batch 1's and batch 10's
sentences (`readingBatches`).

**Recording credits** (#54, ADR 0006; `recording-credit.ts`,
`collections/examples/recording-credit-fields.ts`, `src/features/recordings/`).
Examples (of words and of grammar topics) and reading sentences with a recording
store its speaker, license and attribution link beside `recordingUrl`
(`recordingSpeaker`, `recordingLicense`, `recordingAttributionUrl`), from
Wörter's `audio_by`, `audio_license` and `audio_attribution_url`. Where Wörter
has no attribution link, prepare writes the speaker's Tatoeba profile. Each
field is fingerprinted only where it holds something, so a sentence without a
recording keeps the fingerprint it had before #54. Repositories that read a recording
select `sentenceRecordingSelect`, view models spread `toSentenceRecording`
(`recordingUrl` with `recordingCredit`), and the page puts `RecordingCredit` next to the
player: whatever plays a sentence recording uses the three together. A license
links to its deed (`licenseDeed`); an unknown one is plain
text. Wörter has no credit for word recordings: `commonsFilePage` works out the
Wikimedia Commons file page from the recording link (nothing is stored), and
`CommonsCredit` links to it; a link of another shape has no page. Before any commercial use the
CC BY-NC recordings must be removed or cleared (ADR 0006).

**Sources** (#97, ADR 0007; `sources.ts`, `source-texts.ts`,
`collections/Sources.ts`, `src/features/sources/`). Every outside source of
Wörter's `sources` table: name, link, license, attribution and order. Wörter's
own texts are left out by rule (no link, and the license says they are its own).
Import key: the name as a slug without dates, versions and years, so a newer
download of a source keeps its key; a renamed source is a new one, and the old
one is archived and leaves the page. Wörter's license and attribution texts hold
notes about its tables and files: those texts are written by hand in
`source-texts.ts`, keyed by Wörter's exact text; a new text of that kind loses
its brackets, or is left out when that is not enough. A page that moved since
Wörter noted it is corrected there too (`MOVED_PAGES`). The sources page
(`/sources`, linked in the footer) shows each source with what Vashabid uses it
for, in both languages, from the messages `Sources.uses.<import key>`; a source
without one gets `Sources.generalUse`. When Wörter adds a source: regenerate the
fixture, write its description in `en.json` and `bn.json` and add it to
`fixture/LICENSE.md` (tests fail until both are done).

**Text credits** (#97, ADR 0007; `source-credits.ts`,
`collections/source-credit-fields.ts`, `src/features/credits/`). A grammar
explanation stores `sourceTitle`, `sourceUrl` and `sourceLicense`, an exercise
`sourceAuthor`, `sourceUrl` and `sourceLicense`; one of Wörter's own has none.
They are fingerprinted only where they hold something, as the recording credits
are. The credit stands under the explanation's text and at the foot of the
exercise player. A gap-fill made from a Tatoeba sentence links to that sentence's
page, which shows the answer, so the link appears only once the exercise is
answered. `licenseParts` (`src/lib/content/licenses.ts`) links every license a
text names to its canonical deed, and every address to itself; recordings use it
too.

**Graded-input links** (#34; `graded-input-links.ts`,
`collections/GradedInputLinks.ts`). Import key: Wörter's text id
(`dw-nicos-weg-a1`). Imported fields: name, publisher, link, CEFR range, level
by, kinds (several, Wörter's comma list), transcript, free, account,
maintained, description, license note, terms link, checked date (stored at noon
UTC, fingerprinted by the day) and the batches it fits (from, until). A value
outside Wörter's known sets stops prepare. Links and terms links must be web
links (`http:`/`https:`), on save and again on the page. Every link is in the
seed fixture.

**Phrases** (#26; `phrases.ts`, `collections/Phrases.ts`). Import key: the
phrase text (unique in Wörter; a duplicate stops prepare). Imported fields:
phrase, variants, English terms, German note, type and all types (Wörter's
values in kebab-case: expression, fixed phrase, idiom, proverb, greeting,
saying, phrase), usage labels (Vashabid's word labels; Wörter uses outdated,
regional and historical), the example (German, English, kind as examples map
sources, with `wiktionary-de` a dictionary example, and the source's sentence
id), the words it contains (`phrase_words`, in the words' rank order, each
with Wörter's headword flag: the word the phrase is filed under) and the
measured figures, read-only: Wörter's frequency rank (`sort`, indexed: the
phrase list's order), the Tatoeba count, the Leipzig news frequency and the
unit counted, and the match kind. An unknown type, match or usage label stops
prepare. Wörter's `sources` (the dictionaries) and id stay out. The slug is
the phrase text with German letters spelt out and other accents dropped, cut
at a hyphen past 80 characters; the more frequent of two phrases keeps the
plain slug, the next gets `-2`. Load links the words the bundle holds by
stored id and leaves the others out (a subset over a database without
them), so a word a later import brings updates the phrases that contain it. A word page's phrases are one
query on the indexed array column `phrases_words.word_id`
(`'words.word': { equals: id }`), sorted by the rank, 10 shown; the phrase
list takes the same query for `?word=<slug>`. The seed fixture holds the
phrases whose words it all holds (856) and the extra phrases it names
(`extraPhrases`: *es tut mir leid*, whose *leidtun* it lacks).

**Grammar mistakes** (#33; `grammar-mistakes.ts`, `collections/GrammarMistakes.ts`).
Import key: Wörter's id (`grammar_mistakes.id`). Imported fields: source
(LanguageTool or Wörter), rule id, category, title, German and English
message, wrong (the wrong part in `[brackets]`), correction, correct (for
LanguageTool rules an example of the rule, for Wörter's own the sentence
corrected), link (https only: Wörter's one `http:` link is left out),
learner-relevant flag, relevance (Wörter's 11 values; an unknown one stops
prepare), the grammar topic, and the right and confused words of
`grammar_mistake_words` as two `hasMany` relationships to Words
(`words.right`, `words.confused`). Topic and words are written and
fingerprinted as stored ids; one the bundle doesn't hold is left out (a
subset), so a later import that brings it updates the mistake. A topic page
reads its learner-relevant mistakes on the indexed `topic` column; a word page
reads the mistakes whose right or confused words hold it
(`grammar_mistakes_rels.words_id`, indexed) and groups them by the other word.
A subset keeps the mistakes of its topics and those whose words it all holds.

**Learner errors** (#33; `learner-errors.ts`, `collections/LearnerErrors.ts`).
One document per error type (import key: Wörter's `error_type`, `G_Art`):
description, grammar topic, `levels` (per CEFR level: texts, words, errors,
errors per 100 words; measured figures, read-only, written only by the import)
and `examples` (learner sentence with `[brackets]`, corrected sentence, level,
Wörter's text id, which can be empty, and grammar topic). The levels and
examples are array rows, fingerprinted as plain values without their row ids.
A topic page finds its learner sentences through the indexed array column
`learner_errors_examples.topic_id` and shows them by level, each with its
error type's rate at that level. An unknown level or topic, a level given
twice, or an example of an error type without figures stops prepare. Every
learner error is in a subset.

**False friends** (#33; `false-friends.ts`, `collections/FalseFriends.ts`).
Import key: the German word (unique in Wörter; a duplicate stops prepare).
Imported fields: German, what it means, what it doesn't mean, the English
word's German, an example, and the list word it is: the most frequent word
whose lemma is exactly the German (72 of 88; *Lokal* is the noun, not
*lokal*). The false friends page (`/[locale]/false-friends`, linked from the
word list) lists them all in German alphabetical order, Wörter's `a|b`
alternatives as `a / b`. Every false friend is in a subset.

**Main phrase** (#26; `main-phrases.ts`, `collections/words/main-phrase.ts`).
Wörter's `words.main_phrase` / `main_phrase_en` (18 words) as the word's
`mainPhrase` group (phrase, English), an imported field. A word without one
projects to nothing in `importedValues`, so the fingerprints stored before
#26 hold; the 18 words with one are updated by the next import. The word page
shows it as its headline, linked to the phrase page when a published phrase
has that text (11 of the 18 do).

**Seed content replacement** (`seed-replacement.ts`, `loadReplacingSeedContent`,
used by the import commands and the seed). Before the load it reads every
scenario's links to the old seed words and grammar topics by slug (deleting the
old seed words drops their links); after it, words are relinked by headword
slug and grammar topics through a fixed one-off mapping from the old German
slugs to Wörter's topic ids (`perfekt-mit-haben-und-sein` → `perfekt-haben`,
`perfekt-sein`). A link that finds no match is dropped and listed on the run;
the old seed grammar topics (their fixed slugs, no import key) are then deleted.
Only scenarios that linked to old seed documents are written, each decided on a
fresh copy read right before the write, so a link an editor adds during the run
stays. A scenario with a pending draft keeps it a draft: the draft is relinked
as a draft and the published version through the database adapter
(`payload.db.updateOne`), because a Local API update publishes the latest draft.
`loadBundle` takes an `afterLoad` step for this, whose warnings the run lists.

**Re-imports** (ADR 0001, `update-rules.ts`). The rules are built once, for any
imported collection. A collection takes part by declaring an
`ImportedCollection` (`imported-collection.ts`; words: `words.ts`): its create
data, its update data (the imported fields only: never Bangla, explanations or
the locked slug) and `importedValues`, which reads the imported fields back from
a stored document as plain values (no row ids, absent as `null`). It adds the
bookkeeping fields (`createImportBookkeepingFields`: `importFingerprint`,
`importFingerprintFields`, `edited`, `openImportConflict`, `archivedByImport`, read-only and hidden from
the public API) and the save hook `createEditedFlagHook`.

- **Fingerprint**: SHA-256 of the canonical (key-sorted) serialisation of
  `importedValues`, stored on create and on every update. jsonb does not keep
  key order, so the serialisation sorts keys; a value read back from Postgres
  hashes the same as the value written. Next to it the import stores the
  fields it covers (`importFingerprintFields`: the paths of `importedValues`,
  a group's fields one by one, `measures.frequency`).
- **Fingerprinted fields** (#61): values *match* a fingerprint when they hash
  to it over the fields it covers and every field it doesn't cover is empty
  (null, '', false, [], an all-empty group). Both checks use it: edited = the
  document's own values don't match; changed = Wörter's incoming values don't.
  So a field a later issue adds to `importedValues` makes no stored document
  edited: Wörter's values for it make the document changed, it is updated and
  re-fingerprinted over the new fields (a new field Wörter leaves empty
  changes nothing), and an editor who fills the new field before the next
  import has edited the document. Fingerprints stored before #61 recorded no
  fields: they cover one of the collection's `fieldsBeforeRecording` (words:
  #18's fields, then with #27's `measures`) or its current fields; the import
  records the fields at the document's next write. A removed field is not
  covered: removing one would make every document edited.
- **Edited document**: the latest version's imported fields no longer hash to
  the fingerprint, or the latest version is an unpublished draft. The second
  part matters because a Payload update merges onto the latest version and
  publishes it: the import must never publish an editor's draft. The import
  reads with `draft: true`; the save hook keeps the stored `edited` flag current
  for the admin list filter.
- **Rules**: new → created and published (one version row). Unedited and
  changed → updated, with a version row and a fresh fingerprint. Unedited and
  unchanged → untouched (no write). Edited and changed (incoming fingerprint ≠
  stored) → an **import conflict**: the document is left as it is, flagged
  `openImportConflict`, and an `import-conflicts` document keeps the incoming
  values (ready to apply as they are) and their fingerprint for the conflict
  actions of #19. Edited and unchanged → untouched. Missing from the bundle →
  archived (`lifecycleStatus`, `archivedByImport`), edited or not, never
  deleted; an admin-archived document is left alone. An import-archived
  document that comes back is restored to active, then the same rules.
- **Conflicts** are per document. A repeat import with the same incoming values
  writes nothing; newer incoming values replace those on the open conflict. A
  conflict that no longer applies (the editor undid the edit, Wörter went back
  to the values last imported, or dropped the document) is `withdrawn`.
- **Drafts**: every write on a document with an unpublished draft (the conflict
  flag, archiving, restoring) goes onto the draft (`draft: true`), so it lands
  when the draft is published.
- **Before fingerprints**: a document imported without one (by #17's import)
  counts as edited (the save hook, the archive list and the migration agree);
  an import gives it its fingerprint when it still matches Wörter.
- **Relations between imported collections**: `bundleCollections` is in load
  order (`gender-rules` before `words`). `createData` and `updateData` get the
  import key → id maps of the collections already loaded (`ImportReferences`),
  so a prepared row names its relation by import key (a noun's gender rule by
  its ending) and the loader writes the id.
- **Growing the imported fields**: a collection that adds imported fields
  projects them in `importedValues` only when they hold something
  (`word-forms.ts`, `unlessEmpty`; #22's meanings the same way). A document imported before the fields
  existed then still hashes to its stored fingerprint, stays unedited, and gets
  the new values as an ordinary update instead of a conflict.
- **A run lists only collections with something to report**: nothing in the
  bundle and nothing stored gives no counts row.
- **Content Wörter only seeds** (#28): the outside link templates global
  (`outside-links`) takes no part in the rules. The import fills it from
  Wörter's `link_templates` only while it holds no template (counted created)
  and otherwise leaves it (counted untouched); editors own it from then on.
- **Fresh copy before each write**: the rules are a pure `decide` step; before
  any write the loader re-reads the document's latest version and decides
  again, so an edit or draft saved during a run is never overwritten or
  published. Titles in the run fall back to the import key.
- **Conflict actions** (#19, `conflict-actions.ts`): on an open import
  conflict, an active editor or admin can **take Wörter's version** or **keep
  mine**, from the conflicted document's form or the conflict's own page
  (`POST /api/import-conflicts/:id/take|keep` with the body
  `{ incomingFingerprint }` of the values shown, one transaction; 403 for
  anyone else, 409 for a conflict no longer open or whose incoming values an
  import replaced since the page was loaded).
- **One lock per document** (`conflict-lock.ts`): everything that decides on
  an imported document's import state takes
  `pg_advisory_xact_lock(hashtext('<collection>:<id>'))` (a global: its
  slug) in its transaction before it reads what it decides on: the conflict
  actions (then the conflict's row, `FOR UPDATE`), every save of an existing
  imported document (the edited-flag hook, drafts and restores included,
  which then keeps the import bookkeeping as the document has it under the
  lock), and the import for each document it writes (`withDocumentLock`: its
  own transaction, re-reading the latest version and the open conflict and
  deciding again). A document the import leaves untouched costs no lock. So
  a keep or take is never undone by an import that read the conflict
  earlier, an action's draft-or-published write follows the latest version,
  and the conflict record and the document's flags agree. Every Local API
  call inside a locked section passes its `req`; one outside it would wait
  for the lock its own caller holds. Take writes the incoming
  values exactly as the import writes them on an unedited document
  (`incomingWrite`, shared with `decide`): a new version, a fresh
  fingerprint, not edited; the same import then leaves it untouched. Keep
  writes only the incoming fingerprint (and its fields): the document stays
  edited, the same Wörter values are untouched next time, a later change is a
  new conflict. Both clear the flag and close the conflict (`taken`/`kept`,
  with `resolvedBy` and `resolvedAt`). A document with an unpublished draft
  gets the write on its draft, like the import's own writes; editors only
  save drafts, so an editor's take waits for an admin to publish. The rules
  of every collection are in one registry (`imported-rules.ts`); an imported
  global with rules (the CEFR milestones) gets a conflict document too (no
  document link), resolved the same way.
- **Conflicts in the admin** (`collections/import-conflict-admin.ts`, applied
  once in `payload.config.ts`): every imported collection gets a UI field
  above its fields (`ImportConflictBanner`, a server component) that shows
  the open conflict with what Wörter would change, field by field
  (`conflictChanges`: groups and list rows followed to the changed field,
  rich text as text, at most 50 rows), and the two actions; the list marks
  `Edited` and `Import conflict` (`ImportMarkCell`), the conflict column next
  to the title. The Import Conflicts list links each document; a conflict's
  page shows the same panel.
- **Restoring a version** keeps the fields the user may not write (the import
  key, the fingerprint, measured figures) as the document has them now:
  Payload's `restoreVersion` strips them from the old version's data, so the
  restored version had lost its import key and the next import no longer
  found it. A version restored as a draft counts as edited (`?draft=true`).
- **Import-only fields in groups and rows** (`collections/nested-fields-kept.ts`,
  applied to every collection and global in `payload.config.ts`): an update
  that leaves out an array gets Payload's stored rows only shallowly copied,
  so field access deleted an import-only field in a row's group (an
  example's `words`) from the stored document too and the update saved it
  empty. Every array or group holding such a nested field deep-copies its
  value in a field `beforeValidate` hook first.

**Source.** `release.ts` pins the Wörter `db-*` release and the SHA-256 of its
`worter.db.gz`. `resolveWorterDatabase` downloads it once through the GitHub API
(Wörter is private: `GITHUB_TOKEN`, else the `gh auth token` of a signed-in
GitHub CLI) into `.worter-import/downloads/`, checks the hash and stops on a
mismatch. `WORTER_DB_PATH` points at a local Wörter database instead: no
download, no hash check, version `local:<sha-prefix>`.

**Versions.** Words have drafts, and Payload reads the admin list and every
`draft: true` query from the versions table, so a word with no version row
would vanish from the admin. The first import therefore creates each word once,
published, and never updates it: Payload writes the one version row its drafts
need and no history. A re-import writes a version row only for a document it
changes (an update, archiving, restoring, raising a conflict's flag).

**Commands** (bundles go to the git-ignored `.worter-import/bundle` by default):

```bash
pnpm import:worter                        # prepare + load
pnpm import:worter:prepare [--out <dir>]  # prepare only
pnpm import:worter:load <bundle>          # load a prepared bundle
pnpm import:worter:fixture                # regenerate the seed fixture (batch 1 + a few words and their phrases, A1 grammar + relative clauses with their mistakes, schon/schön, all learner errors and false friends)
```

Running the import on staging and production (backup, order, expected
durations, verifying the run, re-running after a failure) is in the runbook
[`docs/runbooks/worter-import.md`](runbooks/worter-import.md), with the measured
durations of a full and a repeat import.

Rich text is stored as `jsonb`, which does not preserve key order. Seed
comparisons must therefore serialize rich-text values with sorted keys;
a plain `JSON.stringify` comparison reports drift on every run and breaks
idempotence.

Phase 16 adds `seedUsers`, which runs **first** because an admin has to exist
before anything else and nothing reachable over HTTP can create one. It matches
by email and, unlike the content seeders, never rewrites an existing account's
password — a rerun restores role and status without undoing a credential
somebody changed. The admin's email and password come from `SEED_ADMIN_EMAIL`
and `SEED_ADMIN_PASSWORD`; the development defaults are published in this
repository, so the seeder **refuses to create an admin with one when
`NODE_ENV=production`** rather than quietly planting an account anybody could
sign into. The learner fixture, which exists so the browser suite has real
credentials, is skipped in production entirely.

`seedUsers` is the one place `overrideAccess: true` is correct, and it also
passes `context: { vashabidSeed: true }`. `forceLearnerDefaults` reads that flag
and steps aside — otherwise the hook would demote the very admin the seeder
exists to create. The flag cannot be forged, because `createPayloadRequest`
hardcodes `context: {}` for every REST request.

## Exam content

Exam practice (#51) starts with its content: the exam tasks of the DTZ, private and imported (#132, ADR 0008). Its pages
are the exam area, below.

- **The exam bundle** is a private folder: `tasks/`, `forms/` and `photos/`. Its format is described for authors in
  [`docs/exam-bundle.md`](exam-bundle.md) and checked by the zod schema `src/lib/exam-import/schema.ts`, one strict shape
  per part of the exam. `src/features/exam/parts.ts` holds the parts in order, the tasks per form and the usual text
  lengths in one table. `src/lib/exam-import/example/` is a small invented bundle: the document's examples (a test keeps
  them equal), the seed's content and the tests' fixture.
- **The checker** (`bundle.ts`, `warnings.ts`; `pnpm exam:check <folder>`) reads the folder without a database. Errors
  (form) name the file and the field and stop the import; warnings (length, right answers in one place, duplicates) don't.
- **The import** (`load.ts`; `pnpm import:exam <folder>`) checks first, then uploads the photos, then loads the tasks and
  the forms through `loadImportedCollection`, the re-import rules of the Wörter import. `imported-slugs.ts` lists the
  exam's two collections beside Wörter's, so that the conflict actions and the admin's conflict view work for them too. The
  conflict's version is a hash of the bundle. There is no import run for it: the command prints what it did,
  with the retired documents that are still published because of a draft. An advisory lock lets one exam import run at a
  time. A photo becomes one `media` document, recognised by a hash of its file, description and credit in the file name.
- **Collections** `exam-tasks` (every part in one collection; the admin shows the fields of the chosen part) and
  `exam-forms`. A task reads back as its file (`taskOfDocument`): the fingerprint covers that, and publishing in the admin
  checks it with the same schema.
- **Reading.** Only editors and admins read the collections through the API. The site uses `ExamService`
  (`src/features/exam/service.ts`): `getTask` and `getForm` return types without right answers, explanations,
  transcript and title, and don't ask the database for them; `getForm` says `incomplete` and gives no tasks when a part
  misses some or a task is retired or unpublished, because the levels only hold for a whole exam.
  `getTaskWithAnswers` returns everything, for grading and for a learner who has answered.
  The service asks nobody who they are: a page or an action that uses it starts with `requireExam(key)`.
- **Scoring** (`src/features/exam/scoring.ts`) is pure: answers → points → a level for each level area → overall result, by § 10
  IntTestV as in force since 1 November 2026. It also takes points a person types in.

## Exam area

The learner pages of exam practice (#136): `/exams/dtz-b1` (Today), `/exams/dtz-b1/practise`, `/exams/dtz-b1/practise/speaking/<task>`,
`/exams/dtz-b1/practise/reading/<task>` with `/exams/dtz-b1/practise/reading/attempt/<attempt>` (#139), `/exams/dtz-b1/practise/writing/<task>` (#140) and `/exams/dtz-b1/results`, in `src/features/exam-area/`. "Words" leads to the review the site already has.

- **Access.** Every page, its `generateMetadata` and every action starts with `requireExam(key)`, because a layout
  does not guard an action. `access.test.ts` finds the pages, routes and action files by itself and calls each one without
  the exam, so a new one that forgets it fails. One page opens without it: the voice samples, for an account that still has
  some to delete. `landingPage` in `src/features/exams/start-page.ts` decides where signing in and the first questions lead.
- **Days** (`days.ts`) are those of `Europe/Berlin`, where the exam is, stored as midnight UTC of that date. The review
  keeps its UTC day.
- **The plan for the day** (`plan.ts`) is pure: what there is to do (`DayBasis`), the day and the minutes give the same
  plan every time. `today.server.ts` asks the review, the grammar path, the reading pool, shadowing, the speaking tasks, `item-tasks/` and the letter tasks. The first
  visit of a day stores that basis in the exam profile, so the plan stays while its entries get done. Later visits replace
  only what is gone. The profile also keeps what the plan has `shown`, in that order: what arrives later only gets free
  time. What was ticked stays with any time, also after the tick is taken back. The next day's plan overwrites all this, so
  nothing piles up. Cards are counted as the review page counts them, but until the day ends (`endOfSiteDay`). The entry
  says when the next ones come if the review page has none right now (`ReviewService.nextCardsAt`).
- **Speaking for two** (`speaking/`). `run.ts` is a pure state machine: steps, who is A and B, and a clock that takes the
  time as a parameter. The screen adds the ticking and, where the browser has it, the wake lock. Whatever
  comes onto the page gets the focus and is in view (`use-arrival.ts`). Possible answers
  are fetched by an action only when somebody asks. Names and speech never leave the browser; finishing stores the task and the day.
- **Tasks with exam items** (`item-tasks/`, #139) knows nothing of reading, so that listening and whole exams can use it.
  - `ItemTaskService` begins an attempt, keeps answers as they are given, and checks them. What it returns before
    checking has no right answer, explanation or title; a Postgres test looks for every one of them, and the e2e test does so in
    everything the browser receives.
  - `rules.ts` holds what is accepted as an answer and the minutes of each part under exam conditions, the 45 minutes of
    *Lesen* shared out in one table. The deadline is a time in the database. Answers are refused from 5 seconds after it.
  - No job runs at the deadline: the screen hands in by itself, and an attempt that nobody came back to is handed in at the next
    read, as of its deadline.
  - Beginning is decided in one SQL statement, saving and finishing lock the row, so two windows can't begin one task twice or
    lose an answer. A task has at most one open attempt.
  - `progress.ts` is pure: right at first try, when what was wrong comes back (after 3 days, then after 10), and which part
    needs practice most.
  - The page sends answers to a route and not to a server action: `ask-server.ts` gives up a request after 10 seconds, and
    Next.js would let every later action wait for one that hangs. The route takes JSON only. It says why it refuses (signed out, feature
    switched off) instead of "not found", and answers handing in with the result, so the page never reloads with answers in it.
  - Of two windows, or of requests that arrive late, the answer **given last** counts. Each change carries the time it was made
    at (`answeredAt`), by the server's clock and always more than any the page knows for that item. The server keeps the time
    with the answer, under a lock on the attempt, and refuses an older one (`withChanges`).
  - `use-attempt.ts` only keeps the changes made on the page that the server has not confirmed (`notKept`), and sends them
    until it has: at once when there is a connection again, else every 3 seconds. One request is on its way at a time. For the
    rest the page shows what the server has. Once the time is over, the page says what may not have arrived; only the result
    says what does not count.
  - Practice without an answer yet can begin anew, also under exam conditions. Any other open attempt goes on as it is.
- **Reading** (`reading/`) adds the page: the texts beside the items, the words of a text that Vashabid has (found by the token
  linker of the examples; only their slug goes to the browser, the meaning on request and in practice only), and the **proving
  passage**. The task has no field for it, so a quotation in the explanation is marked where it stands exactly once in the texts.
- **Results** (`results/`). `paper.ts` checks the typed points by the table of `src/features/exam/scoring.ts` and takes
  levels and the overall result from there. What is missing for B1 is found by asking that module about every way up, so the rule
  is written down once.
- **Writing practice** (`writing/`, #140). A learner plans a letter, writes it, hands it in, reads its grade and writes a second
  version; both versions and an attempt to begin again are rows of `exam-submissions` (round, version).
  - *Saving.* `LetterKeeper` (`letter-keeper.ts`) saves while the learner writes. Each text has a revision that its window gives
    it (`<window>-<n>`) and keeps while it is tried again. A save names its revision and the one it builds on, and the server
    stores it only if it has one of the two. So a save whose answer got lost can be repeated, and an old window never
    overwrites a newer text. When the server has another text, the page shows both, and the learner chooses.
  - *What isn't saved yet* is also kept in the browser (`letter-backup.ts`), under account, letter and window. It goes when the
    server has confirmed exactly that text, when the learner deletes it, or after 30 days (`ForgetOldLetters`, on every page). If
    the browser refuses to store it, the page says so and asks before it is left. On opening, and when the browser brings the
    page back from its history, the letter is read from the server before anybody can type.
  - *The route.* The page asks `writing/requests` (`answer-request.ts`) and no server actions: Next.js sends actions one after
    another, so one that hangs would hold up the next save. `requests.ts` breaks a request off after 10 seconds, and it is tried
    again. A request names the account the page was made for; for another one the server does nothing. That, a session that
    ended or a feature that was switched off is an answer, never `notFound()`, which would replace the page and the text on it.
    Errors are logged by their kind only: the message of a failed statement holds its values, and so the letter.
  - *Grading* runs outside of page requests. Handing in sets the row to `waiting`; `GradingRunner` (`runner.ts`) takes it with
    a lease, after the answer (`after`), at the server's start and every minute (`instrumentation.ts`). All of its state is in
    the database, because the code at the start has its own copy of every module; only the leases a server is working on are
    in its memory (`oncePerProcess`), so that it doesn't take back its own. Right before sending, the runner checks lease and feature
    once more (`AiRequest.objection`). When a lease runs out, the letter waits again if the AI layer had not sent anything
    (`ai-usage`, compared by the server's clock, which writes both times), otherwise it is `interrupted`: the grade may be paid for, so only
    the learner asks again.
  - *The grade.* The AI names a level for each criterion and quotes the letter; `gradingSchema` refuses a quote that isn't in it as
    whole words, two at least, or as a whole line, and the AI layer asks once more. `gradeOf` makes the points. The verdict is stored, not the points. Under 20 words nobody is asked.
  - *Without AI* (not switched on, not agreed, a limit, an error) the row is `failed` with the reason. The learner gets its
    message, a checklist and the model letter. With AI the model letter comes after the second version.
  - *Calibration.* `pnpm exam:calibrate` ([`docs/exam-calibration.md`](exam-calibration.md)) sends what the site sends
    (`gradingRequest`). Until it has passed, `IS_CALIBRATED` is false and grades say "practice estimate".
  - *Tests in the browser* load `tests/e2e/support/anthropic-stand-in.mjs` into the production server. It answers instead of
    api.anthropic.com, as the fake provider is refused in production.
- **Speaking alone** (`speaking/practice/`, #149). A task of *Sprechen* Teil 1 or 2 answered alone at
  `/exams/dtz-b1/practise/speaking/<task>/record`: the questions one at a time, each answer recorded, written down by our own speech
  service (`src/lib/speech`, `services/speech`, ADR 0011), corrected by the learner, then feedback. A **spoken answer** is a row
  of `exam-speaking-answers` (one per round), each recording a row of `exam-recordings` (`kind` `step`, or `again` for a better
  sentence said again).
  - *Recording.* `SpokenRecorder` uses voice samples' `useRecording` (2 minutes, the clock, the wake lock) and sends a finished
    recording at once to `speaking/recordings` with a `take` the page gives it. The page keeps the recording until the server
    has it; sent again, the same take is stored once. A step can be recorded again until its transcript is confirmed. The
    clock is on the screen but not read out: the screen reader hears when recording starts and ends, and the time on request.
  - *Transcription* runs outside of page requests like grading: `TranscriptionRunner` (`transcriber.ts`) takes a waiting
    recording with a lease, after the upload, at start and every minute. A failed one waits for the learner's "Try again".
  - *The transcript* is kept like a letter: each save names its revision and the one it builds on (`correct`), so a lost
    answer can be repeated and another window's text is shown beside this one, never overwritten. Confirming it deletes the
    sound; `clean-up.ts` deletes any after 7 days and files without a row, every hour.
  - *Grading* uses the same `GradingRunner` with another desk (`speakingDesk` in `grader.ts`): one request with the confirmed
    transcripts, the questions, the task and the measures (`measures.ts`: words per minute and pauses of 2 seconds from the
    words' times). The AI names levels; `gradeOf` makes the official points. Pronunciation is not graded.
  - *The route* `speaking/requests` and the letter page's share `answerPageRequest` (`page-requests.ts`) and `askPage`.
  - *Without a speech service* (`SPEECH_URL` empty) the page says so and leads to the task for two, which needs none.
- **Collections** `exam-profiles` (one per learner) and `exam-attempts` (`kind`: `speaking`,
  `paper` or `items`, the answers to one task). Learners read their own through the API; only the site writes them.

## CMS content foundations

Reusable Payload field factories live in `src/lib/payload/fields/`. Content
collections should use these helpers instead of recreating schema conventions:

- Slugs are required, unique, indexed, and generated from an explicit source field.
- CEFR values use the canonical `A1`, `A2`, `B1`, `B2`, `C1`, and `C2` options.
- Learner support is stored in separate `english` and `bangla` groups; it does
  not use Payload localization because support mode is independent from UI locale.
- Review metadata uses configurable `<language>Reviewed` flags. Phase 22 will
  build the richer review workflow on this stable field shape.
- Learner rich text uses `createLearnerRichTextEditor()` from
  `src/lib/payload/fields/rich-text.ts`. The feature set is deliberately narrow
  (headings, lists, bold, italic, inline code, links) so the public render
  surface stays small and predictable. Grammar explanations alone use
  `createGrammarExplanationRichTextEditor()`, the same features plus tables,
  because Wörter's explanations are full of them. `richTextParagraphs()` builds
  deterministic values for seeds and tests, and `richTextToPlainText()` flattens
  stored values for search and metadata.
- Every collection with drafts has `enforceEditorDrafts` (`beforeOperation`): an
  editor's save must leave the public document and its status as they are, or it
  gets a 403. It goes by what the save does (the draft request, the status in the
  data and Payload's options to publish or unpublish), through `savesOnlyDraft()`
  in `collections/hooks/content.ts`.
- Publish gating is built from `createPublicationIntentHook()` and
  `createPublicationValidationHook()` in the same file. Because
  `versions.drafts.validate` is `false`, drafts may be incomplete; the
  `beforeOperation` hook records on `req.context` whether the save may publish
  (`savesOnlyDraft()` again), and the matching `beforeValidate` hook enforces the
  collection's publish rules unless the document is about to be a draft.
- Optional source metadata keeps attribution, source URL, license name and URL,
  and usage notes together.
- Draft-enabled collections reuse the shared content-version configuration and
  Payload's generated `_status` field instead of defining a second status field.

`topic-tags` is the first collection using these conventions. Active editors can
read all tags and save drafts; only active admins can publish, unpublish, restore
published versions, or delete. Learners and anonymous visitors are constrained
to published records. Pending Bangla groups are omitted from their responses,
while editors and admins can inspect them for review. Parent relationships are
limited to one populated level and reject self-references and descendant cycles.

`words` is the core vocabulary collection. It stores indexed German identity
fields, CEFR metadata, noun-specific fields, topic relationships, separate
English and Bangla learner groups, and aligned multilingual examples. A word's
identity is its headword (what learners see, with the article: *der Termin*; the
locked slug follows it), its bare lemma (*Termin*) and its word type, one of
Wörter's 12 parts of speech in kebab-case (`article-determiner`,
`preposition-contraction`, …). Lemma and word type together are the import key
the Wörter import matches on. Usage labels hold any number of Wörter's 19 labels
(vulgar, colloquial, formal, Austrian, `regional-gdr`, …); a neutral word has
none. Phrases and idioms are not word types; they get their own collection.
Where Wörter's German list says more than the word type, the word also has
**detailed word types** (#236, `src/features/words/detailed-types.ts`); the import
key, the slug and the word type filter use the word type alone.
A word's **meanings** (`collections/words/meanings.ts`, from Wörter's `senses`)
are an array in Wörter's order: German definition, English terms and gloss,
qualifier, usage labels, homograph and a read-only **meaning id**. The id is
derived in prepare from a stable key of the sense (`meaning-ids.ts`: the word's
import key, the dictionary, the homograph and that dictionary's sense number, or
the sense's content where it has no number), never from its row id or
position; the `keepMeaningIDs` hook restores it on every save by row id, so a
reorder or rewrite in the admin keeps it, and gives new meanings fresh ids. The
word's synonyms and antonyms are one list whose rows point at their meaning id
(none: a synonym of the word as a whole), with usage labels, Wörter's flagged
mark and the import key of the list word the term is; the word page links that
term while the list word is published and active. They are not nested in the
meanings because Payload cannot store a many-valued select two arrays deep with
versions on. The word's top synonyms and antonyms are a list of their own.
Every other word query (lists, search, the translator's index) leaves these
fields out (`withoutMeaningFields`). `english.meanings` keeps the word-level
English terms that search, the translator and the cards read.
English requires at least one meaning for publication; Bangla is optional and
its group and example explanations are omitted from non-editorial reads until
the Bangla review flag is approved. Payload `_status` remains the draft/publish
state, while `lifecycleStatus` independently marks active or archived content.
Public and learner reads require both a published and active word. Editors can
save drafts, while only admins can publish, archive, restore published versions,
or delete. Publication validation is enforced in hooks so REST, Local API, and
version operations follow the same rules as the admin UI.

The Phase 7 Words admin workflow keeps those stored paths intact while arranging
them into identity, English, Bangla, examples, relationships, and publishing
sections. A debounced UI-only duplicate check queries the authenticated Words API
for the same normalized bare lemma and word type (the import key); it is advisory and never replaces
the unique slug constraint. Active published words expose saved English and
Bangla preview links. The initial localized preview route deliberately maps only
German identity fields and applies explicit published-and-active filters; Phase
10 will replace that narrow preview model with the complete learner-facing word
detail experience.

The Phase 8 homepage is the first complete public CMS rendering slice. Public
Local API helpers enforce anonymous collection and field access in addition to
explicit published filters. `WordRepository` and `TopicTagRepository` own the
homepage queries, while `WordService` and `HomeService` map raw documents into
narrow view models. Only approved Bangla values enter client props; the small
client-side support snippet boundary can therefore switch between English,
Bangla, and both immediately without exposing editorial metadata or pending
translations. The localized route component remains a thin server adapter.

The Phase 9 word catalogue extends the same boundary at `/[locale]/words`.
`WordRepository` owns the published-active Payload query and combines optional
CEFR, word-type, and published topic constraints with a stable six-word page.
`WordService` treats search parameters as untrusted input, resolves topic slugs
through the published topic repository, produces narrow card and pagination view
models, and requests canonical redirects for invalid or out-of-range URLs. The
public contract uses one optional value each for `level`, `type`, and `topic`,
plus `page` when greater than one. The global cookie-backed support mode remains
outside this query contract and updates safe card snippets client-side. Topic IDs,
review metadata, sources, and unapproved Bangla never enter client props.

The Phase 12 grammar workbook reuses that boundary at `/[locale]/grammar` and
`/[locale]/grammar/[slug]`. `GrammarRepository` owns the published queries,
including the reverse lookup that finds the topics referencing a given word.
Since #30 the list holds every matching topic on one page in Wörter's learning
order (a learning path does not page), with each topic's prerequisites named;
`GrammarService` normalizes `level` and `topic` and redirects anything else
(`page` included) to the canonical URL. List and search queries `select` the
fields they show and leave the large explanations out; search matches the
titles, category and summary, not the explanations, which mention almost every
common word. An English explanation is required to publish; Bangla
explanations, Bangla mistakes, and each example's Bangla line are withheld until
`review.banglaReviewed` is set, so pending translations never reach client
props or search. Explanations render with Payload's `RichText`; tables scroll
inside their panel on narrow screens.

The Phase 13 scenario workbook applies the same boundary at `/[locale]/scenarios`
and `/[locale]/scenarios/[slug]`, with a third filter (`situation`) alongside
`level` and `topic`. `ScenarioRepository` owns the published queries, including
two reverse lookups: the scenarios that teach a given word, and the scenarios
that practise a given grammar topic. Bangla explanations, Bangla cultural notes,
and each dialogue line's Bangla explanation are withheld until
`review.banglaReviewed` is set.

`feedback` is the first collection that is not editorial content, and it breaks two
conventions on purpose. It has **no drafts or versions**, because a submission
records what someone said rather than content moving toward publication, so there
is no `_status` and the publish-gate hooks do not apply. And its `create` access is
open to anonymous visitors, because reporting a problem must not require an
account — which is why every submission rule lives in its hooks. See **Write path**
below. Reads, updates, and deletes stay editorial: admins and editors triage,
only admins delete, and the public cannot read the queue at all. `sender` is the
account that was signed in when the report was sent (#106): `setFeedbackSender`
takes it from the session, no request can set or change it, and feedback from
before the field, or from a visitor, has none. Feedback can't be duplicated: the
copy would put the reporter's words and address under an editor's name. The optional
reply email is personal data and is readable by admins only, not editors.
A report stores both a polymorphic relationship, for one-click navigation from the
queue, and a `relatedSlug` snapshot, so a renamed or deleted target still leaves a
readable row. Project convention is that every collection gets a seeder;
`feedback` deliberately has none, because seeding user submissions would plant
fake moderation work in every environment.

**Import direction between linked features:** features that link to each other
must depend on the other's *repository*, never its service. Concretely:

- `WordService` imports `GrammarRepository` and `ScenarioRepository`.
- `GrammarService` imports `WordRepository`, `WordService`, and `ScenarioRepository`.
- `ScenarioService` imports `WordRepository`, `WordService`, `GrammarRepository`,
  and `GrammarService`.

Because repositories never import services, the graph stays acyclic even though
all three features cross-link. A new feature that links back into an existing one
adopts the same rule rather than reaching for the sibling service.

Search treats words as the paginated primary list. Grammar and scenario results
are capped secondary sections rendered only alongside the first page, which keeps
the existing pagination contract unchanged.

Since #29 a word is found by any form, through its **search index**: a hidden
`searchIndex` group of three arrays of keys (`headwords`: the headword, whole
and each of its alternatives (*der / die / das*, *der*, *die*, *das*), and the
lemma; `forms`: case forms, declension, comparison, every conjugation cell,
and for a separable verb the joined and *zu* forms; `meanings`: English terms
and approved Bangla ones, whole and word by word), each key folded by
`foldSearchKey` (lower case, umlauts as base letters, ß as ss, punctuation as
space) and indexed. It is derived, never typed and not fingerprinted: the
`keepSearchIndex` save hook derives it on every write, the Wörter import
refreshes it after loading the words (`refreshSearchIndex`, a page of words at
a time, straight to the document, no version row), and the #29 migration filled
it for the words stored before it. The import's read of every stored word
leaves it out (`derivedFields`): over the full import it no longer fitted in
memory. `SearchRepository` ranks in tiers: the whole query as a headword, a
form (a separable verb written apart included: *fängt morgen an*, the first
word with the last as its particle) or a support-language term (a leading
English *to* optional), each tier one array per query (Payload joins every
array a `where` names, and three at once multiply each word's rows); then every
other word matching all tokens (part of a headword, CEFR level, word type,
topic), as plain columns plus the headword array, counted and paged by rank in
the database. Payload's `find` costs about 0.25 ms per document returned, so
search never reads a large match set whole: every query measured on the full
import takes 100–220 ms. The translator's German matching looks tokens up in
the same forms before its suffix heuristics.

Helpers needed by two or more feature services move to `src/lib`. `cleanText`,
`cleanRows`, and `firstRow` live in `src/lib/content/text.ts` now that the word,
grammar, and scenario mappers all normalize stored strings the same way.
`cleanUserText` and `generateGermanAlternatives` live in `src/lib/german/text.ts`
for the same reason: search and the translator both normalize learner input and
both need the umlaut and sharp-s spellings a learner might type. The same rule
applies to components: `WordSummaryCard` and `SupportSnippet` are shared once a
third surface renders them.

## Write path

Phase 15 introduced the first mutation in the project. Everything before it was a
GET form carrying URL state, so this section is the pattern later user-input
phases should follow.

**The public form POSTs to a server action.** `src/features/feedback/actions.ts`
is the first `'use server'` module. It stays a thin adapter: it reads `FormData`,
checks the honeypot, and hands everything else to a service that owns validation,
target resolution, and the result union. There is no `revalidatePath`, because no
public page renders submitted data.

The form is written for progressive enhancement — uncontrolled fields, a native
`<details>` disclosure, and `useActionState`, which React marks up with the hidden
`$ACTION_*` fields a scripting-free submit needs. A POST made with no JavaScript
does reach the action and store the report. **But no public route currently renders
without JavaScript**: every page pairs streaming with a `loading.tsx` fallback, so
an unscripted browser is left looking at the skeleton and never reaches any content.
That is app-wide and predates this phase — verified in both `pnpm dev` and
`pnpm start` on `/en`, `/en/words`, `/en/search`, and `/en/translate`. Treat
no-JavaScript support as unfinished at the routing layer, not at the form.

**Rules live in collection hooks, not in the action.** Payload mounts its REST API
at `app/(payload)/api/[...slug]/route.ts` and offers no way to disable it for a
single collection, so any collection that accepts anonymous `create` is publicly
writable over HTTP whether or not the app has a form. Putting validation, spam
constraints, and forced defaults in `beforeOperation`/`beforeValidate` is what
makes `POST /api/feedback` and the form obey one rule set. The alternative —
closing `create` and writing with `overrideAccess: true` from trusted code — would
have created a privileged path on which field-level access no longer applies.

Two behaviours of Payload make this safe, and both are worth knowing before
relying on them:

- `createPayloadRequest` hardcodes `context: {}`, so a REST client cannot inject
  `req.context` to influence a hook.
- `createLocalReq` only substitutes an empty `Headers` when none was supplied, so
  passing `req: { headers }` through `createDocument` gives hooks the real client
  headers on the Local API path too.

**Hook order matters.** `create` runs collection `beforeOperation` → *field*
`beforeValidate` → collection `beforeValidate` → collection `beforeChange` → field
`beforeChange`. Field access runs in the field pass and **deletes** a field the
caller may not write rather than raising, so:

- Rate limiting belongs in `beforeOperation`, where it refuses an abusive request
  before any field work happens.
- Forcing trusted defaults belongs in the collection `beforeValidate`, which runs
  *after* an injected value has already been stripped. The hook is therefore
  setting the trusted value, not racing the caller's.

**Untrusted input is parsed once, by a shared schema.** `feedbackSubmissionSchema`
is used by the action, the hook, and the tests. It returns message *keys* rather
than English prose, so a bilingual form chooses the wording with next-intl instead
of being locked to whatever the server wrote. Unknown keys are dropped, so an
injected `status` cannot ride along even before access control sees it.

**Learners follow the visitors' rules.** The rate limit and the schema in the
feedback hooks let only admins and editors past, not everybody who is signed in:
the form sends a report as the learner, so that it has a sender.

**Writing on behalf of a signed-in user.** `createDocument` is the anonymous
write path. `createDocumentAs`, `updateDocumentAs`, and `findOneAs` are its
authenticated siblings: they pass `user` *and* `overrideAccess: false`, so a
learner editing their own profile passes exactly the access policies a REST
request from that learner would. There is still no privileged path.

**The public submits slugs, never database ids.** `FeedbackService` resolves a
`contentType` plus slug to a published document through the word, grammar, and
scenario *repositories* — never their services, per the import-direction rule.
That keeps raw identifiers out of client props and means a report can only ever
attach to content that is actually published.

### Rate limiting

`src/lib/rate-limit/` holds a `SlidingWindowRateLimiter` with an injected clock and
store, so it is testable without timers, and `resolveClientKey`, which hashes a
client address into a bucket key. Three limitations are deliberate and documented
rather than hidden:

- `x-forwarded-for` is a list each proxy appends to, so the **last** hop is read
  rather than the trivially spoofable first one. With no proxy the header is absent
  and everything shares one `unknown` bucket. `RATE_LIMIT_FORWARDED_HEADER`
  overrides the header name for a deployment whose proxy sets a different one.
- The window lives in one Node process, so it resets on deploy and is not shared
  between instances. Phase 24 introduces real rate limiting for the translation
  provider and should absorb this.
- Addresses are hashed immediately and **never persisted**. No network identifier
  reaches the database.

**A limiter that counts for everybody is made with `oncePerProcess(name, make)`**, never as a plain module variable.
The server loads a module once for each bundle that has it, and Payload's hooks and endpoints run in the bundle that
started Payload first (the instrumentation, the API or a page). With a module variable they counted apart from the
site's actions, and the limits were doubled. The same goes for anything else that must exist once, such as a queue.

`FEEDBACK_RATE_LIMIT` and `FEEDBACK_RATE_LIMIT_WINDOW_MS` override the defaults, as
`SIGNUP_…`, `LOGIN_…` and `API_RATE_LIMIT` with their `…_WINDOW_MS` do for the other limits.
The Playwright config raises the limit for the browser suite, because on localhost
every request shares the `unknown` bucket and the suite would otherwise exhaust
the window part-way through; the limit itself is covered by hook unit tests driving
an injected clock.

## Provider interfaces

`TranslatorProvider` (`src/features/translator/provider.ts`) is the first
provider boundary in the project and sets the pattern for the AI and media
providers still to come. `SchedulerProvider`
(`src/features/learning/scheduler.ts`, #37) follows it, with its own contract
suite.

- A provider is injected as a constructor default, like every repository and
  service collaborator. There is no registry and no container.
- The result type carries its own provenance. `TranslationOutcome.kind` is
  `dictionary` or `machine`, and `translation` is `null` for dictionary output.
  The UI reads that flag to label the result, so no code path can present a
  word-by-word lookup as a finished translation.
- Providers return slugs, not documents. Hydration back into view models is the
  service's job, which keeps editorial metadata and unapproved Bangla out of
  provider results by construction.
- `describeTranslatorProviderContract()` is a shared Vitest suite that every
  provider must pass. It fixes the guarantees the service depends on — ordered,
  non-overlapping match spans that index the request text, a stable id, and no
  database identifiers — so Phase 24's real API provider can be swapped in
  without retesting the UI.

**AI** (#131, ADR 0009; `src/lib/ai`, settings in the README). `ai()` gives features `structured`, `text` and
`converse`; each returns an `AiResult` and never throws. Grading and
handwriting can take minutes and must not run inside a page request.

- `AiService` runs the checks for every request, the repeated one too: `access.ts` (`hasFeature(user, 'ai')`, with the
  user read anew), `consent.ts`, `spending.ts`.
- `spending.ts` reserves the highest cost under one lock, in `ai-usage` (by account and day) and `ai-spending` (by month,
  without the account), and settles both with the real cost. One left by a crash stays in the month at its highest
  cost; for the account's day it counts for 13 minutes, longer than any request runs.
- The adapter sends a request once and says with `again` whether the provider did nothing with it. The service sends it
  again, up to twice, after all checks and within the time for the purpose.
- `checked()` refuses texts, conversations and schemas (`schema.ts`) that a provider would refuse or could only answer with
  nothing. Every adapter calls it, so a mistake shows with the fake too.
- An adapter (`AiProvider`) turns a request into one for its provider, says what it can cost at most, and turns every
  failure into an outcome. `describeAdapter()` is the contract suite. `AnthropicProvider` is tested against a local
  server that speaks the API's format; the fake one needs no network.

The Phase 14 translator at `/[locale]/translate` is the first learner tool
rather than a content surface, but it reuses the same spine: a GET form carries
`text`, `from`, and `to`; `TranslatorService` normalizes those untrusted params
and redirects to a canonical URL before doing any work; `DictionaryTranslatorProvider`
builds an in-memory lemma index (headword, bare lemma and slug) from `WordRepository.findAllPublishedActive()`;
and matches are hydrated through `WordService.toRelatedWord` so the chips are the
same UI-safe view model the rest of the app renders. Support mode stays
cookie-backed and outside the URL contract. German matching folds articles,
umlaut spellings, and a small conservative inflection table, but a folded form is
only accepted when it lands on a known lemma, so folding can never invent a word.
Bangla meanings and the romanized helper are indexed only once
`review.banglaReviewed` is set, so the reverse Bangla direction cannot surface a
pending translation.

Phase 6 continues to use schema push for disposable development and CI databases,
matching the Phase 5 convention. Persistent staging and production databases
still require a generated, reviewed migration before deployment. A new
collection generates a migration whose `down` statements drop tables with
`CASCADE`; the follow-up constraint and index drops must use `IF EXISTS` so the
migration reverses cleanly.

## Tech decisions

| Decision | Rationale |
|---|---|
| Payload Local API over REST | Avoids HTTP round-trips in server components; faster, typed, same process |
| Tailwind v4 `@theme` over `tailwind.config.ts` | Native CSS-first approach, no config file drift, works with PostCSS plugin |
| No NextAuth/Auth.js | Payload handles both admin and learner auth. Revisit only if social login becomes a requirement |
| Public `create` on `users`, rules in hooks | Signup cannot require an account, and Payload's REST endpoint cannot be closed per collection. Putting the rules in hooks is what makes `POST /api/users` and the form obey one rule set. Field-level access on `role` and `accountStatus` is what makes that safe |
| Seeded admin over first-user promotion | Automatic promotion of the first account became a privilege-escalation hazard the moment signup went public. Provisioning admins from a shell is the trade for a fresh deploy having to run `pnpm seed` |
| Server-side session revocation on logout | Sessions are on by default, so dropping the cookie would leave a valid token and a live session row |
| Root-level `src/` | Separates route files from app code; standard Next.js convention |
| Feature colocation | Components live with their feature, not in a global `components/` dump |
| Route-based i18n | `/en` and `/bn` improve accessibility, shareability, and future SEO |
| `next-intl` routing and messages | Provides typed locale navigation, request-scoped messages, browser negotiation, and locale cookies while preserving the App Router architecture |
| Zod (added in Phase 15) | The public feedback form was the trigger. One schema is shared by the server action, the collection hook, and the tests, so a rule cannot apply to one write path and not the other |
| Still no react-hook-form | A `useActionState` server action keeps the form working without JavaScript, matching every other form in the project. Revisit only if a form needs live client-side validation |
