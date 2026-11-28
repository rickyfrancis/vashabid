import type { Batch, CefrMilestone, Word } from '@payload-types'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import { cleanRows } from '@/lib/content'
import { splitGermanHeadword } from '@/features/words/service'
import { withoutHiddenWords } from '@/features/learning-options/hidden-words'
import type { LearningOptions } from '@/features/learning-options/options'
import {
  BatchRepository,
  CefrMilestonesRepository,
  type BatchRepositoryPort,
  type CefrMilestonesRepositoryPort,
} from './repository'
import type {
  BatchListPageViewModel,
  BatchPageViewModel,
  BatchSummaryViewModel,
  BatchWordViewModel,
  CefrMilestoneViewModel,
} from './types'

/** A batch number as it appears in a URL: a positive integer, written plainly. */
export function parseBatchNumber(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

function levelsReachedAt(
  milestones: CefrMilestone | null,
): Map<number, CefrLevel[]> {
  const reached = new Map<number, CefrLevel[]>()
  for (const milestone of milestones?.milestones ?? []) {
    reached.set(milestone.batch, [...(reached.get(milestone.batch) ?? []), milestone.cefrLevel])
  }
  for (const levels of reached.values()) {
    levels.sort((a, b) => cefrLevels.indexOf(a) - cefrLevels.indexOf(b))
  }
  return reached
}

function toSummary(batch: Batch, reached: Map<number, CefrLevel[]>): BatchSummaryViewModel {
  return {
    batch: batch.batch,
    cefrLevelsReached: reached.get(batch.batch) ?? [],
    coverage: { spoken: batch.coverageSpoken, written: batch.coverageWritten },
    gain: { spoken: batch.gainSpoken, written: batch.gainWritten },
    words: batch.words,
  }
}

function toBatchWord(word: Word): BatchWordViewModel | null {
  const { article, headword } = splitGermanHeadword(word)
  if (!headword || typeof word.rank !== 'number') return null
  return {
    article,
    cefrEstimated: word.cefrEstimated === true,
    cefrLevel: word.cefrLevel,
    headword,
    rank: word.rank,
    slug: word.slug,
    support: {
      bangla:
        word.review?.banglaReviewed === true
          ? (cleanRows(word.bangla?.meanings, 'meaning')[0] ?? null)
          : null,
      english: cleanRows(word.english?.meanings, 'meaning')[0] ?? null,
    },
    wordType: word.wordType,
  }
}

export class BatchService {
  constructor(
    private readonly batches: BatchRepositoryPort = new BatchRepository(),
    private readonly cefrMilestones: CefrMilestonesRepositoryPort = new CefrMilestonesRepository(),
  ) {}

  async getListPage(): Promise<BatchListPageViewModel> {
    const [batches, milestones] = await Promise.all([
      this.batches.findAll(),
      this.cefrMilestones.find(),
    ])
    const reached = levelsReachedAt(milestones)
    const listed = new Set(batches.map((batch) => batch.batch))

    return {
      batches: batches.map((batch) => toSummary(batch, reached)),
      milestones: (milestones?.milestones ?? []).map(
        (milestone): CefrMilestoneViewModel => ({
          batch: milestone.batch,
          batchListed: listed.has(milestone.batch),
          cefrLevel: milestone.cefrLevel,
          learntWords: milestone.learntWords,
          ratedWords: milestone.ratedWords,
          share: milestone.share,
        }),
      ),
    }
  }

  /**
   * With "hide vulgar and offensive words" on, the batch's list leaves those
   * words out (their own pages still open); without options, the plain view.
   */
  async getBatchPage(
    param: string,
    options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> = {
      hideVulgarAndOffensiveWords: false,
    },
  ): Promise<BatchPageViewModel | null> {
    const number = parseBatchNumber(param)
    if (number === null) return null

    const [batch, all, words, milestones] = await Promise.all([
      this.batches.findByNumber(number),
      this.batches.findAll(),
      this.batches.findWordsOfBatch(number),
      this.cefrMilestones.find(),
    ])
    if (!batch) return null

    const shown = withoutHiddenWords(words, options)
    const numbers = all.map((entry) => entry.batch)
    const summary = toSummary(batch, levelsReachedAt(milestones))
    return {
      batch: summary.batch,
      cefrLevelsReached: summary.cefrLevelsReached,
      coverage: summary.coverage,
      gain: summary.gain,
      hiddenWords: words.length - shown.length,
      next: numbers.filter((entry) => entry > number).sort((a, b) => a - b)[0] ?? null,
      previous: numbers.filter((entry) => entry < number).sort((a, b) => b - a)[0] ?? null,
      wordCount: batch.words,
      words: shown
        .map(toBatchWord)
        .filter((word) => word !== null)
        .sort((a, b) => a.rank - b.rank),
    }
  }
}
