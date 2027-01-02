import type { CollectionConfig, Condition, Field } from 'payload'

import {
  examPartKeys,
  examParts,
  examTaskLevels,
  examTopics,
  itemTypes,
  scriptRoles,
  scriptStages,
  voiceAgeGroups,
  voiceGenders,
  type ExamPart,
} from '../src/features/exam/parts'
import { importedExamTasks } from '../src/lib/exam-import/imported-exam'
import { canAccessAdminPanel, isAdmin, isAdminOrEditor } from '../src/lib/payload/access'
import { contentVersions } from '../src/lib/payload/fields'
import { enforceEditorDrafts } from './hooks/content'
import { enforceExamTaskPublication, explainRefusedExamTaskDelete, keepAnsweredExamTask, markExamTaskRestoredAsDraft } from './hooks/exam-tasks'
import { createEditedFlagHook } from './hooks/imported'
import { topicIdeaField } from './topic-idea-field'
import { importedSidebar } from './imported-sidebar'
import { examField } from './exam-field'

const options = (values: readonly string[], labels: Record<string, string> = {}) =>
  values.map((value) => ({ label: labels[value] ?? value, value }))

/** Shows a field only for the parts of the exam that have it. */
const onlyFor = (belongs: (part: ExamPart) => boolean): Condition => (data) => belongs(data?.part as ExamPart)
const isHoeren = (part?: ExamPart) => part?.startsWith('hoeren') === true
const isLesen = (part?: ExamPart) => part?.startsWith('lesen') === true
const isSprechen = (part?: ExamPart) => part?.startsWith('sprechen') === true

const text = (name: string, label: string, extra: object = {}) =>
  ({ name, type: 'textarea', label, required: true, ...extra }) as Field

const explanationField = (required: boolean, admin: object = {}): Field => ({
  name: 'explanation',
  type: 'group',
  admin: { description: 'Why this is right, in English and in simple German. Learners see it after they have answered.', ...admin },
  fields: [text('english', 'English', { required }), text('german', 'Simple German', { required })],
  label: 'Explanation',
})

const opinionAnswers = ['a', 'b', 'c', 'd', 'e', 'f']
const answers = [...opinionAnswers, 'g', 'h', 'x', 'richtig', 'falsch']

/**
 * Exam tasks: one document per task of the exam, for every part, with its
 * items, right answers, explanations and transcript. They come from the
 * private exam bundle (ADR 0008). Only editors and admins read them through
 * the API; the site reads them with `src/features/exam`, whose normal reader
 * leaves right answers, explanations and transcript out.
 */
