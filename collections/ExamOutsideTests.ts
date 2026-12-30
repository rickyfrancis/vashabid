import type { CollectionConfig, Field } from 'payload'

import { sourceKinds } from '../src/features/exam-area/sheets/source'
import { isAdmin } from '../src/lib/payload/access'
import { examField } from './exam-field'
import { learnerField } from './grammar-path-fields'
import { deriveTestSource, keepTestWithSheets, regradeSheetsOfPreparedTest, takeTestInTurn } from './hooks/exam-outside-tests'

/**
 * A test from outside the site that answer sheets are done of (#256): a link or a book, with the answer key the site has
 * learned from the learner's checks, or one an admin has written. Only ever linked: none of its questions, texts or
 * recordings is stored (ADR 0014). Learners can not read it through the API: a key must not reach a page before the
 * sheet is handed in. The server reads and writes it for them.
 */
export const ExamOutsideTests: CollectionConfig = {
  slug: 'exam-outside-tests',
  access: { create: isAdmin, delete: isAdmin, read: isAdmin, update: isAdmin },
  admin: {
    defaultColumns: ['name', 'source', 'learner'],
    description: 'Tests from outside the site, for answer sheets. Without a learner: prepared by an admin, with a key learners can’t change.',
    group: 'Learners',
    useAsTitle: 'name',
  },
  // One test at a time: its row is held while a learner's check may be writing its key (`takeTestInTurn`).
  disableBulkEdit: true,
  fields: [
    {
      ...learnerField,
      admin: { description: 'Whose test it is. Empty: prepared by an admin.' },
      required: false,
    } as Field,
    examField(),
    { name: 'name', type: 'text', label: 'Name', maxLength: 120, required: true },
    { name: 'source', type: 'select', admin: { readOnly: true }, label: 'Source', options: [...sourceKinds], required: true },
    { name: 'address', type: 'text', admin: { description: 'An http(s) link, or the name of a book.' }, label: 'Address', required: true },
    { name: 'videoId', type: 'text', admin: { readOnly: true }, label: 'Video' },
    { name: 'sameAs', type: 'text', admin: { hidden: true }, required: true },
    { name: 'parts', type: 'json', admin: { description: 'The Teile of the answer sheet that the test covers.' }, label: 'Parts' },
    { name: 'answerKey', type: 'json', admin: { description: 'By number: the right letter, or the letters known to be wrong.' }, label: 'Answer key' },
    { name: 'letterTasks', type: 'json', admin: { description: 'Schreiben: the letter tasks A and B.' }, label: 'Letter tasks' },
  ],
  hooks: {
    afterChange: [regradeSheetsOfPreparedTest],
    beforeDelete: [keepTestWithSheets],
    beforeOperation: [takeTestInTurn],
    beforeValidate: [deriveTestSource],
  },
  // The same test once for each learner; prepared ones have no learner, and Postgres takes no two empty values for the same.
  indexes: [{ fields: ['learner', 'exam', 'sameAs'], unique: true }],
}
