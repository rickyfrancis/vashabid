import { answerPhoto } from '@/features/exam-area/writing/handwriting/routes'

/** A photo of a handwritten letter, for the learner who took it (#157). */
export async function GET(_request: Request, { params }: { params: Promise<{ photo: string }> }) {
  return answerPhoto((await params).photo)
}
