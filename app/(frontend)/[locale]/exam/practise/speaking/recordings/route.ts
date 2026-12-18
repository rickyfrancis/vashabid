import { receiveRecording } from '@/features/exam-area/speaking/practice/routes'

/** Takes the recording of an answer to a speaking task (#149). */
export const POST = (request: Request) => receiveRecording(request)
