import { receivePhoto } from '@/features/exam-area/writing/handwriting/routes'

/** Takes a photo of a page of a letter written by hand (#157). */
export const POST = (request: Request) => receivePhoto(request)
