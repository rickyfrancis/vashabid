import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { checkImageFile } from './hooks/media'
import { mediaDirectory } from './media/directory'
import { imageTypes } from './media/image-types'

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
  ],
  hooks: {
    beforeOperation: [checkImageFile],
  },
  upload: {
    mimeTypes: [...imageTypes],
    staticDir: mediaDirectory(),
  },
}
