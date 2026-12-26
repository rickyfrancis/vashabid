# Issue 216: navigation per exam

## What was achieved

- Each exam has its own tabs: the DTZ B1 Today, Practise, Words and Results; "Leben in Deutschland" Overview, Cards,
  Quiz and Test. An account with more than one exam has a last tab "Exams", which leads to the hub.
- An exam's pages say which exam they are, with a switcher to the others and the hub, and a link to the rest of the site.
- Today's entry "Leben in Deutschland" carries `?from=today`; the LiD overview then leads back to Today.
- In the new design, LiD's test date and federal state are in LiD's own settings sheet. The older page keeps the form and
  gains the start page choice.
- The site header's link says "Exams" where it leads to the hub.

## How

- The registry holds the tabs; `src/features/exams/tabs.ts` is the one builder both navigations use.
- The switcher is a disclosure with plain links, not an ARIA menu: Tab, Enter and Escape work without roving focus.
- "Quiz" and "Test" have no page of their own, so their tabs lead to places on the LiD overview.
- No new address, no data change, no migration.

## Tests added

- The tabs per exam; both navigations; the switcher; origins and the pages that keep them; the plan's LiD entry; the LiD
  overview in both looks.
- `tests/e2e/exam-navigation.spec.ts`: both looks at 360 px, keyboard switching, the way from Today and back, one-exam
  accounts, LiD's settings sheet, axe in four themes, light and dark.

## What can be learned

- A navigation that depends on the address has to be asked about every address: pages of the site, the hub, and an exam
  the account does not have.

## Known follow-ups

- On the older pages, "Quiz" or "Test" leads to the overview, where "Overview" stays the marked tab.
- `oldExamRewrites` (#215) is due for removal one release after this.
