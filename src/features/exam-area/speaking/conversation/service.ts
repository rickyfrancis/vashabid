import 'server-only'

import { after } from 'next/server'
import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'
import { practicePool } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
import type { ExamKey } from '@/features/exams/registry'
import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { ai as sharedAi, type AiService } from '@/lib/ai'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { speech as sharedSpeech, type SpeechToText } from '@/lib/speech'
import { countWords, storable } from '../../writing/letter'
import { GradingRunner } from '../../writing/runner'
import type { GradingFailure } from '../../writing/states'
import { speakingFiles } from '../practice/files'
import { tooShortVerdict } from '../practice/grade'
import { speakingDesk } from '../practice/grader'
import { recordingView } from '../practice/recording-view'
import { SpokenAnswerRepository, type SpokenAnswer } from '../practice/repository'
import { MIN_SPOKEN_WORDS } from '../practice/steps'
import type { HandInResult } from '../practice/types'
import { conversationFeedback } from './feedback'
import { partnerRunner } from './partner'
import { CONVERSATION_SECONDS, CONVERSATIONS_PER_DAY, MAX_ASKS_AGAIN, MAX_PARTNER_TURNS, MAX_TURN_LENGTH } from './rules'
import { ConversationRepository, partnerRequestsOf, type StoredTurn, type TurnRules } from './repository'
import { lastingPartnerFailures } from './states'
import type { BeginResult, ConversationState, ConversationView, PartnerOffer, SendResult, TurnView } from './types'

/** How far ahead of the server's clock the page's 0:00 may come: it counts down from whole seconds, and asks over the net. */
const CLOCK_SLACK_SECONDS = 2

const rules: TurnRules = { maxAsksAgain: MAX_ASKS_AGAIN, maxPartnerTurns: MAX_PARTNER_TURNS, seconds: CONVERSATION_SECONDS }

type Speaker = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const isIndex = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) < 1_000
const isTake = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,40}$/.test(value)

type Found = ExamTaskWithAnswers

/**
 * Speaking Teil 3 with the AI partner (#155) for one learner: the partner plays the other candidate, the learner types or
 * says each turn. Everything but the learner may come from a browser, so each method checks it.
 */
export class ConversationService {
  private readonly answers: SpokenAnswerRepository
  private readonly exam: ExamService
  private readonly turns: ConversationRepository

  constructor(
    private readonly speaker: Speaker,
    private readonly deps: {
      ai: () => AiService
      answerSoon: () => void
      files: VoiceSampleFiles
      gradeSoon: () => void
      payload: () => Promise<Payload>
      speech: () => null | SpeechToText
    },
  ) {
    this.answers = new SpokenAnswerRepository(speaker, deps.payload)
    this.exam = new ExamService(deps.payload)
    this.turns = new ConversationRepository(speaker, deps.payload)
  }

  /** A task of Teil 3 with the learner's latest conversation about it; null when there is none for practice. */
  async open(id: unknown): Promise<ConversationView | null> {
    const found = await this.task(id)
    if (!found) return null
    const { task } = found
    const [latest] = await this.answers.answers(task.id)
    return {
      canTranscribe: this.deps.speech() !== null,
      conversation: latest ? await this.conversation(latest) : null,
      offer: await this.offer(),
      task: {
        examiner: found.script.filter(({ role }) => role === 'examiner').map(({ text }) => text),
        id: task.id,
        points: task.points,
        situation: task.situation,
        title: found.title,
        topic: task.topic,
      },
    }
  }

  /** Begins a conversation, unless the learner is still at one; `opener` says who speaks first. */
  async begin(id: unknown, opener: unknown): Promise<BeginResult> {
    const found = await this.task(id)
    if (!found || (opener !== 'learner' && opener !== 'partner')) return { kind: 'refused', reason: 'unavailable' }
    if ((await this.offer()).kind !== 'agreed') return { kind: 'refused', reason: 'unavailable' }
    if ((await this.turns.begin(found.task.id, CONVERSATIONS_PER_DAY)) === 'per-day') return { kind: 'refused', reason: 'per-day' }
    const [current] = await this.answers.answers(found.task.id)
    if (opener === 'partner' && current?.state === 'draft' && (await this.turns.partnerOpens(current.id))) this.deps.answerSoon()
    return { kind: 'begun' }
  }