export const ExamTasks: CollectionConfig = {
  slug: 'exam-tasks',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: isAdminOrEditor,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['title', 'part', 'topic', 'level', 'pool', 'lifecycleStatus', '_status'],
    description: 'The tasks of the exam (DTZ), from the exam bundle. Learners cannot list them.',
    group: 'Exam practice',
    listSearchableFields: ['title', 'importKey', 'pool'],
    useAsTitle: 'title',
  },
  defaultSort: 'importKey',
  fields: [
    examField(),
    {
      name: 'title',
      type: 'text',
      admin: { description: 'For editors only: learners don’t see it before they have answered.' },
      label: 'Title',
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'part',
          type: 'select',
          admin: { width: '34%' },
          index: true,
          label: 'Part of the exam',
          options: examPartKeys.map((value) => ({ label: examParts[value].label, value })),
          required: true,
        },
        {
          name: 'topic',
          type: 'select',
          admin: { width: '33%' },
          index: true,
          label: 'Topic',
          options: options(Object.keys(examTopics), examTopics),
          required: true,
        },
        {
          name: 'level',
          type: 'select',
          admin: { width: '33%' },
          label: 'Level',
          options: options(examTaskLevels),
          required: true,
        },
      ],
    },
    {
      name: 'pool',
      type: 'text',
      admin: { description: '"practice", or the key of the exam form the task belongs to ("form-1").' },
      defaultValue: 'practice',
      index: true,
      label: 'Pool',
      required: true,
    },
    {
      name: 'situation',
      type: 'textarea',
      admin: { description: 'What the learner reads first, in German.' },
      label: 'Situation',
    },
    {
      name: 'transcript',
      type: 'group',
      admin: { condition: onlyFor(isHoeren), description: 'What is heard. Learners see it only after they have answered.' },
      fields: [
        { name: 'place', type: 'text', label: 'Place' },
        {
          name: 'speakers',
          type: 'array',
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'key', type: 'text', label: 'Key', required: true },
                { name: 'name', type: 'text', label: 'Name', required: true },
                { name: 'ageGroup', type: 'select', label: 'Age group', options: options(voiceAgeGroups), required: true },
                { name: 'gender', type: 'select', label: 'Gender', options: options(voiceGenders), required: true },
              ],
            },
          ],
          label: 'Speakers',
        },
        {
          name: 'turns',
          type: 'array',
          fields: [
            { name: 'speaker', type: 'text', admin: { description: 'The key of a speaker above.' }, label: 'Speaker', required: true },
            text('text', 'Text'),
          ],
          label: 'Turns',
        },
      ],
      label: 'Transcript',
    },
    {
      name: 'texts',
      type: 'array',
      // Payload keeps `exam_tasks_texts` for text fields with several values.
      dbName: ({ tableName }) => `${tableName}_reading_texts`,
      admin: {
        condition: onlyFor(isLesen),
        description: 'The text to read; in Lesen Teil 2 the ads a to h. In Lesen Teil 5 the gaps are {{1}} to {{6}}.',
      },
      fields: [{ name: 'heading', type: 'text', label: 'Heading' }, text('body', 'Text')],
      label: 'Texts',
    },
    {
      name: 'statements',
      type: 'array',
      admin: { condition: onlyFor((part) => part === 'hoeren-4'), description: 'The statements a to f.' },
      fields: [text('text', 'Statement')],
      label: 'Statements',
    },
    {
      name: 'example',
      type: 'group',
      admin: {
        condition: onlyFor((part) => part === 'hoeren-4'),
        description: 'The example that the exam solves itself. Learners see its answer.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'speaker', type: 'text', label: 'Speaker' },
            { name: 'answer', type: 'select', label: 'Statement', options: options(opinionAnswers) },
          ],
        },
      ],
      label: 'Example',
    },
    {
      name: 'photo',
      type: 'upload',
      admin: {
        condition: onlyFor((part) => part === 'sprechen-2'),
        description: 'The photo to describe. The task can only be published once the photo has a license name.',
      },
      index: true,
      label: 'Photo',
      relationTo: 'media',
    },
    {
      name: 'points',
      type: 'array',
      admin: {
        condition: onlyFor((part) => part === 'schreiben' || part === 'sprechen-1' || part === 'sprechen-3'),
        description: 'What stands on the sheet: the points to write or to talk about.',
      },
      fields: [{ name: 'text', type: 'text', label: 'Point', required: true }],
      label: 'Points',
    },
    {
      name: 'items',
      type: 'array',
      admin: { condition: onlyFor((part) => isHoeren(part) || isLesen(part)) },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'type',
              type: 'select',
              admin: { width: '50%' },
              label: 'Type',
              options: options(itemTypes, {
                choice: 'Three options',
                match: 'Match to a statement or an ad',
                'true-false': 'Richtig or falsch',
              }),
              required: true,
            },
            {
              name: 'answer',
              type: 'select',
              admin: { description: 'The first option is a, the second b. x: no ad fits.', width: '50%' },
              label: 'Right answer',
              options: options(answers),
              required: true,
            },
          ],
        },
        {
          name: 'prompt',
          type: 'textarea',
          admin: { description: 'The question, statement or situation. Empty for a gap and for an opinion.' },
          label: 'Prompt',
        },
        {
          name: 'speaker',
          type: 'text',
          admin: { description: 'Hören Teil 4: the key of the speaker whose opinion it is.' },
          label: 'Speaker',
        },
        {
          name: 'options',
          type: 'array',
          fields: [{ name: 'text', type: 'text', label: 'Option', required: true }],
          label: 'Options',
        },
        explanationField(true),
        {
          name: 'grammarTopic',
          type: 'text',
          admin: {
            description:
              "The grammar topic the item tests, by Wörter's id of the topic (its import key), such as subordinate-clauses. After checking, learners get a link to it.",
          },
          label: 'Grammar topic',
        },
      ],
      label: 'Items',
    },
    topicIdeaField({ condition: onlyFor((part) => part === 'schreiben') }),
    {
      name: 'modelAnswer',
      type: 'textarea',
      admin: {
        condition: onlyFor((part) => part === 'schreiben'),
        description: 'A letter a good learner could write. Learners see it after they have written theirs.',
      },
      label: 'Model answer',
    },
    explanationField(false, { condition: onlyFor((part) => part === 'schreiben') }),
    {
      name: 'script',
      type: 'array',
      admin: {
        condition: onlyFor(isSprechen),
        description: 'What the examiner says and what the partner could answer, per step.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'stage', type: 'select', label: 'Step', options: options(scriptStages), required: true },
            { name: 'role', type: 'select', label: 'Who', options: options(scriptRoles), required: true },
          ],
        },
        text('text', 'Text'),
      ],
      label: 'Examiner and partner',
    },
    importedSidebar({
      uniquePerExam: true,
      archived: 'archived tasks are no longer given to learners.',
      importKey: 'The task’s key in the exam bundle: how the exam import recognises it. Empty for tasks written here.',
      names: { importName: 'exam import', source: 'exam bundle' },
    }),
  ],
  hooks: {
    afterError: [explainRefusedExamTaskDelete],
    beforeChange: [createEditedFlagHook(importedExamTasks)],
    beforeDelete: [keepAnsweredExamTask],
    beforeOperation: [enforceEditorDrafts, markExamTaskRestoredAsDraft],
    beforeValidate: [enforceExamTaskPublication],
  },
  indexes: [{ fields: ['exam', 'importKey'], unique: true }],
  labels: { plural: 'Exam tasks', singular: 'Exam task' },
  versions: contentVersions,
}
