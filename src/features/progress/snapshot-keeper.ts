import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import type { LearnerContext } from '@/features/learning/types'
import { utcDay } from './review-days'
import type { ProgressSnapshot, ProgressSnapshotPort, SnapshotRevision } from './types'

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** Writes before giving up: each failed one means another request kept a state read after this one began. */
const MAX_ATTEMPTS = 5

/** The day's progress snapshot of a learner's state (its day is `now`'s UTC day). */
export function snapshotOf(state: LearnerState, now: Date): ProgressSnapshot {
  const { known, learning, learnt } = state.vocabularyByStage()
  return {
    coverage: state.coverage() ?? { learnt: { spoken: 0, written: 0 }, seen: { spoken: 0, written: 0 } },
    day: utcDay(now),
    vocabulary: { known, learning, learnt },
  }
}

/** A snapshot begun: the day's row revision, read before the learner state it is made from. */
export interface PendingSnapshot {
  learner: Learner
  now: Date
  revision: SnapshotRevision
}

/**
 * Keeps a learner's progress snapshot of the day (#40) with no lock: an
 * optimistic write. `begin` reads the day's row revision before the learner
 * state is read; `keep` writes only if the row is still at that revision.
 * If another request wrote first, it reads the revision and the state again
 * and retries. So every write that lands was made from a state read after the
 * write before it: overlapping requests, and a write deferred until after a
 * response, never take the history back, whoever started or saves first.
 */
export class SnapshotKeeper {
  constructor(private readonly ports: { engine: LearningEngine; snapshots: ProgressSnapshotPort }) {}

  /** Call before reading the learner state the snapshot will be made from. */
  async begin(learner: Learner, now: Date): Promise<PendingSnapshot> {
    return { learner, now, revision: await this.ports.snapshots.revisionOf(learner.id, utcDay(now)) }
  }

  /**
   * Keeps the snapshot of `state`, read after `begin`. Returns the state the
   * kept snapshot was made from: `state`, or one read again after another
   * request's write.
   */
  async keep(pending: PendingSnapshot, state: LearnerState): Promise<LearnerState> {
    const { learner, now } = pending
    const day = utcDay(now)
    let { revision } = pending
    let current = state
    for (let attempt = 1; ; attempt++) {
      if (await this.ports.snapshots.saveIfUnchanged(learner.id, snapshotOf(current, now), revision)) return current
      if (attempt === MAX_ATTEMPTS) return current
      revision = await this.ports.snapshots.revisionOf(learner.id, day)
      current = await this.ports.engine.load(learner)
    }
  }
}
