import type { Payload } from 'payload'

import { VoiceSampleFiles } from './files'
import { PayloadVoiceSamples } from './repository'

/** The sound of a sample as a `data:` address, which a browser plays: the account download is one JSON file. Null when it is gone. */
export async function voiceSampleSound(payload: Payload, id: number): Promise<null | string> {
  const sample = await new PayloadVoiceSamples(async () => payload).findById(id)
  const bytes = sample && (await new VoiceSampleFiles().read(sample.file))
  return bytes && `data:${sample.type};base64,${bytes.toString('base64')}`
}