  /** Keeps the learner's turn, typed or said and confirmed; the partner's answer comes in the background. */
  async send({ answer, index, recording = null, take, text }: { answer: unknown; index: unknown; recording?: unknown; take: unknown; text: unknown }): Promise<SendResult> {
    if (!isId(answer) || !isIndex(index) || !isTake(take) || !(recording === null || isId(recording))) return { kind: 'not-taken' }
    if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_TURN_LENGTH) return { kind: 'not-taken' }
    const own = await this.answers.answer(answer)
    if (!own || !(await this.task(own.task, { retired: true }))) return { kind: 'closed' }
    const kept = await this.turns.send(answer, { index, recording, take, text: storable(text.trim()) }, rules)
    if (kept.kind !== 'sent') return kept
    await this.remove(kept.files)
    if (kept.partner) this.deps.answerSoon()
    return { kind: 'sent' }
  }

  /** Asks for the partner's turn again, once it failed. Only ever because the learner wants it: it may cost money again. */
  async askAgain(answer: unknown, index: unknown): Promise<boolean> {
    if (!isId(answer) || !isIndex(index)) return false
    const { asked, files } = await this.turns.askAgain(answer, index, rules)
    await this.remove(files)
    if (asked) this.deps.answerSoon()
    return asked
  }

  /** Ends the conversation: the learner is done, or its time is over. */
  async end(answer: unknown): Promise<void> {
    if (isId(answer)) await this.finish(answer)
  }

  private async finish(answer: number): Promise<void> {
    const [first] = await this.turns.turns(answer)
    // The page counts down to 0:00 a moment ahead of this clock: an end that close is the clock's (fix 2, N1).
    const isOver = first !== undefined && Date.now() - first.createdAt.getTime() >= (CONVERSATION_SECONDS - CLOCK_SLACK_SECONDS) * 1_000
    await this.remove(await this.turns.finish(answer, isOver ? 'time' : 'learner'))
  }

  /** Sound that nobody needs any more. One that can't be removed now goes with the hourly clean-up. */
  private async remove(files: string[]): Promise<void> {
    for (const file of files) await this.deps.files.remove(file)
  }

  /** Asks for feedback on the conversation, which ends it. With AI it waits for its grade, which nobody waits for. */
  async handIn(id: unknown): Promise<HandInResult> {
    const answer = isId(id) ? await this.answers.answer(id) : null
    if (!answer || !(await this.task(answer.task, { retired: true }))) return { kind: 'closed' }
    if (answer.state !== 'draft') return { kind: 'handed-in' }
    await this.finish(answer.id)
    const turns = await this.turns.turns(answer.id)
    // A partner's turn on its way is paid for: it is waited for.
    if (turns.some(({ state }) => state === 'running')) return { kind: 'not-ready' }
    const words = countWords(turns.filter(({ speaker }) => speaker === 'learner').map(({ text }) => text ?? '').join(' '))
    const failure = await this.obstacle()
    const next = failure
      ? { failure, state: 'failed' as const }
      : words < MIN_SPOKEN_WORDS
        ? { state: 'done' as const, verdict: tooShortVerdict }
        : { state: 'waiting' as const }
    if (await this.answers.handIn(answer.id, next)) {
      if (next.state === 'waiting') this.deps.gradeSoon()
      return { kind: 'handed-in' }
    }
    return { kind: (await this.answers.answer(answer.id))?.state === 'draft' ? 'closed' : 'handed-in' }
  }

  /** Asks for the grade of a conversation that has none. Only ever because the learner wants it. */
  async gradeAgain(id: unknown): Promise<void> {
    if (isId(id) && (await this.answers.gradeAgain(id, await this.obstacle()))) this.deps.gradeSoon()
  }

  /**
   * Whether the learner can have the partner: with the AI switched on for them, and their agreement. Without it, whether
   * that is the account's AI, or the site's now (no provider, or the agreement could not be read).
   */
  async offer(): Promise<PartnerOffer> {
    if (!hasFeature(this.speaker, 'ai')) return { kind: 'unavailable', reason: 'account' }
    const consent = await this.deps.ai().consent(this.speaker)
    if (consent.kind === 'agreed') return { kind: 'agreed', provider: consent.provider }
    return consent.kind === 'not-agreed' ? { kind: 'ask', provider: consent.provider } : { kind: 'unavailable', reason: 'now' }
  }

  private async obstacle(): Promise<GradingFailure | null> {
    if (!hasFeature(this.speaker, 'ai')) return 'not-allowed'
    const { kind } = await this.deps.ai().consent(this.speaker)
    return kind === 'agreed' ? null : kind === 'not-agreed' ? 'no-consent' : kind
  }

  private async conversation(answer: SpokenAnswer): Promise<ConversationState> {
    // Past its time it ends the moment anybody looks (fix 1, 5).
    if (answer.state === 'draft') await this.remove(await this.turns.endIfOverdue(answer.id, CONVERSATION_SECONDS))
    const [turns, end, recordings] = await Promise.all([this.turns.turns(answer.id), this.turns.end(answer.id), this.answers.recordings(answer.id)])
    const next = recordings.find(({ confirmedAt, index, kind }) => kind === 'turn' && index === turns.length && !confirmedAt)
    const first = turns[0]?.createdAt.getTime()
    // Rounded up, so that the page's 0:00 never comes more than a moment early (fix 2, N1).
    const secondsLeft = first === undefined ? null : Math.max(0, Math.ceil(CONVERSATION_SECONDS - (Date.now() - first) / 1_000))
    const requestsLeft = Math.max(0, MAX_PARTNER_TURNS - partnerRequestsOf(turns))
    const goesOn = answer.state === 'draft' && !end.endedAt && secondsLeft !== 0 && requestsLeft > 0
    return {
      ending: end.ending,
      failure: answer.failure,
      feedback: answer.state === 'draft' ? null : await conversationFeedback(answer, recordings, this.deps.payload),
      id: answer.id,
      partnerTurnsLeft: requestsLeft,
      recording: next && answer.state === 'draft' && !end.endedAt ? recordingView(next) : null,
      secondsLeft,
      state: answer.state,
      turns: turns.map((turn) => turnView(turn, goesOn)),
    }
  }

  private async task(id: unknown, options?: { retired: boolean }): Promise<Found | null> {
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id, options) : null
    return found && found.task.pool === practicePool && found.task.part === 'sprechen-3' ? found : null
  }
}

