import 'server-only'

import { after } from 'next/server'
import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import { practicePool } from '@/features/exam/parts'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
import type { SessionUser } from '@/features/auth/types'
import { ai as sharedAi, type AiService } from '@/lib/ai'
import { mistakeSource, PayloadMistakeCards, type MistakeCardState } from '@/features/learning/mistake-cards'
import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { letterPhotoFiles } from './handwriting/files'
import { MAX_PHOTOS, PHOTO_MS, preparePhoto } from './handwriting/photo'
import { readingDesk } from './handwriting/reader'
import { HandwritingRepository, type StoredHandwriting } from './handwriting/repository'
import { compareGrades, gradeOf, tooShortVerdict } from './grade'
import { emptyPlan, EXAM_MINUTES, isTooShort, parseLetter } from './letter'
import type { TopicChoice } from './correction-topics'
import { parsePersonPoints, personPointsView } from './person/points'
import type { Rehearsal } from '../rehearsal'
import { findLetterTasks, findTopicChoices, RehearsedSubmissions, SubmissionRepository, type HandedIn, type Submission } from './repository'
import { GradingRunner } from './runner'
import { submissionModes, type GradingFailure, type SubmissionMode } from './states'
import type {
  CorrectionPractice,
  GradingOffer,
  HandInResult,
  HandwritingView,
  LetterSheet,
  LetterView,
  ListedWritingTask,
  PhotoResult,
  SaveResult,
  SentLetter,
  SentPhoto,
  WritingView,
} from './types'

export type Writer = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

interface Options {
  ai?: AiService
  files?: VoiceSampleFiles
  /** Has the letters that wait graded, without making anybody wait for it. */
  gradeSoon?: () => void
  payload?: () => Promise<Payload>
  /** Has the photos that wait read, without making anybody wait for it. */
  readSoon?: () => void
  /** Hand-ins are only worked out into it, for a page that must not write (#221). */
  rehearsal?: Rehearsal
}

/** Postgres' `integer`, which ids are. */
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31
const isRevision = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,40}$/.test(value)
const newRevision = () => crypto.randomUUID()

const isDealtWith = ({ state }: Submission) => state === 'done' || state === 'failed'
const gradeFor = ({ state, verdict }: Submission) => (state === 'done' && verdict ? gradeOf(verdict) : null)
/** There is nothing left to do: the second version is dealt with, or the first one ended without a grade to improve on. */
const isFinished = (submission: Submission) =>
  isDealtWith(submission) && (submission.version === 2 || submission.state === 'failed' || gradeFor(submission)?.zero === 'too-short')

/** What came from the browser, if a letter can be stored from it. */
function parseSent(sent: unknown): null | SentLetter {
  const { base, id, letter, revision } = (sent ?? {}) as Partial<SentLetter>
  const parsed = parseLetter(letter)
  return isId(id) && parsed && isRevision(base) && isRevision(revision) ? { base, id, letter: parsed, revision } : null
}

/** Writing practice (#140) for one learner. Everything but the learner may come from a browser, so each method checks it. */
export class WritingService {
  private readonly exam: ExamService
  private readonly handwritings: HandwritingRepository
  private readonly mistakes: PayloadMistakeCards
  private readonly submissions: SubmissionRepository

  constructor(
    private readonly writer: Writer,
    private readonly ai: () => AiService,
    private readonly gradeSoon: () => void,
    private readonly payload: () => Promise<Payload>,
    private readonly files: () => VoiceSampleFiles = letterPhotoFiles,
    private readonly readSoon: () => void = () => {},
    submissions: SubmissionRepository = new SubmissionRepository(writer, payload),
  ) {
    this.exam = new ExamService(payload)
    this.handwritings = new HandwritingRepository(writer, payload)
    this.mistakes = new PayloadMistakeCards(writer, payload)
    this.submissions = submissions
  }

