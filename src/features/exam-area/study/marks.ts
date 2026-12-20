import type { StudySource } from './source'

type LearnerId = number | string

/** The signed-in learner, as the session gives them. */
export interface Reader {
  id: LearnerId
}

/** A learner's studied marks on study letters (#195), by the letter's key. */
export interface StudyMarksPort {
  /** Marks a letter; one already marked keeps its one mark. */
  mark(learnerId: LearnerId, key: string): Promise<void>
  /** The keys of the letters the learner has marked studied. */
  studied(learnerId: LearnerId): Promise<string[]>
  /** Takes the mark away; a letter not marked stays so. */
  unmark(learnerId: LearnerId, key: string): Promise<void>
}

export type SetStudiedOutcome = 'error' | 'studied' | 'unstudied' | 'visitor'

/** Keeps a learner's studied marks. The learner comes from the session; only a letter that exists can be marked. */
export class StudyMarkService {
  constructor(
    private readonly marksFor: (reader: Reader) => StudyMarksPort,
    private readonly source: StudySource,
  ) {}

  async setStudied(input: { key: string; studied: boolean }, reader: null | Reader): Promise<SetStudiedOutcome> {
    if (!reader) return 'visitor'
    if (!(await this.source.letters()).some(({ key }) => key === input.key)) return 'error'
    const marks = this.marksFor(reader)
    if (input.studied) await marks.mark(reader.id, input.key)
    else await marks.unmark(reader.id, input.key)
    return input.studied ? 'studied' : 'unstudied'
  }
}

/** Studied marks in memory, for tests: the same contract as the Payload ones. */
export class InMemoryStudyMarks implements StudyMarksPort {
  private readonly marks = new Map<string, Set<string>>()

  private of(learnerId: LearnerId) {
    const key = String(learnerId)
    const set = this.marks.get(key) ?? new Set<string>()
    this.marks.set(key, set)
    return set
  }

  async mark(learnerId: LearnerId, key: string) {
    this.of(learnerId).add(key)
  }

  async studied(learnerId: LearnerId) {
    return [...this.of(learnerId)]
  }

  async unmark(learnerId: LearnerId, key: string) {
    this.of(learnerId).delete(key)
  }
}
