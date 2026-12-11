# Issue 28 Implementation Log: recordings and outside links

## What was achieved

- **The word page plays the word's pronunciation recording** in a plain
  `<audio controls preload="none">` (Vashabid stores no audio, only the link
  to Wikimedia Commons), in the "At a glance" card under "Listen". A word
  without a recording says so there ("No recording yet").
- **IPA and hyphenation** sit under the headword: *hören* → [ˈhøːʁən] ·
  hö·ren, each with a screen-reader label.
- **"Look further"** lists the word's outside links: dictionaries, corpora,
  video, translation and pronunciation sites, grouped by kind, each with its
  note and license note, opening in a new tab (`target="_blank"
  rel="noopener noreferrer"`). `{w}` becomes the word's lemma, URL-encoded
  (*hören* → `h%C3%B6ren`); the DWDS dictionary link is the word's own DWDS
  link where it has one (right for homographs: *sein* the verb →
  `…/wb/sein#3`).
- **Link templates are editable in the admin**: a new global, **Outside
  links** (`outside-links`), holds an ordered list of templates (name, kind,
  URL pattern with `{w}`, license note, note, shown). Editors and admins edit
  it; everyone reads it. A pattern must be https with exactly one `{w}`.
- **The Wörter import fills the templates from Wörter's `link_templates`
  (11) only while the global is empty**; after that editors own it and later
  imports never change it (the admin description says so). The seed does the
  same from the seed fixture.
- **Words carry Wörter's pronunciation** as imported fields: `ipa` (15,032
  words; the editor's existing IPA field is now the imported one),
  `hyphenation` (14,971), `recordingUrl` (14,956) and `dwdsUrl` (14,037).
  Recording and DWDS links accept only https.
- Example recordings (#23) already played inline (`word-examples.tsx`,
  `Recording`); nothing to fix.

## How it was implemented

- **Prepare, words** (`src/lib/worter-import/pronunciation.ts`,
  `readPronunciations`): reads `ipa`, `hyphenation`, `audio_url` and
  `dwds_url` by rank, trimmed, empty as null; a recording or DWDS link that
  is not https becomes null (none in Wörter). `ipa_source` and the
  recordings' license and attribution columns are left out (#54 decides
  credits). Registered with one line each in `bundle.ts` (`PreparedWord`
  extends `PreparedWordPronunciation`), `prepare.ts` and `words.ts`.
- **Load, words**: `pronunciationData` writes all four (null where Wörter has
  none); `pronunciationValues` projects each into the fingerprint **only when
  it holds something**, so the fingerprints of words imported before #28 keep
  their hash: Wörter's values reach them as an ordinary update, a word
  without them stays untouched, and an editor's value in an empty field marks
  the word edited.
- **Words collection** (`collections/words/pronunciation.ts`): the four
  fields in a collapsible "Pronunciation and DWDS" on the German identity
  tab. A collapsible keeps them top-level, so the existing `ipa` column stays
  and no data moves. `validateHttpsLink` on the two links.
- **Prepare, templates** (`src/lib/worter-import/outside-links.ts`,
  `prepareOutsideLinks`): every row of `link_templates` in the table's order
  (`rowid`: DWDS first, as Wörter lists them), each shown, as one global
  document in the bundle (`globals['outside-links']`, `outside-links.json`).
  An unknown kind or a pattern that is not https with exactly one `{w}` stops
  prepare. A subset (the seed fixture) carries every template.
- **Load, templates** (`loadOutsideLinks`): registered in `load.ts`'s
  `globalLoaders`. It writes the templates only when the stored global has
  none (counted **created**), otherwise leaves it (counted **untouched**): no
  fingerprint, no update rules, no conflicts. A count check re-reads the
  stored templates after the write. Import runs count it next to the other
  targets (`bundleTargets`).
- **Global** (`globals/OutsideLinks.ts`): read by anyone, updated and its
  versions read by admins and editors (`isAdminOrEditor`), versions kept (50),
  no drafts. `urlPatternProblem` (`src/features/outside-links/templates.ts`)
  validates a pattern for the admin and for prepare alike.
- **Filling per word** (`src/features/outside-links/fill.ts`,
  `fillOutsideLinks`): one pure function. Each shown template with a usable
  pattern, `{w}` replaced by `encodeURIComponent(lemma)` (split and join, so
  no `$`-patterns of `String.replace`); a DWDS dictionary entry
  (`dwds.de/wb/…`) by the word's own https DWDS link where it has one.
  Grouped by kind, groups and links in the templates' order.
- **Page**: `OutsideLinkTemplateRepository` reads the global as a visitor
  (`overrideAccess: false`); `OutsideLinkService.forWord` cleans the stored
  rows (a row without name, kind or pattern is dropped, `shown` unless
  unticked) and fills them. The word page route calls it beside the phrases
  and passes `outsideLinks` to `WordDetailPageContent`, so `WordService` only
  gains its pronunciation mapping (`toPronunciationViewModel`:
  `pronunciation { ipa, hyphenation, recordingUrl }` and `dwdsUrl`, links
  https only). Components: `WordPronunciation` and `WordRecording`
  (`word-pronunciation.tsx`), `WordOutsideLinks`
  (`src/features/outside-links/word-outside-links.tsx`); UI text in the
  `WordPronunciation` and `OutsideLinks` namespaces (en, bn). The unused
  "Audio not available yet" texts and `audioAvailable` are gone.
- **`httpsLink`** (`src/lib/content/links.ts`): one pure check for links
  learners open or play, used by prepare, the collection's validation and the
  view model.

## Decisions

- **Field names** `recordingUrl` and `dwdsUrl`, like the examples'
  `recordingUrl`; the brief's "field group" is a collapsible, so `ipa` keeps
  its column.