  /**
   * Every letter task for practice, what to do next first: those begun, then the new ones, then those that are done, the
   * one that was done longest ago first. A retired one is there as long as the learner has a letter for it.
   */
  async tasks(): Promise<ListedWritingTask[]> {
    const [listed, letters] = await Promise.all([this.payload().then(findLetterTasks), this.submissions.find()])
    const order = { done: 2, new: 1, open: 0 }
    return listed
      .flatMap(({ id, isRetired, topic }) => {
        const own = letters.filter(({ task }) => task === id)
        if (isRetired && own.length === 0) return []
        const { points, pointsBy } = pointsOfLatest(own)
        const status = !own[0] ? ('new' as const) : isFinished(own[0]) ? ('done' as const) : ('open' as const)
        const rank = isRetired && status === 'done' ? 3 : order[status]
        return [{ at: own[0]?.savedAt ?? 0, rank, task: { id, isRetired, points, pointsBy, status, topic } }]
      })
      .sort((a, b) => a.rank - b.rank || a.at - b.at)
      .map(({ task }) => task)
  }

  /** A task with the learner's letters; null when there is none for practice. */
  /**
   * `whileGrading: 'skip-practice'`: the page asks every few seconds while the latest letter waits for its grade, and
   * keeps what it shows; so nothing of what is practised (#147) is read for it then.
   */
  async open(id: unknown, { whileGrading = 'with-practice' }: { whileGrading?: 'skip-practice' | 'with-practice' } = {}): Promise<null | WritingView> {
    if (!isId(id)) return null
    const letters = await this.submissions.find(id)
    const given = await this.task(id)
    const found = given ?? (letters.length > 0 ? await this.task(id, { retired: true }) : null)
    if (!found) return null
    const { explanation, modelAnswer, task } = found
    const round = letters.filter((letter) => letter.round === letters[0].round)
    const first = round.find(({ version }) => version === 1)
    const second = round.find(({ version }) => version === 2)
    const isGrading = letters[0]?.state === 'waiting' || letters[0]?.state === 'running'
    const { choices, practiceOf } = isGrading && whileGrading === 'skip-practice' ? { choices: [], practiceOf: () => [] } : await this.practice(letters)
    const byHand = await this.handwritings.find(letters.map(({ id }) => id))
    const view = (submission: Submission | undefined) => toLetterView(submission, practiceOf, byHand)
    const views = { first: view(first), second: view(second) }
    const earlier = letters.slice(round.length).flatMap((letter) => view(letter) ?? [])
    const isOver = second ? isDealtWith(second) : first && isFinished(first)
    const isGraded = [views.first, views.second].every((letter) => letter?.grade && letter.grade.zero !== 'too-short')
    const choosable = [views.first, views.second, ...earlier].some((letter) => letter?.practice.some((practice) => practice.choosable))
    return {
      ...views,
      comparison: isGraded ? compareGrades(views.first!.grade!, views.second!.grade!) : null,
      earlier,
      isRetired: !given,
      mode: first?.mode ?? null,
      model: isOver && modelAnswer ? { explanation, text: modelAnswer } : null,
      secondsLeft: first?.mode === 'exam' && first.state === 'draft' ? Math.max(0, EXAM_MINUTES * 60 - first.secondsOld) : null,
      task: { id: task.id, points: task.points, situation: task.situation ?? '', topic: task.topic },
      topics: choosable ? choices.map(({ id, name }) => ({ id, name })) : [],
    }
  }

  /** What is done with each correction of these letters (#147), and the topics a correction can be about. */
  private async practice(letters: Submission[]): Promise<{ choices: TopicChoice[]; practiceOf: (submission: Submission) => CorrectionPractice[] }> {
    const graded = letters.flatMap((letter) => {
      const grade = gradeFor(letter)
      return grade && grade.corrections.length > 0 ? [{ count: grade.corrections.length, letter }] : []
    })
    if (graded.length === 0) return { choices: [], practiceOf: () => [] }
    const sources = graded.flatMap(({ count, letter }) => Array.from({ length: count }, (_none, index) => mistakeSource(letter.id, index)))
    const [choices, cards] = await Promise.all([this.payload().then(findTopicChoices), this.mistakes.find(sources)])
    const links = new Map(choices.map(({ id, key, name }) => [id, { id, name, slug: key }]))
    const cardOf = new Map<string, MistakeCardState>(cards.map((card) => [card.source, card]))
    const practiceOf = (submission: Submission) =>
      (gradeFor(submission)?.corrections ?? []).map((_correction, index) => {
        const named = links.get(submission.correctionTopics?.[index] ?? 0) ?? null
        const card = cardOf.get(mistakeSource(submission.id, index))
        // A card has one topic, and it is shown: the learner's own choice stays when the AI names one later.
        const topic = card ? (links.get(card.topic ?? 0) ?? null) : named
        return { card: Boolean(card), choosable: !named, topic }
      })
    return { choices, practiceOf }
  }

