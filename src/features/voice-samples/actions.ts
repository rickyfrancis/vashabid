'use server'

import { getVisitor, voiceSampleService } from './voice-samples.server'
import type { DeleteOutcome } from './types'

/** Deletes a sample of the signed-in learner, also when an admin has switched the page off for them: it stays theirs. */
export async function deleteVoiceSample(id: number): Promise<'failed' | 'signed-out' | DeleteOutcome> {
  try {
    const visitor = await getVisitor()
    if (!visitor) return 'signed-out'
    if (!Number.isSafeInteger(id)) return 'missing'
    return await voiceSampleService().delete(visitor.id, id)
  } catch (error) {
    console.error('Could not delete a voice sample', error)
    return 'failed'
  }
}
