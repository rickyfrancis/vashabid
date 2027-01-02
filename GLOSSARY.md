# Vashabid

A German learning platform for English and Bangla speakers. Its German content (words, grammar) comes from the
Wörter database and is curated further by editors.

## Language

### Accounts

**Confirmed address**:
An account's email address after its holder has used the confirmation link sent to it, or an admin has vouched for it. A
learner can use everything without one, except setting a new password by email.
_Avoid_: verified email, activated account

**Account link**:
A link sent to an account's address that does one thing, once, until it expires: a **confirmation link** confirms the
address (3 days), a **reset link** sets a new password (1 hour), an **invitation** sets the first one (7 days). A new one replaces the last of its kind.
_Avoid_: magic link, token

**Invitation**:
The account link that brings a person to an account an admin made for them. Using it sets the password, which nobody
knew before, and confirms the address. Where accounts are by invitation, nobody can sign up.
_Avoid_: invite code, sign-up link

**Member**:
Somebody signed in to an active account, on a site that is for **members only**: nobody else sees its pages.
_Avoid_: subscriber, registered user

**Feature**:
A part of the site that an admin switches on for a single account, such as AI. Exams are not features: they are granted
one by one.
_Avoid_: permission, role, plan

**Granted exam**:
An exam an admin gave a single account, by its key (`dtz-b1`, `lid`). An account without it finds no page of it and no
link to it.
_Avoid_: exam feature, subscription

**Exams hub**:
The page at `/exams` that lists the granted exams of an account, each with its next date, leading to its home.
_Avoid_: exam overview, dashboard

**Start page**:
Where signing in, the logo and the installed app lead: the regular home (the default) or the home of a granted exam,
as the learner chose. One the account may no longer use counts as the regular home.
_Avoid_: landing page, exam focus

**Operator**:
The person or organisation that runs one installation of Vashabid and answers for it; named on its **legal notice**
(Impressum) and in its privacy policy.
_Avoid_: owner, admin, provider

**AI provider**:
The company whose AI answers for Vashabid. Features don't name it; they ask for a **purpose**: grading, handwriting,
explanation or conversation.
_Avoid_: model, bot, LLM

**AI consent**:
An account's agreement that its data goes to one AI provider, with its date. It can be withdrawn; another provider needs
a new one.
_Avoid_: opt-in, permission

### Content from Wörter

**Wörter**:
The German vocabulary and grammar database that supplies Vashabid's German content.
_Avoid_: worter.db, the source database

**Wörter import**:
Bringing one version of Wörter's content into Vashabid, either for the first time or as an update.
_Avoid_: sync, migration, seed

**Word type**:
What a word is grammatically: one of Wörter's 12 parts of speech. With the lemma it makes the import key, so a word has
exactly one.
_Avoid_: category, class

**Detailed word type**:
One of Wörter's 40 German terms for everything a word is (*während*: Subjunktion and Präposition) or its exact type
(*deshalb*: Konjunktionaladverb). A word has them only where they say more than its word type.
_Avoid_: subtype, second word type

**Headword**:
How a word is shown to the learner: a noun with its article (*die Frau*), a word with several forms written out
(*der / die / das*).
_Avoid_: lemma, display, title

**Lemma**:
A word's bare dictionary form, without an article (*Frau*). Two words can share a lemma (*erfahren* the verb and
the adjective).
_Avoid_: headword, base form

**Import key**:
The identity a word keeps across Wörter imports: its lemma together with its part of speech.
_Avoid_: worter id, slug

**Fingerprint**:
A hash of the values a Wörter import wrote on a document, with the imported fields it covers. A document whose
imported fields no longer match it is an edited document; a field the import added later is not covered and changes
nothing until Wörter brings a value for it.
_Avoid_: checksum, hash, signature

**Edited document**:
Imported content that an editor has changed in Vashabid since the last Wörter import; a later import leaves it as
it is.
_Avoid_: dirty, overridden, customised

**Import conflict**:
An edited document for which a newer Wörter import brings a different value; it is reported, never applied
silently.
_Avoid_: merge conflict, clash

**Import run**:
One execution of a Wörter import, with the Wörter version it brought in, what it changed and its import conflicts.
_Avoid_: job, sync log

**Measured figure**:
A number Wörter derives from its corpora (rank, batch, frequency, text coverage, an example's i+1 scores and the
like); editors can read it but not change it.
_Avoid_: stat, metric, score

**Seed fixture**:
A small, fixed extract of Wörter content used for development and automated tests.
_Avoid_: sample data, test seed

**Usage label**:
A label that warns how a word or meaning is used: vulgar, colloquial, formal, Austrian and the like. A word can have
several.
_Avoid_: register, tag

**Gender rule**:
A noun ending that predicts a noun's gender (*-ung* → *die*), with Wörter's measured reliability and its exceptions.
A noun that has the ending but another gender (*der Moment*) is an exception to the rule.
_Avoid_: suffix rule, gender pattern

**Gender tendency**:
A noun ending that only hints at a gender (*-er* → *der*, 78% of our nouns with it), too weak for a gender rule. A noun
that follows a gender rule shows no tendency.
_Avoid_: weak rule, soft rule

**Pronunciation recording**:
A recording of a word said aloud, from Wikimedia Commons. Vashabid stores only its link; the word page plays it.
_Avoid_: audio file, sound

