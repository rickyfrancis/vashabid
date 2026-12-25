import { receiveSample } from '@/features/voice-samples/audio-route'
import { getVisitor, voiceSampleService } from '@/features/voice-samples/voice-samples.server'

/** Takes a recording of the signed-in learner (#133). */
export async function POST(request: Request) {
  return receiveSample(request, await getVisitor(), voiceSampleService())
}
