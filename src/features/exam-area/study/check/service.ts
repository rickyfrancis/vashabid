import 'server-only'

import { after } from 'next/server'
import type { Payload } from 'payload'

import { studyLetter } from '@/features/exam/study'
import type { SessionUser } from '@/features/auth/types'
import { ai as sharedAi, type AiService } from '@/lib/ai'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { gradingObstacle, gradingOffer } from '../../writing/offer'
import { isTooShort, MAX_TEXT_LENGTH, storable } from '../../writing/letter'
import { GradingRunner } from '../../writing/runner'
import { studyDesk } from './desk'
import { StudyAttemptRepository, type StoredAttempt } from './repository'
import type { AttemptView, CheckResult, CheckView } from './types'
import { studyGradeOf } from './verdict'

type Writer = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

const isTake = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{8,40}$/.test(value)
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

const toView = ({ failure, id, sentAt, state, text, verdict }: StoredAttempt): AttemptView => ({
  failure: state === 'failed' ? (failure ?? 'failed') : null,
  grade: state === 'done' && verdict ? studyGradeOf(verdict) : null,
  id,
  sentAt,
  state,
  text,
})

/**
 * Letters written in the Write mode of a study letter and checked by AI (#264), for one learner. Everything but the
 * learner may come from a browser, so each method checks it.
 */
export class StudyCheckService {
  private readonly attempts: StudyAttemptRepository

  constructor(
    private readonly writer: Writer,
    private readonly ai: () => AiService,
    /** Has the letters that wait checked, without making anybody wait for it. */
    private readonly checkSoon: () => void,
    private readonly payload: () => Promise<Payload>,
  ) {
    this.attempts = new StudyAttemptRepository(writer, payload)
  }

  /** Null when there is no such study letter. */
  async open(letter: unknown): Promise<CheckView | null> {
    const key = await this.keyOf(letter)
    if (key === null) return null
    const [attempts, offer] = await Promise.all([this.attempts.find(key), gradingOffer(this.writer, this.ai)])
    return { attempts: attempts.map(toView), offer }
  }

  /** Keeps the letter as it was sent, to be checked in the background. */
  async check(letter: unknown, sent: unknown, take: unknown): Promise<CheckResult> {
    if (typeof sent !== 'string' || sent.length > MAX_TEXT_LENGTH || !isTake(take)) return 'not-taken'
    const letterKey = await this.keyOf(letter)
    if (letterKey === null) return 'not-taken'
    const text = storable(sent.normalize('NFC')).trim()
    if (isTooShort(text)) return 'too-short'
    const [latest] = await this.attempts.find(letterKey)
    // Paid for once. A text that was not checked may be sent again: that is `again`, under the same attempt.
    if (latest && plain(latest.text) === plain(text)) {
      if (latest.state === 'failed') await this.again(latest.id)
      // One that is on its way was sent before, and its answer got lost.
      return latest.state === 'done' ? 'unchanged' : 'sent'
    }
    const failure = await gradingObstacle(this.writer, this.ai)
    if (!(await this.attempts.add({ failure, letterKey, take, text }))) return 'busy'
    if (!failure) this.checkSoon()
    return 'sent'
  }

  /** Only ever because the learner wants it: it may cost money again. */
  async again(id: unknown): Promise<void> {
    if (isId(id) && (await this.attempts.again(id, await gradingObstacle(this.writer, this.ai)))) this.checkSoon()
  }

  /** The key, if there is a study letter with it. */
  private async keyOf(letter: unknown): Promise<null | string> {
    return typeof letter === 'string' && letter.length <= 200 && (await studyLetter(await this.payload(), letter)) ? letter : null
  }
}

export function studyCheckServiceFor(
  writer: Writer,
  { ai, checkSoon, payload = getPayloadClient }: { ai?: AiService; checkSoon?: () => void; payload?: () => Promise<Payload> } = {},
): StudyCheckService {
  const provider = () => ai ?? sharedAi()
  return new StudyCheckService(writer, provider, checkSoon ?? (() => after(() => new GradingRunner({ ai: provider(), desk: studyDesk, payload }).work())), payload)
}
