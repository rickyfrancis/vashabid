# Exam bundle: the folder format of exam tasks

Exam tasks are not in this repository (ADR 0008). They are written in a private folder, the **exam bundle**, and
brought in with a command. This document is for whoever writes them, a person or an agent. The terms are in
[`GLOSSARY.md`](../GLOSSARY.md), "Exam practice".

```bash
pnpm exam:check <folder>    # finds mistakes; needs no database. With --list <file>, also words that are not on the exam word list
pnpm exam:audio <folder>    # makes the audio of the listening tasks, once (docs/exam-audio.md)
pnpm import:exam <folder>   # checks, then imports into the database of DATABASE_URL
```

[`src/lib/exam-import/example/`](../src/lib/exam-import/example) is a small, complete bundle. Every example below is one of
its files. The exact rules are the zod schema [`src/lib/exam-import/schema.ts`](../src/lib/exam-import/schema.ts); the
numbers per part are the table [`src/features/exam/parts.ts`](../src/features/exam/parts.ts).

## The folder

```
my-bundle/
├── bundle.json  which exam the content is for (optional)
├── tasks/     one JSON file per exam task, in subfolders if you like
├── forms/     one JSON file per exam form (a numbered practice exam)
├── photos/    the pictures of Sprechen Teil 2 (JPEG, PNG, WebP or AVIF, up to 5 MB)
├── phrases/   JSON files, each a list of exam phrases (optional)
├── study/     one JSON file per study letter (optional)
├── strategy/  one Markdown file per strategy page: exam part and language (optional)
└── audio/     made by pnpm exam:audio, never by hand: the recordings, the dictation clips, manifest.json, samples
```

File names are free in `tasks/`, `forms/`, `phrases/`, `study/` and `strategy/`; the key inside counts. Put the files themselves there: a link is an error. The
folder is always the **whole** content of its exam: a task that is no longer in it is retired (archived, never deleted) at the next
import, and comes back when its file does.

## The exam of the bundle

A bundle holds the content of **one** exam of the site (ADR 0012). The optional file `bundle.json` at the top of the
folder names it in its one field, `exam`:

```json
{ "exam": "dtz-b1" }
```

The keys are those of the registry of exams, [`src/features/exams/registry.ts`](../src/features/exams/registry.ts):
`dtz-b1` and `lid`. Without the file or the field the content is DTZ B1's. Any other field or an unknown key is an error.
`pnpm exam:check` and `pnpm import:exam` print it. Any other `.json` file at the top of the folder is an error, so that a
misnamed `bundle.json` is never ignored (`study-report.json`, which `pnpm exam:study:verify` writes, may stay).
The import stores the exam with everything it brings, and it replaces only that exam's content: what a folder of one exam
lacks is never retired in another. So two exams may use the same keys (`form-1`). The parts, topics and rules below are
those of DTZ B1. The catalogue of "Leben in Deutschland" questions is not part of a bundle
([`lid-catalogue.md`](lid-catalogue.md)).

## Rules for every task

| Field | What it holds |
| --- | --- |
| `key` | Lower-case letters, digits and hyphens, unique in the folder. It is the task's identity: **never change it**, or the task counts as a new one. `beispiel-…` belongs to the example. |
| `part` | `hoeren-1` to `hoeren-4`, `lesen-1` to `lesen-5`, `schreiben`, `sprechen-1` to `sprechen-3` |
| `title` | For editors only, in German. Learners don't see it before they have answered, so it may say what happens. |
| `topic` | `aemter`, `arbeit`, `arbeitssuche`, `ausbildung`, `banken`, `einkaufen`, `freizeit`, `gesundheit`, `kinder`, `medien`, `mobilitaet`, `person`, `unterricht`, `wohnen` |
| `level` | `A2` or `B1`: the level a learner needs to do the task well |
| `pool` | `practice`, or the key of the one form the task belongs to (`form-1`) |
| `situation` | One or two German sentences that say where the learner is. Required in Hören 4, Schreiben and Sprechen 3; optional in the other parts of Hören and Lesen. |

- **No other fields.** An unknown field is an error, so a typo never gets lost.
- **Write everything yourself.** Never copy from official practice sets or books. Invent names, shops, offices and
  addresses; no real people, and no phone numbers that could be somebody's.
- **Letters go by place.** Options, statements and ads have no letters in the file: the first is `a`, the second `b`.
- **Every item has an explanation**: `english`, and `german` in simple German (about A2). Say why the answer is right
  and, where it helps, why the tempting one is wrong. No Bangla. Where the text proves it, quote its words exactly, in quotation
  marks: after checking, Vashabid marks them in the text if they stand there once.
- **Line breaks** in a text are `\n`. Texts are plain text: no Markdown, no HTML.
- **Spread the right answers** over the options, and `richtig` and `falsch` too.

## Hören

Each text is heard once. A `transcript` holds everything a recording needs: the `place` (where one hears it, and from
what), the `speakers` and the `turns` in order. A speaker has a `key` for the turns, a `name`, an `ageGroup` (`child`,
`teenager`, `adult`, `senior`) and a `gender` (`female`, `male`), so that a fitting voice can be chosen. The audio is
made from the transcript by `pnpm exam:audio` into the `audio` folder ([`docs/exam-audio.md`](exam-audio.md)); a listening
task without audio is imported, but not offered to learners. A transcript has 1 to 6 speakers, each with at least one turn, and up to 60 turns.

### Hören 1: one announcement, one item

On the phone or in public. One `choice` item with 3 options.

```json
{
  "key": "beispiel-hoeren-1",
  "part": "hoeren-1",
  "title": "Die Werkstatt braucht länger",
  "topic": "mobilitaet",
  "level": "A2",
  "pool": "practice",
  "transcript": {
    "place": "Nachricht auf dem Anrufbeantworter, aus einer Fahrradwerkstatt",
    "speakers": [
      {
        "key": "werkstatt",
        "name": "Mitarbeiterin der Werkstatt",
        "ageGroup": "adult",
        "gender": "female"
      }
    ],
    "turns": [
      {
        "speaker": "werkstatt",
        "text": "Guten Tag, Herr Okoye, hier ist die Fahrradwerkstatt Speiche. Ihr Fahrrad ist leider heute noch nicht fertig. Wir warten auf ein neues Rad, und das kommt erst morgen früh. Bitte holen Sie Ihr Fahrrad also nicht heute ab, sondern am Donnerstag ab zehn Uhr. Der Preis bleibt gleich. Auf Wiederhören!"
      }
    ]
  },
  "items": [
    {
      "type": "choice",
      "prompt": "Was soll Herr Okoye machen?",
      "options": [
        "Ein neues Rad bezahlen.",
        "Heute in der Werkstatt anrufen.",
        "Sein Fahrrad am Donnerstag abholen."
      ],
      "answer": "c",
      "explanation": {
        "english": "The bike is not ready today: he should collect it on Thursday from ten. The price stays the same, and nobody asks him to call.",
        "german": "Das Fahrrad ist heute nicht fertig. Er soll es am Donnerstag ab zehn Uhr holen. Der Preis bleibt gleich."
      }
    }
  ]
}
```

### Hören 2: one radio item, one item

Weather, traffic, news, a programme note. One `choice` item with 3 options.

```json
{
  "key": "beispiel-hoeren-2",
  "part": "hoeren-2",
  "title": "Wetter am Wochenende",
  "topic": "medien",
  "level": "A2",
  "pool": "practice",
  "transcript": {
    "place": "Radio, Wetterbericht",
    "speakers": [
      {
        "key": "sprecher",
        "name": "Radiosprecher",
        "ageGroup": "adult",
        "gender": "male"
      }
    ],
    "turns": [
      {
        "speaker": "sprecher",
        "text": "Und nun das Wetter für das Wochenende. Am Samstag bleibt es bei uns trocken, aber es ist windig und kühl, höchstens zwölf Grad. In der Nacht kommen dann von Westen die Wolken, und am Sonntag regnet es fast den ganzen Tag. Wer einen Ausflug plant, sollte also lieber schon am Samstag fahren und eine warme Jacke mitnehmen."
      }
    ]
  },
  "items": [
    {
      "type": "choice",
      "prompt": "Wie wird das Wetter am Samstag?",
      "options": [
        "Es regnet.",
        "Es gibt keinen Regen.",
        "Es wird warm."
      ],
      "answer": "b",
      "explanation": {
        "english": "\"Trocken\" means no rain. The rain comes on Sunday, and at twelve degrees Saturday is cool, not warm.",
        "german": "„Trocken“ heißt: kein Regen. Der Regen kommt erst am Sonntag. Am Samstag ist es kühl."
      }
    }
  ]
}
```

