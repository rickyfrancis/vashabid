import type { FalseFriend } from '@payload-types'

import { cleanText } from '@/lib/content'
import { SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { FalseFriendRepository, type FalseFriendRepositoryPort } from './repository'
import type { FalseFriendViewModel, FalseFriendsPageViewModel } from './types'

/** German alphabetical order: umlauts sort with their vowel, case only breaks ties. */
const germanOrder = new Intl.Collator('de', { sensitivity: 'base' })

/** Wörter's one bracket of letters gives a spelling per letter: `reali[sz]e` is `realise|realize`. */
function spellings(alternative: string): string[] {
  const match = /^([^[\]]*)\[(\p{L}+)\]([^[\]]*)$/u.exec(alternative)
  if (!match) return [alternative]
  const [, before, letters, after] = match
  return [...letters].map((letter) => `${before}${letter}${after}`)
}

/** Wörter separates alternatives with a bar (`actualise|actualize`). */
function alternatives(value: null | string | undefined): null | string {
  const text = cleanText(value)
  return text === null
    ? null
    : text
        .split('|')
        .map((alternative) => alternative.trim())
        .filter(Boolean)
        .flatMap(spellings)
        .join(' / ')
}

function wordID(value: FalseFriend['word']): null | number {
  if (value === null || value === undefined) return null
  return typeof value === 'number' ? value : value.id
}

/** Nothing for an entry without a German word. */
function toViewModel(entry: FalseFriend, wordSlug: null | string): FalseFriendViewModel[] {
  const german = alternatives(entry.german)
  if (!german) return []
  return [
    {
      englishWordGerman: alternatives(entry.englishWordGerman),
      example: cleanText(entry.example),
      german,
      id: entry.id,
      means: alternatives(entry.means),
      notMeans: alternatives(entry.notMeans),
      wordSlug,
    },
  ]
}

export class FalseFriendService {
  constructor(
    private readonly falseFriends: FalseFriendRepositoryPort = new FalseFriendRepository(),
    private readonly words: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  /** The false friends page (#33): every false friend in German order, linked to its word page where it has one. */
  async getPage(): Promise<FalseFriendsPageViewModel> {
    const stored = await this.falseFriends.findPublished()
    const ids = [...new Set(stored.map((entry) => wordID(entry.word)).filter((id) => id !== null))]
    const slugs = new Map(
      (await this.words.findByIDs(ids)).filter((word) => word.linkable).map((word) => [word.id, word.slug]),
    )

    return {
      falseFriends: stored
        .flatMap((entry) => {
          const id = wordID(entry.word)
          return toViewModel(entry, id === null ? null : (slugs.get(id) ?? null))
        })
        .sort((a, b) => germanOrder.compare(a.german, b.german) || a.german.localeCompare(b.german, 'de')),
    }
  }

  /** A word page's false friends (#225): the entries linked to the word; none for an unknown word. */
  async getForWord(slug: string): Promise<FalseFriendViewModel[]> {
    const id = await this.falseFriends.findWordIdBySlug(slug)
    if (id === null) return []
    return (await this.falseFriends.findPublishedByWord(id)).flatMap((entry) => toViewModel(entry, slug))
  }
}
