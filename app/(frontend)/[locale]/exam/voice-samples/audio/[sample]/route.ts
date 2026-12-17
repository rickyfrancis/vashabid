import { answerSound } from '@/features/voice-samples/audio-route'
import { getVisitor, voiceSampleService } from '@/features/voice-samples/voice-samples.server'

/** The sound of a voice sample (#133), for the learner who sent it and for admins. */
export async function GET(request: Request, { params }: { params: Promise<{ sample: string }> }) {
  return answerSound(request, (await params).sample, await getVisitor(), voiceSampleService())
}