### Hören 3: one conversation, two items

First `true-false` (`richtig` or `falsch`), then `choice` with 3 options.

```json
{
  "key": "beispiel-hoeren-3",
  "part": "hoeren-3",
  "title": "Schichten tauschen",
  "topic": "arbeit",
  "level": "B1",
  "pool": "practice",
  "transcript": {
    "place": "Pausenraum in einer Großküche",
    "speakers": [
      {
        "key": "mira",
        "name": "Mira",
        "ageGroup": "adult",
        "gender": "female"
      },
      {
        "key": "jonas",
        "name": "Jonas",
        "ageGroup": "adult",
        "gender": "male"
      }
    ],
    "turns": [
      {
        "speaker": "mira",
        "text": "Jonas, hast du kurz Zeit? Ich habe eine Bitte."
      },
      {
        "speaker": "jonas",
        "text": "Klar, meine Pause dauert noch zehn Minuten. Was ist denn los?"
      },
      {
        "speaker": "mira",
        "text": "Am Freitag habe ich die Spätschicht, aber in der Schule von meinem Sohn ist Elternabend. Könntest du mit mir tauschen?"
      },
      {
        "speaker": "jonas",
        "text": "Am Freitag arbeite ich eigentlich früh. Wenn du meine Frühschicht nimmst, kann ich am Abend kommen. Aber wir müssen zuerst die Chefin fragen."
      },
      {
        "speaker": "mira",
        "text": "Das mache ich gleich, sie ist noch im Büro. Vielen Dank, du hilfst mir sehr!"
      },
      {
        "speaker": "jonas",
        "text": "Kein Problem. Bring mir dafür am Montag einen Kaffee mit."
      }
    ]
  },
  "items": [
    {
      "type": "true-false",
      "prompt": "Mira und Jonas arbeiten zusammen.",
      "answer": "richtig",
      "explanation": {
        "english": "They work in the same kitchen: they talk about their shifts and their boss.",
        "german": "Sie sprechen über ihre Schichten und ihre Chefin. Sie sind also Kollegen."
      }
    },
    {
      "type": "choice",
      "prompt": "Was möchte Mira?",
      "options": [
        "Am Freitag früher arbeiten.",
        "Am Freitag frei haben.",
        "Am Montag tauschen."
      ],
      "answer": "a",
      "explanation": {
        "english": "She cannot do the late shift because of the parents' evening, so she takes the early shift from Jonas. She still works on Friday.",
        "german": "Am Abend ist Elternabend. Deshalb möchte sie die Frühschicht von Jonas. Sie arbeitet am Freitag also trotzdem."
      }
    }
  ]
}
```

### Hören 4: three opinions and the example

Six `statements` (a to f). The `example` names its speaker and its statement, which no item may use again. Each item names
the speaker whose opinion it asks for, each once and not the one of the example, in the order in which they first speak,
after the example's speaker (an error otherwise: the page calls them Person 1, 2, 3); two statements are left over.

```json
{
  "key": "beispiel-hoeren-4",
  "part": "hoeren-4",
  "title": "Handys in der Schule",
  "topic": "kinder",
  "level": "B1",
  "pool": "form-99",
  "situation": "Im Radio sprechen Menschen über das Thema: Sollen Kinder ihr Handy in die Schule mitnehmen?",
  "transcript": {
    "place": "Radio, Umfrage",
    "speakers": [
      {
        "key": "beispiel",
        "name": "Frau Adler",
        "ageGroup": "senior",
        "gender": "female"
      },
      {
        "key": "vater",
        "name": "Herr Demir",
        "ageGroup": "adult",
        "gender": "male"
      },
      {
        "key": "lehrerin",
        "name": "Frau Novak",
        "ageGroup": "adult",
        "gender": "female"
      },
      {
        "key": "schueler",
        "name": "Timo",
        "ageGroup": "teenager",
        "gender": "male"
      }
    ],
    "turns": [
      {
        "speaker": "beispiel",
        "text": "Früher hatten wir gar kein Handy und haben in der Pause zusammen gespielt. Heute schauen alle nur auf ihr Display. Ich finde, in der Pause sollen Kinder miteinander reden und nicht tippen."
      },
      {
        "speaker": "vater",
        "text": "Meine Tochter fährt jeden Morgen allein mit dem Bus. Wenn der Bus nicht kommt, kann sie mich anrufen. Das ist für mich das Wichtigste. Ohne Handy hätte ich keine ruhige Minute."
      },
      {
        "speaker": "lehrerin",
        "text": "In meinem Unterricht benutzen wir die Handys oft. Die Kinder suchen Informationen, machen Fotos und drehen kleine Filme. Das Gerät ist doch ein gutes Werkzeug, wenn man damit richtig arbeitet."
      },
      {
        "speaker": "schueler",
        "text": "Manche in meiner Klasse haben ein ganz neues, teures Handy und geben damit an. Wer ein altes hat, über den wird gelacht. Deshalb wäre es mir lieber, wenn alle ihr Handy zu Hause lassen."
      }
    ]
  },
  "statements": [
    "Mit dem Handy können Kinder im Unterricht etwas lernen.",
    "Kinder sollen in der Pause miteinander sprechen.",
    "Handys machen Kinder müde.",
    "Mit dem Handy sind Kinder auf dem Weg sicherer.",
    "Teure Handys führen zu Streit und Spott.",
    "Die Schule soll allen Kindern ein Handy kaufen."
  ],
  "example": {
    "speaker": "beispiel",
    "answer": "b"
  },
  "items": [
    {
      "type": "match",
      "speaker": "vater",
      "answer": "d",
      "explanation": {
        "english": "He cares about the way to school: his daughter can call him when the bus does not come.",
        "german": "Ihm ist der Schulweg wichtig. Seine Tochter kann ihn anrufen, wenn der Bus nicht kommt."
      }
    },
    {
      "type": "match",
      "speaker": "lehrerin",
      "answer": "a",
      "explanation": {
        "english": "She calls the phone a good tool and uses it in her lessons.",
        "german": "Sie benutzt Handys im Unterricht. Für sie sind sie ein gutes Werkzeug."
      }
    },
    {
      "type": "match",
      "speaker": "schueler",
      "answer": "e",
      "explanation": {
        "english": "He says that children show off with expensive phones and laugh at old ones.",
        "german": "Er sagt: Manche geben mit teuren Handys an und lachen über alte Handys."
      }
    }
  ]
}
```

## Lesen

`texts` holds the German text, with an optional `heading`.

### Lesen 1: a directory or list, five items

One text, one line per entry. Five `choice` items with 3 options; the last option may be "anderer Stock" or the like.

