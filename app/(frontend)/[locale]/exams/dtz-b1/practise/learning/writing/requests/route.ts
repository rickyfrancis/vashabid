import { answerStudyCheckRequest } from '@/features/exam-area/study/check/answer-request'

/** What the Write mode of a study letter asks for (#264). */
export const POST = (request: Request) => answerStudyCheckRequest(request)
