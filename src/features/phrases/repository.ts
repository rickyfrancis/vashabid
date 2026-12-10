import type { Phrase, Word } from '@payload-types'
import type { PaginatedDocs, Where } from 'payload'

import { findPublished } from '@/lib/payload'
import { SentenceWordRepository, type SentenceWord } from '@/features/words/sentence-word-repository'

export interface PhrasePageQuery {
  limit: number
  page: number
  /** Only the phrases with this word (an indexed query on the phrase's words). */
  wordID?: number
}

export interface PhraseRepositoryPort {
  /** One published, active phrase by its slug. */
  findPublishedBySlug(slug: string): Promise<null | Phrase>
  /** A page of published, active phrases, most frequent first (Wörter's `sort`). */
  findPublishedPage(query: PhrasePageQuery): Promise<PaginatedDocs<Phrase>>
  /** The slug of the published, active phrase with this text, if one exists. */
  findPublishedSlugByPhrase(text: string): Promise<null | string>
}

/** What the phrase pages need of a word. */
export type PhraseWord = Pick<Word, 'headword' | 'id' | 'mainPhrase' | 'slug'>

export interface PhraseWordRepositoryPort {
  /** The words a phrase contains: only published, active ones are linkable. */
  findByIDs(ids: number[]): Promise<SentenceWord[]>
  /** One published, active word by its slug. */
  findPublishedBySlug(slug: string): Promise<null | PhraseWord>
}

const active: Where = { lifecycleStatus: { equals: 'active' } }

/** What a phrase card reads: the large fields (example, measures) stay out. */
const cardFields = { english: true, phrase: true, slug: true, type: true, usageLabels: true } as const

export class PhraseRepository implements PhraseRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findPublishedBySlug(slug: string): Promise<null | Phrase> {
    const { docs } = await this.find('phrases', {
      depth: 0,
      limit: 1,
      where: { and: [{ slug: { equals: slug } }, active] },
    })
    return (docs[0] as Phrase | undefined) ?? null
  }

  async findPublishedPage({ limit, page, wordID }: PhrasePageQuery): Promise<PaginatedDocs<Phrase>> {
    return (await this.find('phrases', {
      depth: 0,
      limit,
      page,
      select: cardFields,
      sort: ['measures.sort', 'id'],
      where: { and: [active, ...(wordID === undefined ? [] : [{ 'words.word': { equals: wordID } }])] },
    })) as PaginatedDocs<Phrase>
  }

  async findPublishedSlugByPhrase(text: string): Promise<null | string> {
    const { docs } = await this.find('phrases', {
      depth: 0,
      limit: 1,
      select: { slug: true },
      where: { and: [{ phrase: { equals: text } }, active] },
    })
    return (docs[0] as Pick<Phrase, 'slug'> | undefined)?.slug ?? null
  }
}

export class PhraseWordRepository implements PhraseWordRepositoryPort {
  constructor(
    private readonly find = findPublished,
    private readonly sentenceWords: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  findByIDs(ids: number[]): Promise<SentenceWord[]> {
    return this.sentenceWords.findByIDs(ids)
  }

  async findPublishedBySlug(slug: string): Promise<null | PhraseWord> {
    const { docs } = await this.find('words', {
      depth: 0,
      limit: 1,
      select: { headword: true, mainPhrase: true, slug: true },
      where: { and: [{ slug: { equals: slug } }, active] },
    })
    return (docs[0] as PhraseWord | undefined) ?? null
  }
}
