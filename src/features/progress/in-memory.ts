import type { LearnerId } from '@/features/learning/types'
import type { JudgedSentence } from './comprehensible-count'
import type { Day, ReviewDay } from './review-days'
import type { ProgressSnapshot, ProgressSnapshotPort, SnapshotRevision, ReviewDaysPort, SentenceIndexPort } from './types'

/** The progress view's tests' sentence index. */
export class InMemorySentenceIndex implements SentenceIndexPort {
  constructor(private readonly sentences: JudgedSentence[]) {}

  async findSentences(): Promise<JudgedSentence[]> {
    return this.sentences
  }
}

/** Review days per learner, as the review log would count them. */
export class InMemoryReviewDays implements ReviewDaysPort {
  constructor(private readonly days: Record<string, ReviewDay[]> = {}) {}

  async findReviewDays(learnerId: LearnerId): Promise<ReviewDay[]> {
    return structuredClone(this.days[String(learnerId)] ?? [])
  }
}

/** Progress snapshots, one per learner and day, like the collection's unique index; each write a new revision. */
export class InMemoryProgressSnapshots implements ProgressSnapshotPort {
  private readonly rows = new Map<string, Map<Day, { revision: string; snapshot: ProgressSnapshot }>>()
  private writes = 0

  private of(learnerId: LearnerId): Map<Day, { revision: string; snapshot: ProgressSnapshot }> {
    const key = String(learnerId)
    const rows = this.rows.get(key) ?? new Map<Day, { revision: string; snapshot: ProgressSnapshot }>()
    this.rows.set(key, rows)
    return rows
  }

  async revisionOf(learnerId: LearnerId, day: Day): Promise<SnapshotRevision> {
    return this.of(learnerId).get(day)?.revision ?? null
  }

  async saveIfUnchanged(learnerId: LearnerId, snapshot: ProgressSnapshot, revision: SnapshotRevision): Promise<boolean> {
    const rows = this.of(learnerId)
    if ((rows.get(snapshot.day)?.revision ?? null) !== revision) return false
    rows.set(snapshot.day, { revision: String(++this.writes), snapshot: structuredClone(snapshot) })
    return true
  }

  async findSince(learnerId: LearnerId, since: Day): Promise<ProgressSnapshot[]> {
    return this.snapshots(learnerId)
      .filter((snapshot) => snapshot.day >= since)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((snapshot) => structuredClone(snapshot))
  }

  async findLatestBefore(learnerId: LearnerId, day: Day): Promise<null | ProgressSnapshot> {
    const earlier = this.snapshots(learnerId)
      .filter((snapshot) => snapshot.day < day)
      .sort((a, b) => b.day.localeCompare(a.day))
    return earlier[0] ? structuredClone(earlier[0]) : null
  }

  /** Every snapshot of the learner, oldest first (tests only). */
  all(learnerId: LearnerId): ProgressSnapshot[] {
    return this.snapshots(learnerId).sort((a, b) => a.day.localeCompare(b.day))
  }

  private snapshots(learnerId: LearnerId): ProgressSnapshot[] {
    return [...this.of(learnerId).values()].map((row) => row.snapshot)
  }
}
