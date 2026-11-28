import type { WordUsageLabel } from '@/features/words/constants'
import type { LearningOptions } from './options'

/**
 * The rule of "hide vulgar and offensive words", in one place: batch pages
 * use it now; the learning engine (#36's batch path, review) and the word
 * page's examples (#23) reuse it.
 *
 * Exactly the two labels the option is named after. Nothing is locked: a
 * hidden word's own page still opens, it is only left out of lists.
 */
export const hiddenUsageLabels: readonly WordUsageLabel[] = ['vulgar', 'offensive']

type Labels = readonly string[] | null | undefined

/** What the rule reads of a word: its usage labels and its meanings' usage labels. */
export interface LabelledWord {
  meanings?: readonly { usageLabels?: Labels }[] | null
  usageLabels?: Labels
}

type HideOption = Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>

function carriesHiddenLabel(labels: Labels): boolean {
  return (labels ?? []).some((label) =>
    (hiddenUsageLabels as readonly string[]).includes(label),
  )
}

/** A word is hidden when the word, or any one of its meanings, is vulgar or offensive. */
export function isHiddenWord(word: LabelledWord): boolean {
  return (
    carriesHiddenLabel(word.usageLabels) ||
    (word.meanings ?? []).some((meaning) => carriesHiddenLabel(meaning.usageLabels))
  )
}

/** A word list as the learner's options show it; with the option off, the same list. */
export function withoutHiddenWords<Word extends LabelledWord>(
  words: Word[],
  options: HideOption,
): Word[] {
  if (!options.hideVulgarAndOffensiveWords) return words
  return words.filter((word) => !isHiddenWord(word))
}

/** An example is hidden when any word it contains (its token links) is hidden. */
export function hidesExample(
  wordsInExample: readonly LabelledWord[],
  options: HideOption,
): boolean {
  return options.hideVulgarAndOffensiveWords && wordsInExample.some(isHiddenWord)
}