**Recording credit**:
Who speaks a recording and under which license, shown next to its player: an example's or reading sentence's speaker
and license, or for a pronunciation recording a link to its Wikimedia Commons page.
_Avoid_: attribution, copyright notice, source

**Source**:
An outside work Wörter's content was made from: a dictionary, corpus, textbook, word list or program. Each has a link, a
license and an attribution, and is listed on the **sources page**. Wörter's own texts are no source.
_Avoid_: reference, provider

**Text credit**:
The outside page a grammar explanation comes from, or a grammar exercise's author, page and license, shown next to it.
One of Wörter's own has none.
_Avoid_: attribution, footnote, source

**Outside link template**:
A link to a dictionary, corpus, video, translation or pronunciation site with `{w}` where the word goes. The Wörter
import fills the templates once; after that editors own them.
_Avoid_: external link, resource link

**Outside link**:
An outside link template filled for one word: `{w}` becomes the word's lemma, URL-encoded (*schön* →
`sch%C3%B6n`); the DWDS entry is the word's own DWDS link where it has one.
_Avoid_: external link, reference

### Examples

**Example**:
A German sentence that shows a word or a grammar topic in use.
_Avoid_: sentence, usage example, contextual proof

**Example kind**:
Where an example comes from: a learner sentence, a dictionary example, a film and TV line, or a news sentence (shown
apart on the word page, with its article link and date).
_Avoid_: source, type

**Translation**:
An example (or phrase) rendered in a support language, sentence for sentence.
_Avoid_: explanation, gloss

**Explanation**:
Teaching text in a support language about what a word, example or grammar point means and why; not a translation.
_Avoid_: translation, note

**Bangla status**:
Where a document's Bangla stands: *missing* (none), *to review* (written, not yet shown to learners), *reviewed*
(shown to learners) or *outdated* (reviewed, but the German or English it was reviewed against has changed since; still
shown). It follows from the document and is never typed. An editor or admin marks Bangla as reviewed.
_Avoid_: translation status, progress, approval state

**Meaning**:
One sense of a word, with its definition and its terms in a support language. An example or synonym can belong to
one meaning. A meaning can have topics of its own, which are not the word's topics.
_Avoid_: sense, definition, gloss

**Meaning id**:
The fixed internal id of a meaning, which examples and synonyms point at. It stays the same when an editor reorders
or rewrites the meaning, and across Wörter versions.
_Avoid_: sense id, position, row id

**Reading pool**:
Sentences to read and listen to after learning a batch, in Wörter's order per batch; one of them is a
**reading sentence**. Its words link to their word pages like an example's.
_Avoid_: reading list, reader, texts

**New words** (of a reading sentence):
How many of a reading sentence's words belong to the batch it is read after; a measured figure, like its other i+1
scores.
_Avoid_: unknown words (those are words the list lacks)

**Graded input**:
Longer German made for learners (slow news, learner videos, podcasts, easy readers) outside Vashabid, each source
with the batch from which it fits. Vashabid links to it; it stores none of it.
_Avoid_: resources, external content, comprehensible input (a learning option)

### Phrases

**Phrase**:
An idiom, fixed phrase, proverb, greeting or saying from Wörter, with its own page: its English, an example and the
words it contains. Wörter ranks phrases by frequency; its import key is the phrase text.
_Avoid_: idiom (one type of phrase), expression, collocation, word type

**Main phrase**:
The phrase a word is mostly learnt in (*es tut mir leid* for *leid*), shown as the word page's headline with its
English. Few words have one.
_Avoid_: key phrase, headline phrase, example

### Traps

**Grammar mistake**:
A mistake learners commonly make, from Wörter: the wrong sentence with the wrong part marked, the correction, an
English message and, where Wörter has one, a correct example. A learner-relevant one is shown on its grammar
topic's page.
_Avoid_: error (a learner error is something else), common mistake

**Confusable words**:
Words learners mix up (*schon* and *schön*), linked through the grammar mistakes in which one is the right word and
the other the confused word. Each word page lists those mistakes, grouped by the other word.
_Avoid_: similar words, homophones

**Learner error**:
A kind of error real learners make (articles, word order, wrong endings), with how often learners make it at each
CEFR level (errors per 100 words) and real learner sentences with their corrections. A grammar topic's page shows
the sentences labelled with it.
_Avoid_: grammar mistake, error log

**False friend**:
A German word that looks like an English one but means something else (*also* means so, not "also").
_Avoid_: false cognate, trap word

### Learning order

**Rank**:
A word's position in Wörter's frequency list of spoken German; rank 1 is the most frequent word.
_Avoid_: frequency score, usefulness

**Batch**:
A group of 100 words by rank (batch 1 holds ranks 1–100), the unit a learner learns at a time.
_Avoid_: lesson, level, chunk

**Browsing**:
Reading any page in any order, with or without an account. Nothing is locked or hidden by a learning option.
_Avoid_: free mode, random learning

**Learning option**:
A learning feature the learner chooses to switch on: the batch path, comprehensible input, the grammar path,
coverage tracking, hiding vulgar and offensive words. A learner can also switch on shared-sentence cards,
collocation cards and form cards, which bring the pattern cards too (all off unless chosen).
_Avoid_: mode, setting, preference