- **DWDS template recognised by its pattern** (`dwds.de/wb/{w}`), not by its
  name, so renaming it keeps the word's own link; the DWDS corpus template
  (`/r/?q={w}`) is filled as usual.
- **Fill only while empty, literally**: an editor who deletes every template
  gets Wörter's back at the next import. To list none, untick "shown" on each.
- **Template order** is Wörter's table order; groups follow the first
  template of each kind, so editors order both by reordering rows.
- **Wörter's notes are shown as they are**, including the DWDS note's
  "Homographs: use words.dwds_url instead", an internal remark editors can
  rewrite in the admin.
- **Recording placement**: the player replaces the "Audio not available yet"
  placeholder in the "At a glance" card; IPA and hyphenation stay under the
  headword where the IPA was.
- **Global without an admin group**, like the content collections (the
  "Wörter import" group holds what only the import writes).
- **Fixture manifest version**: regenerated from the snapshot, whose content
  is the pinned release's (the diff only adds the new fields and file), so
  the manifest keeps main's version and hash (as #26 and #34 did).

## Tests added or updated

- `prepare-pronunciation.test.ts` (2): the four fields trimmed, absent as
  null; a recording or DWDS link that is not https dropped.
- `load-pronunciation.test.ts` (3): stored on the word and a repeat import
  untouched; a word imported before #28 updated (one without them keeps its
  fingerprint); an editor's IPA makes Wörter's next change a conflict.
- `prepare-outside-links.test.ts` (3): Wörter's templates in order, each
  shown, one global document; a subset carries all; an unknown kind and bad
  patterns refused.
- `load-outside-links.test.ts` (3): the empty global filled (created); an
  editor's list left alone whatever Wörter brings (untouched, no write); an
  empty bundle writes nothing.
- `outside-links-global.test.ts` (5): fields and kinds, access (everyone
  reads, editors and admins edit), pattern validation, the admin description,
  import runs count it.
- `words-pronunciation-collection.test.ts` (2): the four fields together and
  one IPA field; https-only links.
- `fill.test.ts` (4): umlauts, ß, spaces, multi-word lemmas, `&` and `/`;
  the DWDS link; grouping, order, hidden templates, notes; unusable patterns
  and empty lemmas.
- `service.test.ts` (outside links, 3), `pronunciation-view-model.test.ts`
  (2), `word-pronunciation.test.tsx` (4), `word-outside-links.test.tsx` (2),
  `detail-page-content.test.tsx` (+2, fixture updated), `service.test.ts`
  (words, expectations updated), `bundle-files.test.ts` (the new file),
  `seedOutsideLinks.test.ts` (1), `migration-issue-28.test.ts` (2).
- E2E `outside-links.spec.ts` (4): hören plays its recording with IPA and
  hyphenation; its outside links open the right pages, umlauts encoded;
  anyone reads the templates, a learner cannot write them, a broken pattern
  is refused; an admin edits a template in the admin and the word page
  follows. `word-detail.spec.ts`: der Mann now plays its recording.

## Verification

- **Full import of the snapshot** (`pnpm import:worter`, `WORTER_DB_PATH` at
  the coordination snapshot, over a freshly seeded database, `NODE_OPTIONS=
  --max-old-space-size=4096`): **49 min 2 s** wall time, peak RSS **2.31 GB**,
  every count check passed. Words 14,923 created and 110 untouched; examples
  131,728 created; outside-links untouched (the seed had filled it).
  Another worker's full import ran on the same machine at the same time
  (words 1,038 s, examples 1,556 s), so the times are high.
- **Re-import of the same bundle** (`pnpm import:worter:load`): every
  document of every collection and both globals **untouched**, **2 min 16 s**
  wall time, peak RSS **2.89 GB**. topic-tags keeps its one conflict from
  before #28 (a seed tag merged by name).
- **Stored** after both: IPA on 15,032 words, hyphenation 14,971, recordings
  14,956, DWDS links 14,037 (Wörter's counts), 11 templates, 0 edited words,
  one version row per word. The snapshot's SHA-256 was the same before and
  after.
- **Migration** on Postgres with push off: main's migrations, then this one
  as its own run, down, up again, `pnpm seed`. Payload's `migrate:down` also
  rolled back past this migration into #31's, whose down fails on its own
  (`_examples_v.version_token_links` missing); this migration went down and
  up cleanly.
- **Seed fixture** regenerated (`pnpm import:worter:fixture`): the words gain
  their pronunciation, `outside-links.json` holds the 11 templates.
- **CI the way GitHub runs it**, on a fresh database: `pnpm lint` clean,
  `pnpm test:unit` 262 files / 2,405 tests passed, `pnpm build` passed,
  `pnpm seed` passed; e2e against the production build (`pnpm start`, one
  worker, port 3102): **243 passed**.

## What can be learned

- A field a later issue adds to an imported collection costs nothing on
  re-import when its fingerprint projection leaves empty values out: the
  stored fingerprints hold, and the new values arrive as ordinary updates.
- Not every imported content needs the re-import rules: content Wörter only
  seeds (the link templates) is simpler and safer as "fill once, then the
  editors' own", and the import run still shows what happened.
- A Payload collapsible groups fields in the admin without changing the data
  shape; a group would have moved the existing `ipa` column.

## Known follow-ups

- #54: recording credits and licenses (Wikimedia Commons attribution) are
  not imported; the word page shows no credit yet.
- Editors may want to rewrite Wörter's technical notes on the templates
  ("Blocks scripts (403)", "use words.dwds_url instead").
- Production gets the templates at its next Wörter import (or seed); until
  then the word page simply has no "Look further" section.
