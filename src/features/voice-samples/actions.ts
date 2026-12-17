'use server'

import { getVisitor, voiceSampleService } from './voice-samples.server'
import type { DeleteOutcome } from './types'

/** Deletes a sample of the signed-in learner. `signed-out` also when the page does not exist for them any more. */
export async function deleteVoiceSample(id: number): Promise<'failed' | 'signed-out' | DeleteOutcome> {
  try {
    const visitor = await getVisitor()
    if (!visitor?.mayRecord) return 'signed-out'
    if (!Number.isSafeInteger(id)) return 'missing'
    return await voiceSampleService().delete(visitor.id, id)
  } catch (error) {
    console.error('Could not delete a voice sample', error)
    return 'failed'
  }
}