```json
{
  "key": "beispiel-lesen-1",
  "part": "lesen-1",
  "title": "Wegweiser im Bürgerhaus",
  "topic": "aemter",
  "level": "A2",
  "pool": "form-99",
  "situation": "Sie sind im Bürgerhaus und lesen den Wegweiser. In welchen Stock gehen Sie?",
  "texts": [
    {
      "heading": "Bürgerhaus Lindental",
      "body": "4. Stock: Standesamt, Trauzimmer, Dachterrasse\n3. Stock: Wohngeld, Wohnberechtigungsschein, Mietberatung\n2. Stock: Kindergeldberatung, Anmeldung für Kitas, Jugendamt\n1. Stock: Meldeamt, Ausweise und Pässe, Führungszeugnis\nErdgeschoss: Information, Fundbüro, Kasse, Café\nUntergeschoss: Stadtbücherei, Toiletten, Garage\n\nAlle Ämter sind von Montag bis Freitag von 8 bis 12 Uhr geöffnet, am Donnerstag auch von 14 bis 18 Uhr."
    }
  ],
  "items": [
    {
      "type": "choice",
      "prompt": "Sie sind umgezogen und möchten Ihre neue Adresse melden.",
      "options": [
        "1. Stock",
        "2. Stock",
        "anderer Stock"
      ],
      "answer": "a",
      "explanation": {
        "english": "The residents' registration office (Meldeamt) is on the first floor.",
        "german": "Eine neue Adresse meldet man beim Meldeamt. Es ist im 1. Stock."
      }
    },
    {
      "type": "choice",
      "prompt": "Sie haben gestern im Bus Ihre Tasche verloren.",
      "options": [
        "4. Stock",
        "Untergeschoss",
        "anderer Stock"
      ],
      "answer": "c",
      "explanation": {
        "english": "The lost property office (Fundbüro) is on the ground floor, which is not among the options.",
        "german": "Das Fundbüro ist im Erdgeschoss. Das steht nicht in den Antworten."
      }
    },
    {
      "type": "choice",
      "prompt": "Sie suchen für Ihren Sohn einen Platz im Kindergarten.",
      "options": [
        "1. Stock",
        "2. Stock",
        "anderer Stock"
      ],
      "answer": "b",
      "explanation": {
        "english": "Children are registered for daycare (Kita) on the second floor.",
        "german": "Kita ist ein anderes Wort für Kindergarten. Die Anmeldung ist im 2. Stock."
      }
    },
    {
      "type": "choice",
      "prompt": "Sie möchten im nächsten Sommer heiraten.",
      "options": [
        "3. Stock",
        "4. Stock",
        "anderer Stock"
      ],
      "answer": "b",
      "explanation": {
        "english": "Weddings are the job of the registry office (Standesamt) on the fourth floor.",
        "german": "Heiraten kann man beim Standesamt. Es ist im 4. Stock."
      }
    },
    {
      "type": "choice",
      "prompt": "Ihre Wohnung ist teuer, und Sie brauchen Geld für die Miete.",
      "options": [
        "3. Stock",
        "Erdgeschoss",
        "anderer Stock"
      ],
      "answer": "a",
      "explanation": {
        "english": "Housing benefit (Wohngeld) is on the third floor. The Kasse on the ground floor is where people pay.",
        "german": "Hilfe bei der Miete heißt Wohngeld. Das ist im 3. Stock. An der Kasse bezahlt man."
      }
    }
  ]
}
```

### Lesen 2: eight ads, five situations

Eight `texts` (a to h). Five `match` items; exactly one has the answer `x`: no ad fits. No ad is right twice.

```json
{
  "key": "beispiel-lesen-2",
  "part": "lesen-2",
  "title": "Anzeigen: Kurse und Hilfe",
  "topic": "freizeit",
  "level": "B1",
  "pool": "form-99",
  "texts": [
    {
      "heading": "Schwimmen für Erwachsene",
      "body": "Sie können noch nicht schwimmen? In kleinen Gruppen lernen Sie es ohne Stress. Immer dienstags um 19 Uhr im Hallenbad Nord."
    },
    {
      "heading": "Rad & Tat",
      "body": "Wir reparieren Ihr Fahrrad nicht, wir zeigen Ihnen, wie es geht! Werkzeug ist da. Jeden Samstag, Eintritt frei."
    },
    {
      "heading": "Nachhilfe Mathematik",
      "body": "Student gibt Schülern ab Klasse 5 Nachhilfe in Mathematik und Physik, auch am Wochenende. Ich komme gern zu Ihnen nach Hause."
    },
    {
      "heading": "Chor Klangfarben",
      "body": "Wir singen Lieder aus der ganzen Welt. Noten lesen müssen Sie nicht können. Proben am Mittwochabend in der Schule am Park."
    },
    {
      "heading": "Kochen wie im Urlaub",
      "body": "An einem Abend kochen Sie mit unserem Koch ein Menü aus Italien, Vietnam oder Marokko. Preis mit Essen und Getränken: 45 Euro."
    },
    {
      "heading": "Haus-Engel",
      "body": "Wir gießen Ihre Blumen, leeren den Briefkasten und füttern die Katze, während Sie verreist sind. Rufen Sie rechtzeitig an!"
    },
    {
      "heading": "Computer leicht gemacht",
      "body": "Kurs für Seniorinnen und Senioren: E-Mails schreiben, im Internet suchen, Fotos speichern. Vormittags, Geräte sind vorhanden."
    },
    {
      "heading": "Umzug Blitz",
      "body": "Zwei starke Männer, ein großer Wagen: Wir bringen Ihre Möbel schnell und günstig in die neue Wohnung. Auch am Samstag."
    }
  ],
  "items": [
    {
      "type": "match",
      "prompt": "Frau Petrov fährt drei Wochen in die Ferien und sucht jemanden für ihre Pflanzen.",
      "answer": "f",
      "explanation": {
        "english": "The service in ad f waters the flowers while people are away.",
        "german": "In Anzeige f gießt jemand die Blumen, wenn man nicht zu Hause ist."
      }
    },
    {
      "type": "match",
      "prompt": "Herr Sander singt gern, kann aber keine Noten lesen.",
      "answer": "d",
      "explanation": {
        "english": "The choir in ad d says that nobody needs to read music.",
        "german": "Im Chor (Anzeige d) muss man keine Noten lesen können."
      }
    },
    {
      "type": "match",
      "prompt": "Frau Yilmaz möchte ihr Fahrrad in eine Werkstatt bringen und repariert abholen.",
      "answer": "x",
      "explanation": {
        "english": "Ad b does not repair bikes: it only shows people how to do it themselves. No other ad fits.",
        "german": "In Anzeige b muss man sein Fahrrad selbst reparieren. Das möchte Frau Yilmaz nicht. Keine Anzeige passt."
      }
    },
    {
      "type": "match",
      "prompt": "Die Tochter von Familie Berg ist 13 und hat Probleme in Physik.",
      "answer": "c",
      "explanation": {
        "english": "The student in ad c helps pupils with mathematics and physics.",
        "german": "Der Student in Anzeige c hilft auch in Physik."
      }
    },
    {
      "type": "match",
      "prompt": "Herr Wolf ist 70 und möchte seinen Enkeln E-Mails schreiben.",
      "answer": "g",
      "explanation": {
        "english": "The course in ad g is for older people and covers writing emails.",
        "german": "Der Kurs in Anzeige g ist für ältere Menschen. Dort lernt man, E-Mails zu schreiben."
      }
    }
  ]
}
```

### Lesen 3: one text, two items

A letter, an email or a short article. First `true-false`, then `choice` with 3 options.

```json
{
  "key": "beispiel-lesen-3",
  "part": "lesen-3",
  "title": "Ein Brief vom Vermieter",
  "topic": "wohnen",
  "level": "B1",
  "pool": "practice",
  "texts": [
    {
      "heading": "Arbeiten an der Heizung",
      "body": "Liebe Mieterinnen und Mieter,\n\nin der Woche vom 6. bis zum 10. Mai wird in unserem Haus die Heizung erneuert. Die Wohnungen bleiben in dieser Zeit leider kalt, warmes Wasser haben Sie aber wie immer. Am Mittwoch, dem 8. Mai, müssen die Arbeiter auch in Ihre Wohnung. Bitte sorgen Sie dafür, dass an diesem Tag zwischen 8 und 13 Uhr jemand zu Hause ist. Sie können den Schlüssel auch beim Hausmeister abgeben.\n\nMit freundlichen Grüßen\nIhre Hausverwaltung"
    }
  ],
  "items": [
    {
      "type": "true-false",
      "prompt": "In der Woche gibt es kein warmes Wasser.",
      "answer": "falsch",
      "explanation": {
        "english": "Only the heating is off: \"warmes Wasser haben Sie aber wie immer\".",
        "german": "Nur die Heizung funktioniert nicht. Warmes Wasser gibt es wie immer."
      }
    },
    {
      "type": "choice",
      "prompt": "Was sollen die Mieter am 8. Mai machen?",
      "options": [
        "Die Arbeiter anrufen.",
        "Die Wohnung öffnen lassen.",
        "Die Heizung bezahlen."
      ],
      "answer": "b",
      "explanation": {
        "english": "The workers must get in: someone is at home, or the caretaker has the key.",
        "german": "Die Arbeiter müssen in die Wohnung. Jemand ist zu Hause, oder der Hausmeister hat den Schlüssel."
      }
    }
  ]
}
```

### Lesen 4: one information text, three items

Three `true-false` items.