**Batch path**:
The learning option of getting new words in rank order, one batch after another, so the most frequent words come
first.
_Avoid_: course, curriculum, lessons

**Starting batch**:
The batch a learner chooses to start the batch path from; every earlier batch's words count as known words.
_Avoid_: level, placement

**Placement test**:
A short, optional test of German words that suggests a starting batch (to a visitor, a current batch). Its answers are
not stored, and the suggestion counts only once the learner saves it.
_Avoid_: level test, quiz, assessment

**Plain view**:
How a page looks with a learning option off: Wörter's order, no marks, nothing left out.
_Avoid_: default mode, basic view

**Current batch**:
The first batch whose words are not all in the learner's vocabulary. A visitor without an account sets it
themselves.
_Avoid_: level, lesson, position

**Vocabulary**:
Every word a learner is learning, has learnt or has marked as known, however it was added.
_Avoid_: word list, queue, deck

**Daily new-word limit**:
How many new words a day a learner's review takes in (20 unless they choose): words they added themselves first,
then the batch path (or the exam path). Known words take no slot. A day is a UTC day.
_Avoid_: quota, cap, new cards per day

**Learning stage**:
Where a word in a learner's vocabulary stands: learning, or learnt once it is solidly remembered (every one of its
review cards at an FSRS stability of at least 21 days; collocation, form and pattern cards don't count). A known word
counts as learnt.
_Avoid_: status, level, maturity

**Comprehensible sentence**:
A sentence in which every word except the one being learnt is in the learner's vocabulary (i+1).
_Avoid_: easy sentence, readable sentence

**Coverage**:
The share of all words in film and TV German (spoken) or in the news (written) that a set of words accounts for.
_Avoid_: comprehension, understanding rate

**Commonness**:
How common a word is in speech (film and TV) and in writing (news), in four levels: very common, common, less common,
rare. Each level is ten times as frequent as the next.
_Avoid_: frequency score, popularity

**Progress snapshot**:
A learner's coverage and vocabulary by learning stage as they stood on one day (a UTC day). The first time their
state is loaded on a day it is kept, and later loads that day update it; a day without activity has none. The
coverage history is drawn from them.
_Avoid_: daily stats, history row

**Streak**:
Consecutive days (UTC days) on which the learner answered at least one review card, ending today, or yesterday while
today has no review yet.
_Avoid_: chain, run

**Known word**:
A word the learner has marked as already known: it counts as learnt but never comes up for review.
_Avoid_: skipped word, ignored word

