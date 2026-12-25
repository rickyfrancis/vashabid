import { lidPicture } from '@/features/exam-area/lid/routes.server'

/** The picture of a question "Leben in Deutschland" (#152), for learners with "Leben in Deutschland" only. */
export async function GET(_request: Request, { params }: { params: Promise<{ question: string }> }): Promise<Response> {
  return lidPicture((await params).question)
}