  /**
   * Makes a card of a correction of the learner's own graded letter, on their tap (#147); again, it sets the topic they
   * chose. The correction is read here from the stored grade, so nothing comes from the browser but which one it is. The
   * topic the AI named before the tap wins; one that the learner chooses must be one of those offered, and stays
   * when the AI names one later.
   */
  async practise(letter: unknown, correction: unknown, chosen: unknown): Promise<void> {
    if (!isId(letter) || !Number.isInteger(correction) || Number(correction) < 0) return
    const submission = await this.submissions.findOne(letter)
    const found = submission && gradeFor(submission)?.corrections[Number(correction)]
    if (!submission || !found) return
    const named = submission.correctionTopics?.[Number(correction)] ?? null
    const choices = await this.payload().then(findTopicChoices)
    const offered = (topic: unknown) => (choices.some(({ id }) => id === topic) ? (topic as number) : null)
    await this.mistakes.make(
      {
        better: found.better,
        passage: found.quote,
        source: mistakeSource(submission.id, Number(correction)),
        topic: offered(named) ?? offered(chosen),
        why: found.why,
      },
      { topic: offered(named) === null ? 'set' : 'keep' },
    )
  }

  /** Takes back the card of a correction, with its review log. */
  async takeBack(letter: unknown, correction: unknown): Promise<void> {
    if (isId(letter) && Number.isInteger(correction) && Number(correction) >= 0) await this.mistakes.takeBack(mistakeSource(letter, Number(correction)))
  }

  /**
   * The letter of an answer sheet (#260) with what the pages of writing show of a letter. It has no exam task: `task` is
   * the one that was pasted, with the number 0. Null when the sheet has no letter of the learner's.
   */
  async openOfSheet(sheet: number): Promise<null | WritingView> {
    const letter = await this.submissions.findOfSheet(sheet)
    if (!letter) return null
    const { choices, practiceOf } = await this.practice([letter])
    const first = toLetterView(letter, practiceOf)
    return {
      comparison: null,
      earlier: [],
      first,
      isRetired: false,
      mode: letter.mode,
      model: null,
      second: null,
      secondsLeft: null,
      task: { id: 0, points: letter.sheetTask?.points ?? [], situation: letter.sheetTask?.situation ?? '', topic: 'wohnen' },
      topics: first?.practice.some(({ choosable }) => choosable) ? choices.map(({ id, name }) => ({ id, name })) : [],
    }
  }

  /** The view of the letter of a sheet by its own number, for the pages of writing: there it has the task 0. */
  async openSheetLetter(letter: unknown): Promise<null | WritingView> {
    const found = isId(letter) ? await this.submissions.findOne(letter) : null
    return found?.sheet ? this.openOfSheet(found.sheet) : null
  }

  async begin(id: unknown, mode: unknown): Promise<void> {
    if (!submissionModes.includes(mode as SubmissionMode)) return
    const found = await this.task(id)
    if (found) await this.submissions.begin(found.task.id, mode as SubmissionMode, { plan: emptyPlan(), text: '' }, newRevision())
  }

  async beginSecond(id: unknown): Promise<void> {
    if (isId(id)) await this.submissions.beginSecond(id, newRevision())
  }

