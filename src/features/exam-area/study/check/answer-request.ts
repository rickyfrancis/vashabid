import 'server-only'

import { answerPageRequest } from '../../page-requests'
import { studyCheckServiceFor, type StudyCheckService } from './service'
import type { CheckRequest } from './types'

type Answers = { [What in CheckRequest['what']]: (service: StudyCheckService, asked: Extract<CheckRequest, { what: What }>) => Promise<unknown> }

/** What the Write mode of a study letter can ask for (#264). The service checks everything it gets. */
const answers: Answers = {
  again: async (service, { attempt, letter }) => {
    await service.again(attempt)
    return service.open(letter)
  },
  /** The check is not waited for. */
  check: async (service, { letter, take, text }) => ({ kind: await service.check(letter, text, take), view: await service.open(letter) }),
  read: (service, { letter }) => service.open(letter),
}

export const answerStudyCheckRequest = (request: Request): Promise<Response> =>
  answerPageRequest(request, { answers, page: 'the Write mode of a study letter', serviceFor: (user) => studyCheckServiceFor(user) })
