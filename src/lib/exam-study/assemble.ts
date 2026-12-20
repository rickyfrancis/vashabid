import type { StudyLetter, StudySentence } from '@/features/exam/study-types'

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
 * A sentence with each of its variants at one of its options (the last, where it has fewer). The piece is replaced where it
 * stands, as a text and never as a pattern; one that is not there when its turn comes is a mistake of the letter.
 */
const withOption = (index: number): Pick => ({ german, id, variants }) =>
  (variants ?? []).reduce((text, { options, text: piece }) => {
    const at = text.indexOf(piece)
    if (at < 0) throw new Error(`${id}: the variant text "${piece}" is not in the sentence`)
    return text.slice(0, at) + (options[Math.min(index, options.length - 1)] ?? piece) + text.slice(at + piece.length)
  }, german)

/** Every variant at its first option, and at its second; none when no sentence of the B1 letter has a variant. */
export function variantLetterTexts(letter: StudyLetter): { first: string; second: string } | null {
  const sentences = [letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing, letter.signOff]
  if (!sentences.some(({ variants }) => variants && variants.length > 0)) return null
  const b1 = (pick: Pick) => assembled(letter, ({ sentences }) => sentences, pick)
  return { first: b1(withOption(0)), second: b1(withOption(1)) }
}