```json
{
  "key": "beispiel-lesen-4",
  "part": "lesen-4",
  "title": "Regeln der Stadtbücherei",
  "topic": "medien",
  "level": "B1",
  "pool": "form-99",
  "texts": [
    {
      "heading": "So benutzen Sie die Stadtbücherei",
      "body": "Anmeldung\nFür die Anmeldung brauchen Sie einen Ausweis und eine Adresse in der Stadt. Kinder und Jugendliche unter 16 Jahren bringen außerdem die Unterschrift ihrer Eltern mit. Die Karte kostet für Erwachsene 18 Euro im Jahr, für Kinder und Jugendliche ist sie kostenlos.\n\nAusleihen\nBücher können Sie vier Wochen behalten, Filme und Spiele zwei Wochen. Brauchen Sie ein Buch länger, dann verlängern Sie es im Internet oder am Telefon, höchstens zweimal. Das geht nur, wenn niemand anderes auf das Buch wartet.\n\nZurückgeben\nWenn die Bücherei geschlossen ist, werfen Sie die Bücher einfach in den Kasten neben der Tür. Filme und Spiele geben Sie bitte immer an der Information ab, weil sie im Kasten kaputtgehen können. Kommen Sie zu spät, bezahlen Sie pro Tag und Medium 20 Cent.\n\nLesen und Lernen\nIm ersten Stock finden Sie ruhige Arbeitsplätze und Computer. Essen ist dort nicht erlaubt, Wasser in einer Flasche dürfen Sie mitbringen."
    }
  ],
  "items": [
    {
      "type": "true-false",
      "prompt": "Ein zehnjähriges Kind bezahlt nichts für die Karte.",
      "answer": "richtig",
      "explanation": {
        "english": "The card is free for children and young people; only adults pay 18 euros.",
        "german": "Für Kinder ist die Karte kostenlos. Nur Erwachsene bezahlen 18 Euro."
      }
    },
    {
      "type": "true-false",
      "prompt": "Man kann jedes Buch so oft verlängern, wie man möchte.",
      "answer": "falsch",
      "explanation": {
        "english": "Twice at most, and only if nobody else is waiting for the book.",
        "german": "Man kann ein Buch höchstens zweimal verlängern, und nur, wenn niemand darauf wartet."
      }
    },
    {
      "type": "true-false",
      "prompt": "Filme darf man in den Kasten neben der Tür werfen.",
      "answer": "falsch",
      "explanation": {
        "english": "The box is for books. Films and games go to the information desk because they can break.",
        "german": "In den Kasten kommen nur Bücher. Filme gibt man an der Information ab."
      }
    }
  ]
}
```

### Lesen 5: a formal letter with six gaps

The gaps are `{{1}}` to `{{6}}` in the text, each once and in order. Item 1 belongs to gap 1; it is a `choice` with 3
options and has no `prompt`. Items here name their grammar topic (see "Grammar topics of items" below).

```json
{
  "key": "beispiel-lesen-5",
  "part": "lesen-5",
  "title": "Beschwerde über eine Lampe",
  "topic": "einkaufen",
  "level": "B1",
  "pool": "form-99",
  "texts": [
    {
      "heading": "Reklamation",
      "body": "Sehr {{1}} Damen und Herren,\n\nam 3. März habe ich in Ihrem Geschäft eine Lampe gekauft. Leider funktioniert sie nicht mehr, {{2}} ich sie erst zweimal benutzt habe. Ich habe schon eine neue Birne gekauft, aber das hat nicht {{3}}.\n\nIch bitte Sie deshalb, mir eine neue Lampe zu schicken {{4}} mir das Geld zurückzugeben. Eine Kopie der Rechnung finden Sie in diesem Brief. Bitte teilen Sie mir mit, {{5}} ich die kaputte Lampe zurückschicken soll.\n\nIch freue mich {{6}} Ihre Antwort.\n\nMit freundlichen Grüßen\nAmira Haddad"
    }
  ],
  "items": [
    {
      "type": "choice",
      "options": [
        "geehrte",
        "liebe",
        "geehrten"
      ],
      "answer": "a",
      "explanation": {
        "english": "A formal letter opens with \"Sehr geehrte Damen und Herren\". After no article the plural ending is -e.",
        "german": "So beginnt ein formeller Brief: „Sehr geehrte Damen und Herren“."
      }
    },
    {
      "type": "choice",
      "options": [
        "weil",
        "obwohl",
        "damit"
      ],
      "answer": "b",
      "explanation": {
        "english": "\"Obwohl\" (although): one does not expect a lamp to break after two uses.",
        "german": "Die Lampe ist fast neu und trotzdem kaputt. Dafür braucht man „obwohl“."
      },
      "grammarTopic": "subordinate-clauses"
    },
    {
      "type": "choice",
      "options": [
        "helfen",
        "hilft",
        "geholfen"
      ],
      "answer": "c",
      "explanation": {
        "english": "The perfect tense needs the participle: hat … geholfen.",
        "german": "Das ist Perfekt: „hat“ und das Partizip „geholfen“."
      },
      "grammarTopic": "perfekt-haben"
    },
    {
      "type": "choice",
      "options": [
        "oder",
        "sondern",
        "denn"
      ],
      "answer": "a",
      "explanation": {
        "english": "Two possibilities are joined with \"oder\". \"Sondern\" needs a \"nicht\" before it.",
        "german": "Es gibt zwei Möglichkeiten: eine neue Lampe oder das Geld."
      }
    },
    {
      "type": "choice",
      "options": [
        "dass",
        "wann",
        "ob"
      ],
      "answer": "c",
      "explanation": {
        "english": "She does not know whether she should send it back: an indirect yes/no question takes \"ob\".",
        "german": "Die Frage ist: Soll ich die Lampe zurückschicken? Ja oder nein? Im Nebensatz steht dann „ob“."
      },
      "grammarTopic": "subordinate-clauses"
    },
    {
      "type": "choice",
      "options": [
        "über",
        "auf",
        "für"
      ],
      "answer": "b",
      "explanation": {
        "english": "\"Sich freuen auf\" is for something still to come, \"sich freuen über\" for something that has happened.",
        "german": "Die Antwort kommt erst noch. Deshalb: „sich freuen auf“."
      }
    }
  ]
}
```

## Schreiben

