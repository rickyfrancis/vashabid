# Issue 35 Implementation Log: learning options

## What was achieved

- Learners choose how they learn (spec #15, ADR 0004: options, never gates).
  Five **learning options**: the batch path, comprehensible input, the grammar
  path, coverage tracking, and hiding vulgar and offensive words, plus a batch
  (a learner's **starting batch**, a visitor's **current batch**).
- **Onboarding** offers the five options, the first four marked
  "Recommended" and pre-checked, and a starting batch (batch 1 by default,
  chosen from the listed batches). They are stored on the learner profile.
- **Settings**: `/[locale]/settings` ("Learning options", linked from the
  header for visitors and learners) changes each option and the batch at any
  time. A learner's save goes to their profile; a visitor's to a one-year
  cookie, which the page explains, with a link to sign up.
- **Visitors** keep options and a current batch in the
  `vashabid_learning_options` cookie, like the support mode: one year,
  validated, invalid → the plain view. Precedence: account, then cookie.
- **Carry-over on signup**: a visitor who signs up finds their own options and
  batch in onboarding (not the recommended ones) and keeps them on the new
  profile.
- **Hide vulgar and offensive words**: with the option on, batch pages leave
  out every word that carries the usage label `vulgar` or `offensive` on the
  word or on any of its meanings, and say how many are hidden, with a link to
  the learning options. The word's own page still opens.
- **Plain view**: with an option off (and for anyone who never chose), pages
  look exactly as before. The other four options are stored only here; #36,
  #38, #39 and #40 give them their effect.

## How it was implemented

- `src/features/learning-options/`:
  - `options.ts`: the option names in order, `learningSetupSchema` (Zod; the
    one parsed shape `{ options, batch }` for cookie, profile and server
    actions), `defaultLearningSetup` (all off, batch 1),
    `recommendedLearningSetup`, the cookie (`11110.3`: a digit per option,
    then the batch, so nothing needs encoding; parse → schema; anything else
    is no cookie), `resolveLearningSetup` (account → cookie → plain view),
    `learningSetupFromForm` (a checked box posts `on`), and
    `profileLearningSetup` (stored profile → setup; unset reads as the plain
    view).
  - `hidden-words.ts`: **the hide rule, in one place.** `isHiddenWord` (word
    or any meaning labelled `vulgar` or `offensive`), `withoutHiddenWords`
    (returns the same list with the option off), `hidesExample` (an example
    containing a hidden word). It reads only `usageLabels` and
    `meanings[].usageLabels`, so it takes a `Word` as #22 stores it, an
    example's linked words (#23) or the learning engine's word rows (#36).
  - `service.ts`: `LearningOptionsService.save` parses with the schema; a
    learner with a profile gets it updated through `updateDocumentAs`
    (`LearnerProfileRepository.updateLearningOptions`); the setup is handed
    back for the cookie either way.
  - `actions.ts` (`saveLearningOptions`), `learning-setup.server.ts`
    (`getLearningSetup` per request, `getVisitorLearningSetup`,
    `writeLearningSetupCookie`, `getBatchNumbers`), the shared
    `LearningOptionsFields` (checkboxes with descriptions, "Recommended"
    badges, the batch select), `LearningOptionsForm` and the settings page.
- **Learner profile** (`collections/LearnerProfiles.ts`): a `learningOptions`
  group of five checkboxes (default off) and `startingBatch` (number, default
  1, min 1; not required, so the seed's profile and any profile created
  without onboarding simply take batch 1).
- **Carry-over hook** `carryOverVisitorLearningOptions` (collection
  `beforeOperation`, on create): fills `learningOptions` and `startingBatch`
  the new profile does not state from the requester's cookie (parsed by the
  shared schema). `beforeOperation`, because the field pass fills the
  defaults before a collection `beforeValidate` sees the data. It skips an
  admin creating another account's profile.
- **Onboarding**: `onboardingSchema` gains `learning: learningSetupSchema`;
  `OnboardingService` writes it as `learningOptions` and `startingBatch`. The
  page's defaults: the stored profile, else the visitor cookie (carry-over),
  else the recommended options. `submitOnboarding` also writes the cookie, so
  the choice survives a sign-out (as the support mode's does).
- **Session**: `SessionProfile.learning` carries the stored setup.
- **Batch pages**: `BatchService.getBatchPage(param, { hideVulgarAndOffensiveWords })`
  filters through `withoutHiddenWords` and reports `hiddenWords`;
  `getBatchPage` is cached by batch and option; the page reads the option
  through `getLearningSetup()`.
- Messages in English and Bangla (`LearningOptions`, `Navigation`,
  `Batches.hiddenWords`); glossary gains **starting batch** and **plain view**;
  `docs/architecture.md` has a *Learning options* section.

## Tests added or updated

- `learning-options/options.test.ts`: the plain-view default and the
  recommended options; the cookie round trip and its attributes (one year,
  `Path=/`, `SameSite=Lax`, `Secure` on https); invalid cookies ignored
  (missing, empty, garbage, too few options, batch 0, negative, fractional,
  absurd); precedence account → cookie → plain view; the form reader; the
  profile reader.
- `learning-options/hidden-words.test.ts`: hidden by a word label, by any
  meaning's label; kept with other labels (`derogatory`, `impolite`, `slang`,
  `colloquial`) or none; list filter on and off; example rule on and off.
- `learning-options/service.test.ts`: learner → profile; visitor → cookie
  only; signed in without a profile → cookie only; invalid → nothing written.
- `learning-options/learning-options-form.test.tsx`: stored values, visitor
  note and "Current batch", saved status, refused save.
- `lib/payload/learner-profiles-hooks.test.ts`: the carry-over hook (cookie
  carried over; stated values win; invalid or missing cookie carries nothing;
  not for an admin creating someone else's profile; updates left alone).
- `lib/payload/learner-profiles-collection.test.ts`: the options group, the
  starting batch, the `beforeOperation` hook.
- `auth/service.test.ts`, `auth/validation.test.ts`,
  `auth/repository.test.ts`: onboarding stores the options and the starting
  batch, refuses an invalid batch.
- `auth/onboarding-form.test.tsx`: five options, first four recommended and
  checked; starting batch; carried-over values; Bangla.
- `auth/account-menu.test.tsx`: the learning options link for visitors and
  learners.
- `batches/service.test.ts`: option on (words labelled on the word or a
  meaning left out, count), off and absent (plain view);
  `batches/page-content.test.tsx`: the hidden-words note, none in the plain
  view.
- E2E `learning-options.spec.ts` on the seed fixture: onboarding offers the
  options (first four checked) and stores them with the starting batch (read
  back with the cookie removed); a learner changes options in settings and
  they are still set after a reload; a visitor's options survive a reload,
  show up in onboarding after signup and stay on the account with the cookie
  removed; the batch page's plain view; the settings page in Bangla.

## Verification

- **Merges of main**: #22 (meanings; the batch page test now types a meaning's
  usage labels through #22's `Word`), then #21 (verb forms) and #61 (import
  fixes). No conflicts. After each merge the migration was deleted and
  regenerated on top; the seed fixture regenerated from the snapshot with
  identical data (only the manifest's source stamp differed, so main's pinned
  stamp was kept); types and import map unchanged. #61's fingerprint rule
  does not apply: #35 adds no imported fields (learner profiles are never
  imported).
