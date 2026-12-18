import type { CollectionConfig, Field } from 'payload'

import { recordingKinds, transcriptionStates } from '../src/features/exam-area/speaking/practice/states'
import { audioTypes } from '../src/features/voice-samples/audio-type'
import { canAccessAdminPanel, canReadGrammarProgress, nobody, nobodyField } from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'

/** Only for the server's own work: in no answer of the API and in no download. */
const internal = (field: Field): Field => ({ ...field, access: { read: nobodyField }, admin: { hidden: true } }) as Field

/**
 * One recording of speaking practice (#149) and its transcript: the answer to one step of a task, or a better sentence
 * said again. The sound is a file in the `speaking-recordings` folder of `MEDIA_DIR`, kept only until the transcript is
 * confirmed, 7 days at the most; the transcript stays. Our own speech service writes the transcript in the background
 * (`speaking/practice/transcriber.ts`); the learner corrects it.
 *
 * Written by the server only; a learner reads their own.
 */
export const ExamRecordings: CollectionConfig = {
  slug: 'exam-recordings',
  access: { admin: canAccessAdminPanel, create: nobody, delete: nobody, read: canReadGrammarProgress, update: nobody },
  admin: {
    defaultColumns: ['learner', 'answer', 'kind', 'index', 'transcription', 'sentAt'],
    description: 'Recordings of speaking practice and their transcripts. The sound is deleted once the transcript is confirmed, 7 days after sending at the latest.',
    group: 'Learners',
  },
  defaultSort: '-sentAt',
  fields: [
    learnerField,
    { name: 'answer', type: 'relationship', maxDepth: 0, relationTo: 'exam-speaking-answers', required: true },
    { name: 'kind', type: 'select', options: [...recordingKinds], required: true },
    { name: 'index', type: 'number', admin: { description: 'The step of the task, or the better sentence, from 0.' }, min: 0, required: true },
    { name: 'type', type: 'select', options: [...audioTypes], required: true },
    { name: 'seconds', type: 'number', admin: { description: 'As the browser measured it.' }, required: true },
    { name: 'bytes', type: 'number', required: true },
    { name: 'sentAt', type: 'date', index: true, required: true },
    { name: 'transcription', type: 'select', index: true, options: [...transcriptionStates], required: true },
    { name: 'failure', type: 'text', admin: { description: 'Why there is no transcript.' } },
    { name: 'heard', type: 'json', admin: { description: 'What the speech service heard: the words with their times.' } },
    { name: 'heardText', type: 'textarea', admin: { description: 'The text as the speech service wrote it.' } },
    { name: 'text', type: 'textarea', admin: { description: 'The text as the learner corrected it.' } },
    { name: 'confirmedAt', type: 'date' },
    {
      name: 'audioGoneAt',
      type: 'date',
      admin: { description: 'When the sound was deleted: the transcript was confirmed, or it was 7 days old.' },
    },
    internal({ name: 'file', type: 'text' }),
    internal({ name: 'take', type: 'text' }),
    internal({ name: 'revision', type: 'text' }),
    internal({ name: 'lease', type: 'text' }),
    internal({ name: 'leaseUntil', type: 'date' }),
    // How often the speech service was busy, loading or slow for it, and when to try again (#149, fix 1).
    internal({ name: 'tries', type: 'number', defaultValue: 0 }),
    internal({ name: 'tryAfter', type: 'date' }),
  ],
  indexes: [{ fields: ['answer', 'kind', 'index'], unique: true }],
}
