import { getPayload } from 'payload'
import configPromise from '@payload-config'

let cached: ReturnType<typeof getPayload> | null = null

export function getPayloadClient() {
  cached ??= getPayload({ config: configPromise }).catch((error: unknown) => {
    // Kept, the failure would be the answer until the app restarts.
    cached = null
    throw error
  })
  return cached
}
