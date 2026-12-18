# Exam word list: the file format

The exam word list is the exam maker's work and stays private, like the exam bundle (ADR 0008). It is written in a private
file and brought in with a command. This document is for whoever makes that file, a person or an agent. The terms are in
[`GLOSSARY.md`](../GLOSSARY.md), "Exam practice".

```bash
pnpm exam-words:check <file>    # finds mistakes; needs no database
pnpm import:exam-words <file>   # checks, then imports into the database of DATABASE_URL
```

[`src/lib/exam-word-list/example/exam-word-list.csv`](../src/lib/exam-word-list/example/exam-word-list.csv) is a small
invented list made of the seed fixture's words. It is the tests' list, and the seed's where `SEED_EXAMPLE_EXAM_WORD_LIST=true`
(development, CI, the browser tests; never the live site). **Never commit the real list.**

## The file

UTF-8 text. The first line is the header, then one list entry per line:

```csv
lemma,wordType,topics,word
# A line that begins with # is a comment; empty lines don't count.
Angst,noun,gesundheit
anfangen,verb,arbeit;ausbildung
bitte,adverb,
sein,verb,person,sein
Krankenkasse,noun,gesundheit;aemter
```

| Field | What it holds |
| --- | --- |
| `lemma` | The bare dictionary form, as a word's lemma: a noun without its article (`Angst`, not `die Angst`), a verb in the infinitive, `sich` left out. |
| `wordType` | `noun`, `verb`, `adjective`, `adverb`, `preposition`, `conjunction`, `interjection`, `pronoun`, `numeral`, `article-determiner`, `preposition-contraction` or `particle`: Wörter's parts of speech, as in the admin area. |
| `topics` | The entry's exam topics, separated by `;`: `aemter`, `arbeit`, `arbeitssuche`, `ausbildung`, `banken`, `einkaufen`, `freizeit`, `gesundheit`, `kinder`, `medien`, `mobilitaet`, `person`, `unterricht`, `wohnen`. Empty: the entry is listed under "Other topics". |
| `word` | Optional. The slug of the one word the entry means (`der-mann`, `sein-article-determiner`), where lemma and word type match more than one word. |

The file has no quoting: a value never holds a comma or a quotation mark. Lemma and word type together appear only once.
So two different words with the same lemma and word type can't both be on the list: `word` picks the one that is.
Lemmas are read composed (Unicode NFC), as Wörter writes them, whichever way the file was saved.

## How the import matches

Each entry is matched to a word by lemma and word type, as the Wörter import key is made; with `word` set, to the word of
that slug, which must have the entry's lemma and word type. Only active, published words count. The import prints:

- how many entries matched a word;
- the entries that matched **more than one word**: they get no word until `word` settles them in the file;
- the entries that matched **none**, the missing words. They come in later through the Wörter import, never through
  this one; import the list again afterwards.

The file is always the **whole** list: an entry that is no longer in it is retired (archived, never deleted) at the next
import, and comes back when its line does. Importing the same file again changes nothing. An entry an editor changed in
the admin area keeps its changes; where the file brings other values, the import reports an import conflict, as for exam
tasks. A file with any mistake imports nothing. The import never writes to the words themselves: exam topics are not Wörter's topics.
