import type { CollectionBeforeOperationHook, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { isAdminOrEditor } from '../../src/lib/payload/access'
import { imageFileName, imageTypeOf, maxImageBytes } from '../media/image-files'

/** Refuses the upload with a message on the file field, where the admin shows it. */
function refuse(message: string, req: PayloadRequest): never {
  throw new ValidationError({ collection: 'media', errors: [{ message, path: 'file' }], req })
}

/**
 * Checks an uploaded file before Payload reads or stores it. Its content
 * decides its type, not its name or the type the request declares.
 */
export const checkImageFile: CollectionBeforeOperationHook = async ({ args, operation, overrideAccess, req }) => {
  if (operation !== 'create' && operation !== 'update') return args
  // This runs before the access check, which answers whoever may not write.
  if (!overrideAccess && !(await isAdminOrEditor({ req }))) return args

  const { file } = req
  if (!file) {
    // Payload would fetch a file from a link to another server, past these checks.
    const url = (args.data as { url?: unknown } | undefined)?.url
    if (typeof url === 'string' && !url.startsWith('/')) refuse('Upload the image file itself, not a link to it.', req)
    return args
  }

  if (file.data.length > maxImageBytes) refuse('Images can be up to 5 MB.', req)

  const type = imageTypeOf(file.data)
  if (!type) refuse('Only JPEG, PNG, WebP and AVIF images are accepted.', req)

  req.file = { ...file, mimetype: type, name: imageFileName(file.name, type) }

  return args
}
