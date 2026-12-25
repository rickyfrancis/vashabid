import { answerConversationRequest } from '@/features/exam-area/speaking/conversation/routes'

/** What the page of a conversation with the AI partner asks for (#155). */
export const POST = (request: Request) => answerConversationRequest(request)