- **Migration** `20261128_165902_issue_35_learning_options`: six columns on
  `learner_profiles` (five booleans default `false`, `starting_batch`
  default 1), nothing else. With push off on a fresh database: all 16
  migrations up; seed (the seed learner's profile stores the plain view and
  batch 1); this migration down as its own batch, up again; seed again.
- **Checks on a fresh database, the way GitHub CI runs them**: `pnpm lint`
  clean; **unit 126 files / 1,479 tests passed**; `pnpm build` passed;
  `pnpm seed` passed (105 words); e2e against the production build
  (`pnpm start`, one worker): **150 passed**.
- Before the merges, the new spec on `next dev`: first run 2 failures, both
  first-compile timeouts (onboarding form, `/settings`); then 5/5 passed.

## What can be learned

- A collection `beforeValidate` cannot tell an unset field from one set to
  its default: the field pass has already filled in the defaults. A hook that
  must know what the caller left out belongs in `beforeOperation`.
- Payload's generated create type makes a `required` field required even
  with a `defaultValue`, so every existing `payload.create` call (the seed)
  has to state it; a non-required field with a default and a reader that
  treats empty as the default is lighter.

## Known follow-ups

- **Examples**: no example list links its sentences to words yet (the word
  page's and grammar topics' examples are plain sentences; token links come
  with #23), so `hidesExample` is ready but not yet applied to an example
  list. #23 applies it to the word page's examples; #36 to the batch path and
  review.
- **Which labels hide**: exactly `vulgar` and `offensive`, the option's name.
  Whether `derogatory` (and perhaps `impolite`) should hide too is an open
  question for the owner.
- The starting batch is offered from the listed batches (the seed fixture
  has batch 1 only); the schema accepts any batch 1–9999 and does not check
  that the batch exists.
- Hiding applies to batch lists only, not to browsing, search or a word's
  related words: the glossary says browsing hides nothing.
