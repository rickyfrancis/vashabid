import { studySentenceSound } from '@/features/exam-area/study/audio-route.server'

/** The recording of one sentence of a study letter (#197), for accounts with the exam feature only. */
export async function GET(request: Request, { params }: { params: Promise<{ key: string; sentence: string }> }): Promise<Response> {
  const { key, sentence } = await params
  return studySentenceSound(request, key, sentence)
}
