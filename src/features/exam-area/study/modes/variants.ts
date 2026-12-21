import type { StudySentence } from '@/features/exam/study-types'

/** A sentence cut at its variants (#193: each text stands once in the sentence and the spans do not overlap). */
export type VariantPart = { text: string; variant?: number }

/** The sentence as it reads with a choice for each variant: 0 is the original, 1 and up are the options. */
export function variantParts(sentence: StudySentence, picks: Record<string, number>): VariantPart[] {
  const found = (sentence.variants ?? [])
    .map((variant, index) => ({ at: sentence.german.indexOf(variant.text), index, variant }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)
  const parts: VariantPart[] = []
  let from = 0
  for (const { at, index, variant } of found) {
    if (at < from) continue
    if (at > from) parts.push({ text: sentence.german.slice(from, at) })
    const pick = picks[pickKey(sentence.id, index)] ?? 0
    parts.push({ text: pick === 0 ? variant.text : (variant.options[pick - 1] ?? variant.text), variant: index })
    from = at + variant.text.length
  }
  if (from < sentence.german.length) parts.push({ text: sentence.german.slice(from) })
  return parts
}

export const pickKey = (sentenceId: string, variant: number) => `${sentenceId}:${variant}`

/** The next choice: the original, each option in turn, then the original again. */
export const nextPick = (current: number, options: number) => (current + 1) % (options + 1)
