import type { Day } from '@/features/progress/review-days'
import type { ShadowedDay, ShadowedDaysPort } from '@/features/progress/types'
import type { LearnerId } from '@/features/learning/types'
import { refOf, type RecordedSentence, type SentenceRef } from './choice'
import type { ShadowingRating } from './ratings'
import type { ShadowedSentence, ShadowedSentencesPort, ShadowingSentence, ShadowingSentencesPort } from './types'

/** The recorded sentences in memory, for tests. */
export class InMemoryShadowingSentences implements ShadowingSentencesPort {
  private readonly archived = new Set<SentenceRef>()

  constructor(
    private readonly recorded: readonly RecordedSentence[],
    private readonly hiddenWords: ReadonlySet<number> = new Set(),
  ) {}

  /** After the sentences were chosen, before their texts are read. */
  archive(ref: SentenceRef): void {
    this.archived.add(ref)
  }

  async findRecorded(): Promise<RecordedSentence[]> {
    return [...this.recorded]
  }

  async findHiddenWords(): Promise<ReadonlySet<number>> {
    return this.hiddenWords
  }

  async findByRefs(refs: readonly SentenceRef[]): Promise<ShadowingSentence[]> {
    return this.recorded
      .filter((sentence) => refs.includes(refOf(sentence)) && !this.archived.has(refOf(sentence)))
      .map((sentence) => ({
        germanSentence: sentence.germanSentence,
        recordingCredit: null,
        recordingUrl: `https://tatoeba.org/audio/download/${sentence.id}`,
        ref: refOf(sentence),
        translation: { bangla: null, english: `${sentence.germanSentence} (en)` },
      }))
  }
}

/** Learners' shadowed sentences in memory, for tests: one per learner, sentence and day, as in Postgres. */
export class InMemoryShadowedSentences implements ShadowedDaysPort, ShadowedSentencesPort {
  private readonly kept = new Map<string, ShadowedSentence & { id: number; learner: string; rating: null | ShadowingRating }>()

  get count(): number {
    return this.kept.size
  }

  of(learnerId: LearnerId): (ShadowedSentence & { rating: null | ShadowingRating })[] {
    return [...this.kept.values()]
      .filter(({ learner }) => learner === String(learnerId))
      .map(({ day, rating, sentence }) => ({ day, rating, sentence }))
  }

  async findLastDays(learnerId: LearnerId): Promise<Map<string, Day>> {
    const days = new Map<string, Day>()
    for (const { day, sentence } of this.of(learnerId)) if (day > (days.get(sentence) ?? '')) days.set(sentence, day)
    return days
  }

  async findShadowedDays(learnerId: LearnerId, since: Day): Promise<ShadowedDay[]> {
    const days = Map.groupBy(this.of(learnerId), ({ day }) => day)
    return [...days]
      .filter(([day]) => day >= since)
      .map(([day, sentences]) => ({ day, sentences: sentences.length }))
      .sort((a, b) => a.day.localeCompare(b.day))
  }

  async rate(learnerId: LearnerId, record: number, rating: ShadowingRating): Promise<boolean> {
    const kept = [...this.kept.values()].find(({ id, learner }) => id === record && learner === String(learnerId))
    if (kept) kept.rating = rating
    return kept !== undefined
  }

  async save(learnerId: LearnerId, { day, sentence }: ShadowedSentence, rating: null | ShadowingRating): Promise<number> {
    const key = JSON.stringify([String(learnerId), sentence, day])
    const before = this.kept.get(key)
    const id = before?.id ?? this.kept.size + 1
    this.kept.set(key, { day, id, learner: String(learnerId), rating: rating ?? before?.rating ?? null, sentence })
    return id
  }
}
