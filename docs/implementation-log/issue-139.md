# Issue 139 Implementation Log: reading practice in all five parts

## What was achieved

- **All five parts of *Lesen* can be practised on the screen**, each in the form it has on paper: a list with questions,
  situations and ads with "no ad fits", letters and articles, a longer text, and a letter with gaps. On a phone the text stays
  in sight above the items; matching and gaps are lists to choose from, so nothing is dragged.
- **After checking** each item says whether it was right, what is right and why, in English and simple German. Where the
  explanation quotes the text, the passage is marked and one press leads to it.
- **In practice a word can be tapped for its meaning** when Vashabid has it.
- **Exam conditions**: a time limit that the server holds, no help, and an end by itself. A reload, a lost connection or an
  ended session costs no answer. One that misses the end is shown as not counted.
- **Results** say for each part how much was right at first try, or "not enough yet". What was wrong comes back after 3 days
  and once more after 10, without the rest of the task.
- **Today** offers a reading task from the part that needs it most. Download, deletion and privacy policy cover the answers.

## How it was implemented

See "Exam area" in `docs/architecture.md` and "Exam practice" in the glossary. In short:

- `src/features/exam-area/item-tasks` holds everything that is not about reading: rules, attempts, the hook that keeps
  answers, the fields for an item. `reading/` adds the texts, the words in them and the page.
- **Attempts are a third kind in `exam-attempts`**, with the items asked, the answers, the deadline and what was right.
- **The page of a task to begin does not show the task.** It is shown in an attempt, so "never seen before" is simply the first one.
- **Answers go to a route, not to a server action**, with a time limit of 10 seconds. The answer to handing in is the result.
- **The answer given last counts**, not the one that arrives last. Every change has a time, kept with the answer. The page holds
  only what the server has not confirmed.
- **On Today it is a source of the day's plan** like the others: the task stays for the day while it is there, unless another
  one is begun.
- **Right answers are read from the database only for a finished attempt**, through #132's types without answers for the rest.

## Tests added

- `rules`, `progress`, `text-pieces`: the rules, with fixed times and days.
- `item-tasks-postgres`, `reading-postgres` (real Postgres): attempts from beginning to result, two requests at once, other
  accounts, the deadline, repetition, what is due, and a search for every answer and explanation in all that comes back.
- `reading-screen`, `begin-page-content`, and more in `practise-page-content`, `results-page-content`,
  `today-page-content`, `plan`: what is seen and sent, a lost connection, the clock.
- `routes`: what the page is told when it is refused. `migration-issue-139` (real Postgres): up, down and up again with
  attempts of every kind.
- `tests/e2e/exam-reading.spec.ts` at 360 px: one task of each part with the keyboard, a search for the answers in everything the
  browser receives, a tapped word, the focus below the text, a reload, a lost connection and requests that hang under exam
  conditions, the end of the time, and a session that ends.

## What can be learned

- **A server action can't ask for the locale** (`getLocale` fails there), and only a browser test showed it. The locale is an argument.
- **Two elements side by side have no space between them for a screen reader.** "b" and "2. Stock" read as "b2. Stock"
  until there was one in the text. The e2e test found it because it looks for options by their name.
- **Two clocks never end together.** The page counts from before its request, so it hands in a moment before the server's
  deadline. That has to count as "time was up" too.
- **A browser test that reads every response must wait only for those that arrive.** The body of a link fetched ahead and given
  up never comes.
- **"No connection" has three faces**: refused at once, refused by the server, and no answer at all. Only the first is easy to
  test with `setOffline`. A request that hangs needs a time limit, and may still arrive after a newer one.
- **One question instead of many cases.** The page first kept lists of answers that were unsaved, on their way or in doubt, and
  each new way to fail slipped between them. Now it asks one thing: does the server have this change, or a newer one?
- **A counter can't order the answers of two devices.** One that missed the last changes would number its newest answer too
  low. The time can, if each page corrects its clock by the server's.
- **`notFound()` in a server action takes the page away**, with everything typed into it.
- **An error of drizzle holds every parameter of its statement**, and Next.js logs errors whole, those of pages too. So the
  repository lets only the kind of an error out, and the routes and the action answer with a result.
- **A generated `down` can fail on real rows**: the kind it takes away was in use.

## Known follow-ups

- The minutes for each part are ours: the exam only gives 45 for the whole of *Lesen*.
- An exam task has no field for the proving passage, nor for why each other option is wrong. Vashabid shows what the
  explanation says and marks what it quotes.
- Answers that could not be sent are lost when the page is closed before the connection is back.
- The example bundle has one reading task for practice (Teil 3). The others need a real bundle.