/** A turn for its learner; a partner's turn that failed says whether it can be asked for again, while the conversation goes on. */
const turnView = ({ askedAgain, failure, index, speaker, spoken, state, text }: StoredTurn, goesOn: boolean): TurnView => ({
  canAskAgain: state === 'failed' && goesOn && askedAgain < MAX_ASKS_AGAIN && !lastingPartnerFailures.includes(failure ?? ''),
  failure: state === 'failed' ? failure : null,
  index,
  speaker,
  spoken,
  state,
  text,
})

/** Whether a task's page of practising alone is a conversation with the AI partner: a task of Teil 3. */
export async function isConversationTask(id: string, payload: () => Promise<Payload> = getPayloadClient, exam: ExamKey = 'dtz-b1'): Promise<boolean> {
  if (!/^\d{1,9}$/.test(id)) return false
  const task = await (await payload()).findByID({ collection: 'exam-tasks', depth: 0, disableErrors: true, id: Number(id), overrideAccess: true, select: { exam: true, part: true } })
  return task?.exam === exam && task.part === 'sprechen-3'
}

interface Options {
  ai?: () => AiService
  /** Has the partner's turns that wait asked for, without making anybody wait for it. */
  answerSoon?: () => void
  files?: VoiceSampleFiles
  gradeSoon?: () => void
  payload?: () => Promise<Payload>
  speech?: () => null | SpeechToText
}

export function conversationFor(
  speaker: Speaker,
  { ai = sharedAi, answerSoon, files, gradeSoon, payload = getPayloadClient, speech = sharedSpeech }: Options = {},
): ConversationService {
  return new ConversationService(speaker, {
    ai,
    answerSoon: answerSoon ?? (() => after(() => partnerRunner().work())),
    files: files ?? speakingFiles(),
    gradeSoon: gradeSoon ?? (() => after(() => new GradingRunner({ ai: ai(), desk: speakingDesk, payload }).work())),
    payload,
    speech,
  })
}
