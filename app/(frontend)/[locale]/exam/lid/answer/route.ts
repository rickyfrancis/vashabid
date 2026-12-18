import { answerLidQuestion } from '@/features/exam-area/lid/routes.server'

/** Checks an answer to a question card or a quiz question "Leben in Deutschland", and keeps a card's rating (#152). */
export async function POST(request: Request): Promise<Response> {
  return answerLidQuestion(request)
}