  /**
   * Keeps a draft. `mock`: the mock exam whose letter it is (#151); `sheet`: the answer sheet (#260). Practice never
   * writes the letter of either.
   */
  async save(value: unknown, { mock = null, sheet = null }: { mock?: null | number; sheet?: null | number } = {}): Promise<SaveResult> {
    const sent = parseSent(value)
    // The page checks the same, so the text came from a page of another version of the site. It must not be lost.
    if (!sent) return { kind: 'not-taken' }
    if (await this.submissions.save(sent, undefined, mock, sheet)) return { kind: 'saved' }
    const stored = await this.submissions.findOne(sent.id)
    return { kind: stored?.state === 'draft' && stored.mock === mock && stored.sheet === sheet ? 'other-copy' : 'closed' }
  }

  /** Ends the writing. The letter waits for its grade, or is kept with the reason why there is none. */
  async handIn(value: unknown): Promise<HandInResult> {
    const sent = parseSent(value)
    if (!sent) return { kind: 'not-taken' }
    const stored = await this.submissions.findOne(sent.id)
    // The letter of a mock is handed in by the mock alone, which holds its deadline (#151); a sheet's by its sheet (#260).
    if (!stored || stored.mock !== null || stored.sheet !== null) return { kind: 'closed' }
    if (stored.version === 2 && (await this.isUnchanged(stored, sent.letter.text))) return { kind: 'unchanged' }

    const handedIn = await this.next(sent.letter.text)
    if (await this.submissions.save(sent, handedIn)) {
      if (handedIn.state === 'waiting') this.gradeSoon()
      await this.dropPhotos(sent.id)
      return { kind: 'handed-in' }
    }
    const now = await this.submissions.findOne(sent.id)
    if (now?.state === 'draft') return { kind: 'other-copy' }
    // The answer to an earlier try got lost on its way.
    if (now?.revision !== sent.revision) return { kind: 'closed' }
    await this.dropPhotos(sent.id)
    return { kind: 'handed-in' }
  }

  /** The letter, a first version being written, is written by hand from now on (#157). */
  async writeByHand(letter: unknown): Promise<void> {
    if (isId(letter)) await this.handwritings.start(letter)
  }

  /**
   * Keeps a photo of a page of a letter written by hand, made smaller and plain first. One sent again under the same
   * take, after its answer got lost, is kept once.
   */
  async addPhoto({ bytes, letter, take }: SentPhoto): Promise<PhotoResult> {
    if (!isId(letter) || !isRevision(take)) return { kind: 'refused', reason: 'invalid' }
    // A page goes into a set the clean-up is about to delete, or begins a new one (fix 2).
    await this.dropExpiredPhotos(letter)
    const before = await this.handwritings.sentBefore(letter, take)
    if (before !== null) return { id: before, kind: 'added' }
    const found = (await this.handwritings.find([letter])).get(letter)
    if (!found || (found.state !== 'draft' && found.state !== 'failed' && found.state !== 'done')) return { kind: 'refused', reason: 'closed' }
    // Before the photo is decoded, which takes memory (review 1).
    if (found.photos.length >= MAX_PHOTOS) return { kind: 'refused', reason: 'full' }
    const prepared = await preparePhoto(bytes)
    if (prepared.kind === 'refused') return prepared

    const files = this.files()
    const file = await files.write(prepared.bytes, 'image/jpeg')
    let kept: Awaited<ReturnType<HandwritingRepository['addPhoto']>>
    try {
      kept = await this.handwritings.addPhoto({ bytes: prepared.bytes.length, file, letter, take })
    } catch (error) {
      await files.remove(file)
      throw error
    }
    if (typeof kept === 'number') return { id: kept, kind: 'added' }
    await files.remove(file)
    return { kind: 'refused', reason: kept }
  }

  /**
   * Has the photos of a letter written by hand read, in the background: nobody waits for it. Again only because the
   * learner wants it: it may cost money again.
   */
  async readPhotos(letter: unknown): Promise<void> {
    if (!isId(letter)) return
    // Photos past their days are not sent anywhere again (fix 2).
    await this.dropExpiredPhotos(letter)
    if (await this.handwritings.toRead(letter, await this.obstacle())) this.readSoon()
  }

  /** Keeps the points a person gave a letter that is handed in (#157), in place of any before. */
  async enterPoints(letter: unknown, entered: unknown): Promise<boolean> {
    const points = parsePersonPoints(entered)
    return isId(letter) && points !== null && (await this.submissions.enterPoints(letter, points))
  }

