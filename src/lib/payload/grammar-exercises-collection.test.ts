import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { GrammarExercises } from '../../../collections/GrammarExercises'
import { importFingerprint } from '../worter-import/fingerprint'
import { importedGrammarExercises } from '../worter-import/grammar-exercises'

function fieldsOf(fields: Field[]): Field[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields))
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields)
    return [field]
  })
}

function namedField(name: string, fields: Field[] = GrammarExercises.fields) {
  const field = fieldsOf(fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

const imported = {
  answers: [
    { alternatives: [], answer: 'den' },
    { alternatives: [{ alternative: 'keinen' }], answer: 'einen' },
  ],
  cefrLevel: null,
  exerciseType: 'fill-in',
  grading: 'exact',
  hint: null,
  importKey: 'cas_03_01_fib:0',
  instructions: 'Fill in the article.',
  options: [],
  order: 1,
  prompt: 'Ich sehe ___ Wolf und ___ Hund.',
  set: 'cas_03_01_fib',
  topic: 3,
}

/** Runs the answers field's validation on a whole exercise, as Payload does on save. */
async function validateAnswers(data: Record<string, unknown>) {
  const field = namedField('answers')
  if (!('validate' in field) || !field.validate) throw new Error('answers has no validation')
  const validate = field.validate as (value: unknown, options: unknown) => Promise<string | true> | string | true
  return validate(data.answers, { data, req: { t: (key: string) => key } })
}

describe('grammar exercises collection', () => {
  test("holds each exercise's topic, set, order, type, level, instructions, prompt, options, grading and hint", () => {
    expect(GrammarExercises.slug).toBe('grammar-exercises')
    expect(GrammarExercises.versions).toEqual({
      drafts: { autosave: false, validate: false },
      maxPerDoc: 50,
    })
    expect(GrammarExercises.defaultSort).toEqual(['topic', 'order'])
    expect(namedField('topic')).toMatchObject({ relationTo: 'grammar-topics', required: true, type: 'relationship' })
    expect(namedField('set')).toMatchObject({ required: true, type: 'text' })
    expect(namedField('order')).toMatchObject({ required: true, type: 'number' })
    expect(namedField('exerciseType')).toMatchObject({
      options: [
        { label: 'Fill in', value: 'fill-in' },
        { label: 'Multiple choice', value: 'multiple-choice' },
        { label: 'Drag text', value: 'drag-text' },
        { label: 'Mark words', value: 'mark-words' },
      ],
      required: true,
      type: 'select',
    })
    expect(namedField('grading')).toMatchObject({
      defaultValue: 'exact',
      options: [
        { label: 'Exact', value: 'exact' },
        { label: 'Model answer', value: 'model-answer' },
      ],
      required: true,
      type: 'select',
    })
    expect(namedField('cefrLevel')).toMatchObject({ type: 'select' })
    expect(namedField('prompt')).toMatchObject({ required: true, type: 'textarea' })
    for (const name of ['instructions', 'hint']) expect(namedField(name)).toMatchObject({ type: 'textarea' })
  })

  test('editors edit answers and their alternatives, and options, as rows: no JSON by hand', () => {
    const answers = namedField('answers')
    if (answers.type !== 'array') throw new Error('answers is not an array')
    expect(answers.minRows).toBe(1)
    expect(namedField('answer', answers.fields)).toMatchObject({ required: true, type: 'text' })
    const alternatives = namedField('alternatives', answers.fields)
    if (alternatives.type !== 'array') throw new Error('alternatives is not an array')
    expect(namedField('alternative', alternatives.fields)).toMatchObject({ required: true, type: 'text' })
    const options = namedField('options')
    if (options.type !== 'array') throw new Error('options is not an array')
    expect(namedField('option', options.fields)).toMatchObject({ required: true, type: 'text' })
  })

  test('a save is refused when the exercise could not be played', async () => {
    expect(await validateAnswers(imported)).toBe(true)
    expect(await validateAnswers({ ...imported, prompt: 'Ich sehe ___ Wolf.' })).toMatch(
      'The prompt has 1 blanks (___) but there are 2 answers.',
    )
    expect(
      await validateAnswers({
        ...imported,
        answers: [{ alternatives: [], answer: 'den' }],
        exerciseType: 'multiple-choice',
        options: [{ option: 'der' }, { option: 'dem' }],
      }),
    ).toMatch('not among the options: den')
  })

  test('a model answer is refused on anything but a fill-in: the player grades the other types exactly', async () => {
    expect(await validateAnswers({ ...imported, grading: 'model-answer' })).toBe(true)
    expect(
      await validateAnswers({
        ...imported,
        answers: [{ alternatives: [], answer: 'den' }],
        exerciseType: 'multiple-choice',
        grading: 'model-answer',
        options: [{ option: 'den' }, { option: 'dem' }],
        prompt: 'Ich sehe ___ Wolf.',
      }),
    ).toMatch('Only a fill-in can have a model answer (this is a multiple choice).')
  })

  test('the import key is read-only: only the import writes it', async () => {
    const field = namedField('importKey')
    if (!('access' in field) || !('admin' in field)) throw new Error('Unexpected importKey')
    expect(field.admin?.readOnly).toBe(true)
    for (const role of ['admin', 'editor'] as const) {
      expect(await field.access?.create?.(accessArgs(user(role)))).toBe(false)
      expect(await field.access?.update?.(accessArgs(user(role)))).toBe(false)
    }
    expect(field).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping and an archive instead of deletion", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('lifecycleStatus')).toMatchObject({ defaultValue: 'active', type: 'select' })
  })

  test('anyone reads active published exercises; editors write drafts; only admins delete', async () => {
    const read = GrammarExercises.access?.read
    expect(await read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await read?.(accessArgs(user('editor')))).toBe(true)
    expect(await GrammarExercises.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await GrammarExercises.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(await GrammarExercises.access?.delete?.(accessArgs(user('admin')))).toBe(true)
  })

  test('a save that changes an imported field marks the exercise edited', async () => {
    type BeforeChange = NonNullable<NonNullable<typeof GrammarExercises.hooks>['beforeChange']>[number]
    const fingerprint = importFingerprint(importedGrammarExercises.importedValues(imported))
    const save = async (data: Record<string, unknown>) => {
      let result = data
      for (const hook of (GrammarExercises.hooks?.beforeChange ?? []) as BeforeChange[]) {
        result = await hook({
          collection: GrammarExercises,
          context: {},
          data: result,
          operation: 'update',
          originalDoc: { ...imported, id: 1, importFingerprint: fingerprint },
          req: { context: {} } as PayloadRequest,
        } as never)
      }
      return result
    }

    expect(await save({ ...imported })).toMatchObject({ edited: false })
    expect(
      await save({
        ...imported,
        answers: [imported.answers[0], { alternatives: [{ alternative: 'keinen' }, { alternative: 'meinen' }], answer: 'einen' }],
      }),
    ).toMatchObject({ edited: true })
  })
})
