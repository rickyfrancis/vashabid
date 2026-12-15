import type { CollectionConfig } from 'payload'

import { isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { mediaDirectory } from './media/directory'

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
  upload: {
    staticDir: mediaDirectory(),
  },
}
