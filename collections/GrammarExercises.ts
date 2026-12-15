import type { ArrayFieldValidation, CollectionConfig, FieldAccess } from 'payload'
import { array } from 'payload/shared'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import { contentVersions, createCefrField, createImportBookkeepingFields } from '../src/lib/payload/fields'
import {
  exerciseGradingNames,
  exerciseGradings,
  exerciseProblems,
  exerciseTypeNames,
  exerciseTypes,
  type ExerciseGrading,
  type ExerciseType,
} from '../src/features/grammar/exercises/model'
import { importedGrammarExercises } from '../src/lib/worter-import/grammar-exercises'
import { enforceEditorDrafts } from './hooks/content'
import { createEditedFlagHook } from './hooks/imported'
import { exerciseCreditFields } from './source-credit-fields'

/** The import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

type Row = Record<string, unknown>

const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : [])

/**
 * Payload's own array checks, then whether the exercise can be played: as
 * many answers as blanks, right options among the options, words to mark in
 * the prompt, a model answer only on a fill-in.
 */
const validateAnswers: ArrayFieldValidation = async (value, options) => {
  const rows = await array(value, options)
  if (rows !== true) return rows
  const data = (options.data ?? {}) as Row
  if (typeof data.prompt !== 'string' || typeof data.exerciseType !== 'string') return true
  const problems = exerciseProblems({
    answers: rowsOf(data.answers).map((row) => ({
      alternatives: rowsOf(row.alternatives).map((alternative) => String(alternative.alternative ?? '')),
      answer: String(row.answer ?? ''),
    })),
    exerciseType: data.exerciseType as ExerciseType,
    grading: (data.grading ?? 'exact') as ExerciseGrading,
    options: rowsOf(data.options).map((row) => String(row.option ?? '')),
    prompt: data.prompt,
  })
  return problems.length > 0 ? problems.join(' ') : true
}

/**
 * Grammar exercises: what a learner practises a grammar topic with, in the
 * exercise player. Imported from Wörter's `grammar_exercises`, keyed by set
 * id and position.
 */
export const GrammarExercises: CollectionConfig = {
  slug: 'grammar-exercises',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    defaultColumns: ['prompt', 'topic', 'exerciseType', 'set', 'order', 'lifecycleStatus', '_status'],
    description:
      'Exercises learners practise a grammar topic with: fill-in, multiple choice, drag text and mark words.',
    listSearchableFields: ['prompt', 'set', 'instructions'],
    useAsTitle: 'prompt',
  },
  defaultSort: ['topic', 'order'],
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'topic',
          type: 'relationship',
          admin: { description: 'The grammar topic the exercise practises.', width: '50%' },
          index: true,
          label: 'Grammar topic',
          relationTo: 'grammar-topics',
          required: true,
        },
        {
          name: 'set',
          type: 'text',
          admin: { description: 'Exercises in one set are practised together.', width: '25%' },
          index: true,
          label: 'Set',
          required: true,
        },
        {
          name: 'order',
          type: 'number',
          admin: { description: 'Place among the topic’s exercises.', width: '25%' },
          label: 'Order',
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'exerciseType',
          type: 'select',
          admin: { width: '50%' },
          label: 'Type',
          options: exerciseTypes.map((value) => ({ label: exerciseTypeNames[value], value })),
          required: true,
        },
        {
          name: 'grading',
          type: 'select',
          admin: {
            description: 'Exact: graded against the answers. Model answer: shown to compare, not graded.',
            width: '50%',
          },
          defaultValue: 'exact',
          label: 'Grading',
          options: exerciseGradings.map((value) => ({ label: exerciseGradingNames[value], value })),
          required: true,
        },
      ],
    },
    {
      name: 'instructions',
      type: 'textarea',
      admin: { description: 'What the learner is asked to do.' },
      label: 'Instructions',
    },
    {
      name: 'prompt',
      type: 'textarea',
      admin: {
        description:
          'The German text. Mark each blank with three underscores or more (___). For mark words, the text whose words the learner marks.',
      },
      label: 'Prompt',
      required: true,
    },
    {
      name: 'answers',
      type: 'array',
      admin: {
        description:
          'Fill in and drag text: one row per blank, in order. Multiple choice: one row with the right option (other right options as alternatives). Model answer: the model to compare. Mark words: each word to mark, in the prompt’s order. Graded exactly as written: case and umlauts matter.',
      },
      fields: [
        {
          name: 'answer',
          type: 'text',
          label: 'Answer',
          required: true,
        },
        {
          name: 'alternatives',
          type: 'array',
          admin: { description: 'Other answers accepted as right.', initCollapsed: true },
          fields: [{ name: 'alternative', type: 'text', label: 'Alternative', required: true }],
          label: 'Alternatives',
        },
      ],
      label: 'Answers',
      labels: { plural: 'Answers', singular: 'Answer' },
      minRows: 1,
      validate: validateAnswers,
    },
    {
      name: 'options',
      type: 'array',
      admin: {
        description:
          'Multiple choice: the choices, in order. Drag text: the words to drag. Fill in: a word bank, if any.',
      },
      fields: [{ name: 'option', type: 'text', label: 'Option', required: true }],
      label: 'Options',
      labels: { plural: 'Options', singular: 'Option' },
    },
    {
      name: 'hint',
      type: 'textarea',
      admin: { description: 'Shown when the learner asks for a hint.' },
      label: 'Hint',
    },
    createCefrField({ required: false }),
    exerciseCreditFields,
    {
      type: 'collapsible',
      admin: { initCollapsed: false, position: 'sidebar' },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: { create: isAdminField, update: isAdminField },
          admin: {
            description: 'Archive instead of deleting: an archived exercise disappears from the player.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: [
            { label: 'Active', value: 'active' },
            { label: 'Archived', value: 'archived' },
          ],
          required: true,
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: 'Wörter’s set id and position: how the Wörter import recognises this exercise.',
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
      ],
      label: 'Review and publishing',
    },
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedGrammarExercises)],
    beforeOperation: [enforceEditorDrafts],
  },
  versions: contentVersions,
}
