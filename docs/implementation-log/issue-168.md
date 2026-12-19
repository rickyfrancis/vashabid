# Issue 168 Implementation Log: design foundation

## What was achieved

- Ported the prepared token file (three tiers) to `src/styles/design-tokens.css`: primitives in `:root`, the Coded light
  values as `@theme static` defaults, and one block per theme × mode (`[data-theme][data-mode]`) plus component tokens.
  Four themes (Coded, Quiet, Quiet · blue night, Native) in light and dark, and System.
- `data-theme`, `data-mode`, `data-text-size` and the two theme flags are set on `<html>` on the server from the
  cookies `vb-theme`, `vb-mode`, `vb-text`; a small inline script (with the request's CSP nonce) resolves System,
  follows the device live, colours `meta[name=theme-color]` and copies the account's choice into the cookies.
- Theme, mode and German text size are stored on the account too (`theme`, `colorMode`, `textSize` on `users`); the
  account wins. `ThemePicker` switches on the page that is open (only attributes change), then saves in the background.
- Fonts are self-hosted in `public/fonts` (all OFL, `LICENSES.txt`), with size-adjusted fallbacks. Only the active
  theme's files are preloaded, and only where somebody sees the new design.
- 30 components in `src/components/ds`, styled by `src/styles/ds-components.css`, built on native elements.
- Logo and icons (favicon, iOS, Android, maskable, Windows tile) from one mark, made by `scripts/generate-icons.ts`.
- Preview switch: the `design-preview` global (admin only) and `newDesign(area, user)`; admins always see the new design
  and can look at the old one with the `vb-design=old` cookie.
- Admin-only gallery at `/[locale]/admin-design`, with the theme picker and every component in every state.

## How it was implemented

- **Old pages stay byte-identical.** Six names of the prepared tokens collide with names today's pages use
  (`--color-surface`, `-border`, `-border-strong`, `-focus`, `-success`, `-warning`, `--radius-sm…full`,
  `--font-display`, `--font-bangla`). They carry a `ds` part (`--color-ds-surface`, `--radius-ds-md`,
  `--font-ds-display`, `--font-ds-bangla`); the font families carry a ` DS` suffix because next/font registers
  "Geist" and "Newsreader" under the same names. Screenshots of six old pages at 440 and 1536 px, light and dark,
  before and after, were identical to the byte.
- **Tailwind v4 constraint:** `@theme static`, because plain CSS (the components) reads the variables and Tailwind
  would drop the ones no utility uses. Components are `ds-` classes in plain CSS rather than utilities, since tier-3
  tokens have no utility.
- **Contrast** is tested from the CSS file itself (`palette.ts` reads the cascade of one theme and mode).
- The theme flags and the `theme-color` of each palette live in `preferences.ts`; a test compares them to the token file.
- `useModal` opens a native `<dialog>` with `showModal`, which gives focus trapping, Escape and focus return, so no UI
  library was added.

## Tests added

- Unit: contrast of 33 pairs in 8 palettes; preferences (cookie, account, flags, theme-color); boot script; client switch
  (waits for fonts, 1.5 s cap, keeps focus); fonts; rollout; component behaviour (37); icons.
- End to end (`tests/e2e/design.spec.ts`): the gallery is 404 for visitors and learners; axe 0 violations for 8 palettes
  at 440 and 1536 px; screenshots (16, committed); overlays pass axe and give focus back; learners and visitors see
  today's colours and fonts whatever the cookies say; the account wins in another browser; System follows the device;
  no layout shift on load; no overflow at 360 px.

## What can be learned

- A `notFound()` under `loading.tsx` answers 200 with the not-found page, so tests assert the page, not the status.
- A font family declared under a name next/font also uses silently changes old text: byte-comparing screenshots found it.
- axe "incomplete" results are worth reading: they found ids with spaces and `aria-label` on a plain span.

## Known follow-ups

- The migration for the three account fields and the `design-preview` global is not generated yet (the coordinator
  asks for it last, after the other lanes).
- `?design=old` as a query is not built; the cookie is (set from the gallery).
- The theme picker is not on the settings page yet (slice 6); the gallery holds it.
- Hover, pressed and focus states are shown with `data-force`; real pointer states are only checked by the stylesheet.

## Review round 1

- The gallery tests put the theme on the account (an account's look is the account's; a cookie never overrides it), assert `html[data-theme]` before axe and the snapshot, and a test checks that the themes look different. Quiet and Quiet · blue night are the same by day on purpose.
- The attributes, the browser-bar colour and the boot script are for whoever is shown the new design. `color-scheme` follows the palette only inside `.ds-root`.
- A field the account has not set is the default, never the cookie; sign-out removes the three look cookies; the cookies are written only when they differ from the account.
- The switches of the preview global are cached for 60 seconds and forgotten when an admin saves the global.
- Migration `issue_168_design_foundation`: three enums, three columns on `users`, the `design_preview` table. Its `down` drops them, so the chosen looks are lost on a roll-back.