  /** What the sheet for a person shows of a letter that is handed in (#157); null for any other. */
  async sheet(letter: unknown): Promise<null | LetterSheet> {
    const submission = isId(letter) ? await this.submissions.findOne(letter) : null
    if (!submission || !isDealtWith(submission)) return null
    const found = submission.sheetTask ?? (await this.task(submission.task, { retired: true }))?.task
    if (!found) return null
    const grade = gradeFor(submission)
    return { grade, task: { points: found.points, situation: found.situation ?? '' }, text: submission.text }
  }

  /** The learner types the letter from their pages (review 1): the page keeps the editor for it. */
  async typeItself(letter: unknown): Promise<void> {
    if (isId(letter)) await this.handwritings.typeItself(letter)
  }

  /** Removes a photo, while the photos of its letter may change. */
  async removePhoto(id: unknown): Promise<void> {
    const file = isId(id) ? await this.handwritings.removePhoto(id) : null
    if (file) await this.files().remove(file)
  }

  /** A photo, for the learner it is from; null for everybody else, and once it is gone. */
  async photo(id: unknown): Promise<Buffer | null> {
    const found = isId(id) ? await this.handwritings.photo(id) : null
    if (!found || found.firstSentAt.getTime() + PHOTO_MS < Date.now()) return null
    return this.files().read(found.file)
  }

  /** The photos of a letter whose first is past its days: gone now, as the clean-up would delete them within the hour. */
  private async dropExpiredPhotos(letter: number): Promise<void> {
    const files = this.files()
    for (const file of await this.handwritings.dropExpired(letter, new Date(Date.now() - PHOTO_MS))) await files.remove(file)
  }

  /** The letter is handed in, which confirms its text: its photos are needed no longer. */
  private async dropPhotos(letter: number): Promise<void> {
    const files = this.files()
    for (const file of await this.handwritings.dropPhotos(letter)) await files.remove(file)
  }

  /**
   * Hands in a draft as it is stored, when the time of a mock exam's Schreiben (#151) is over or it ended, or when an
   * answer sheet is handed in (#260): what was not saved by then does not count. It waits for its grade, or is kept with the reason why there is none.
   * False when it is a draft all the same, as saves kept landing in between. `mayHandIn` is asked about the very text that
   * is about to be handed in: where it says no, the letter stays a draft and the answer is `refused`.
   */
  async handInStored(id: number, mayHandIn: (text: string) => boolean = () => true): Promise<boolean | 'refused'> {
    // A sheet's saves have no lock: one may land between reading the letter and handing it in (#260).
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const stored = await this.submissions.findOne(id)
      if (stored?.state !== 'draft') return true
      if (!mayHandIn(stored.text)) return 'refused'
      const handedIn = await this.next(stored.text)
      const sent = { base: stored.revision, id, letter: { plan: stored.plan, text: stored.text }, revision: stored.revision }
      if (await this.submissions.save(sent, handedIn, stored.mock, stored.sheet)) {
        if (handedIn.state === 'waiting') this.gradeSoon()
        return true
      }
    }
    return (await this.submissions.findOne(id))?.state !== 'draft'
  }

  /**
   * Asks for the grade of a letter that has none. Only ever because the learner wants it: it may cost money again. True
   * when it waits for its grade now.
   */
  async gradeAgain(id: unknown): Promise<boolean> {
    if (!isId(id)) return false
    if (!(await this.submissions.gradeAgain(id, await this.obstacle()))) return false
    this.gradeSoon()
    return true
  }

  async offer(): Promise<GradingOffer> {
    if (!hasFeature(this.writer, 'ai')) return { kind: 'unavailable' }
    const consent = await this.ai().consent(this.writer)
    if (consent.kind === 'agreed') return { kind: 'agreed', provider: consent.provider }
    return consent.kind === 'not-agreed' ? { kind: 'ask', provider: consent.provider } : { kind: 'unavailable' }
  }

  private async next(text: string): Promise<HandedIn> {
    if (isTooShort(text)) return { state: 'done', verdict: tooShortVerdict }
    const failure = await this.obstacle()
    return failure ? { failure, state: 'failed' } : { state: 'waiting' }
  }

  /** Why a letter would not be graded now, as far as that is known without asking the provider. */
  private async obstacle(): Promise<GradingFailure | null> {
    if (!hasFeature(this.writer, 'ai')) return 'not-allowed'
    const { kind } = await this.ai().consent(this.writer)
    return kind === 'agreed' ? null : kind === 'not-agreed' ? 'no-consent' : kind
  }

  private async isUnchanged({ round, task }: Submission, text: string): Promise<boolean> {
    const first = (await this.submissions.find(task)).find((letter) => letter.round === round && letter.version === 1)
    const plain = (value = '') => value.replace(/\s+/g, ' ').trim()
    return plain(first?.text) === plain(text)
  }

  private async task(id: unknown, options?: { retired: boolean }): Promise<ExamTaskWithAnswers | null> {
    const found = isId(id) ? await this.exam.getTaskWithAnswers(id, options) : null
    return found?.task.pool === practicePool && found.task.part === 'schreiben' ? found : null
  }
}

