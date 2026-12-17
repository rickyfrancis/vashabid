import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { createSourceMetadataField } from '../src/lib/payload/fields'
import { plainNotFound } from '../src/lib/private-hosts'
import { keepUsedImageLicense } from './hooks/image-license'
import { checkImageFile } from './hooks/media'
import { mediaDirectory } from './media/directory'
import { imageTypes } from './media/image-files'

/**
 * Images, with their description, source and license. Editors and admins
 * upload them, everyone can see them. The files are kept in `MEDIA_DIR`.
 */
export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    create: isAdminOrEditor,
    delete: isAdmin,
    read: () => true,
    update: isAdminOrEditor,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    createSourceMetadataField(),
  ],
  hooks: {
    beforeChange: [keepUsedImageLicense],
    beforeOperation: [checkImageFile],
  },
  upload: {
    // Payload would also serve what is in a folder below, such as the voice samples (#133). Images lie in none.
    handlers: [(_req, { params }) => (/[/\\]/.test(params.filename) ? plainNotFound() : undefined)],
    mimeTypes: [...imageTypes],
    // No links to other servers: Payload would fetch the file past `checkImageFile`'s checks.
    pasteURL: false,
    staticDir: mediaDirectory(),
  },
}
