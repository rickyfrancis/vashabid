import type { CollectionConfig } from 'payload'

import { examPath } from '../src/features/exams/paths'
import { audioTypes } from '../src/features/voice-samples/audio-type'
import { voiceSampleSteps } from '../src/features/voice-samples/steps'
import { canReadGrammarProgress, isAdminField, nobody } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/**
 * The recordings learners sent to test speech recognition with (#133): what is known about each. The sound is a file in
 * the `voice-samples` folder of `MEDIA_DIR`. A learner reads their own, admins all. Nobody writes them through the API:
 * `src/features/voice-samples` keeps file and row together, and deletes both after 30 days.
 */
export const VoiceSamples: CollectionConfig = {
  slug: 'voice-samples',
  access: { create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['id', 'learner', 'step', 'seconds', 'sentAt', 'deletedAt'],
    description:
      `Recordings learners sent to test speech recognition with. To get one, open /en${examPath('dtz-b1', 'voice-samples', 'audio')}/ followed by its ID. They are deleted 30 days after sending.`,
    group: 'Learners',
  },
  defaultSort: '-sentAt',
  fields: [
    learnerField,
    { name: 'step', type: 'select', options: [...voiceSampleSteps], required: true },
    { name: 'type', type: 'select', options: [...audioTypes], required: true },
    { name: 'seconds', type: 'number', admin: { description: 'As the browser measured it.' }, required: true },
    { name: 'bytes', type: 'number', required: true },
    { name: 'agreedAt', type: 'date', admin: { description: 'When the learner agreed to samples being kept.' }, required: true },
    { name: 'sentAt', type: 'date', index: true, required: true },
    { name: 'file', type: 'text', access: { read: isAdminField }, admin: { description: 'The name of the file.' }, required: true, unique: true },
    {
      name: 'deletedAt',
      type: 'date',
      admin: { description: 'Deleted then, but the file could not be removed yet. The server tries again every hour.' },
    },
  ],
}
