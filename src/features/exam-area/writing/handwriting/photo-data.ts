import type { Payload } from 'payload'

import { letterPhotoFiles } from './files'

/** A photo as a `data:` address, for the account download, while it is kept. Null once it is gone. */
export async function letterPhotoData(payload: Payload, id: number): Promise<null | string> {
  const photo = await payload.findByID({ collection: 'exam-letter-photos', depth: 0, disableErrors: true, id, overrideAccess: true, select: { file: true } })
  if (!photo?.file) return null
  const bytes = await letterPhotoFiles().read(photo.file)
  return bytes && `data:image/jpeg;base64,${bytes.toString('base64')}`
}
