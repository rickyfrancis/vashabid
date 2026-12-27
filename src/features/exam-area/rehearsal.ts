/**
 * The overdue hand-ins a page works out without storing them (#221): a page that may be fetched ahead writes nothing, yet
 * shows each attempt whose time ran out as it will be. Filled by the repositories that are given it, for one learner and
 * one request; nothing in it is kept. `handInOverdue` stores the same once the page is on the learner's screen.
 */
import type { AnsweredAt, GivenAnswers } from './item-tasks/rules'
import type { StoredItemAttempt } from './item-tasks/repository'
import type { StoredLidTest } from './lid/test-repository'
import type { StoredMock } from './mock/repository'
import type { Submission } from './writing/repository'

/** What a finished attempt has that an open one has not, as far as readiness is counted from it. */
export interface EndedAttempt {
  answeredAt: AnsweredAt
  answers: GivenAnswers
  finishedAt: Date
  results: null | Record<string, unknown>
}

export class Rehearsal {
  readonly items = new Map<number, Partial<StoredItemAttempt>>()
  readonly lidTests = new Map<number, Partial<StoredLidTest>>()
  readonly letters = new Map<number, Partial<Submission>>()
  readonly mocks = new Map<number, Partial<StoredMock>>()

  /** The attempts this rehearsal has ended, by id. */
  ended(): ReadonlyMap<number, EndedAttempt> {
    const all = [...this.items, ...this.lidTests, ...this.mocks] as [number, Partial<EndedAttempt>][]
    return new Map(all.filter((entry): entry is [number, EndedAttempt] => Boolean(entry[1].finishedAt)))
  }
}
