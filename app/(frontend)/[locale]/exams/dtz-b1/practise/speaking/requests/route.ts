import { answerSpeakingRequest } from '@/features/exam-area/speaking/practice/routes'

/** What the page of a speaking task answered alone asks for (#149). */
export const POST = (request: Request) => answerSpeakingRequest(request)
