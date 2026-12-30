import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'
import { ai } from '@/lib/ai'
import { tickFinished } from '../auto-tick.server'
import { mockServiceFor } from '../mock/service'
import { answerPageRequest, badRequest } from '../page-requests'
import { writingServiceFor, type WritingService } from './service'
import type { WritingRequest } from './types'
import { examPath } from '@/features/exams/paths'

type Answers = { [What in WritingRequest['what']]: (service: WritingService, asked: Extract<WritingRequest, { what: What }>, user: SessionUser) => Promise<unknown> }

/** What a page shows after something was done with a letter: its task's letters, or the one of an answer sheet (#260). */
const after = (service: WritingService, task: number, letter: number) => (task === 0 ? service.openSheetLetter(letter) : service.open(task))

/** What the page of a letter can ask for. The service checks everything it gets. */
const answers: Answers = {
  /** The learner agrees that their texts go to the provider the page named. */
  agree: async (_service, { provider }, user) => {
    if (!hasFeature(user, 'ai')) return { kind: 'failed' }
    return { kind: (await ai().giveConsent(user, provider)).kind === 'agreed' ? 'agreed' : 'failed' }
  },
  /** The letter is written by hand from now on (#157). */
  'by-hand': async (service, { letter, task }) => {
    await service.writeByHand(letter)
    return service.open(task)
  },
  begin: async (service, { mode, task }) => {
    await service.begin(task, mode)
    return service.open(task)
  },
  'begin-second': async (service, { task }) => {
    await service.beginSecond(task)
    return service.open(task)
  },
  'grade-again': async (service, { letter, task }) => {
    await service.gradeAgain(letter)
    return after(service, task, letter)
  },
  /** The grade is not waited for. */
  'hand-in': async (service, { sent, task }, user) => {
    const handedIn = await service.handIn(sent)
    // The letter counts for the plan of the day once it is kept (#170).
    if (handedIn.kind === 'handed-in') await tickFinished(user, { href: examPath('dtz-b1', 'practise', 'writing', task), kind: 'writing' })
    return { ...handedIn, view: await service.open(task) }
  },
  /** A correction becomes a card (#147), or gets the topic the learner chose. */
  practise: async (service, { correction, letter, task, topic }) => {
    await service.practise(letter, correction, topic)
    return after(service, task, letter)
  },
  // While a grade is on its way, this is the page asking for it (#147).
  read: (service, { task }) => service.open(task, { whileGrading: 'skip-practice' }),
  /** A person's points for a handed-in letter (#157). */
  'person-points': async (service, { entered, letter, task }) => ({
    kind: (await service.enterPoints(letter, entered)) ? 'saved' : 'not-taken',
    view: await after(service, task, letter),
  }),
  /** The learner types the letter from their pages (review 1). */
  'type-itself': async (service, { letter, task }) => {
    await service.typeItself(letter)
    return service.open(task)
  },
  /** The photos are read in the background; the page asks for the view until they are. */
  'read-photos': async (service, { letter, task }) => {
    await service.readPhotos(letter)
    return service.open(task)
  },
  'remove-photo': async (service, { photo, task }) => {
    await service.removePhoto(photo)
    return service.open(task)
  },
  save: (service, { sent }) => service.save(sent),
  'take-back': async (service, { correction, letter, task }) => {
    await service.takeBack(letter, correction)
    return after(service, task, letter)
  },
}

type MockAnswers = { [What in 'hand-in' | 'read' | 'save']: (mock: number, asked: Extract<WritingRequest, { what: What }>, user: SessionUser) => Promise<unknown> }

/** The letter of a mock exam (#151): read, kept and handed in only while its Schreiben is open. */
const mockAnswers: MockAnswers = {
  'hand-in': async (mock, { sent }, user) =>
    mock < 1 ? badRequest() : { ...(await mockServiceFor(user).handInLetter(mock, sent, new Date())), view: null },
  read: async (mock, _asked, user) => (mock < 1 ? badRequest() : mockServiceFor(user).letterView(mock, new Date())),
  save: async (mock, { sent }, user) => (mock < 1 ? badRequest() : mockServiceFor(user).saveLetter(mock, sent, new Date())),
}

/**
 * Answers the page of a letter (`requests.ts`): see `answerPageRequest`. `mock`: the mock exam whose letter it is, 0 for
 * an address that names none, which is answered only after the session is checked.
 */
export const answerWritingRequest = (request: Request, mock: null | number = null): Promise<Response> =>
  mock === null
    ? answerPageRequest(request, { answers, page: 'a letter page', serviceFor: (user) => writingServiceFor(user) })
    : answerPageRequest(request, { answers: mockAnswers, page: 'the letter of a mock exam', serviceFor: () => (Number.isSafeInteger(mock) ? mock : 0) })
