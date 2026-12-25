import { answerWritingRequest } from '@/features/exam-area/writing/answer-request'

/** What the page of a letter asks for while somebody writes (#140). */
export const POST = (request: Request) => answerWritingRequest(request)
