# Issues 280 and 270: weaker gender endings, and the gender images

## What was achieved

- **Weaker endings (#280).** Ten endings that only hint at a gender (*-er*, *-ig*, *-ast*; *-e*, *-ur*, *-ik*, *-anz*;
  *-o*, *-nis*, *-ma*) have a section of their own on the gender rules page, "Often, but not always". A noun that
  follows no gender rule shows its tendency on the word page, with the share of our nouns that fit, or that it is an
  exception. About 2,800 nouns said before that no ending helps.
- **Gender images (#270).** The three default drawings show the article itself: *der* explodes, *die* freezes, *das*
  shatters. They were drawn for this project.

## Decisions

- **Two levels.** A gender rule holds for at least 95% of nouns; *-e* for 75%. The page and the wording keep them
  apart, so a hint is never read as a rule.
- **The endings live in code**, not among the gender rules: those belong to the Wörter import, which archives what the
  snapshot lacks. The figures were counted on our list and are fixed; they hardly move with a new word.
- **Counted over nouns without a gender rule**, the only ones that show a tendency. So *-e* leaves out *-ie*, *-ade*
  and the like.
- **-tum is not added**: every noun with it follows the rule *-um*.
- **-o is the weakest, at 54%**, and says so. One article in two is still better than one in three.
- **No tendency** for a noun with two genders or with only a plural.

## Tests added

- `tendencies.test.ts`, and cases in `service.test.ts`, `page-content.test.tsx`, `forms-view-model.test.ts` and
  `word-forms-sections.test.tsx`; E2E in `word-forms.spec.ts`: an exception, its link, the section, 360 px.
