import type { FieldAccess, Tab } from 'payload'

import { wordRegisterFlags } from '../../src/lib/worter-import/word-measures'

/** Measured figures: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

const figure = (name: string, label: string, description: string) =>
  ({
    name,
    type: 'number',
    admin: { description, readOnly: true },
    label,
  }) as const

/**
 * A word's measured figures (read-only): how often Wörter's corpora use it,
 * the coverage of the words up to it and its own coverage shares.
 */
export const wordMeasuresTab: Tab = {
  label: 'Frequency and coverage',
  admin: {
    description:
      'Measured by Wörter from film and TV subtitles (spoken) and the news (written). Read-only.',
  },
  fields: [
    {
      name: 'measures',
      type: 'group',
      access: { create: writtenByWorterImport, update: writtenByWorterImport },
      admin: { hideGutter: true, readOnly: true },
      fields: [
        {
          type: 'row',
          fields: [
            figure('frequency', 'Spoken frequency', 'Occurrences in the spoken corpus.'),
            figure('perMillion', 'Per million', 'Occurrences per million spoken tokens.'),
          ],
        },
        {
          type: 'row',
          fields: [
            figure('spokenPerMillion', 'Spoken per million', 'Spoken occurrences per million tokens.'),
            figure('writtenPerMillion', 'Written per million', 'News occurrences per million tokens.'),
          ],
        },
        {
          type: 'row',
          fields: [
            figure('writtenRank', 'Written rank', "The word's rank in the news."),
            {
              name: 'registerFlag',
              type: 'select',
              admin: {
                description: 'Where the word is notably more frequent: spoken, written, or neither.',
                readOnly: true,
              },
              label: 'Register',
              options: wordRegisterFlags.map((flag) => ({
                label: flag[0].toUpperCase() + flag.slice(1),
                value: flag,
              })),
            },
          ],
        },
        {
          type: 'row',
          fields: [
            figure(
              'coverageSpoken',
              'Spoken coverage up to the word (%)',
              'The share of film and TV German the words up to and including this one cover.',
            ),
            figure(
              'coverageWritten',
              'Written coverage up to the word (%)',
              'The share of the news the words up to and including this one cover.',
            ),
          ],
        },
        {
          type: 'row',
          fields: [
            figure(
              'coverageShareSpoken',
              'Spoken coverage share (%)',
              "This word's own share of all spoken tokens: a learner's coverage is the sum over their words.",
            ),
            figure(
              'coverageShareWritten',
              'Written coverage share (%)',
              "This word's own share of all news tokens.",
            ),
          ],
        },
      ],
      label: false,
    },
  ],
}
