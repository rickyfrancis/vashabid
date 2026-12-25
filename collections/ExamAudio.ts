import type { CollectionConfig, Field } from 'payload'

import { canAccessAdminPanel, isAdminOrEditor, nobody } from '../src/lib/payload/access'
import { examField } from './exam-field'

const clipFields: Field[] = [
  { name: 'file', type: 'text', admin: { description: 'In the exam-audio folder of MEDIA_DIR, named by its SHA-256 hash.' }, required: true },
  { name: 'seconds', type: 'number', required: true },
]

/**
 * The audio of a listening task (#146), as the exam import brings it from the bundle's `audio` folder: the recording and,
 * for Hören 1 and 2, a clip of each sentence for dictation. The sound is a file in the `exam-audio` folder of `MEDIA_DIR`,
 * which only the site reads. Editors and admins see it; nobody writes it but the import.
 */
export const ExamAudio: CollectionConfig = {
  slug: 'exam-audio',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: isAdminOrEditor, update: nobody },
  admin: {
    defaultColumns: ['task', 'updatedAt'],
    description: 'The audio of the listening tasks. Made with pnpm exam:audio and brought by the exam import.',
    group: 'Exam practice',
  },
  fields: [
    examField(),
    { name: 'task', type: 'relationship', admin: { readOnly: true }, relationTo: 'exam-tasks', unique: true },
    { name: 'transcript', type: 'text', admin: { description: 'A hash of the transcript the audio was made from.' }, required: true },
    { name: 'recording', type: 'group', fields: clipFields },
    {
      name: 'sentences',
      type: 'array',
      admin: { description: 'Hören 1 and 2: sentences with a number, time, date, price or name, for dictation.' },
      fields: [
        // Its place among the task's sentences, also of those that failed their check: a learner's checks keep to it.
        { name: 'place', type: 'number', min: 0, required: true },
        { name: 'text', type: 'textarea', required: true },
        ...clipFields,
      ],
    },
  ],
}
