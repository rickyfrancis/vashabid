import type { GlobalConfig } from 'payload'

import { revalidateTag } from 'next/cache'

import { isAdmin } from '../src/lib/payload/access'

/**
 * The preview switch of the interface redesign (spec #167): admins always see the new design; each area is switched
 * on for learners and visitors here, once it has been checked. Until then nothing changes for them.
 */
export const DesignPreview: GlobalConfig = {
  slug: 'design-preview',
  access: {
    read: isAdmin,
    update: isAdmin,
  },
  admin: {
    description:
      'Which parts of the new interface learners and visitors see. Admins always see the new interface; switching an area on shows it to everybody at once.',
  },
  fields: [
    {
      name: 'frame',
      type: 'checkbox',
      admin: { description: 'The frame, navigation, account flows and the public start and legal pages.' },
      defaultValue: false,
      label: 'Frame and account flows',
    },
    {
      name: 'exam',
      type: 'checkbox',
      admin: { description: 'The exam area: Today, Practise, Progress and its settings.' },
      defaultValue: false,
      label: 'Exam area',
    },
    {
      name: 'players',
      type: 'checkbox',
      admin: { description: 'The exercise players.' },
      defaultValue: false,
      label: 'Exercise players',
    },
  ],
  hooks: {
    afterChange: [
      () => {
        // Every request reads the switches; they are cached, so a change has to make the cache forget them at once.
        try {
          revalidateTag('design-preview', { expire: 0 })
        } catch {
          // Outside a request (the seed, a script) there is no cache to tell.
        }
      },
    ],
  },
  label: 'Design preview',
}