/** A letter as its page shows it; a mock exam's letter is never written by hand, so `byHand` may be left out. */
export function toLetterView(
  submission: Submission | undefined,
  practiceOf: (submission: Submission) => CorrectionPractice[],
  byHand: Map<number, StoredHandwriting> = new Map(),
): LetterView | null {
  if (!submission) return null
  const { failure, id, plan, revision, savedAt, state, text, version } = submission
  const handwriting = byHand.get(id)
  const grade = gradeFor(submission)
  return {
    failure: state === 'failed' ? failure : null,
    grade,
    handwriting: handwriting ? toHandwritingView(handwriting) : null,
    // Beside them no estimate of an AI for a letter too short to be read: none was asked for one (#260).
    personPoints: submission.personPoints && personPointsView(submission.personPoints, grade?.zero === 'too-short' ? null : grade),
    id,
    plan,
    practice: practiceOf(submission),
    revision,
    savedAt,
    state,
    text,
    version,
  }
}

/**
 * The points of a task's letters, the latest first: a person's where they exist (#157), else the AI's grade, a practice
 * estimate. A letter too short to grade has none.
 */
function pointsOfLatest(letters: Submission[]): Pick<ListedWritingTask, 'points' | 'pointsBy'> {
  for (const letter of letters) {
    if (letter.personPoints) return { points: personPointsView(letter.personPoints, null).points, pointsBy: 'person' }
    const grade = gradeFor(letter)
    if (grade && grade.zero !== 'too-short') return { points: grade.points, pointsBy: 'ai' }
  }
  return { points: null, pointsBy: null }
}

function toHandwritingView({ failure, filledIn, photos, photosGoneAt, state, typesItself, verdict }: StoredHandwriting): HandwritingView {
  const read = state === 'done' && verdict && typeof verdict === 'object' ? (verdict as { readable: boolean; text: string }) : null
  const first = Math.min(...photos.map(({ sentAt }) => sentAt.getTime()))
  return {
    failure: state === 'failed' ? failure : null,
    filledIn,
    photos: photos.map(({ id }) => ({ id })),
    photosGone: photosGoneAt !== null && photos.length === 0,
    photosUntil: photos.length > 0 ? first + PHOTO_MS : null,
    read: read && { readable: read.readable, text: read.text },
    state,
    typesItself,
  }
}

export function writingServiceFor(writer: Writer, { ai, files, gradeSoon, payload = getPayloadClient, readSoon, rehearsal }: Options = {}): WritingService {
  const provider = () => ai ?? sharedAi()
  return new WritingService(
    writer,
    provider,
    // A rehearsal asks for no grade: nothing is waiting for one until the hand-in is stored (#221).
    gradeSoon ?? (rehearsal ? () => {} : () => after(() => new GradingRunner({ ai: provider(), payload }).work())),
    payload,
    files ? () => files : letterPhotoFiles,
    readSoon ?? (() => after(() => new GradingRunner({ ai: provider(), desk: readingDesk, payload }).work())),
    rehearsal && new RehearsedSubmissions(rehearsal, writer, payload),
  )
}
