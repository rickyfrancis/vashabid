import type { Access, Field, FieldAccess, GlobalConfig } from 'payload'

import { cefrLevels } from '../src/lib/content/cefr'
import { getActivePayloadUser } from '../src/lib/payload/access/values'
import { createImportBookkeepingFields } from '../src/lib/payload/fields'
import { importConflictBannerField } from '../collections/import-conflict-admin'

/** Measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: Access = () => false
const fieldWrittenByWorterImport: FieldAccess = () => false

const figure = (name: string, label: string, description: string) =>
  ({
    name,
    type: 'number',
    admin: { description, readOnly: true },
    label,
    required: true,
  }) as const

/**
 * The CEFR milestones: the batch at which each CEFR level is reached, as
 * Wörter measures it. One imported document for the re-import rules: a
 * fingerprint over all milestones; never archived.
 */
export const CefrMilestones: GlobalConfig = {
  slug: 'cefr-milestones',
  access: {
    read: () => true,
    readVersions: ({ req }) => {
      const user = getActivePayloadUser(req.user)
      return user?.role === 'admin' || user?.role === 'editor'
    },
    update: writtenByWorterImport,
  },
  admin: {
    description:
      'The batch at which each CEFR level is reached: the words up to it hold at least half of the words rated at that level or below. Measured by Wörter, written only by the Wörter import.',
    group: 'Wörter import',
  },
  fields: [
    {
      ...importConflictBannerField,
      admin: {
        components: {
          Field: {
            path: '/src/components/admin/import-conflicts/conflict-banner#ImportConflictBanner',
            serverProps: { global: 'cefr-milestones' },
          },
        },
      },
    } as Field,
    {
      name: 'milestones',
      type: 'array',
      access: { create: fieldWrittenByWorterImport, update: fieldWrittenByWorterImport },
      admin: { readOnly: true },
      fields: [
        {
          name: 'cefrLevel',
          type: 'select',
          admin: { readOnly: true },
          label: 'CEFR level',
          options: [...cefrLevels],
          required: true,
        },
        figure('batch', 'Reached at batch', 'The first batch at which the level is reached.'),
        figure('ratedWords', 'Rated words', 'Words Wörter rates at this level or below.'),
        figure('learntWords', 'Learnt words', 'Of those, the words up to the batch.'),
        figure('share', 'Share', 'Learnt words over rated words (0–1).'),
      ],
      label: 'CEFR milestones',
    },
    {
      type: 'collapsible',
      admin: { position: 'sidebar' },
      fields: createImportBookkeepingFields().filter(
        (field) => !('name' in field) || field.name !== 'archivedByImport',
      ),
      label: 'Wörter import',
    },
  ],
  versions: { drafts: false, max: 50 },
}
