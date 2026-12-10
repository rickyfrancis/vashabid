import type { Field, FieldAccess } from 'payload'

import { wordTypeNames, wordTypes } from '../../src/features/words/constants'
import { grammaticalCaseNames, grammaticalCases } from '../../src/features/words/forms'
import { exampleKindNames, exampleKinds } from '../../src/lib/worter-import/examples'

/**
 * Fields the word relation groups (#25) share: the link to a list word, a
 * part of speech, a case, an example and read-only measured figures.
 */

/** Measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

/** The import key of the list word a related word is; the word page links it while that word is published. */
export const listWordField = (name: string, what: string): Field => ({
  name,
  type: 'text',
  admin: {
    description: `The import key (lemma|part of speech, e.g. Angsthase|noun) of the list word the ${what} is. The word page links to it while that word is published; otherwise it shows the plain ${what}.`,
  },
  label: 'List word',
})

export const wordTypeField = (name: string, label: string, required = true): Field => ({
  name,
  type: 'select',
  admin: { width: '33%' },
  label,
  options: wordTypes.map((value) => ({ label: wordTypeNames[value], value })),
  required,
})

export const caseField = (name: string, label: string): Field => ({
  name,
  type: 'select',
  admin: { width: '33%' },
  label,
  options: grammaticalCases.map((value) => ({ label: grammaticalCaseNames[value], value })),
})

export const textField = (
  name: string,
  label: string,
  { description, required = false, width }: { description?: string; required?: boolean; width?: string } = {},
): Field => ({
  name,
  type: 'text',
  admin: { ...(description ? { description } : {}), ...(width ? { width } : {}) },
  label,
  required,
})

/** A sentence that shows the relation in use, with its English. */
export const relationExampleField: Field = {
  name: 'example',
  type: 'group',
  fields: [
    textField('germanSentence', 'German sentence'),
    textField('englishTranslation', 'English translation'),
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          type: 'select',
          admin: { width: '33%' },
          label: 'Example kind',
          options: exampleKinds.map((value) => ({ label: exampleKindNames[value], value })),
        },
        textField('link', 'Article link', { description: 'The news article, for a news sentence.', width: '67%' }),
      ],
    },
    {
      name: 'words',
      type: 'json',
      access: { create: writtenByWorterImport, update: writtenByWorterImport },
      admin: {
        description:
          'The list words in the sentence (import keys), as the Wörter import links it. With "hide vulgar and offensive words" on, the word page leaves the example out when one of them is vulgar or offensive. Read-only.',
        readOnly: true,
      },
      label: 'Words in the sentence',
    },
  ],
  label: 'Example',
}

const figure = (name: string, label: string, description: string): Field => ({
  name,
  type: 'number',
  admin: { description, readOnly: true, width: '25%' },
  label,
})

/** Read-only measured figures, one row. */
export const measuredFiguresField = (figures: [name: string, label: string, description: string][]): Field => ({
  name: 'measures',
  type: 'group',
  access: { create: writtenByWorterImport, update: writtenByWorterImport },
  admin: { description: 'Measured by Wörter. Read-only.', readOnly: true },
  fields: [{ type: 'row', fields: figures.map(([name, label, description]) => figure(name, label, description)) }],
  label: 'Measured figures',
})
