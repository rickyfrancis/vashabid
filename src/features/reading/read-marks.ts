/** The signed-in learner, as the session gives them. */
export interface Reader {
  id: number | string
}

type LearnerId = number | string

/** A learner's read marks on reading sentences (#38). */
export interface ReadMarksPort {
  /** Which of these sentences the learner has marked read. */
  findRead(learnerId: LearnerId, sentenceIds: readonly number[]): Promise<number[]>
  /** Marks a sentence read; a sentence already marked keeps its one mark. */
  markRead(learnerId: LearnerId, sentenceId: number): Promise<void>
  /** Takes the mark away; a sentence not marked stays so. */
  markUnread(learnerId: LearnerId, sentenceId: number): Promise<void>
}

export type SetReadOutcome = 'error' | 'read' | 'unread' | 'visitor'

/**
 * Keeps a learner's read marks. The learner comes from the session: a
 * visitor (or a learner whose session ended) gets `visitor` and nothing is
 * kept. Only a published, active reading sentence can be marked.
 */
export class ReadMarkService {
  constructor(
    private readonly marksFor: (reader: Reader) => ReadMarksPort,
    /** A published, active reading sentence's id, or null. */
    private readonly findSentence: (id: number) => Promise<null | number>,
  ) {}

  async setRead(input: { read: boolean; sentenceId: number }, reader: null | Reader): Promise<SetReadOutcome> {
    if (!reader) return 'visitor'
    if (!Number.isInteger(input.sentenceId) || input.sentenceId <= 0) return 'error'
    const sentenceId = await this.findSentence(input.sentenceId)
    if (sentenceId === null) return 'error'

    const marks = this.marksFor(reader)
    if (input.read) await marks.markRead(reader.id, sentenceId)
    else await marks.markUnread(reader.id, sentenceId)
    return input.read ? 'read' : 'unread'
  }
}

/** Read marks in memory, for tests: the same contract as the Payload ones (one mark per learner and sentence). */
export class InMemoryReadMarks implements ReadMarksPort {
  private readonly marks = new Map<string, Set<number>>()

  private of(learnerId: LearnerId): Set<number> {
    const key = String(learnerId)
    const marks = this.marks.get(key) ?? new Set<number>()
    this.marks.set(key, marks)
    return marks
  }

  async findRead(learnerId: LearnerId, sentenceIds: readonly number[]): Promise<number[]> {
    const marks = this.of(learnerId)
    return sentenceIds.filter((id) => marks.has(id))
  }

  async markRead(learnerId: LearnerId, sentenceId: number): Promise<void> {
    this.of(learnerId).add(sentenceId)
  }

  async markUnread(learnerId: LearnerId, sentenceId: number): Promise<void> {
    this.of(learnerId).delete(sentenceId)
  }

  count(learnerId: LearnerId): number {
    return this.of(learnerId).size
  }
}
