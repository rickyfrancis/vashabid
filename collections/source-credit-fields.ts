import type { RowField } from 'payload'

import { validateHttpsLink } from './words/pronunciation'

/**
 * The credit of a text's outside source (#97, ADR 0007), filled by the Wörter
 * import and shown with the text, whose license requires attribution. Empty
 * for a text without an outside source.
 */
function sourceCreditFields(named: { description: string; label: string; name: 'sourceAuthor' | 'sourceTitle' }): RowField {
  return {
    type: 'row',
    fields: [
      { name: named.name, type: 'text', admin: { description: named.description, width: '34%' }, label: named.label },
      {
        name: 'sourceUrl',
        type: 'text',
        admin: { description: 'The page it comes from, which the credit links to.', width: '33%' },
        label: 'Source link',
        validate: validateHttpsLink,
      },
      {
        name: 'sourceLicense',
        type: 'text',
        admin: {
          description: 'The source’s license, such as CC BY-SA 4.0. Creative Commons and GNU licenses link to their deed.',
          width: '33%',
        },
        label: 'Source license',
      },
    ],
  }
}

/** Under a grammar explanation. */
export const explanationCreditFields = sourceCreditFields({
  description: 'The title of the page the explanation comes from. Empty for an explanation of our own.',
  label: 'Source title',
  name: 'sourceTitle',
})

/** In the exercise player. */
export const exerciseCreditFields = sourceCreditFields({
  description: 'Who wrote the exercise. Empty for an exercise of our own.',
  label: 'Source author',
  name: 'sourceAuthor',
})
