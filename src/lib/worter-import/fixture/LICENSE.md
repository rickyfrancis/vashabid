# License of the seed fixture

The JSON files in this folder are content, not code: a small part of Wörter, the database Vashabid's German content
comes from. The MIT License in the repository's `LICENSE` covers Vashabid's code; it does **not** cover these files.

What Wörter took from the outside sources below keeps the license of its source, also here. If you copy or share these
files, follow those licenses: credit the source, link its license, say what you changed, and share alike where the
license asks for it. Some sources allow **non-commercial use only**.

The content was adapted: Wörter selected, combined and reworked it, and the fixture is a small part of the result. Each
recording link, grammar explanation and grammar exercise with an outside source also holds its own credit, in the
fields `recordingSpeaker`/`recordingLicense`, `explanationCredits` and `sourceAuthor`/`sourceLicense`/`sourceUrl`.

`sources.json` is the same list as data. `fixture-license.test.ts` fails when a source of it is missing here.

## Sources

- [FrequencyWords (OpenSubtitles 2018)](https://github.com/hermitdave/FrequencyWords)
  - License: CC BY-SA 4.0
  - Credit: Hermit Dave, FrequencyWords; based on OpenSubtitles.org
- [Wiktionary (German) via kaikki.org](https://kaikki.org/dewiktionary/)
  - License: CC BY-SA 4.0
  - Credit: Wiktionary contributors; extracted by Tatu Ylonen's wiktextract (kaikki.org)
- [Netzverb / verbformen.de via german-vocab-data](https://www.verbformen.de/)
  - License: CC BY-SA 4.0
  - Credit: Netzverb Dictionary, verbformen.de (german-vocab-data, github.com/whiteboxcat/german-vocab-data: commit 0f4eb94 for word data, a1798cf for levels)
- [Netzverb / verbformen.de, verben.de (level tags, crawled 2026-11-05 to 2026-11-28)](https://www.verbformen.de/)
  - License: CC BY-SA 4.0
  - Credit: Netzverb (www.verbformen.de); Netzverb (www.verben.de)
- [DAFlex (CEFRLex, CENTAL, UCLouvain; downloaded 2026-11-24)](https://cental.uclouvain.be/cefrlex/daflex/)
  - License: CC BY-NC-SA 4.0
  - Credit: DAFlex: Thomas François, Patricia Kerres, Damien De Meyere, Ferran Suñer Muñoz (CENTAL / VALIBEL, UCLouvain)
- [Ding de-en dictionary (devel 2026-11-10)](https://dict.zero-g.net/)
  - License: GPL-2.0-or-later
  - Credit: Frank Richter, TU Chemnitz (Ding)
- [Tatoeba](https://tatoeba.org/)
  - License: CC BY 2.0 FR
  - Credit: Tatoeba contributors
- [Tatoeba audio (sentences_with_audio export)](https://tatoeba.org/en/downloads)
  - License: Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked
  - Credit: The speaker named next to each recording
- [Wiktionary (English) German entries via kaikki.org](https://kaikki.org/dictionary/German/)
  - License: CC BY-SA 4.0 / GFDL
  - Credit: Wiktionary contributors; extracted by Tatu Ylonen's wiktextract (kaikki.org)
- [OPUS OpenSubtitles v2024 (de-en)](https://opus.nlpl.eu/OpenSubtitles/de&en/v2024/OpenSubtitles)
  - License: Non-commercial use (OpenSubtitles terms); please link to https://www.opensubtitles.org/ as the source
  - Credit: OpenSubtitles.org; P. Lison and J. Tiedemann (2016), OpenSubtitles2016, LREC 2016; J. Tiedemann (2012), Parallel Data, Tools and Interfaces in OPUS, LREC 2012
- [spaCy de_dep_news_trf 3.8.0](https://huggingface.co/spacy/de_dep_news_trf)
  - License: MIT (model)
  - Credit: Explosion AI; trained on the TIGER corpus
- [german-nouns](https://github.com/gambolputty/german-nouns)
  - License: CC BY-SA 4.0
  - Credit: gambolputty/german-nouns
- [DWDS snippet API](https://www.dwds.de/d/api)
  - License: Not open (free to view); only page URLs are stored
  - Credit: Digitales Wörterbuch der deutschen Sprache, BBAW
- [Leipzig Corpora Collection: deu_news_2024_1M](https://wortschatz.uni-leipzig.de/en/download/deu)
  - License: CC BY (downloadable corpora; no version given). Terms: https://wortschatz.uni-leipzig.de/en/usage. Checked 2026-10-14. The sentences come from third-party news sites; for a commercial app ask the project for written confirmation
  - Credit: Wortschatz Leipzig / Leipzig Corpora Collection. D. Goldhahn, T. Eckart, U. Quasthoff: Building Large Monolingual Dictionaries at the Leipzig Corpora Collection: From 100 to 200 Languages. LREC 2012
- [eSpeak NG 1.52.0 (Ubuntu package espeak-ng)](https://github.com/espeak-ng/espeak-ng)
  - License: GPL-3.0-or-later (the program); the IPA is its output
  - Credit: eSpeak NG contributors
- [OpenThesaurus (text export)](https://www.openthesaurus.de/about/download)
  - License: CC BY-SA 4.0 (chosen; also offered under LGPL 2.1)
  - Credit: OpenThesaurus.de (Daniel Naber and contributors)
- [Grammar to Accompany Deutsch im Blick (Sibrian & Borders, Boise State University)](https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/)
  - License: CC BY 4.0
  - Credit: Rebecca Sibrian and Franziska Borders; based on Grimm Grammar and Deutsch im Blick (COERLL, UT Austin)
- [Grimm Grammar (COERLL, University of Texas at Austin)](https://coerll.utexas.edu/gg/)
  - License: CC BY 4.0
  - Credit: Grimm Grammar, Center for Open Educational Resources and Language Learning (COERLL), UT Austin
- [ZUM Deutsch Lernen / ZUM-Apps](https://deutsch-lernen.zum.de)
  - License: Per exercise, named under each; only open licenses kept
  - Credit: ZUM.de and the authors named under each exercise
- [Tatoeba (grammar exercises generated from its sentences)](https://tatoeba.org/)
  - License: CC BY 2.0 FR
  - Credit: Tatoeba contributors
- [LanguageTool German rules](https://github.com/languagetool-org/languagetool)
  - License: LGPL 2.1 or later
  - Credit: LanguageTool contributors (grammar.xml, false-friends.xml)
- [MERLIN Written Learner Corpus v1.2](https://hdl.handle.net/20.500.12124/59)
  - License: CC BY-SA 4.0
  - Credit: Boyd, Hana, Nicolas, Meurers, Wisniewski, Abel, Schöne, Štindlová, Vettori: The MERLIN corpus (LREC 2014)
- [German_PNV_Krenn: PP-verb collocations (OFAI)](https://github.com/OFAI/German_SupportVerbConstructions_FigurativExpressions)
  - License: CC BY-NC-SA 3.0
  - Credit: Brigitte Krenn and Stefan Evert, Austrian Research Institute for Artificial Intelligence (OFAI)
- [Goethe-Zertifikat A1 Prüfungsziele/Testbeschreibung (2022)](https://www.goethe.de/)
  - License: © Goethe-Institut (reference only)
  - Credit: Goethe-Institut
- [ZUM: VGGF – Niveaustufen im DaF/DaZ-Unterricht](https://deutsch-lernen.zum.de)
  - License: CC BY 4.0
  - Credit: Karl Kirst, ZUM Deutsch Lernen
- [DErivBase v2.0 and v1.4.1 (IMS Stuttgart)](https://www.ims.uni-stuttgart.de/en/research/resources/lexica/derivbase/)
  - License: CC BY-SA 3.0
  - Credit: DErivBase, Institute for Natural Language Processing (IMS), University of Stuttgart (Sebastian Padó); Zeller, Šnajder & Padó 2013, DErivBase: Inducing and Evaluating a Derivational Morphology Resource for German, ACL 2013; Zeller, Padó & Šnajder 2014, COLING 2014
- [Wikipedia: Grammatical gender in German](https://en.wikipedia.org/wiki/Grammatical_gender_in_German)
  - License: CC BY-SA 4.0
  - Credit: English Wikipedia contributors, "Grammatical gender in German", revision 1349047037 (2026-04-15)
- [OdeNet v1.4 (Offenes Deutsches WordNet)](https://github.com/hdaSprachtechnologie/odenet)
  - License: CC BY-SA 4.0
  - Credit: Melanie Siegel and Francis Bond (2021), OdeNet: Compiling a German Wordnet from other Resources, GWC 2021