**Word quiz**:
The practice questions at the end of a word page, made from the word's own data: its meaning, a noun's article, a case
(a noun's form, or the case the word takes), a gap in one of its examples, another example to put in order, and its
recording to write down, at most one of each. Practice only: an answer changes no review card, vocabulary or progress,
and nothing is stored. An order other than the example's is never called wrong, as German often allows several.
_Avoid_: test, exercise, review, mini quiz

**Review card**:
One thing a learner is asked to recall: a word's meaning, a noun's gender and plural, a verb's principal parts; as a
collocation card, a pair of words; as a form card, a verb's irregular present forms; as a pattern card, a grammar
pattern and no word; as a phrase card, an exam phrase; or, as a mistake card, one of the learner's own corrections. A word
can have several.
_Avoid_: flashcard, item, note

**Shared-sentence card**:
A meaning card showing a comprehensible sentence that holds a second word the learner is still learning, the word
being tested left as a gap and the other shown. Pairs Wörter links (a collocation or a fixed preposition) come first.
Harder than the usual example, so a learner chooses it.
_Avoid_: double card, sentence card, cloze card

**Sibling rule**:
With shared-sentence cards on, two review cards whose shown sentence is the same never both come up on the same day
(a UTC day): a card whose chosen sentence another card shows that day, or showed at any answer earlier that day,
stays out of the day's review, its due date unchanged. It holds for the sentences chosen for cards; a card with none
shows its usual example and is never withheld for it, but that sentence counts as shown, so no other card chooses it
that day. A sentence is its German text, so the same sentence under two words is one sentence.
_Avoid_: bury, sibling burying, conflict

**Sentence rotation**:
After a review card is answered with anything but again, it shows another comprehensible sentence next time when it
has one; after again it keeps the same.
_Avoid_: shuffle, random example

**Collocation card**:
A review card about two words Wörter pairs (a collocation such as *Angst haben*, or a fixed preposition such as
*Angst vor* + dative), made once both are in the learner's vocabulary: one word is a gap to recall. One per pair
per learner, with its own schedule; it retires with either word. New ones are limited per day (5 unless the learner
chooses, and at most half of the daily new words), and each takes a slot of the daily new-word limit.
_Avoid_: pair card, phrase card (a phrase is something else)

**Phrase card**:
A review card about an exam phrase, for accounts with the exam area: the front shows its purpose and register with its
English, the back the German phrase and its example. One per phrase per learner; it no longer comes up once the phrase is
retired or its purpose switched off. New ones are limited per day (5 unless the learner chooses), and each takes a slot of the
daily new-word limit, like collocation cards.
_Avoid_: collocation card, phrase (Wörter's), Redemittel card

**Mistake card**:
A review card a learner makes from a correction of their own letter, with one tap ("Practise this"), and can take back: the
front shows their own wrong passage and asks for the right form, the back the better version, why, and the grammar topic.
One per correction per learner. It keeps its own copy of the passage, so it stays when the letter is written again; taking it
back removes it with its review log. Its source is general, so cards from other places (speaking) can follow.
_Avoid_: error card, grammar mistake (Wörter's), learner error

**Memory hook**:
Help to remember one word: a **keyword** and a scene that joins it to what the word means, with or without an image.
Editors write one per word in English and Bangla; a learner can write their own on a word of their vocabulary, which
no other learner sees and which shows instead of the editors'.
_Avoid_: mnemonic, memory aid, tip

**Keyword** (of a memory hook):
A word the learner knows that sounds like the German word (*frown* for *die Frau*).
_Avoid_: sound-alike, hint, tag

**Gender image**:
The same scene shown with every noun of one gender: a masculine thing explodes, a feminine one freezes, a neuter one
shatters. It shows with the answer in review and on the word page; a learner can switch it off. A noun with only a
plural has none.
_Avoid_: gender color, gender icon

**Form card**:
A review card whose answer is typed: the *du* and the *er/sie/es* form of a verb Wörter gives a present change
(*fahren → du fährst, er fährt*), made once the verb has come into review. Exact grading decides: a wrong form (an
empty one too) is recorded as again, and when both are right the learner rates it hard, good or easy. One per verb
per learner, with its own schedule; it retires with its verb and doesn't count toward the learning stage. New ones are
limited per day (5 unless the learner chooses; with new collocation cards at most half of the daily new words), and
each takes a slot of the daily new-word limit.
_Avoid_: drill, conjugation card, typing card

**Pattern**:
A grammar rule that all nouns of one gender share, scheduled as one thing to learn: the article and noun in one case
(accusative, dative, genitive), for one gender or the plural, with the definite or the indefinite article (*kein* in the
plural); or an adjective's ending, in one declension (weak, mixed, strong) and case (the nominative too), for one gender
or the plural. There are 24 of the first kind, the **article patterns**, and 48 of the second, the **adjective
patterns**.
_Avoid_: rule, gender rule (predicts a noun's gender), collocation pattern (the parts of speech in a collocation)

**Pattern card**:
A review card about a pattern and no word: a noun after a preposition that takes one case (*mit ___ (die Frau)*, Dativ,
definite), its article and noun typed (*der Frau*) and graded like a form card. The noun comes from the learner's
vocabulary, known words included, and changes after every right answer when another fits. One per pattern per learner,
with its own schedule, made once three nouns fit. It comes with the form card option, shares its daily limit and doesn't
count toward any word's learning stage. An **adjective card** asks for an adjective's ending the same way (*mit einer
___ Frau (gut)* → *guten*), with a noun and an adjective Wörter lists as a collocation when the vocabulary has both,
else with a noun and an adjective that suits most nouns (*gut, neu, alt, groß, klein, schön*); it is made once its
article pattern (same case and gender) was answered right, a nominative one without waiting.
_Avoid_: case card, article card, declension card

**Present change**:
That a verb's *du* and *er/sie/es* forms don't follow from its infinitive (*fahren → du fährst, er fährt*), as Wörter
marks it.
_Avoid_: stem change, vowel change

**Review log**:
Every answer a learner gives to a review card, with its rating, its time and the card's FSRS state before and after.
Nothing in it is changed or removed, except with a mistake card the learner takes back.
_Avoid_: history, answers table

**Rating**:
How well the learner remembered a review card: again, hard, good or easy.
_Avoid_: grade, score

**Retired word**:
A word in a learner's vocabulary that a later Wörter import archived. Its review cards and review log are kept, but
its cards no longer come up and it counts for no coverage or batch progress; the learner can remove it, or move its
cards to its successor.
_Avoid_: deleted word, dead word, obsolete word

**Successor**:
The word a retired word became: the one active word with the same lemma and another part of speech. With none, or
more than one, no successor can be told.
_Avoid_: replacement, new version

**Shadowing**:
Repeating a German sentence after its native recording, in four steps: listen, repeat in a pause as long as the
recording, speak along, repeat with the text hidden. A learner can record themself and compare; the recording of their
voice never leaves the page. Not a kind of review: nothing is scheduled.
_Avoid_: pronunciation test, speaking exercise, dictation

**Shadowed sentence**:
A sentence a learner took through all four steps of shadowing on one day (a UTC day), with how they found it (easy, OK
or hard) if they said so. A sentence is its German text, as in the sibling rule; a skipped one is none. It counts for
neither the streak nor the reviews.
_Avoid_: shadowing result, score, attempt (an attempt is what the learner records of their voice)

**Voice sample**:
A recording of about a minute that a learner granted the DTZ sends to test speech recognition with: a text read
aloud, an introduction, or an account of their weekend. One for each of the three, with the date the learner agreed. It
is deleted 30 days after sending, with the account, or when the learner deletes it.
_Avoid_: attempt (that is shadowing's, and never leaves the page), audio upload, speaking test

**Account data**:
Everything Vashabid keeps that belongs to one account: the learner profile, vocabulary, review cards and review log,
exercise results, done and read marks, shadowed sentences, voice samples, progress snapshots, the learner's own memory
hooks, the exam profile (with the details typed for the head of the answer sheet), exam attempts and letters with their grades,
the learner's outside tests, the account's features and granted exams, and its start page.
The learner can
download it and it is deleted with the account. The feedback they sent while signed in is in the download too, but stays
when the account goes, without its sender and the address they gave.
_Avoid_: user data, personal data export

**Ready topic**:
A grammar topic the learner's vocabulary is now large enough for: at least 10 sentences labelled with it use only
words in the vocabulary, and every topic it builds on is ready. For a visitor, a topic whose first batch is at most
their current batch, its prerequisites ready the same way. Every topic stays readable; ready only says when it is a
good time.
_Avoid_: unlocked topic, available topic

**Done topic**:
A grammar topic the learner has finished: every exercise answered and at least 80% of the exact-graded ones right
(an exercise is right when every blank, choice or word in it is), or marked done by the learner. A topic without
exercises is done only when marked.
_Avoid_: completed topic, passed topic

**Exercise result**:
A learner's latest answer to one grammar exercise, right or not (exact grading) or answered (model answer), with
every earlier attempt. A retry replaces the latest result. A visitor's results are not kept.
_Avoid_: score, submission

**Grammar exercise**:
A task that practises a grammar topic: a fill-in, a multiple choice, a drag text or a mark-words exercise.
Exercises practised together form an **exercise set**.
_Avoid_: quiz, question, drill

**Exercise player**:
The part of a grammar topic's page where the learner does its exercises, set by set, and gets each one graded.
_Avoid_: quiz, test

**Exact grading**:
Checking an answer as written (trimmed; capital letters and umlauts count) against the answer and the alternatives
Wörter lists for it.
_Avoid_: fuzzy matching, auto-correct

**Model answer**:
The answer an open fill-in shows after the learner has answered, to compare with; it is not graded. Only a fill-in
can have one.
_Avoid_: solution, sample answer

**Estimated CEFR level**:
A CEFR level guessed from a word's rank because no curated level exists for it.
_Avoid_: default level, computed level

### Exam practice

**Exam**:
The *Deutsch-Test für Zuwanderer* (DTZ), the A2 to B1 exam that Vashabid practises. Its parts keep their German names:
*Hören*, *Lesen*, *Schreiben* and *Sprechen*, each *Teil* with its number (*Hören Teil 1*).
_Avoid_: test (the placement test is something else), quiz

**Exam key**:
The short, fixed name by which code and data tell the site's exams apart (`dtz-b1`, `lid`), from the registry of exams.
Every exam content and attempt has one. "Leben in Deutschland" is an exam of its own here (ADR 0012).
_Avoid_: exam kind, exam id

**Level area**:
What the exam gives one level for: *Hören* and *Lesen* together (45 points), *Schreiben* (20) or *Sprechen* (100).
_Avoid_: exam area (the part of the site for exam practice), section, skill, module

**Exam task**:
One task of one part of the exam, with all that belongs to it: an announcement and its question, a set of ads and its
situations, a letter to write, a photo to talk about.
_Avoid_: exercise (a grammar exercise is something else), question, item

**Exam item**:
One question inside an exam task of *Hören* or *Lesen*, worth one point, with its right answer and its explanation.
_Avoid_: question, exam task

**Transcript**:
What is said in an exam task of *Hören*: the place, the speakers with their age group and gender, and who says what. A
learner sees it only where a page asks for it on purpose, like right answers and explanations.
_Avoid_: script (what the examiner and the partner say in *Sprechen*), subtitles

**Recording**:
The audio of an exam task of *Hören*, made once from its transcript with speech models on the maintainer's computer and
checked before it is imported (ADR 0010). A task without one is not offered. Under exam conditions it plays once.
_Avoid_: audio file (what it is stored as), track, podcast

**Dictation**:
Writing down sentences of an exam task of *Hören* that the learner has checked, each with a number, time, date, price or
name and its own short recording, played as often as they like. It is checked word by word.
_Avoid_: listening exercise, transcription (what speech-to-text does)

**Exam form**:
One whole numbered practice exam: its exam tasks of every part, in exam order.
_Avoid_: mock exam (that is an attempt at a form), test set, paper

**Mock exam**:
An attempt at an exam form under exam conditions: the written exam (Hören, Lesen, Schreiben) in one sitting, each
**section** on a clock the server holds, with no way back to an ended one, and no right answers until the written exam
is closed. It may also be done on the printed answer sheet, its marks typed in afterwards, in a list or on the **answer
sheet**. On the screen the answer sheet can be asked for as a second view of the same answers. Sprechen follows, with a
partner, or **alone**: parts 1 and 2 recorded once each and graded by AI, which never gives Sprechen's points, as part 3
and pronunciation need somebody else. The first mock of a form tells how ready one is; a later one is a **repeat**.
_Avoid_: practice exam (an exam form, or one on paper whose points are entered), test run

**Pool**:
Where an exam task is used: for practice, or in one exam form, so that nobody has seen a form's tasks before.
_Avoid_: category, reading pool (sentences to read after a batch)

**Exam bundle**:
The private folder the exam tasks, exam forms, exam phrases, study letters and strategy pages come from. It is not in the repository, except for a small invented
example (ADR 0008).
_Avoid_: prepared bundle (Wörter's), seed fixture

**Exam phrase**:
A phrase for a **purpose** in a letter or a conversation (complain, suggest, agree, refuse, ask for an appointment …), from
the exam bundle: the German, its English, its **register** (formal, informal or both) and one example sentence. Not
Wörter's phrase, which is an idiom or a fixed expression.
_Avoid_: phrase (Wörter's), Redemittel, useful phrase

**Exam import**:
Bringing an exam bundle into Vashabid, for the first time or again, by the rules of the Wörter import.
_Avoid_: upload, sync

**Exam level**:
What a level area or the whole exam came out as: B1, A2 or below A2. The **overall result** follows from the levels of the
three level areas.
_Avoid_: grade, estimated CEFR level

**Exam area**:
The part of the site for exam practice, with a navigation of its own: Today, Practise, Words and Results. Only accounts
with its **feature** find it.
_Avoid_: level area (what the exam gives one level for), exam mode

**Exam profile**:
What a learner sets for their exam practice: the exam date, the minutes a day, whether signing in leads to the exam
area and whether the exam path is on. All of it can stay empty.
_Avoid_: learner profile (how somebody learns on the whole site)

**Plan for the day**:
What the exam area suggests for today, from what there is to do now and the minutes a day; its entries can be ticked off.
Tomorrow has a plan of its own, so nothing piles up. A **short day** has half the minutes. The time left over goes first to
the areas with the largest gap to B1 in **readiness**; every area keeps its least. In the last weeks it also suggests a mock
exam, which the learner may skip.
_Avoid_: schedule, streak, batch path

**Readiness**:
How far a learner is in one area of the exam (Hören, Lesen, Schreiben, Sprechen, and LiD where they take it), against the
lines of the official points: the latest level and the gap to B1. Each area on its own, never one number for all. Only
**first attempts** count, the first time a learner meets a task or form (of an outside test, one of its *Teile* or its
letter); a **repeat** is shown but does not count. Until an area has enough of them, it says so instead of guessing.
_Avoid_: score, overall readiness, prediction

**Weekly email**:
A summary of the week by email, off until the learner switches it on: minutes practised, what was done, readiness per area
and the next suggested mock exam, never answers or letters. Only to a confirmed address, at most one a week, the first
in the week after it is switched on. Its link switches it off without signing in and is meant to last.
_Avoid_: newsletter, digest, notification

**Answer sheet**:
The exam's *Antwortbogen* on screen, for the questions 1 to 45 of *Hören* and *Lesen* as the exam numbers them, with a
page for *Schreiben*. A learner marks it for an **outside test**, whole or single *Teile*: a box is crossed; another answer fills that box for good and
crosses the new one, with a few seconds to undo. After **handing in** (the answers stay as they are) comes the **check**: an
answer is right until the learner marks it wrong and says which box was right; an empty one is wrong. Its **key** (the right
letter of a number, or the letters known to be wrong) is learned from that, kept with the test, and scores a repeat by
itself. A finished check can be corrected, and every sheet of the test follows. An answer counts as right only where the
key has that letter, or the learner left it right on that sheet and the key has not called it wrong since. Where the test is
a YouTube video, it plays inside the sheet, each answer keeps the moment of the video it was given at, and a wrong answer
can be **replayed**: from the moment of the question answered before it, at most 90 seconds before its own. A question left
empty can be replayed only where the one directly before it was answered. For *Schreiben* the learner pastes the letter
task, task A alone or A and B, crosses the box of the one they write and writes the **letter** on the sheet's lines. After
the hand-in it is graded as a letter is, or has a person's points; its points of 20 and its level stand beside *Hören* and
*Lesen* and are never added to them. On a finished sheet each wrong answer can be
given one **reason** by its learner (unknown word, too fast, fell for a trap, misread, guessed), and the sheet can be
**left out** where the test was bad: it then counts nowhere. A *Teil* on it is a **first try** where no sheet of the same
test (the learner's own of a video, or the prepared one of it) finished before it had that *Teil*, and its letter where
none of them had a written one (on the lines, or on paper with a person's points); only first tries count for readiness.
_Avoid_: answer paper, form (an exam form is something else), mock exam (that is of an exam form)

**Exam clock**:
The exam's time for *Lesen* (45 minutes) and *Schreiben* (30) on an **answer sheet**, for a learner who asked for it at
the start. The learner begins each part's clock, and the server holds it: it goes on through a reload and on another
device. At its end that part locks and the rest of the sheet goes on. *Hören* has none: the recording is the clock.
_Avoid_: timer, countdown, mock clock (a mock exam runs by itself, part after part)

**Outside test**:
A test that is not on the site: a YouTube video, a web page or a book, named by the learner who does it on the **answer
sheet**. The site keeps its name, where it is and its key, never its questions, texts or recordings; the one exception is
a letter task the learner pasted for their own letter (ADR 0014). The same video or page written another way is the same
test.
_Avoid_: external exam, exam form, exam task

**Prepared test**:
An outside test an admin has entered for all learners, with a key that no learner can change: its link or book, name and
*Teile*, and the right letters, marked on the answer sheet, as many as are known. Learners begin it with one tap from the
start page, and one who enters its link is offered it. Its right answers reach a page only after the hand-in; a changed
key scores its finished sheets again, with a note on them. Taken from the list, it gets no new sheets, and the sheets it
has stay. It is of *Hören* and *Lesen* only; a learner who takes it from the form, with its link, has the letter and the
exam clock they ticked there, and the letter task stays on their own sheet.
_Avoid_: official test, template

**Exam attempt**:
Something a learner did for the exam on one day: a speaking task they finished, their answers to a task with exam items
from beginning it to having it checked, an **answer sheet** of an outside test, or a practice exam on paper with the points
they typed in. A level area that was
not done has no points, and then there is no overall result.
_Avoid_: exercise result, score

**Letter**:
What a learner writes for an exam task of *Schreiben*: a **plan** (greeting, a note for each of the four points, closing) and
the text. It has a **first version** and, after its grade, a **second version**; writing it anew begins another round. The
letter of an **answer sheet** is for a task the learner pasted: it has no plan, no second version and no model letter.
_Avoid_: submission (only the name of its collection), essay, exercise

**Grade** (of a letter):
What the AI's verdict on a letter comes to: a level for each **criterion** (*Aufgabenbewältigung*, *Kommunikative Gestaltung*,
*Korrektheit*, *Wortschatz*) with passages of the letter that show it, the points our own rules give for that, and corrections.
Until the calibration has passed it is called a **practice estimate**.
_Avoid_: rating (of a review card), exam level (what the points come to), feedback (what people send us)

**Correction** (of a letter):
A passage of a letter that the grade marks wrong, with a better version, why (in English and in simple German) and how
important it is. A grade has at most ten. After the grade is stored, the AI is asked for each correction's **grammar topic**
in a separate request; one it names that Vashabid does not have counts as none.
_Avoid_: mistake (a grammar mistake is Wörter's), error, fix

**Model letter**:
The example answer of a letter task, shown to a learner only once they have written themselves. A **study letter** is
read before writing, and is not a model letter.
_Avoid_: solution, sample, study letter

**Study letter**:
An example letter for a letter task, read on purpose before writing: split into the task's four points, with an A2
version of each point beside the B1 one and why the B1 version earns more. It comes from the exam bundle. It is not an
exam task, and is never graded or counted for readiness, attempts or the plan for the day.
_Avoid_: sample letter, model letter, example answer

**Strategy page**:
A page of one exam part, in English or German: what the part asks, the traps, the time to spend and a worked example. It
comes from the exam bundle; a language without a page gets the English one. A part has one main page and may have
**further pages** (for example linking words or typical mistakes), each with a name and a place among them, listed under
the main page. It may hold tables and folded sections (the answers of an exercise).
_Avoid_: tips page, guide, tutorial

**Topic idea**:
Who suggested the topic of a study letter or of a Schreiben task, as a short name. It is shown to learners as a small
badge, never in a mock exam. It credits the idea of the topic only: the text is always our own (ADR 0008).
_Avoid_: source, author, copied from

**Handwritten letter**:
A letter's first version written on paper. Up to three **photos** of its pages stay private on our server until it is handed
in, 7 days at most. With AI the photos are **read**: the AI writes down what is on them, mistakes kept and `[?]` for a word it
cannot read, into the letter while it is empty. Once its photos change, it is read again when the learner asks. The learner
corrects that text beside the photos, and only the corrected text is graded. Without AI, or by choice, the learner types it
from the photos, and may still have them read instead. All photos of a letter go together, 7 days after the first;
a page sent after that begins a new set.
_Avoid_: OCR, scan, transcript (of a recording), upload

**Sheet for a person**:
A handed-in letter with its task and an empty rating table of the four **criteria** and their levels, as a page to print or
text to copy, for a teacher or an examiner, and always in German. The AI's grade is on it only if the learner ticks it; a
name only if somebody writes one into its box on the page, which is never sent to us.
_Avoid_: PDF, export, rating sheet (a review card's rating is something else)

**A person's points**:
The points a teacher, an examiner or somebody else gave a handed-in letter: 0 to 5 for each criterion, a note if they like,
their role and never their name. They are shown beside the grade with the difference for each criterion, and they count as
the letter's points where they exist; the grade stays a **practice estimate**. They also go into the **calibration**.
_Avoid_: rating (of a review card), human grade, score

**Spoken answer**:
What a learner says, alone, to an exam task of *Sprechen* Teil 1 or 2: one **recording** for each question, asked one at a
time, then feedback once every transcript is confirmed. Answering the task anew begins another round.
_Avoid_: attempt (of a reading task), submission, voice sample

**AI partner**:
An AI that plays the other candidate of *Sprechen* Teil 3 with a learner who practises alone (#155): one or two sentences a
turn, in simple German; it disagrees politely and asks back, never does the learner's part and never corrects them. It
gets the turns as text, never their sound. Without AI, or without the learner's agreement, there is only partner mode:
two people at one device (#136).
_Avoid_: chatbot, tutor, examiner (the examiner only opens the task)

**Conversation** (with the AI partner):
A learner's practice of one task of *Sprechen* Teil 3 with the **AI partner**, turn by turn, typed or said and corrected. It
ends when every point is agreed, after about 6 minutes, after 20 requests for the partner's turns or when the learner ends
it; then it gets feedback, and with AI a **grade** of Teil 3 like a **spoken answer**'s. Practising the task anew begins
another one.
_Avoid_: chat, dialogue, session

**Turn**:
What one side says at a time in a **conversation**. A partner's turn that failed is asked for again only by the learner, twice
at most.
_Avoid_: message, reply

**Recording** (of a spoken answer):
The sound of the answer to one question, a turn said to the **AI partner**, or a better sentence said again. It stays private on our server until its
transcript is confirmed, 7 days at most.
_Avoid_: voice sample (#133), audio file, take (the page's name for one recording in transit)

**Transcript** (of a recording):
What our **speech service** wrote of a recording, which the learner corrects beside it and confirms. Only a confirmed
transcript is graded.
_Avoid_: transcription (the work of the speech service), subtitles

**Speech service**:
Our own speech-to-text service, on our server beside the site; it keeps nothing. Without it, recording is not available.
_Avoid_: STT provider, Whisper API

**Grade** (of a spoken answer):
What the AI's verdict on the confirmed transcripts comes to: a level for task completion of each step (1A and 1B, 2A and
2B, or 3 for a **conversation**, from the learner's turns only) and for *Flüssigkeit*, *Korrektheit* and *Wortschatz*, the points our own rules give for that, grammar mistakes ("at least")
and three **better sentences** to say again, which are not graded again. Pronunciation is not graded. Like a letter's, it is a
**practice estimate** until calibrated.
_Avoid_: score, rating

**Calibration**:
Comparing the AI's grades with letters whose ratings are known, several times over: published samples, or letters with **a
person's points** that an admin exported. Those letters are private.
_Avoid_: evaluation, benchmark

**Right at first try**:
How many exam items of one part the learner answered right in tasks they had never begun before. A **repetition**, the whole
task once more or only what was wrong, never changes it. With fewer than 10 items it says "not enough yet".
_Avoid_: score, success rate, average over several parts

**Exam conditions**:
Doing an exam task as in the exam: with a time limit and without the meanings of words. A reading task is handed in by itself
when the server's time is up; a letter locks at 0:00 and stays a draft until the learner hands it in. Everything else is practice, which has no clock.
_Avoid_: exam mode, test mode

**Exam word list**:
The words the exam expects, from the exam maker's official list, each a **list entry** with its exam topics. It comes in
through a private file and a command, like the exam bundle; only a small invented example is in the repository. Its
matched words are **list words**.
_Avoid_: Wortliste, vocabulary (a learner's words), word list (of a batch)

**List entry**:
One line of the exam word list: a lemma, a word type, its exam topics and, to settle a doubt, the slug of one word. It is
matched to a word by lemma and word type, as the import key is made. One that left the file is retired, never deleted.
_Avoid_: list word (the word it is matched to), row

**Exam topic**:
One of the 14 topics the exam takes its tasks from (*Wohnen*, *Gesundheit*), with its German name. A list entry has one or
more; one without any is listed under **Other topics**.
_Avoid_: topic tag (Wörter's own topics), theme

**Missing word**:
A list entry that matched no word in Vashabid. The import reports it; it comes in later through the Wörter import.
_Avoid_: unmatched entry, gap

**Exam path**:
New words from the exam word list instead of the batch path, most frequent first across the whole list: a setting of the
exam profile, off unless chosen. A word that comes in this way is added how: exam path. Once every list word is in the
vocabulary, the batch path goes on.
_Avoid_: exam mode, exam batch, course

**Quick check**:
Ticking off the list words a learner already knows, 20 at a time, by exam topic or from the start of the exam path. After
each group two ticked words are asked by meaning; a wrong answer takes the tick back. What stays ticked becomes known words.
_Avoid_: test, quiz, placement test (which suggests a starting batch)

**Proving passage**:
The words in the text of an exam task that show why an answer is right, marked after checking.
_Avoid_: evidence, solution

**Leben in Deutschland**:
The second test at the end of the integration course, beside the exam: 33 questions of the question catalogue, 30
general and 3 for the learner's federal state, each with four options, in 60 minutes. 15 right answers pass it; 17 are
needed for naturalisation. It keeps its German name in every language; the tab of the exam area says **LiD**.
_Avoid_: citizenship test, Einbürgerungstest (a test of its own), quiz

**Question catalogue**:
The public questions of "Leben in Deutschland", each a **catalogue question** with its number, its four options, the
right one, a topic and maybe a picture with its text alternative: general, or for one federal state. It comes in through
a private folder and a command, like the exam bundle; only a small invented example is in the repository.
_Avoid_: question bank, exam task, exam item

**Federal state**:
One of the 16 *Bundesländer*, with its German name: the state whose questions a learner is asked, a setting of the exam
profile beside the date of their test "Leben in Deutschland".
_Avoid_: region, Land (alone)

**Question card**:
A catalogue question as a review card in the scheduler, as phrase cards are: up to ten new a day, the topics in turn. It
comes up on the tab "Leben in Deutschland", not in the word review. **I know this** after a right answer at the first time
takes it out for good.
_Avoid_: quiz card, flashcard

**Topic quiz**:
A round of up to ten questions of one topic, without a clock: after each, the right answer and why. Nothing of it is kept.
_Avoid_: test, practice exam

**LiD test**:
A test "Leben in Deutschland" as the real one, under exam conditions: its questions chosen at random and spread over the
topics, the time held by the server, no key before the end. Then its score against both lines and every wrong answer
with the right one. With fewer questions than the real test, as on the example catalogue, the lines shrink with it.
_Avoid_: quiz, mock exam (a practice exam of the DTZ)
