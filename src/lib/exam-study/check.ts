import type { ExamPhraseRegister } from '@/features/exam/phrases'
import type { StudyLetter, StudyRegister, StudySentence } from '@/features/exam/study-types'
import type { ExamPhraseFile } from '@/lib/exam-import/schema'
import { checkStudyLetter, everySentence, studyLetterWords, studyWords, type StudyLetterFile } from '@/lib/exam-import/study-schema'

/**
 * What a study letter must keep to before it is graded: the rules of the format (#193, the checker that the import uses)
 * and the stricter ones of the generator: 100 to 140 words where the format takes 90 to 150, a phrase table that names
 * sentences of the B1 letter only, and phrases that fit the register, which the format only warns of. Pure. What German is
 * natural, or B1, is for the grader gate.
 */

export const WORDS = { max: studyWords.warnAbove, min: studyWords.warnBelow }

export const allSentences = (letter: StudyLetter): StudySentence[] => everySentence(letter as StudyLetterFile).map(({ sentence }) => sentence)

export function structureProblems(letter: StudyLetter): string[] {
  // Phrase links are judged one by one (`linkProblems`), so that only the wrong ones are dropped. The format is asked about
  // the letter without them: a link it could not read would otherwise keep it from the rules of the whole letter.
  const checked = checkStudyLetter(withoutLinks(letter))
  const found = 'problems' in checked ? checked.problems : []
  const problems = found
    // The length is judged by our own, narrower limits.
    .filter(({ field, message }) => !(field === '' && message.startsWith('the letter has')))
    .map(({ field, message }) => (field ? `${field}: ${message}` : message))

  // A letter that the format could not read at all has no sentences to count.
  if (!Array.isArray(letter.sections)) return problems
  const count = studyLetterWords(letter as StudyLetterFile)
  if (count < WORDS.min || count > WORDS.max) problems.push(`the B1 letter has ${count} words, it needs ${WORDS.min} to ${WORDS.max}`)
  const b1Ids = new Set([letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing].map(({ id }) => id))
  for (const { sentence } of letter.phraseTable) {
    if (!b1Ids.has(sentence)) problems.push(`phrase table: "${sentence}" is not the id of a sentence of the B1 letter`)
  }
  return [...problems, ...capitalAfterGreeting(letter)]
}

/**
 * Words that are no noun and no name, as a letter's first sentence may begin. *Sie*, *Ihnen* and *Ihr* keep their capital,
 * and so may *Du* and *Dein* in a letter; *Morgen* and *Bitte* can be nouns but are not as a first word.
 */
const NOT_NOUNS = new Set(
  ('Ab Als Am An Auf Aus Bei Bitte Da Danke Das Dem Den Der Die Ein Eine Einen Endlich Es Für Gern Gerne Gestern Herzlichen Heute Hiermit Ich Im In Jetzt Leider ' +
    'Letzte Letzten Mein Meine Meinem Meinen Meiner Mit Morgen Nach Nun Nächste Nächsten Seit Um Unser Unsere Unserem Unseren Viel Vielen Vor Wegen Weil Wenn Wie Wir Zum Zur').split(' '),
)

/** After a greeting that ends with a comma, a letter goes on with a small letter (#202), in the variants of its first words too. */
function capitalAfterGreeting({ greeting, opening }: StudyLetter): string[] {
  const first = opening[0]
  if (!first || !greeting.german.trimEnd().endsWith(',')) return []
  const problem = (where: string, text: string) => {
    const word = /^\s*(\p{L}+)/u.exec(text)?.[1]
    return word && NOT_NOUNS.has(word) ? [`${where}: "${word}" follows the comma of the greeting: write "${word.toLowerCase()}"`] : []
  }
  const atStart = (first.variants ?? []).filter(({ text }) => first.german.startsWith(text))
  return [...problem('opening', first.german), ...atStart.flatMap(({ options }) => options.flatMap((option) => problem('opening variant', option)))]
}

