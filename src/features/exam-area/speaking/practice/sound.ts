import type { Payload } from 'payload'

import { audioTypes } from '@/features/voice-samples/audio-type'
import { speakingFiles } from './files'

/** The sound of a recording as a `data:` address, for the account download, while it is kept. Null once it is gone. */
export async function recordingSound(payload: Payload, id: number): Promise<null | string> {
  const recording = await payload.findByID({ collection: 'exam-recordings', depth: 0, disableErrors: true, id, overrideAccess: true, select: { file: true, type: true } })
  if (!recording?.file || !audioTypes.includes(recording.type as never)) return null
  const bytes = await speakingFiles().read(recording.file)
  return bytes && `data:${recording.type};base64,${bytes.toString('base64')}`
}
