import type { CollectionConfig, Field } from 'payload'

import { attemptModes } from '../src/features/exam-area/item-tasks/rules'
import { examPartKeys, examParts } from '../src/features/exam/parts'
import { levelAreaPoints } from '../src/features/exam/scoring'
import {
  canAccessAdminPanel,
  canCreateGrammarProgress,
  canDeleteGrammarProgress,
  canReadGrammarProgress,
  canUpdateGrammarProgress,
  isAdminField,
} from '../src/lib/payload/access'
import { learnerField } from './grammar-path-fields'
import { deriveLidExam, keepLidExam, removeSheetLetter } from './hooks/exam-attempts'
import { forceLearnerOwner } from './hooks/grammar-path'
import { examField } from './exam-field'

const isPaper = (data: { kind?: string }) => data?.kind === 'paper'
const isOnScreen = (data: { kind?: string }) => data?.kind === 'items' || data?.kind === 'lid'
const isItems = (data: { kind?: string }) => data?.kind === 'items'
const isMock = (data: { kind?: string }) => data?.kind === 'mock'
const isSheet = (data: { kind?: string }) => data?.kind === 'sheet'
/** Answered against a clock, its answers kept by item. */
const isTimed = (data: { kind?: string }) => isOnScreen(data) || isMock(data)
/** Answers kept by item or number, with when they were given and what was right. */
const hasAnswers = (data: { kind?: string }) => isTimed(data) || isSheet(data)

/**
 * What a learner did for the exam: a speaking task on a day (#136), a practice exam on paper with the points they typed
 * in, a task with exam items on the screen (#139), begun or finished, or a mock exam (#151): an exam form taken as on the
 * day, its answers by their number on the answer sheet. Levels are not stored, they follow from the
 * points (`src/features/exam/scoring.ts`). A test "Leben in Deutschland" (#152) is one too: its questions by id, its answers and
 * its deadline. So is an answer sheet (#256) of a test from outside the site, its answers by their number. Owned like read marks: a learner reads their own and writes them through the
 * server, never the API. So nothing here may tell a right answer before the attempt is finished.
 */
