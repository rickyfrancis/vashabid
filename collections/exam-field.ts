import type { Field } from 'payload'

import { examKeys, exams, type ExamKey } from '../src/features/exams/registry'

/** Which exam a document is for (#214): the key from the registry of exams (ADR 0012). */
export const examField = (defaultValue: ExamKey = 'dtz-b1'): Field => ({
  name: 'exam',
  type: 'select',
  admin: { position: 'sidebar' },
  defaultValue,
  index: true,
  label: 'Exam',
  options: examKeys.map((value) => ({ label: exams[value].name, value })),
  required: true,
})