One (semi-)formal letter or email with 4 `points` to cover. In the exam the learner chooses between two, so a form has two
of these tasks: the first is task A, the second task B. The `modelAnswer` is a letter a good learner could write, and the
`explanation` says what makes it good. A task of Schreiben may also name `topicIdea` (see "Where the idea for a topic
came from" below).

```json
{
  "key": "beispiel-schreiben",
  "part": "schreiben",
  "title": "Den Kurs verpassen",
  "topic": "unterricht",
  "topicIdea": "Beispiel-Verlag",
  "level": "B1",
  "pool": "practice",
  "situation": "Sie besuchen einen Nähkurs an der Volkshochschule. Nächste Woche können Sie nicht kommen. Schreiben Sie an Ihre Kursleiterin, Frau Lorenz.",
  "points": [
    "Grund für Ihr Schreiben",
    "Wie lange Sie fehlen",
    "Was Sie zu Hause üben können",
    "Frage nach dem Material für die nächste Stunde"
  ],
  "modelAnswer": "Sehr geehrte Frau Lorenz,\n\nleider kann ich nächste Woche nicht zum Nähkurs kommen, weil meine Mutter operiert wird und ich ihr helfen muss. Ich fehle nur einmal, am 14. Mai bin ich wieder da.\n\nIch möchte nicht zu viel verpassen. Könnten Sie mir bitte schreiben, was ich zu Hause üben kann? Außerdem möchte ich wissen, welches Material ich für die nächste Stunde brauche.\n\nVielen Dank für Ihre Hilfe!\n\nMit freundlichen Grüßen\nDaniela Costa",
  "explanation": {
    "english": "All four points are there, each with at least one sentence. The letter has a formal greeting and close, uses \"Sie\" throughout and asks politely with \"könnten Sie\".",
    "german": "Alle vier Punkte kommen vor. Anrede und Gruß sind formell, und die Bitte ist höflich: „Könnten Sie …?“"
  }
}
```

### Where the idea for a topic came from

A study letter and a task of Schreiben may name, in the one optional field `topicIdea`, who suggested its topic: a short
name of 1 to 60 characters on one line. Learners see a small badge "Topic idea: {name}" beside the letter or the task in
practice, never in a mock exam. It says that the **topic** was suggested by that source; the text is always your own
(ADR 0008). In any other part the field is an error, as every unknown field is.

## Sprechen

A `script` holds what the `examiner` says and what the `partner` could answer, because two people practise these tasks
with each other. Every step (`stage`) needs at least one line of each, and a script has up to 60 lines. The points are what
stands on the sheet: 4 to 10 in Sprechen 1, 3 to 8 in Sprechen 3.

### Sprechen 1: introduce yourself (1A), a follow-up question (1B)

```json
{
  "key": "beispiel-sprechen-1",
  "part": "sprechen-1",
  "title": "Sich vorstellen",
  "topic": "person",
  "level": "A2",
  "pool": "form-99",
  "points": [
    "Name",
    "Geburtsort",
    "Wohnort",
    "Arbeit oder Beruf",
    "Familie",
    "Sprachen"
  ],
  "script": [
    {
      "stage": "1A",
      "role": "examiner",
      "text": "Würden Sie sich bitte vorstellen? Erzählen Sie uns etwas über sich. Die Wörter auf dem Blatt helfen Ihnen."
    },
    {
      "stage": "1A",
      "role": "partner",
      "text": "Mein Name ist Elif Aydin. Ich bin in Izmir geboren und wohne seit drei Jahren in Kassel. Ich arbeite als Verkäuferin und habe zwei Kinder. Ich spreche Türkisch, Englisch und ein bisschen Deutsch."
    },
    {
      "stage": "1B",
      "role": "examiner",
      "text": "Sie haben gesagt, dass Sie als Verkäuferin arbeiten. Was gefällt Ihnen an dieser Arbeit?"
    },
    {
      "stage": "1B",
      "role": "partner",
      "text": "Ich mag den Kontakt mit den Menschen. Manchmal ist es anstrengend, weil ich lange stehen muss, aber meine Kolleginnen sind sehr nett."
    }
  ]
}
```

Each line of the examiner is a question of its own: speaking practice (#149) shows the next one only once the learner
has answered the one before, as in the exam. This task for practice has two follow-up questions:

```json
{
  "key": "beispiel-sprechen-1-praxis",
  "part": "sprechen-1",
  "title": "Über sich sprechen",
  "topic": "person",
  "level": "A2",
  "pool": "practice",
  "points": [
    "Name",
    "Herkunft",
    "Wohnort",
    "Beruf",
    "Familie",
    "Hobbys"
  ],
  "script": [
    {
      "stage": "1A",
      "role": "examiner",
      "text": "Bitte stellen Sie sich vor. Die Wörter auf dem Blatt helfen Ihnen."
    },
    {
      "stage": "1A",
      "role": "partner",
      "text": "Ich heiße Jonas Berg und komme aus Graz. Seit einem Jahr wohne ich in Bremen. Ich bin Koch in einem kleinen Restaurant. Ich bin verheiratet und wir haben eine Tochter. In meiner Freizeit fahre ich gern Fahrrad."
    },
    {
      "stage": "1B",
      "role": "examiner",
      "text": "Sie fahren gern Fahrrad. Wohin fahren Sie am liebsten?"
    },
    {
      "stage": "1B",
      "role": "partner",
      "text": "Am liebsten fahre ich am Fluss entlang, weil es dort ruhig ist. Am Sonntag fahre ich oft mit meiner Tochter zum See."
    },
    {
      "stage": "1B",
      "role": "examiner",
      "text": "Und was kochen Sie selbst gern zu Hause?"
    },
    {
      "stage": "1B",
      "role": "partner",
      "text": "Zu Hause koche ich gern Suppe, weil das schnell geht. Am Wochenende backe ich manchmal Brot."
    }
  ]
}
```

### Sprechen 2: describe a photo (2A), own experience (2B)

One photo per task. In the exam the two partners get different photos, so a form has two of these tasks. `alt` describes the
photo in German for those who can't see it. The `credit` says whose photo it is; the attribution and the name of the license
are required, `licenseUrl` and `sourceUrl` are optional. The picture's name has only lower-case letters, digits and hyphens and
ends in `.avif`, `.jpg`, `.jpeg`, `.png` or `.webp`. A photo's description is public and must give nothing away.

```json
{
  "key": "beispiel-sprechen-2",
  "part": "sprechen-2",
  "title": "Auf dem Markt",
  "topic": "einkaufen",
  "level": "B1",
  "pool": "practice",
  "photo": {
    "file": "photos/markt.png",
    "alt": "Eine Verkäuferin steht auf dem Markt hinter einem Stand mit Obst. Vor dem Stand steht ein Kunde mit einer Tasche.",
    "credit": {
      "attribution": "Vashabid",
      "licenseName": "CC0 1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/"
    }
  },
  "script": [
    {
      "stage": "2A",
      "role": "examiner",
      "text": "Sie haben ein Foto bekommen. Was sehen Sie auf dem Foto? Was für eine Situation ist das?"
    },
    {
      "stage": "2A",
      "role": "partner",
      "text": "Auf dem Foto sehe ich einen Markt. Links steht ein Mann mit einer Tasche, er möchte vielleicht Obst kaufen. Rechts steht die Verkäuferin hinter dem Stand. Es gibt rote und grüne Äpfel und Orangen."
    },
    {
      "stage": "2B",
      "role": "examiner",
      "text": "Wo kaufen Sie ein? Erzählen Sie bitte. Wie ist das in Ihrem Heimatland?"
    },
    {
      "stage": "2B",
      "role": "partner",
      "text": "Meistens kaufe ich im Supermarkt ein, weil er abends lange offen ist. In meinem Heimatland gehen wir fast jeden Tag auf den Markt und sprechen über den Preis. Das vermisse ich ein bisschen."
    }
  ]
}
```

### Sprechen 3: plan something together

```json
{
  "key": "beispiel-sprechen-3",
  "part": "sprechen-3",
  "title": "Ein Fest im Hof planen",
  "topic": "wohnen",
  "level": "B1",
  "pool": "form-99",
  "situation": "In Ihrem Haus wohnen viele neue Familien. Sie möchten zusammen mit Ihrer Partnerin oder Ihrem Partner ein Fest im Hof organisieren, damit sich alle kennenlernen. Planen Sie, was Sie machen möchten.",
  "points": [
    "Wann?",
    "Essen und Getränke?",
    "Wer hilft?",
    "Musik und Spiele?",
    "Einladung?"
  ],
  "script": [
    {
      "stage": "3",
      "role": "examiner",
      "text": "Sie möchten zusammen ein Fest im Hof organisieren. Auf dem Blatt stehen einige Punkte. Sprechen Sie miteinander und machen Sie einen Plan."
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Ich schlage vor, dass wir das Fest an einem Samstag machen. Was meinst du?"
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Das ist eine gute Idee, aber nicht jeder isst Fleisch. Vielleicht bringt jede Familie etwas mit."
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Einverstanden. Dann schreibe ich die Einladung, und du fragst die Nachbarn nach Tischen."
    }
  ]
}
```

Speaking practice with an AI partner (#155) gives the AI the situation, the points and the examiner's lines; the partner's
lines are not sent: the AI says its own. This task for practice is one of them:

```json
{
  "key": "beispiel-sprechen-3-praxis",
  "part": "sprechen-3",
  "title": "Einen Ausflug mit dem Kurs planen",
  "topic": "freizeit",
  "level": "A2",
  "pool": "practice",
  "situation": "Ihr Deutschkurs möchte am Ende des Kurses zusammen einen Ausflug machen. Sie sollen den Ausflug mit Ihrer Partnerin oder Ihrem Partner planen.",
  "points": [
    "Wohin?",
    "Wann?",
    "Wie fahren?",
    "Essen?",
    "Kosten?"
  ],
  "script": [
    {
      "stage": "3",
      "role": "examiner",
      "text": "Ihr Kurs macht einen Ausflug. Auf dem Blatt stehen einige Punkte. Sprechen Sie miteinander und planen Sie den Ausflug."
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Wollen wir an den See fahren? Dort kann man spazieren gehen."
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Mit dem Zug ist es billiger als mit dem Bus. Was meinst du?"
    },
    {
      "stage": "3",
      "role": "partner",
      "text": "Gut, dann bringt jeder etwas zu essen mit, und wir machen ein Picknick."
    }
  ]
}
```

## Exam forms

A form is one whole practice exam: the keys of its tasks in exam order. Every task in it has the form's key as its `pool`,
and every task with that pool is in it. The number in the key is the number of the practice exam (`form-99` belongs to the
example).

| Part | Tasks in a form |
| --- | --- |
| Hören 1, 2, 3, 4 | 4, 5, 4, 1 |
| Lesen 1, 2, 3, 4, 5 | 1, 1, 3, 1, 1 |
| Schreiben | 2 (task A, task B) |
| Sprechen 1, 2, 3 | 1, 2, 1 |

Together that is 45 items in Hören and Lesen. A part may be missing altogether while you are still writing (the checker
warns); a part that is there must be complete.

```json
{
  "key": "form-99",
  "title": "Beispielprüfung (Auszug)",
  "tasks": [
    "beispiel-hoeren-4",
    "beispiel-lesen-1",
    "beispiel-lesen-2",
    "beispiel-lesen-4",
    "beispiel-lesen-5",
    "beispiel-sprechen-1",
    "beispiel-sprechen-3"
  ]
}
```

## Grammar topics of items

An item of Hören or Lesen may name the grammar topic it tests in `grammarTopic`: Wörter's id of the topic, which is the topic's
import key in Vashabid (`subordinate-clauses`, `perfekt-haben`, `dative`). After checking the item, a learner gets a link to
the topic and its exercises. Leave it out where no single topic fits: an item about the meaning of a text has none.

The checker only checks the form of the id, as it needs no database. The import names every item whose topic Vashabid does not
have; such an item has no link until a Wörter import brings the topic. Lesen 5 above names three.

## Exam phrases

`phrases/` holds the **exam phrases**: phrases for a purpose in a letter or a conversation, which learners with the exam area
learn as phrase cards in their review. They are not Wörter's phrases (idioms and fixed expressions). Each file is a list; each
phrase has these fields and no others:

| Field | What it holds |
| --- | --- |
| `key` | Lower-case letters, digits and hyphens, unique in the whole folder. Never change it: the learners' cards hang on it. |
| `purpose` | `open-letter`, `close-letter`, `complain`, `apologise`, `ask-information`, `ask-back`, `appointment`, `suggest`, `agree`, `disagree`, `refuse`, `give-reason`, `describe-photo` |
| `german` | The phrase, with `…` where the learner's own words go |
| `english` | What it means, in English; no Bangla |
| `register` | `formal` (for people one says *Sie* to), `informal` (*du*), or `both` |
| `example` | One German sentence that uses the phrase |

The interface names the purposes and registers in the learner's language; the phrase, its English and its example are shown
as written. A phrase that left the folder is retired like a task: its cards stay, but no longer come up.

```json
[
  {
    "key": "beispiel-beschweren",
    "purpose": "complain",
    "german": "Leider muss ich mich über … beschweren.",
    "english": "Unfortunately I have to complain about …",
    "register": "formal",
    "example": "Leider muss ich mich über den Lärm im Treppenhaus beschweren."
  },
  {
    "key": "beispiel-vorschlagen",
    "purpose": "suggest",
    "german": "Wie wäre es, wenn wir …?",
    "english": "How about we …?",
    "register": "both",
    "example": "Wie wäre es, wenn wir am Samstag zusammen auf den Markt gehen?"
  },
  {
    "key": "beispiel-ablehnen",
    "purpose": "refuse",
    "german": "Das kommt leider nicht infrage.",
    "english": "I'm afraid that is out of the question.",
    "register": "formal",
    "example": "Eine Woche früher? Das kommt leider nicht infrage."
  },
  {
    "key": "beispiel-zustimmen",
    "purpose": "agree",
    "german": "Ich bin ganz deiner Meinung.",
    "english": "I completely agree with you.",
    "register": "informal",
    "example": "Ich bin ganz deiner Meinung: Das Fest machen wir im Garten."
  }
]
```

## Study letters

`study/` holds the **study letters** (the glossary has the term): example letters that a learner reads on purpose before writing,
point by point, with the same point at A2 beside the B1 version. One JSON file per letter; the key inside counts. A study letter is
not an exam task: it never counts for readiness, attempts or the plan for the day. Like the rest of the exam content, real study
letters are private (ADR 0008); only the invented example below is in the repository.

| Field | What it holds |
| --- | --- |
| `key` | Lower-case letters, digits and hyphens, unique in the folder. Never change it. |
| `order` | 1, 2, 3 …: the place in the list, unique in the folder |
| `title`, `topic` | The title in German; one of the 14 topics of a task |
| `topicIdea` | Optional: who suggested the topic, 1 to 60 characters on one line (see Schreiben above) |
| `register` | `formal`, `semi-formal` or `informal` |
| `situation` | The task as a task states it, in German |
| `points` | Exactly 4 texts: the points to answer |
| `greeting`, `signOff` | One sentence each |
| `opening`, `closing` | 1 to 2 sentences each |
| `sections` | Exactly 4, in point order. Each: `point` (1 to 4), `sentences` (2 to 3, the B1 sentences that answer the point), `a2` (1 to 2 sentences: the same point at A2) and `whyB1` (`english`, `german`, `bangla`: why the B1 version earns more) |
| `signature` | The name under the letter |
| `criteria` | `task`, `communication`, `correctness` and `vocabulary`, each with `english`, `german` and `bangla`: why the letter is B1 |
| `phraseTable` | A list of `purpose` (an exam phrase purpose) and `sentence` (the id of a sentence of the letter) |

A **sentence** has `id` (lower-case letters, digits and hyphens, unique in the letter), `german`, `english` and `bangla`, and optionally:

- `phrases`: `text` (a piece of the German sentence that stands there once, and does not overlap another phrase or variant text of the sentence) and `phrase` (the key of an exam phrase in `phrases/`), which marks the phrase in the letter;
- `variants`: `text` (the same rules as a phrase's) and `options` (2 to 3 other ways of saying it), for the mode that swaps phrases;
- `audio`: the file name of the sentence's recording. Don't write it: `pnpm exam:audio` does ([`docs/exam-audio.md`](exam-audio.md)).

The B1 letter (greeting, opening, the sections' sentences, closing, sign-off and signature) has 90 to 150 words. The Bangla is
plain and short; the learner sees it marked as an AI translation.

```json
{
  "key": "beispiel-heizung",
  "order": 1,
  "title": "Die Heizung ist kalt",
  "topic": "wohnen",
  "topicIdea": "Beispiel-Verlag",
  "register": "formal",
  "situation": "Seit einer Woche funktioniert die Heizung in Ihrer Wohnung nicht. Schreiben Sie an die Hausverwaltung.",
  "points": [
    "Was das Problem ist",
    "Was Sie schon versucht haben",
    "Bitte um eine Reparatur bis zu einem Termin",
    "Wann Sie zu Hause sind"
  ],
  "greeting": {
    "id": "greeting",
    "german": "Sehr geehrte Damen und Herren,",
    "english": "Dear Sir or Madam,",
    "bangla": "সম্মানিত মহোদয়/মহোদয়াগণ,"
  },
  "opening": [
    {
      "id": "opening-1",
      "german": "ich wohne in der Gartenstraße 12 in der Wohnung 5 und schreibe Ihnen wegen eines Problems.",
      "english": "I live at Gartenstraße 12, flat 5, and I am writing to you about a problem.",
      "bangla": "আমি গার্টেনস্ট্রাসে ১২ নম্বরে, ৫ নম্বর ফ্ল্যাটে থাকি এবং একটি সমস্যার কারণে আপনাকে লিখছি।"
    }
  ],
  "sections": [
    {
      "point": 1,
      "sentences": [
        {
          "id": "p1-1",
          "german": "Seit einer Woche bleibt die Heizung in meiner Wohnung kalt.",
          "english": "For a week now the heating in my flat has stayed cold.",
          "bangla": "এক সপ্তাহ ধরে আমার ফ্ল্যাটের হিটার ঠান্ডা থাকছে।"
        },
        {
          "id": "p1-2",
          "german": "Leider muss ich mich darüber beschweren, weil mein kleiner Sohn abends im Wohnzimmer friert.",
          "english": "Unfortunately I have to complain about it, because my little son is cold in the living room in the evening.",
          "bangla": "দুঃখের বিষয়, এ নিয়ে আমাকে অভিযোগ করতে হচ্ছে, কারণ সন্ধ্যায় বসার ঘরে আমার ছোট ছেলের শীত করে।",
          "phrases": [
            {
              "text": "Leider muss ich mich darüber beschweren",
              "phrase": "beispiel-beschweren"
            }
          ]
        }
      ],
      "a2": [
        {
          "id": "p1-a2-1",
          "german": "Die Heizung ist kaputt. Es ist kalt.",
          "english": "The heating is broken. It is cold.",
          "bangla": "হিটার নষ্ট। ঠান্ডা লাগছে।"
        }
      ],
      "whyB1": {
        "english": "B1 gives a reason with \"weil\" and says since when the problem exists.",
        "german": "B1 nennt einen Grund mit „weil“ und sagt, seit wann das Problem besteht.",
        "bangla": "B1-এ \"weil\" দিয়ে কারণ বলা হয় এবং সমস্যাটি কবে থেকে, তাও জানানো হয়।"
      }
    },
    {
      "point": 2,
      "sentences": [
        {
          "id": "p2-1",
          "german": "Ich habe zuerst den Thermostat kontrolliert und danach den Heizkörper entlüftet.",
          "english": "First I checked the thermostat and then I bled the radiator.",
          "bangla": "আমি প্রথমে থার্মোস্ট্যাট দেখেছি, তারপর হিটারের বাতাস বের করেছি।"
        },
        {
          "id": "p2-2",
          "german": "Leider wurde es danach nicht besser.",
          "english": "Unfortunately it did not get better after that.",
          "bangla": "দুঃখের বিষয়, এরপরও অবস্থা ভালো হয়নি।"
        }
      ],
      "a2": [
        {
          "id": "p2-a2-1",
          "german": "Ich habe die Heizung angemacht. Sie geht nicht.",
          "english": "I turned the heating on. It does not work.",
          "bangla": "আমি হিটার চালিয়েছি। এটা চলছে না।"
        }
      ],
      "whyB1": {
        "english": "B1 says what was done in the right order (\"zuerst … danach\") and in the perfect tense.",
        "german": "B1 nennt die Schritte in der richtigen Reihenfolge („zuerst … danach“) und im Perfekt.",
        "bangla": "B1-এ কাজগুলো সঠিক ক্রমে (\"zuerst … danach\") এবং Perfekt কালে বলা হয়।"
      }
    },
    {
      "point": 3,
      "sentences": [
        {
          "id": "p3-1",
          "german": "Deshalb bitte ich Sie, die Heizung bis nächsten Freitag reparieren zu lassen.",
          "english": "That is why I ask you to have the heating repaired by next Friday.",
          "bangla": "তাই আমি আপনাকে অনুরোধ করছি, আগামী শুক্রবারের মধ্যে হিটারটি মেরামত করাতে।",
          "variants": [
            {
              "text": "Deshalb bitte ich Sie",
              "options": [
                "Aus diesem Grund bitte ich Sie",
                "Darum bitte ich Sie"
              ]
            }
          ]
        },
        {
          "id": "p3-2",
          "german": "Wenn das nicht möglich ist, rufen Sie mich bitte an.",
          "english": "If that is not possible, please call me.",
          "bangla": "যদি তা সম্ভব না হয়, অনুগ্রহ করে আমাকে ফোন করুন।"
        }
      ],
      "a2": [
        {
          "id": "p3-a2-1",
          "german": "Bitte reparieren Sie die Heizung.",
          "english": "Please repair the heating.",
          "bangla": "দয়া করে হিটার মেরামত করুন।"
        }
      ],
      "whyB1": {
        "english": "B1 asks politely with \"bitte ich Sie … zu lassen\", names a date and offers another way.",
        "german": "B1 bittet höflich („bitte ich Sie … zu lassen“), nennt einen Termin und bietet eine Alternative an.",
        "bangla": "B1-এ ভদ্রভাবে অনুরোধ করা হয় (\"bitte ich Sie … zu lassen\"), একটি তারিখ বলা হয় এবং বিকল্পও দেওয়া হয়।"
      }
    },
    {
      "point": 4,
      "sentences": [
        {
          "id": "p4-1",
          "german": "Ich bin von Montag bis Mittwoch ab 16 Uhr zu Hause.",
          "english": "I am at home from Monday to Wednesday from 4 pm.",
          "bangla": "আমি সোমবার থেকে বুধবার বিকেল ৪টা থেকে বাড়িতে থাকি।"
        },
        {
          "id": "p4-2",
          "german": "Wie wäre es, wenn der Techniker am Dienstag kommt?",
          "english": "How about the technician coming on Tuesday?",
          "bangla": "প্রযুক্তিবিদ মঙ্গলবার এলে কেমন হয়?",
          "phrases": [
            {
              "text": "Wie wäre es, wenn",
              "phrase": "beispiel-vorschlagen"
            }
          ]
        },
        {
          "id": "p4-3",
          "german": "Am Donnerstag können Sie mich auch vormittags erreichen.",
          "english": "On Thursday you can also reach me in the morning.",
          "bangla": "বৃহস্পতিবার আপনি সকালেও আমাকে পাবেন।"
        }
      ],
      "a2": [
        {
          "id": "p4-a2-1",
          "german": "Ich bin am Montag zu Hause.",
          "english": "I am at home on Monday.",
          "bangla": "আমি সোমবার বাড়িতে আছি।"
        }
      ],
      "whyB1": {
        "english": "B1 gives times exactly and makes a suggestion instead of only naming one day.",
        "german": "B1 nennt die Zeiten genau und macht einen Vorschlag, statt nur einen Tag zu nennen.",
        "bangla": "B1-এ সময় সুনির্দিষ্টভাবে বলা হয় এবং শুধু একটি দিন না বলে একটি প্রস্তাব দেওয়া হয়।"
      }
    }
  ],
  "closing": [
    {
      "id": "closing-1",
      "german": "Vielen Dank im Voraus für Ihre Hilfe.",
      "english": "Many thanks in advance for your help.",
      "bangla": "আপনার সাহায্যের জন্য আগাম ধন্যবাদ।"
    }
  ],
  "signOff": {
    "id": "sign-off",
    "german": "Mit freundlichen Grüßen",
    "english": "Yours faithfully",
    "bangla": "বিনীত শুভেচ্ছান্তে"
  },
  "signature": "Maria Beispiel",
  "criteria": {
    "task": {
      "english": "All four points are answered, each with at least two sentences.",
      "german": "Alle vier Punkte werden beantwortet, jeder mit mindestens zwei Sätzen.",
      "bangla": "চারটি পয়েন্টেরই উত্তর আছে, প্রতিটিতে অন্তত দুটি বাক্য।"
    },
    "communication": {
      "english": "Greeting, closing and \"Sie\" fit a letter to a property management; the order is clear.",
      "german": "Anrede, Schluss und „Sie“ passen zu einem Brief an die Hausverwaltung; die Reihenfolge ist klar.",
      "bangla": "সম্বোধন, সমাপ্তি ও \"Sie\" বাড়ির ব্যবস্থাপনা অফিসে লেখা চিঠির সঙ্গে মানানসই; ক্রম স্পষ্ট।"
    },
    "correctness": {
      "english": "Verb position is right in main and subordinate clauses; the perfect tense is formed correctly.",
      "german": "Die Verbstellung stimmt in Haupt- und Nebensätzen; das Perfekt ist richtig gebildet.",
      "bangla": "মূল ও অধীন বাক্যে ক্রিয়ার অবস্থান ঠিক; Perfekt সঠিকভাবে গঠিত।"
    },
    "vocabulary": {
      "english": "Words fit the topic (Heizkörper, entlüften, reparieren) and linking words vary (weil, deshalb, danach).",
      "german": "Die Wörter passen zum Thema (Heizkörper, entlüften, reparieren), und die Verbindungswörter wechseln (weil, deshalb, danach).",
      "bangla": "শব্দগুলো বিষয়ের সঙ্গে মানানসই (Heizkörper, entlüften, reparieren) এবং সংযোজক শব্দ বদলে বদলে এসেছে (weil, deshalb, danach)।"
    }
  },
  "phraseTable": [
    {
      "purpose": "open-letter",
      "sentence": "opening-1"
    },
    {
      "purpose": "complain",
      "sentence": "p1-2"
    },
    {
      "purpose": "suggest",
      "sentence": "p4-2"
    },
    {
      "purpose": "close-letter",
      "sentence": "closing-1"
    }
  ]
}
```

## Strategy pages

`strategy/` holds the **strategy pages**: one Markdown file per exam part and language, what the part asks, the traps, the time to
spend and a worked example. A file is named `<part>.<language>.md` (`schreiben.en.md`): the checker compares it with the front matter. Each file starts with front matter between `---` lines, each key once:

| Field | What it holds |
| --- | --- |
| `part` | An exam part: `hoeren-1` … `sprechen-3`, `schreiben` |
| `language` | `en` or `de`; a learner whose language has no page gets the English one |
| `title` | The page's heading |
| `page` | Only on a **further page**: its name, lower-case letters, digits and hyphens, not a language code (`en`, `de`, `bn`) |
| `order` | Only on a further page: its place among them, 1, 2, 3 … |

Beside its main page a part may have **further pages**, for example building blocks for a letter, linking words or typical
mistakes. A further page has both `page` and `order`, and its file is named `<part>.<page>.<language>.md`
(`schreiben.linking-words.en.md`). There is one page per part, `page` and language. Learning → Schreiben lists them under the
strategy page, in `order`; each has its own address, with the same choice of English or German.

The body may hold `##` headings, paragraphs, lists (`-` or `1.`), `**bold**`, `*italic*`, `***both***`, tables and folded
sections, and nothing else: no `<` or `>` (so no HTML or quotes), links (also reference links), images, code, indented lines,
`1)` lists, `__bold__` or `_italic_`, underlined headings, horizontal rules, `~~strikethrough~~`, backticks or nested lists.
A folder or file whose name starts with a dot (`.git`, the generator's `.rewrites`) is neither read nor warned about.

**Tables** are GitHub's pipe form: a header row, a line of dashes, then at least one row. Every line starts and ends with `|`
and has as many cells as the header; alignment colons are allowed and mean nothing. Cells may hold bold and italic. A `|`
inside a cell is not supported. A table that is not well-formed is an error that names its line.

**Folded sections**: a heading `## + Answers` is closed until the reader opens it, and holds what follows up to the next
`##` heading (the answers of an exercise).

**Italic text in an English page is German** (`*weil*`, and `***weil***`, which is bold and italic): the page marks it as
German for screen readers. Do not use italics for English there. In a table or list, German stands upright in the text's
colour and a `***word***` in the accent colour, so write German and English side by side there, as in
`*Deshalb* ***war*** *ich zu spät.*`

````markdown
---
part: schreiben
language: en
title: How the writing part works
---

## What is asked

You write one letter or email of about 80 words. The task names a situation and **four points**. Each point needs at least one sentence of its own.

## The traps

- A missing point costs more than a weak sentence. Tick the four points off as you write.
- Use *Sie* with strangers and offices, *du* with friends.
- Start with a greeting and end with a close and your name.

## Time

1. 3 minutes: read the task and note a sentence for each point.
2. 15 minutes: write.
3. 2 minutes: check verbs, endings and the four points.

## A worked example

Task: the heating is broken, write to the property management. Point 3 is "ask for a repair by a date". A good sentence: "Deshalb bitte ich Sie, die Heizung bis nächsten Freitag reparieren zu lassen."
````

````markdown
---
part: schreiben
language: de
title: So funktioniert der Teil Schreiben
---

## Was verlangt wird

Sie schreiben einen Brief oder eine E-Mail mit etwa 80 Wörtern. Die Aufgabe nennt eine Situation und **vier Punkte**. Zu jedem Punkt schreiben Sie mindestens einen eigenen Satz.

## Die Fallen

- Ein fehlender Punkt kostet mehr als ein schwacher Satz. Haken Sie die vier Punkte beim Schreiben ab.
- Schreiben Sie *Sie* an Fremde und Ämter, *du* an Freunde.
- Beginnen Sie mit einer Anrede und enden Sie mit Gruß und Namen.

## Die Zeit

1. 3 Minuten: Aufgabe lesen und zu jedem Punkt einen Satz notieren.
2. 15 Minuten: schreiben.
3. 2 Minuten: Verben, Endungen und die vier Punkte prüfen.

## Ein Beispiel

Aufgabe: Die Heizung ist kaputt, Sie schreiben an die Hausverwaltung. Punkt 3 heißt „Bitte um Reparatur bis zu einem Termin“. Ein guter Satz: „Deshalb bitte ich Sie, die Heizung bis nächsten Freitag reparieren zu lassen.“
````

A further page, in both languages:

````markdown
---
part: schreiben
page: linking-words
order: 1
language: en
title: Linking words
---

## Reasons and results

A linking word shows how two sentences belong together. After *weil* the verb goes to the end.

| German | English |
| --- | --- |
| *Ich komme später,* ***weil*** *der Bus ausfällt.* | I am coming later **because** the bus is cancelled. |
| *Der Bus fällt aus.* ***Deshalb*** *komme ich später.* | The bus is cancelled. **That is why** I am coming later. |

## Exercise

Join the two sentences.

1. *Ich rufe an. Ich habe eine Frage.* (weil)
2. *Es regnet. Wir bleiben zu Hause.* (deshalb)

## + Answers

1. *Ich rufe an,* ***weil*** *ich eine Frage habe.*
2. *Es regnet.* ***Deshalb*** *bleiben wir zu Hause.*
````

````markdown
---
part: schreiben
page: linking-words
order: 1
language: de
title: Verbindungswörter
---

## Grund und Folge

Ein Verbindungswort zeigt, wie zwei Sätze zusammengehören. Nach *weil* steht das Verb am Ende.

| Wort | Beispiel |
| --- | --- |
| **weil** | *Ich komme später,* ***weil*** *der Bus ausfällt.* |
| **deshalb** | *Der Bus fällt aus.* ***Deshalb*** *komme ich später.* |

## Übung

Verbinden Sie die zwei Sätze.

1. *Ich rufe an. Ich habe eine Frage.* (weil)
2. *Es regnet. Wir bleiben zu Hause.* (deshalb)

## + Lösungen

1. *Ich rufe an,* ***weil*** *ich eine Frage habe.*
2. *Es regnet.* ***Deshalb*** *bleiben wir zu Hause.*
````

## What the checker says

`pnpm exam:check <folder>` lists its findings per file, with the field. **Errors** stop the import, and nothing of the folder
is imported: a file that can't be read, a missing or unknown field, a wrong number of items or options, a missing explanation,
an answer that is not among the options, the same option twice in one item, a speaker without a turn, Hören 4 items out of the order the people speak in, a key used twice, a
form that doesn't fit its tasks, a study letter whose sections, sentence counts, ids, phrase or variant texts (missing, twice in the sentence or overlapping), phrase keys (in any sentence, A2 too) or phrase table do not fit, a strategy page with a part or language that is not allowed, `page` without `order` or the reverse, a file name that is not its part, page and language, a repeated front matter key, with Markdown beyond the allowed (a table that is not well-formed among it), or a second page for a part, page and language, a missing photo, a link instead of a file, audio that was made from an older transcript or
sentence, a study letter's `audio` that names no recording made for the sentence, or one whose file is missing or changed (run `pnpm exam:audio` again). **Warnings**
don't stop it, but look at them:

- **Length**, in words: Hören 1 and 2 30 to 90, Hören 3 60 to 170, each opinion of Hören 4 25 to 90, Lesen 1 40 to 220, each ad
  15 to 70, Lesen 3 60 to 180, Lesen 4 130 to 350, Lesen 5 60 to 180, the model answer 50 to 160.
- **Right answers** that sit too often in one place: more than 60 % at one of three options, or more than 70 % `richtig` or
  `falsch`. In one task from 5 such items on (3 for true/false, which must not all be the same), and over all tasks of a part
  in one pool from 6 on. From 10 on, also an answer that is never right. Each exam form is judged by the same numbers over
  all its parts together, and over the parts that have too few items to be judged alone.
- **Duplicates**: two tasks with the same text, or two items with the same question and the same options.
- **Study letters**: orders that do not run 1 to n without gaps; a phrase of another register than the letter (formal and semi-formal
  letters take formal phrases, informal letters informal ones, `both` fits all); files in `study/` that are not `.json` and in
  `strategy/` that are not `.md`, which are not read; a B1 letter of 90 to 99 or 141 to 150 words (outside 90 to 150 is an error); a situation that is the same as
  the one of a Schreiben task or another study letter; with `--list`, words that are not on the exam word list (by their lower-case
  form, so an inflected form shows too).
- **Audio** that failed its check (it is not imported), or that belongs to a task the folder does not have.

## Importing again

The rules are those of the Wörter import (ADR 0001): an unchanged task is not touched, a changed one is updated, and a task
somebody has edited in Vashabid is kept and reported. If the folder brings something new for an edited task, that is an import
conflict, which an editor settles in the admin area. Study letters and strategy pages follow the same rules: a typo an editor fixes in a study letter in the admin area stays at the next import, and a letter or page that left the folder is retired.

A task that left the folder while somebody has an unpublished draft of it stays published: the import never publishes a draft,
so it retires only the draft. Every import lists such tasks under a heading of their own. To retire one, publish the draft, or
discard it and import again. Two imports at once run one after the other.
