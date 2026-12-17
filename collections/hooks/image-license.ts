import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

import { genders } from '../../src/features/memory-hooks/gender-scheme'
import { lockDocumentInRequest } from '../../src/lib/worter-import/conflict-lock'
import { isNonEmptyText } from './content'
import { refuse } from './refuse'

/**
 * An image's license is held from both sides: nothing is published with an
 * image without one, and the license of a published image can't be emptied.
 * Each side decides on what the other may be changing, so both take the
 * image's lock first, for the rest of their transaction.
 */
const lockImage = (req: PayloadRequest, id: number | string) =>
  lockDocumentInRequest(req.payload, req, `media:${id}`)

/**
 * What a nested read needs to run inside the request's transaction. Not the
 * request itself: when a version is restored, Payload hands hooks a copy of
 * it that its own Local API cannot read the headers of.
 */
export const within = (req: PayloadRequest): Partial<PayloadRequest> => ({
  context: req.context,
  transactionID: req.transactionID,
})

/** Why this image can't be published, naming it; null when it has a license name. */
export async function imageLicenseProblem(req: PayloadRequest, id: number | string): Promise<null | string> {
  await lockImage(req, id)
  const image = await req.payload.findByID({
    collection: 'media',
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req: within(req),
  })
  // An id that is no image is refused by the field itself.
  if (!image || isNonEmptyText(image.source?.licenseName)) return null
  return `The image “${image.alt}” (${image.filename}) has no license name. Add its license name to the image first.`
}

/** The images of the gender images scheme. */
async function genderImageIDs(req: PayloadRequest): Promise<unknown[]> {
  const scheme = await req.payload.findGlobal({ slug: 'gender-images', depth: 0, overrideAccess: true, req })
  return genders.map((gender) => scheme[gender]?.image)
}

/** Refuses to empty the license name of an image that a published memory hook, a published exam task or the gender images show. */
export const keepUsedImageLicense: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc || isNonEmptyText(data.source?.licenseName)) return data

  await lockImage(req, originalDoc.id)
  const { totalDocs: hooks } = await req.payload.count({
    collection: 'memory-hooks',
    overrideAccess: true,
    req,
    where: { and: [{ image: { equals: originalDoc.id } }, { _status: { equals: 'published' } }] },
  })
  const { totalDocs: examTasks } = await req.payload.count({
    collection: 'exam-tasks',
    overrideAccess: true,
    req,
    where: { and: [{ photo: { equals: originalDoc.id } }, { _status: { equals: 'published' } }] },
  })
  const shownBy =
    hooks > 0
      ? 'A published memory hook shows this image'
      : examTasks > 0
        ? 'A published exam task shows this image'
      : (await genderImageIDs(req)).includes(originalDoc.id)
        ? 'The gender images show this image'
        : null
  if (shownBy) refuse(`${shownBy}, so its license name can’t be empty.`)
  return data
}
