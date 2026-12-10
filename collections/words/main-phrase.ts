import type { Tab } from 'payload'

/**
 * A word's main phrase (#26): the phrase it is mostly learnt in (*es tut mir
 * leid* for *leid*), from Wörter. The word page shows it as its headline,
 * linked to the phrase's page when a phrase with that text exists.
 */
export const mainPhraseTab: Tab = {
  label: 'Main phrase',
  admin: {
    description:
      'The phrase this word is mostly learnt in, such as "es tut mir leid" for "leid". Most words have none.',
  },
  fields: [
    {
      name: 'mainPhrase',
      type: 'group',
      admin: { hideGutter: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'phrase',
              type: 'text',
              admin: {
                description: 'The German phrase, as written on its phrase page.',
                width: '50%',
              },
              label: 'Main phrase',
            },
            {
              name: 'english',
              type: 'text',
              admin: { description: 'What the phrase means in English.', width: '50%' },
              label: 'English',
            },
          ],
        },
      ],
      label: false,
    },
  ],
}
