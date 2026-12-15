import type { CollectionBeforeOperationHook } from 'payload'
import { APIError } from 'payload'

import { isAdminOrEditor } from '../../src/lib/payload/access'
import { imageFileName, imageTypeOf, maxImageBytes } from '../media/image-files'

/**
 * Refuses the upload. Not a `ValidationError` on the file field: the admin's
 * form drops its message and only says that the field is invalid.
 */
function refuse(message: string): never {
  throw new APIError(message, 400, null, true)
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
    if (typeof url === 'string' && !url.startsWith('/')) refuse('Upload the image file itself, not a link to it.')
    return args
  }

  if (file.data.length > maxImageBytes) refuse('Images can be up to 5 MB.')

  const type = imageTypeOf(file.data)
  if (!type) refuse('Only JPEG, PNG, WebP and AVIF images are accepted.')

  req.file = { ...file, mimetype: type, name: imageFileName(file.name, type) }

  return args
}