/** The letter with no sentence linked to an exam phrase. */
function withoutLinks(letter: StudyLetter): StudyLetter {
  const all = allSentences(letter).flatMap(({ id, phrases }) => (phrases ?? []).map(({ phrase, text }) => ({ id, message: '', phrase, text })))
  return dropLinks(letter, all)
}

/** Where a text stands in a sentence, and how often. */
function spanOf(german: string, text: string): { end: number; found: number; start: number } {
  let found = 0
  for (let at = german.indexOf(text); at >= 0 && text !== ''; at = german.indexOf(text, at + 1)) found += 1
  const start = german.indexOf(text)
  return { end: start + text.length, found, start }
}

export interface LinkProblem {
  id: string
  message: string
  phrase: string
  text: string
}

/** The register of a letter takes these registers of phrases; a phrase for "both" is for every letter. */
const fits: Record<StudyRegister, ExamPhraseRegister[]> = { formal: ['formal', 'both'], informal: ['informal', 'both'], 'semi-formal': ['formal', 'informal', 'both'] }

/** The links of sentences to exam phrases that can't be right. */
export function linkProblems(letter: StudyLetter, phrases: ReadonlyMap<string, Pick<ExamPhraseFile, 'register'>>): LinkProblem[] {
  return allSentences(letter).flatMap(({ german, id, phrases: links, variants }) => [
    ...(links ?? []).flatMap(({ phrase, text }) => {
      const known = phrases.get(phrase)
      const problem = (message: string) => [{ id, message: `${id}: ${message}`, phrase, text }]
      if (!known) return problem(`no exam phrase "${phrase}"`)
      if (!fits[letter.register].includes(known.register)) return problem(`"${phrase}" is for ${known.register} letters, this one is ${letter.register}`)
      const { found } = spanOf(german, text)
      if (found === 0) return problem(`"${text}" is not in the sentence`)
      if (found > 1) return problem(`"${text}" is in the sentence ${found} times`)
      // The page marks a phrase and swaps a variant in the same place: the two may not share words.
      const link = spanOf(german, text)
      const over = (variants ?? []).find((variant) => {
        const other = spanOf(german, variant.text)
        return other.found === 1 && link.start < other.end && other.start < link.end
      })
      if (over) return problem(`"${text}" overlaps the variant "${over.text}"`)
      return []
    }),
    // The later of two links that share words is the wrong one.
    ...overlappingLinks(german, id, links ?? []),
  ])
}

function overlappingLinks(german: string, id: string, links: { phrase: string; text: string }[]): LinkProblem[] {
  const spans = links.map(({ phrase, text }) => ({ ...spanOf(german, text), phrase, text }))
  return spans.flatMap((b, index) =>
    spans.slice(0, index).filter((a) => a.found === 1 && b.found === 1 && a.start < b.end && b.start < a.end).map((a) => ({ id, message: `${id}: "${a.text}" and "${b.text}" overlap`, phrase: b.phrase, text: b.text })),
  )
}

/** The letter without the links that were found wrong. */
export function dropLinks(letter: StudyLetter, problems: LinkProblem[]): StudyLetter {
  const wrong = new Set(problems.map(({ id, phrase, text }) => `${id}\0${phrase}\0${text}`))
  const without = (sentence: StudySentence): StudySentence => {
    const { phrases, ...rest } = sentence
    const kept = (phrases ?? []).filter(({ phrase, text }) => !wrong.has(`${sentence.id}\0${phrase}\0${text}`))
    return kept.length > 0 ? { ...rest, phrases: kept } : rest
  }
  return {
    ...letter,
    closing: letter.closing.map(without),
    greeting: without(letter.greeting),
    opening: letter.opening.map(without),
    sections: letter.sections.map((section) => ({ ...section, a2: section.a2.map(without), sentences: section.sentences.map(without) })),
    signOff: without(letter.signOff),
  }
}
