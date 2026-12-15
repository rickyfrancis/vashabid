import type { CollapsibleField, TextFieldSingleValidation } from 'payload'

import { httpsLink } from '../../src/lib/content/links'
import { playsOnlyFrom } from '../../src/lib/security-headers'

/** Learners open or play these links: https only. */
export const validateHttpsLink: TextFieldSingleValidation = (value) => {
  if (value === null || value === undefined || value === '') return true
  return httpsLink(value) === value.trim() ? true : 'Enter a link starting with https://.'
}

/**
 * A word's pronunciation and its own DWDS link (#28), filled by the Wörter
 * import: the IPA, the hyphenation, a link to the pronunciation recording
 * (Vashabid stores no audio) and the word's DWDS page. Top-level word fields
 * in a collapsible, so the editor's earlier IPA field is the imported one.
 */
export const pronunciationFields: CollapsibleField = {
  type: 'collapsible',
  admin: {
    description:
      'Filled by the Wörter import. A change here makes the word an edited document, which later imports leave as it is.',
    initCollapsed: false,
  },
  fields: [
    {
      name: 'ipa',
      type: 'text',
      admin: {
        description: 'A standard German IPA transcription in square brackets, such as [ʃøːn].',
        width: '50%',
      },
      label: 'IPA pronunciation',
    },
    {
      name: 'hyphenation',
      type: 'text',
      admin: { description: 'Where the word breaks into syllables, with middle dots: al·le.', width: '50%' },
      label: 'Hyphenation',
    },
    {
      name: 'recordingUrl',
      type: 'text',
      admin: {
        description: `A link to a recording of the word (Wikimedia Commons). The word page plays it; Vashabid stores no audio. ${playsOnlyFrom}`,
      },
      label: 'Pronunciation recording link',
      validate: validateHttpsLink,
    },
    {
      name: 'dwdsUrl',
      type: 'text',
      admin: {
        description:
          "The word's own DWDS page, right for homographs. The word page's DWDS outside link uses it instead of the template.",
      },
      label: 'DWDS link',
      validate: validateHttpsLink,
    },
  ],
  label: 'Pronunciation and DWDS',
}
