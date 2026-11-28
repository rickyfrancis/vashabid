import { generateGermanAlternatives } from '@/lib/german'

const folded: Record<string, string> = { ß: 'ss', ä: 'a', ö: 'o', ü: 'u' }

/**
 * The one spelling a search key is stored and looked up in: composed
 * Unicode, lower case, umlauts as their base letter, ß as ss, punctuation
 * (geh!, fängt … an) as space, whitespace collapsed. Every spelling
 * `generateGermanAlternatives` treats as the same word (Mädchen, Madchen,
 * Maedchen) folds to a key one of its alternatives folds to.
 */
export function foldSearchKey(value: string): string {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('de-DE')
    .replace(/[äöüß]/gu, (letter) => folded[letter])
    .replace(/[!?.,;:…"„“”«»()[\]{}]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/** The keys a learner's input can match: each of its German spellings, folded. */
export function searchKeysFor(value: string): string[] {
  return [...new Set(generateGermanAlternatives(value).map(foldSearchKey))].filter(Boolean)
}
