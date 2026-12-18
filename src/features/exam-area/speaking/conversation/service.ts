import 'server-only'

import { after } from 'next/server'
import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'
import { practicePool } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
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
import type { GradingOffer, HandInResult } from '../practice/types'
import { conversationFeedback } from './feedback'
import { partnerRunner } from './partner'
import { ConversationRepository, type StoredTurn } from './repository'
import type { BeginResult, ConversationState, ConversationView, SendResult } from './types'

type Speaker = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

/** About 6 minutes, as in the exam: a turn sent after them is kept, and the partner answers no more. */
export const CONVERSATION_SECONDS = 6 * 60
/** The partner's turns of one conversation at most: each one is a request to the AI. */
export const MAX_PARTNER_TURNS = 20
/** Conversations an account may begin in a day (UTC, as the AI's days). */
export const CONVERSATIONS_PER_DAY = 5
/** Far more than anybody says in one turn of a conversation. */
export const MAX_TURN_LENGTH = 1_000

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
    const [latest] = await this.answers.answers(found.task.id)
    const goesOn = latest && ['draft', 'waiting', 'running'].includes(latest.state)
    if (!goesOn && (await this.turns.begunToday()) >= CONVERSATIONS_PER_DAY) return { kind: 'refused', reason: 'per-day' }
    await this.answers.begin(found.task.id)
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
    const kept = await this.turns.send(answer, { index, recording, take, text: storable(text.trim()) }, { maxPartnerTurns: MAX_PARTNER_TURNS, seconds: CONVERSATION_SECONDS })
    if (kept.kind !== 'sent') return kept
    if (kept.file) await this.deps.files.remove(kept.file)
    if (kept.partner) this.deps.answerSoon()
    return { kind: 'sent' }
  }

  /** Asks for the partner's turn again, once it failed. Only ever because the learner wants it: it may cost money again. */
  async askAgain(answer: unknown, index: unknown): Promise<boolean> {
    if (!isId(answer) || !isIndex(index) || !(await this.turns.askAgain(answer, index))) return false
    this.deps.answerSoon()
    return true
  }

  /** Ends the conversation: the learner is done, or its time is over. */
  async end(answer: unknown): Promise<void> {
    if (isId(answer)) await this.turns.finish(answer, 'learner')
  }

  /** Asks for feedback on the conversation, which ends it. With AI it waits for its grade, which nobody waits for. */
  async handIn(id: unknown): Promise<HandInResult> {
    const answer = isId(id) ? await this.answers.answer(id) : null
    if (!answer || !(await this.task(answer.task, { retired: true }))) return { kind: 'closed' }
    if (answer.state !== 'draft') return { kind: 'handed-in' }
    await this.turns.finish(answer.id, 'learner')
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

  /** Whether the learner can have the partner: with the AI switched on for them, and their agreement. */
  async offer(): Promise<GradingOffer> {
    if (!hasFeature(this.speaker, 'ai')) return { kind: 'unavailable' }
    const consent = await this.deps.ai().consent(this.speaker)
    if (consent.kind === 'agreed') return { kind: 'agreed', provider: consent.provider }
    return consent.kind === 'not-agreed' ? { kind: 'ask', provider: consent.provider } : { kind: 'unavailable' }
  }

  private async obstacle(): Promise<GradingFailure | null> {
    if (!hasFeature(this.speaker, 'ai')) return 'not-allowed'
    const { kind } = await this.deps.ai().consent(this.speaker)
    return kind === 'agreed' ? null : kind === 'not-agreed' ? 'no-consent' : kind
  }

  private async conversation(answer: SpokenAnswer): Promise<ConversationState> {
    const [turns, end, recordings] = await Promise.all([this.turns.turns(answer.id), this.turns.end(answer.id), this.answers.recordings(answer.id)])
    const next = recordings.find(({ confirmedAt, index, kind }) => kind === 'turn' && index === turns.length && !confirmedAt)
    const first = turns[0]?.createdAt.getTime()
    return {
      ending: end.ending,
      failure: answer.failure,
      feedback: answer.state === 'draft' ? null : await conversationFeedback(answer, turns, recordings, this.deps.payload),
      id: answer.id,
      partnerTurnsLeft: Math.max(0, MAX_PARTNER_TURNS - turns.filter(({ speaker }) => speaker === 'partner').length),
      recording: next && answer.state === 'draft' && !end.endedAt ? recordingView(next) : null,
      secondsLeft: first === undefined ? null : Math.max(0, Math.round(CONVERSATION_SECONDS - (Date.now() - first) / 1_000)),
      state: answer.state,
      turns: turns.map(turnView),
    }
  }

  private async task(id: unknown, options?: { retired: boolean }): Promise<Found | null> {
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id, options) : null
    return found && found.task.pool === practicePool && found.task.part === 'sprechen-3' ? found : null
  }
}

const turnView = ({ failure, index, speaker, spoken, state, text }: StoredTurn) => ({ failure: state === 'failed' ? failure : null, index, speaker, spoken, state, text })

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
