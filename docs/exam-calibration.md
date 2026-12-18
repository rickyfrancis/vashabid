# Calibrating the grades of letters

Before the grades of writing practice (#140) count as more than a practice estimate, they are compared with letters whose
ratings are known, such as the published samples of the exam's makers. Those letters belong to others: **keep their folder
outside this repository**.

```bash
pnpm exam:calibrate <folder>                  # (or the admin's letter-ratings.csv) checks the files and says the highest possible cost; sends nothing
pnpm exam:calibrate <folder> --yes            # grades every text three times with the model the site uses
pnpm exam:calibrate <folder> --yes --repeat 5 --model claude-opus-5-5 --model claude-sonnet-5-5
```

It needs `AI_PROVIDER` and the provider's key as the site does ([AI](../README.md#ai)), but no database and no account. So the
site's spending limits don't count it: the limit is the highest cost it shows before `--yes`. The texts go to the AI
provider; send none whose writer could be recognised.

## A rated text

One JSON file for each text:

```json
{
  "situation": "Sie besuchen einen Nähkurs. Nächste Woche können Sie nicht kommen. Schreiben Sie an Ihre Kursleiterin, Frau Lorenz.",
  "points": ["Grund für Ihr Schreiben", "Wie lange Sie fehlen", "Was Sie zu Hause üben können", "Frage nach dem Material"],
  "text": "Sehr geehrte Frau Lorenz, …",
  "known": { "level": "A2", "points": { "task": 3, "communication": 2, "correctness": 2, "vocabulary": 2 } }
}
```

`level` is `B1`, `A2` or `below-A2`. `points` (0 to 5 for each criterion) may be left out when only the level is known; if they
are there, the level has to go with them.

## Letters a person gave points

Learners can give a handed-in letter to a teacher or an examiner and enter their points (#157). An admin downloads those
letters, with the person's points beside the AI's grade and the difference per criterion, at
`/api/exam-submissions/ratings.csv` (named in the admin panel under **Exam submissions**). It has only letters that the AI
graded (a too-short letter's 0 is our own rule), and only of learners whose AI consent holds when it is downloaded. It has
no learner field, but **the letter text may contain names**, addresses or phone numbers: keep the file outside this
repository, read it, and remove what could identify a writer before sending it anywhere. Text that begins like a
spreadsheet formula (`= + - @`) starts with `'` in the file.

The calibration takes that file as it is, in place of a folder: each row becomes a rated text with the person's points and
the level they make, without the `'` the export put before a formula. A row that can't be used, such as an empty letter, is
left out with a line that says so; the others are calibrated.

```bash
pnpm exam:calibrate ~/somewhere-else/letter-ratings.csv
```

## Reading the result

For each text: the known level and points, each grade next to them, and how far its grades are apart. For each model: how
many levels are right, how far the points are off on average (with a sign: `+` is too kind), the same by criterion, the tokens
and the cost. The points in brackets are in the order task, communication, correctness, vocabulary.

A model has **passed** when every grade has the known level and no text's points are more than 2 of 20 apart. Then set
`IS_CALIBRATED` in `src/features/exam-area/writing/grade.ts`. Change the instructions (`instructions.ts`) or the model and
the calibration has to be done again; raise `GRADING_VERSION` with the instructions, as each grade stores it.