export const ExamAttempts: CollectionConfig = {
  slug: 'exam-attempts',
  access: {
    admin: canAccessAdminPanel,
    create: canCreateGrammarProgress,
    delete: canDeleteGrammarProgress,
    read: canReadGrammarProgress,
    update: canUpdateGrammarProgress,
  },
  admin: {
    defaultColumns: ['learner', 'kind', 'day'],
    description: 'Speaking tasks, tasks on the screen and practice exams that learners have done. Written by the server.',
    group: 'Learners',
  },
  fields: [
    learnerField,
    { ...examField(), access: { update: isAdminField } } as Field,
    {
      name: 'kind',
      type: 'select',
      access: { update: isAdminField },
      label: 'Kind',
      options: [
        { label: 'Speaking task', value: 'speaking' },
        { label: 'Practice exam on paper', value: 'paper' },
        { label: 'Task with items on the screen (Hören, Lesen)', value: 'items' },
        { label: 'Mock exam', value: 'mock' },
        { label: 'Test "Leben in Deutschland"', value: 'lid' },
        { label: 'Answer sheet of a test from outside', value: 'sheet' },
      ],
      required: true,
    },
    {
      name: 'day',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'The day in Germany, stored at midnight UTC.' },
      label: 'Day',
      required: true,
    },
    {
      name: 'task',
      type: 'relationship',
      admin: { condition: (data) => !isPaper(data) && !isMock(data) && data?.kind !== 'lid' && !isSheet(data) },
      label: 'Exam task',
      maxDepth: 0,
      relationTo: 'exam-tasks',
    },
    {
      name: 'name',
      type: 'text',
      admin: { condition: isPaper, description: 'What the learner calls this practice exam.' },
      label: 'Name',
    },
    {
      type: 'row',
      admin: { condition: isMock },
      fields: [
        { name: 'form', type: 'relationship', label: 'Exam form', maxDepth: 0, relationTo: 'exam-forms' },
        {
          name: 'section',
          type: 'select',
          admin: { description: 'The section of the written exam that is open; empty once it is closed.' },
          label: 'Section',
          options: [
            { label: 'Hören', value: 'hoeren' },
            { label: 'Lesen', value: 'lesen' },
            { label: 'Schreiben', value: 'schreiben' },
          ],
        },
        { name: 'sectionStartedAt', type: 'date', label: 'Section begun' },
      ],
    },
    {
      name: 'formTasks',
      type: 'json',
      admin: {
        condition: isMock,
        description: "The form's tasks when the mock began, in exam order: each task's id, part and number of items, which the items are numbered from.",
      },
      label: 'Tasks of the form',
    },
    {
      name: 'onPaper',
      type: 'checkbox',
      admin: { condition: isMock, description: 'Done on the printed answer sheet; the marks were typed in afterwards.' },
      defaultValue: false,
      label: 'On paper',
    },
    {
      name: 'played',
      type: 'json',
      admin: { condition: isMock, description: 'Hören: the tasks whose recording has begun to play. Each plays once.' },
      label: 'Recordings played',
    },
    {
      type: 'row',
      admin: { condition: (data) => isPaper(data) || isMock(data) },
      fields: [
        { name: 'hoerenLesen', type: 'number', label: 'Hören and Lesen', max: levelAreaPoints['hoeren-lesen'].max, min: 0 },
        { name: 'schreiben', type: 'number', label: 'Schreiben', max: levelAreaPoints.schreiben.max, min: 0 },
        { name: 'sprechen', type: 'number', label: 'Sprechen', max: levelAreaPoints.sprechen.max, min: 0 },
      ],
    },
    {
      type: 'row',
      admin: { condition: (data) => isItems(data) || isMock(data) || isSheet(data) },
      fields: [
        {
          name: 'part',
          type: 'select',
          admin: { condition: isOnScreen, description: 'Kept here, so that results stay when a task goes.' },
          label: 'Part of the exam',
          options: examPartKeys.map((value) => ({ label: examParts[value].label, value })),
        },
        {
          name: 'mode',
          type: 'select',
          admin: { condition: isOnScreen },
          label: 'Mode',
          options: attemptModes.map((value) => ({ label: value === 'exam' ? 'Exam conditions' : 'Practice', value })),
        },
        {
          name: 'attemptNumber',
          type: 'number',
          admin: { description: '1: the learner had never seen the task or form. From 2 on it is a repetition.' },
          defaultValue: 1,
          label: 'Attempt',
        },
      ],
    },
    {
      type: 'row',
      admin: { condition: hasAnswers },
      fields: [
        { name: 'startedAt', type: 'date', label: 'Begun' },
        { name: 'deadline', type: 'date', admin: { description: 'Exam conditions: no answer is taken after it.' }, label: 'Deadline' },
        { name: 'finishedAt', type: 'date', admin: { description: 'Empty while the learner is at it.' }, label: 'Finished' },
      ],
    },
    {
      name: 'playedAt',
      type: 'date',
      admin: { condition: isItems, description: 'Hören: when the recording began to play. Under exam conditions it plays once.' },
      label: 'Recording played',
    },
    {
      name: 'asked',
      type: 'json',
      admin: { condition: isOnScreen, description: 'The items asked, by their place from 0; in a test "Leben in Deutschland", its questions by id.' },
      label: 'Items',
    },
    { name: 'answers', type: 'json', admin: { condition: hasAnswers, description: 'The answers given, by item.' }, label: 'Answers' },
    {
      name: 'answeredAt',
      type: 'json',
      admin: { condition: hasAnswers, description: 'When each answer was given, in milliseconds, by item. An older one that arrives late does not replace it.' },
      label: 'Answered at',
    },
    {
      name: 'results',
      type: 'json',
      admin: { condition: hasAnswers, description: 'Right or not, by item. Only once it is finished: the learner can read this.' },
      label: 'Results',
    },
    {
      name: 'outsideTest',
      type: 'relationship',
      admin: { condition: isSheet },
      index: true,
      label: 'Outside test',
      maxDepth: 0,
      relationTo: 'exam-outside-tests',
    },
    {
      name: 'sheet',
      type: 'json',
      admin: {
        condition: isSheet,
        description: 'The answer sheet: its header, look and parts, the boxes filled in, what was flagged as unsure, when it was signed and handed in, and what was said in the check.',
      },
      label: 'Sheet',
    },
  ],
  hooks: {
    beforeChange: [keepLidExam],
    beforeDelete: [removeSheetLetter],
    beforeOperation: [deriveLidExam],
    beforeValidate: [forceLearnerOwner],
  },
  // A speaking task once a day; on the screen two clicks at once begin one attempt. A practice exam on paper has no task,
  // and Postgres takes no two empty values for the same.
  indexes: [{ fields: ['learner', 'task', 'day', 'attemptNumber'], unique: true }],
}
