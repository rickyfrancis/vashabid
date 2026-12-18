import { mockRecording } from '@/features/exam-area/mock/routes.server'

/** A recording of the open Hören of a mock exam (#151), until it has begun to play. */
export async function GET(request: Request, { params }: { params: Promise<{ mock: string; task: string }> }): Promise<Response> {
  const { mock, task } = await params
  return mockRecording(request, mock, task)
}
