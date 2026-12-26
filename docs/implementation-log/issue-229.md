# Issue #229: mark words on a granted exam's word list

## What was achieved

A word page shows an account with an exam a badge for each of its exams whose word list has the word ("On the DTZ B1
word list"). The badge leads to the word's topic in the exam area, or to "Other topics" where the list gives it none.
Visitors and accounts without the exam get nothing: the page asks nothing for them (ADR 0008).

## How

- `PayloadExamWords.findTopicsOf(slug)`: one light query per exam, under the rule the exam area already uses
  (`isListWordOf`: active, published entry; published, active word). Null: not on the list.
- `word-exam-lists.server.ts`: asks only for `examsOf(user)`, so no exam means no query and a null prop.
- `list-places.ts`: the one place that says where an exam's list shows a word. An exam without a words page gets a badge
  without a link; several topics lead to the first in the exam's topic order.
- `word-exam-list-badge.tsx`: the badge, under the usage labels of the header card. Its link is not prefetched: the topic
  page's layout loads the whole list.

## Tests

- Postgres (`exam-words-postgres.test.ts`): topics of one word (two entries, left the list, archived word, draft entry,
  another exam's list, no topic), and the badges per account.
- Component (`word-exam-list-badge.test.tsx`): text, link, several exams, Bangla, `lang="de"`.
- End to end (`word-exam-list.spec.ts`), at 360 px: the badge and its link; no trace in the HTML or the page data without
  the exam and as a visitor.

## What can be learned

- A check that something is absent from a page needs its positive control: the same pattern is first shown to match the
  page of an account that has the badge.
- Interface texts of client components reach every page with the message catalogue. That says nothing about a word: what
  must stay private is the data passed to the component.

## Known follow-ups

- The word page has accessibility findings that predate this issue (contrast of the example numbers, a scrollable region
  that can't be focused).
- A word page kept by the installed app shows the badge it was rendered with until it is loaded again, as the exam's own
  pages do; kept pages go at sign-out.
