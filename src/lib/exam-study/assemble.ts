import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { studyWords } from '@/lib/exam-import/study-schema'

/**
 * The letters that are made of a study letter and graded as a learner's letter would be (`gate.ts`): pure. Paragraphs
 * are separated by an empty line, as a learner writes them: greeting, opening, one paragraph for each point, closing,
 * then the sign-off and the signature on lines of their own.
 */

type Pick = (sentence: StudySentence) => string

const german: Pick = ({ german }) => german

function assembled(letter: StudyLetter, section: (section: StudyLetter['sections'][number]) => StudySentence[], pick: Pick): string {
  const joined = (sentences: StudySentence[]) => sentences.map(pick).join(' ')
  const points = [...letter.sections].sort((a, b) => a.point - b.point).map((each) => joined(section(each)))
  return [pick(letter.greeting), joined(letter.opening), ...points, joined(letter.closing), `${pick(letter.signOff)}\n${letter.signature}`].join('\n\n')
}

/** The B1 letter: the sentences of every point at B1. */
export const b1LetterText = (letter: StudyLetter): string => assembled(letter, ({ sentences }) => sentences, german)

/** The A2 letter: the A2 sentences of every point, with the same greeting, opening, closing and sign-off. */
export const a2LetterText = (letter: StudyLetter): string => assembled(letter, ({ a2 }) => a2, german)

/**
 * A sentence with each of its variants at one of its options (the last, where it has fewer). Every piece is found in the
 * sentence as it was written (the format makes each stand there once and share no words with another), and replaced from
 * the right, so that what an option says never counts as a later piece. An option is a text and never a pattern.
 */
const withOption = (index: number): Pick => ({ german, id, variants }) =>
  (variants ?? [])
    .map(({ options, text: piece }) => {
      const at = german.indexOf(piece)
      if (at < 0) throw new Error(`${id}: the variant text "${piece}" is not in the sentence`)
      return { at, end: at + piece.length, option: options[Math.min(index, options.length - 1)] ?? piece, piece }
    })
    .sort((a, b) => b.at - a.at)
    .reduce((text, { at, end, option, piece }, place, all) => {
      // Two pieces that share words would cut each other: that is a mistake of the letter.
      if (place > 0 && end > all[place - 1].at) throw new Error(`${id}: the variant text "${piece}" is not in the sentence beside "${all[place - 1].piece}"`)
      return text.slice(0, at) + option + text.slice(end)
    }, german)

/**
 * The longest letters a study letter can be, as texts to price a grading with: a B1 letter of the most words the generator
 * lets through, and the A2 letter of the most sentences the format allows, each long. The words are long ones.
 */
export function largestLetterTexts(): { a2: string; b1: string } {
  const words = (count: number) => Array.from({ length: count }, () => 'Wochenende').join(' ')
  // Greeting, two opening sentences, two A2 sentences for each of four points, two closing sentences and the sign-off.
  const mostSentences = 1 + 2 + 4 * 2 + 2 + 1
  return { a2: Array.from({ length: mostSentences }, () => `${words(25)}.`).join(' '), b1: words(studyWords.warnAbove) }
}

/** Every variant at its first option, and at its second; none when no sentence of the B1 letter has a variant. */
export function variantLetterTexts(letter: StudyLetter): { first: string; second: string } | null {
  const sentences = [letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing, letter.signOff]
  if (!sentences.some(({ variants }) => variants && variants.length > 0)) return null
  const b1 = (pick: Pick) => assembled(letter, ({ sentences }) => sentences, pick)
  return { first: b1(withOption(0)), second: b1(withOption(1)) }
}
