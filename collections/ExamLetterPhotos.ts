import type { CollectionConfig, Field } from 'payload'

import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * A photo of a page of a letter written by hand (#157), made smaller and plain JPEG on the server before it is kept. The
 * file is in the `letter-photos` folder of `MEDIA_DIR`, never in the media library; it and its row are deleted when the
 * letter is handed in, 7 days after sending at the latest.
 *
 * Written by the server only; a learner reads their own.
 */
export const ExamLetterPhotos: CollectionConfig = {
  slug: 'exam-letter-photos',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'handwriting', 'index', 'sentAt'],
    description: 'Photos of letters written by hand. Deleted when the letter is handed in, 7 days after sending at the latest.',
    group: 'Learners',
  },
  defaultSort: '-sentAt',
  fields: [
    learnerField,
    { name: 'handwriting', type: 'relationship', maxDepth: 0, relationTo: 'exam-handwritings', required: true },
    { name: 'index', type: 'number', admin: { description: 'The order of the pages, from 0.' }, min: 0, required: true },
    { name: 'bytes', type: 'number', required: true },
    { name: 'sentAt', type: 'date', index: true, required: true },
    internal({ name: 'file', type: 'text' }),
    internal({ name: 'take', type: 'text' }),
  ],
  indexes: [{ fields: ['handwriting', 'index'], unique: true }],
}
