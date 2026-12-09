import { foldSearchKey } from '@/features/search/search-keys'

/** A word, with inner hyphens or apostrophes, as the token linker reads it. */
const WORD = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu

/**
 * The search index keys (#29) under which every word the linker may link a
 * sentence's words to is found: each word (and the part before an
 * apostrophe), and each later word joined before it, as a separable verb's
 * particle is (*fängt … an* → *anfängt*). The search index holds every form
 * the linker links by, so a lookup over the words found is the full lookup
 * for this sentence.
 */
export function searchKeysOfSentence(sentence: string): string[] {
  const words = [...sentence.matchAll(WORD)].map((match) => match[0])
  const keys = new Set<string>()
  for (const [index, word] of words.entries()) {
    keys.add(foldSearchKey(word))
    const elided = /^(.+)['’]\p{L}+$/u.exec(word)
    if (elided) keys.add(foldSearchKey(elided[1]))
    for (const particle of words.slice(index + 1)) keys.add(foldSearchKey(particle + word))
  }
  keys.delete('')
  return [...keys]
}
