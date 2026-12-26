import type { Word } from '@payload-types'
import type { Where } from 'payload'

import { cleanRows } from '@/lib/content'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { MeaningCandidate } from './questions'

/** Candidates read on each side of the word's rank: plenty for three wrong options. */
const PER_SIDE = 15

export interface QuizCandidateTarget {
  rank: number
  slug: string
  wordType: Word['wordType']
}

export class MeaningCandidateRepository {
  constructor(private readonly payloadClient: typeof getPayloadClient = getPayloadClient) {}

  /**
   * The published, active words of the same type nearest to the word in rank,
   * as many above it as below: however rare the type, there are some.
   */
  async findNear({ rank, slug, wordType }: QuizCandidateTarget): Promise<MeaningCandidate[]> {
    const payload = await this.payloadClient()
    const side = async (range: Where, sort: string[]) =>
      (
        await payload.find({
          collection: 'words',
          depth: 0,
          limit: PER_SIDE,
          overrideAccess: false,
          // No total is wanted, so no count query.
          pagination: false,
          select: {
            english: { meanings: true },
            meanings: { usageLabels: true },
            rank: true,
            slug: true,
            usageLabels: true,
          },
          sort,
          where: {
            and: [
              { _status: { equals: 'published' } },
              { lifecycleStatus: { equals: 'active' } },
              { wordType: { equals: wordType } },
              { slug: { not_equals: slug } },
              range,
            ],
          },
        })
      ).docs as Word[]
    const sides = await Promise.all([
      side({ rank: { greater_than_equal: rank } }, ['rank', 'slug']),
      side({ rank: { less_than: rank } }, ['-rank', 'slug']),
    ])

    return sides.flat().map((word) => ({
      english: cleanRows(word.english?.meanings, 'meaning'),
      meanings: (word.meanings ?? []).map((meaning) => ({ usageLabels: meaning.usageLabels })),
      rank: word.rank as number,
      slug: word.slug,
      usageLabels: word.usageLabels,
    }))
  }
}
