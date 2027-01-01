# Issue 274 Implementation Log: cases and sentence order in the word quiz

## What was achieved

- **Case**: one question per word. A noun is written with its article in one case (*Mann*, Dativ plural: *den Männern*).
  A preposition, a verb or an adjective is asked for the case it takes (*mit*; *warten auf*; *stolz auf*).
- **Sentence order**: the words of a shown example, shuffled. Its first word and closing mark are given. A word is
  chosen to place it and chosen again to take it back, by mouse, touch or keyboard; the sentence so far is read out.
- Both are practice only, like the rest of the quiz. There is no change to the database or the import.

## Decisions

- **The quiz grows to at most six questions** and shows every one the word has data for. Each is checked on its own, so
  a learner can do as many as they like; picking a few would hide questions for no gain.
- **Which form of a noun is asked**: accusative, dative or genitive singular, or dative plural, and only where the form
  with its article differs from the nominative. So no *die Frau* in the accusative. A noun that itself changes in the
  accusative (*den Menschen*, *den Deutschen*) is asked for its accusative or dative singular. The genitive plural is
  left out as rare.
- **The prompt names no article**, which the article question asks. Every form of the table with der, die or das is
  accepted (*dem Mann / dem Manne*). Nouns with two genders, or whose table has another gender than the page, have no
  question.
- **Prepositions**: a two-way preposition's answer is "Akkusativ oder Dativ". A case that Wörter's note says also occurs
  (*wegen* with Dativ in everyday speech) is not offered, so nobody is told it is wrong. *dank*, *laut*, *binnen* and
  *entlang* have no single clear answer and no question.
- **Verbs and adjectives**: asked with a two-way preposition, where the case has to be learnt. For verbs the source is
  the dictionary's pattern, which comes with its meaning: *stehen auf* takes the accusative only in the meaning "to
  fancy", so the meaning is shown. A pattern whose case the measured one contradicts is left out (one, *einziehen in*;
  122 agree). For a verb's plain object the pattern and the measured object cases must agree: the
  pattern of *erklären* names only the dative, and the measured cases list *verpflichten* with it.
- **Reflexive verbs** show "(sich)": Wörter does not say in which meanings a verb is reflexive.
- **Which sentences**: 4 to 8 words, one clause, no "und" or "oder", with an English translation, and never the
  sentence of the gap.
- **Another order is never called wrong.** In a sample of 70 sentences several allowed a second order (*Das Blut floss
  ihr über die Brust*), and no rule from our data can tell those from mistakes. The quiz shows the example's order
  and leaves the question out of the sum.

## Full data

Of 15,033 words, 8,262 nouns are asked for a form; 196 verbs, 88 prepositions and contractions, and 46 adjectives for
their case; 14,057 words have a sentence to put in order. I read the answers for all prepositions and adjectives, for all
verbs with a preposition and for a sample of those with a plain object. One was wrong: *einziehen in* with the dative, which the measured case
contradicts and the rule above now leaves out. *kleben an* is asked with the dative only, though *etwas an die Wand
kleben* is another use.

## Tests added

- `questions.test.ts`, `word-quiz.test.tsx`; E2E `word-quiz.spec.ts`: six questions on a noun, ordering by keyboard, a
  two-way preposition, Bangla, 360 px in light and dark.

## What can be learned

- A list of "object cases" measured from text is good enough to show, but not to grade a learner with. Two sources that
  agree are.
