// @vitest-environment node
import { beforeValidateTraverseFields, type Field, type PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { withNestedFieldsKept } from '../../../collections/nested-fields-kept'

const admin = { accountStatus: 'active', collection: 'users', id: 1, role: 'admin' }

const example = (words: string[]) => ({
  englishTranslation: 'He tries hard.',
  germanSentence: 'Er gibt sich Mühe.',
  kind: 'learner-sentence',
  link: null,
  words,
})

const storedWord = () => ({
  collocations: [{ example: example(['er|pronoun', 'sich|pronoun', 'Mühe|noun']), id: 'c1', phrase: 'sich Mühe geben' }],
  fixedPrepositions: [{ example: example(['an|preposition']), id: 'p1', preposition: 'an' }],
  headword: 'geben',
  id: 7,
  rank: 62,
})

/** Payload's own first step of an update, as an admin who leaves the relations out. */
async function beforeValidate(fields: Field[], data: Record<string, unknown>, doc: Record<string, unknown>) {
  await beforeValidateTraverseFields({
    collection: null,
    context: {},
    data,
    doc,
    fields: fields as never,
    global: null,
    id: 7,
    operation: 'update',
    overrideAccess: false,
    parentIndexPath: '',
    parentIsLocalized: false,
    parentPath: '',
    parentSchemaPath: '',
    req: { context: {}, locale: null, payload: { logger: console }, user: admin } as unknown as PayloadRequest,
    siblingData: data,
    siblingDoc: doc,
  })
  return data
}

describe("an update keeps what only the import writes, nested in a word's relations", () => {
  test('an update that leaves the collocations out keeps the words of their examples', async () => {
    const doc = storedWord()
    const data = await beforeValidate(withNestedFieldsKept(Words).fields, { rank: 63 }, doc)

    expect(data).toMatchObject({
      collocations: [{ example: { words: ['er|pronoun', 'sich|pronoun', 'Mühe|noun'] }, id: 'c1' }],
      fixedPrepositions: [{ example: { words: ['an|preposition'] }, id: 'p1' }],
    })
    // The stored document the hooks compare against keeps them too.
    expect(doc).toMatchObject({ collocations: [{ example: { words: ['er|pronoun', 'sich|pronoun', 'Mühe|noun'] } }] })
  })

  test('an update with the rows keeps the words as stored, whatever it sends', async () => {
    const data = await beforeValidate(
      withNestedFieldsKept(Words).fields,
      { collocations: [{ example: { ...example(['made|up']) }, id: 'c1', phrase: 'sich Mühe geben' }] },
      storedWord(),
    )

    expect(data).toMatchObject({ collocations: [{ example: { words: ['er|pronoun', 'sich|pronoun', 'Mühe|noun'] } }] })
  })

  test('Payload alone keeps them too since 3.96: 3.85 lost them, the reason for the hook', async () => {
    const data = await beforeValidate(Words.fields, { rank: 63 }, storedWord())

    expect(data).toMatchObject({ collocations: [{ example: { words: ['er|pronoun', 'sich|pronoun', 'Mühe|noun'] } }] })
  })
})

describe('the configuration keeps nested import-only fields', () => {
  test('every collection that has one gets the hook on the array or group above it', async () => {
    const config = await (await import('../../../payload.config')).default
    const words = config.collections.find((collection) => collection.slug === 'words')!
    const doc = storedWord()
    const data = await beforeValidate(words.fields, { rank: 63 }, doc)

    expect(data).toMatchObject({ collocations: [{ example: { words: ['er|pronoun', 'sich|pronoun', 'Mühe|noun'] } }] })
  })
})
