# Issue 213: start page setting and access per exam

## What was achieved

- One registry of exams (`src/features/exams/registry.ts`): key, German name and home address. Grants, gates, settings,
  navigation and the weekly email read it.
- Access per exam. Accounts have an "Exams" field only admins read and change; the `exam` feature value is gone, `ai`
  stays. Every page, server action and route handler of an exam asks for that exam: "Leben in Deutschland" for `lid`,
  everything else under `/exam` for `dtz-b1`. An account with one exam finds no page, tab, plan entry, readiness area or
  email line of the other.
- A start page: the regular home (default) or the home of a granted exam. Signing in, an invitation, a password reset,
  `/login` when signed in, the installed app's `/start`, the logo and the home links lead there. It is chosen in Settings
  and in the exam's settings, where the "start with the exam area" checkbox was.
- The server states the account's start page in the page's account stamp; offline, the installed app opens there.

## How

- Gates are named after what they guard (`requireExam`, `examSession`, `examGate`, `examPageGate`). A source test walks
  the exam's files and fails on a page, route or action file that asks for no exam.
- `startPageOf` answers which start page counts, so a taken exam needs no data change: the account is led home.
- The exam profile's focus column, the old "start with the exam area", is dropped by the migration.
- The privacy page names the two new things the site keeps for an account. The account download holds them.

## Tests added

- Registry, grants, start page resolution, saving the choice and the choice component (unit).
- Gates for accounts with each exam, both and none (unit), and the same in the browser with the start page paths and axe
  on Settings in four themes, light and dark, at 360 px (`tests/e2e/exam-access.spec.ts`).

## What can be learned

- A gate on the pages is not the whole of access: the plan, readiness and the weekly email showed things of an exam
  without going through any of its pages.
- The muted text colour was just under AA contrast (4.43) on the tinted background. It showed only when a test ran axe
  over the whole Settings page.

## Accepted

- An admin who has an account's form open while the learner chooses a start page, and then saves it, writes the old start
  page back. The interface language and the theme behave the same way.

## Migration

`*_issue_213_exams_and_start_page`: every account with the `exam` feature is granted both exams there are, the value
leaves the features, and every account starts on the regular home.
That is deliberate: accounts that landed on the exam area before get no exception, and choose it again. `down` gives the feature back to whoever has any
exam; which exams they had and their start page are lost, and the dropped column comes back as true for everybody. `down` makes the enum anew, as Postgres does not let a
transaction use a value it has just added.

The work was done with Claude Sonnet 5.6.
