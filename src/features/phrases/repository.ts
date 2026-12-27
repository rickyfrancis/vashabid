import type { Phrase, Word } from '@payload-types'
import type { PaginatedDocs, Where } from 'payload'

import { findPublished } from '@/lib/payload'
import { SentenceWordRepository, type SentenceWord } from '@/features/words/sentence-word-repository'

export interface PhrasePageQuery {
  /** False for a reader who wants no Bangla: none is read (#43). */
  bangla?: boolean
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
  /** The published, active phrase with this text, if one exists: its slug and Bangla meaning. */
  findPublishedByPhrase(text: string): Promise<null | Pick<Phrase, 'bangla' | 'review' | 'slug'>>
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
/** The Bangla meaning with its review, which the read gate has to see (#43). */
const banglaMeaning = { bangla: { meaning: true }, review: { banglaReviewed: true } } as const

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

  async findPublishedPage({ bangla = true, limit, page, wordID }: PhrasePageQuery): Promise<PaginatedDocs<Phrase>> {
    return (await this.find('phrases', {
      depth: 0,
      limit,
      page,
      select: bangla ? { ...cardFields, ...banglaMeaning } : cardFields,
      sort: ['measures.sort', 'id'],
      where: { and: [active, ...(wordID === undefined ? [] : [{ 'words.word': { equals: wordID } }])] },
    })) as PaginatedDocs<Phrase>
  }

  async findPublishedByPhrase(text: string): Promise<null | Pick<Phrase, 'bangla' | 'review' | 'slug'>> {
    const { docs } = await this.find('phrases', {
      depth: 0,
      limit: 1,
      select: { slug: true, ...banglaMeaning },
      where: { and: [{ phrase: { equals: text } }, active] },
    })
    return (docs[0] as Pick<Phrase, 'bangla' | 'review' | 'slug'> | undefined) ?? null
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
