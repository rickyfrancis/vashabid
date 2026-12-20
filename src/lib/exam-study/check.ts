import { countWords } from '@/features/exam-area/writing/letter'
import type { ExamPhraseRegister } from '@/features/exam/phrases'
import type { StudyLetter, StudyRegister, StudySentence } from '@/features/exam/study-types'
import type { ExamPhraseFile } from '@/lib/exam-import/schema'
import { b1LetterText } from './assemble'

/**
 * The rules of the issue for a study letter, checked here until the checker of the format (#193) takes over: four points
 * in order with two or three B1 sentences each, 100 to 140 words, well-formed ids, phrases that stand where they are
 * said to. Pure. What German is natural, or B1, is for the grader gate.
 */

export const WORDS = { max: 140, min: 100 }
export const SENTENCES_PER_POINT = { max: 3, min: 2 }

export const allSentences = (letter: StudyLetter): StudySentence[] => [
  letter.greeting,
  ...letter.opening,
  ...letter.sections.flatMap(({ a2, sentences }) => [...sentences, ...a2]),
  ...letter.closing,
  letter.signOff,
]

export function structureProblems(letter: StudyLetter): string[] {
  const problems: string[] = []
  const points = letter.sections.map(({ point }) => point)
  if (letter.sections.length !== 4) problems.push(`the letter has ${letter.sections.length} sections, it needs four, one for each point`)
  for (const point of [1, 2, 3, 4] as const) {
    const count = points.filter((each) => each === point).length
    if (count === 0) problems.push(`point ${point} has no section`)
    if (count > 1) problems.push(`point ${point} is there twice`)
  }
  for (const { a2, point, sentences } of letter.sections) {
    if (sentences.length < SENTENCES_PER_POINT.min || sentences.length > SENTENCES_PER_POINT.max) {
      problems.push(`point ${point} has ${sentences.length} sentence${sentences.length === 1 ? '' : 's'} at B1, it needs ${SENTENCES_PER_POINT.min} or ${SENTENCES_PER_POINT.max}`)
    }
    if (a2.length === 0) problems.push(`point ${point} has no A2 sentence`)
  }

  const words = countWords(b1LetterText(letter))
  if (words < WORDS.min || words > WORDS.max) problems.push(`the B1 letter has ${words} words, it needs ${WORDS.min} to ${WORDS.max}`)

  const seen = new Set<string>()
  for (const { id } of allSentences(letter)) {
    if (seen.has(id)) problems.push(`the id ${id} is used twice`)
    seen.add(id)
  }
  for (const sentence of allSentences(letter)) {
    for (const { text } of sentence.variants ?? []) {
      if (!sentence.german.includes(text)) problems.push(`${sentence.id}: the variant text "${text}" is not in the sentence`)
    }
  }
  const b1Sentences = new Set([letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing].map(({ german }) => german))
  for (const { sentence } of letter.phraseTable) {
    if (!b1Sentences.has(sentence)) problems.push(`phrase table: "${sentence}" is not a sentence of the B1 letter`)
  }
  return problems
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
  return allSentences(letter).flatMap(({ german, id, phrases: links }) =>
    (links ?? []).flatMap(({ phrase, text }) => {
      const known = phrases.get(phrase)
      const problem = (message: string) => [{ id, message: `${id}: ${message}`, phrase, text }]
      if (!known) return problem(`no exam phrase "${phrase}"`)
      if (!fits[letter.register].includes(known.register)) return problem(`"${phrase}" is for ${known.register} letters, this one is ${letter.register}`)
      if (!german.includes(text)) return problem(`"${text}" is not in the sentence`)
      return []
    }),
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
