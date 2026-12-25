# Question catalogue "Leben in Deutschland": the folder format

The question catalogue of the test "Leben in Deutschland" stays private, like the exam bundle (ADR 0008): its questions
and pictures are never committed. It is written as a private folder and brought in with a command. This document is for
whoever makes that folder, a person or an agent. The terms are in [`GLOSSARY.md`](../GLOSSARY.md), "Exam practice".

```bash
pnpm lid:check <folder>    # finds mistakes; needs no database
pnpm import:lid <folder>   # checks, then imports into the database of DATABASE_URL
```

[`src/lib/lid-import/example/`](../src/lib/lid-import/example/) is a small invented catalogue: eight general questions,
one of them with a picture, and one question each for two federal states. It is the tests' catalogue, and the seed's
where `SEED_EXAMPLE_EXAM_WORD_LIST=true` (development, CI, the browser tests; never the live site). Its questions are made
up: none of them is from the real catalogue. **Never commit the real catalogue, its questions or its pictures.**

## The folder

```text
catalogue/
  questions/          JSON files, subfolders allowed; each holds a list of catalogue questions
    allgemein.json
    bayern.json
  pictures/           the pictures the questions name
    wappen-1.png
```

How the questions are spread over files does not matter; a question is known by its number and its state.

```json
[
  {
    "number": 4,
    "topic": "gesellschaft",
    "question": "Was zeigt dieses Bild?",
    "options": ["eine Mülltonne", "einen Fahrkartenautomaten", "einen Briefkasten", "eine Parkuhr"],
    "answer": "c",
    "picture": {
      "file": "pictures/briefkasten.png",
      "alt": "Ein gelber Kasten mit einem schmalen Schlitz oben steht auf einem Pfahl an der Straße.",
      "credit": "Vashabid"
    },
    "explanation": {
      "german": "Das ist ein Briefkasten. Hier wirft man Briefe ein.",
      "english": "This is a post box: you post letters here."
    }
  }
]
```

| Field | What it holds |
| --- | --- |
| `number` | The question's number in the catalogue: among the general questions, or among its state's (1 to 999). |
| `state` | Only for a state question: `baden-wuerttemberg`, `bayern`, `berlin`, `brandenburg`, `bremen`, `hamburg`, `hessen`, `mecklenburg-vorpommern`, `niedersachsen`, `nordrhein-westfalen`, `rheinland-pfalz`, `saarland`, `sachsen`, `sachsen-anhalt`, `schleswig-holstein` or `thueringen`. Left out for a general question. |
| `topic` | `grundgesetz`, `staat`, `wahlen`, `recht`, `geschichte`, `europa` or `gesellschaft` for a general question; `bundesland` for every state question and nothing else. The catalogue itself has no topics: the folder gives each question one, for the quizzes and the spread of a test. |
| `question` | The question, in German, as the catalogue has it. |
| `options` | The four options, in the catalogue's order. The first is `a`. No option twice. |
| `answer` | The right option: `a`, `b`, `c` or `d`. |
| `picture` | Optional. `file`: `pictures/` and a name of lower-case letters, digits and hyphens, ending in `.png`, `.jpg`, `.jpeg`, `.webp` or `.avif` (no SVG). `alt`: what the picture shows, in German, for those who can't see it; required. `credit`: whose picture it is, where the catalogue names somebody. A question whose options are pictures ("Bild 1" to "Bild 4") has one picture that shows all four, with their numbers, and the options name them. |
| `explanation` | Optional. Why the answer is right, in simple German and in English. Only an explanation somebody wrote and checked: none is invented, and none is in Bangla. |

A number appears once among the general questions and once per state. A picture is a real file (no link), at most the
site's limit for images, and of the type its name says.

## The import

`pnpm import:lid` reads the whole folder, and imports nothing if it has a mistake. Every question is stored as content of
the exam `lid`, "Leben in Deutschland" (ADR 0012); the folder names no exam. Each question is recognised by its
number and state (`allgemein-4`, `bayern-1`). The folder is always the **whole** catalogue: a question that is no longer
in it is retired (archived, never deleted) at the next import, and comes back when it does. Importing the same folder
again changes nothing. A question an editor changed in the admin area keeps its changes; where the folder brings other
values, the import reports an import conflict, as for exam tasks.

Pictures are copied into `MEDIA_DIR/lid-pictures/`, named by their content, and served only to accounts with exam
practice: they are not in the public media library.

The seed loads the invented example only where the database has no other catalogue questions. A real import replaces
it: the real questions take the example's places, and an example question with no real one of its number is retired.
