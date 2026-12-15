import type { RowField } from 'payload'

import { validateHttpsLink } from '../words/pronunciation'

/**
 * The credit of a sentence recording (#54, ADR 0006), beside its
 * `recordingUrl` on examples and reading sentences, filled by the Wörter
 * import. Every page that plays the recording shows it: its license requires
 * attribution.
 */
export const recordingCreditFields: RowField = {
  type: 'row',
  fields: [
    {
      name: 'recordingSpeaker',
      type: 'text',
      admin: {
        description: 'Who speaks the recording. Shown next to the player; change it together with the recording link.',
        width: '33%',
      },
      label: 'Recording speaker',
    },
    {
      name: 'recordingLicense',
      type: 'text',
      admin: {
        description: 'The recording’s license by its short name, such as CC BY 4.0 or CC BY-NC 4.0. Both link to their deed.',
        width: '33%',
      },
      label: 'Recording license',
    },
    {
      name: 'recordingAttributionUrl',
      type: 'text',
      admin: { description: 'The speaker’s page, which the credit links to (their Tatoeba profile).', width: '34%' },
      label: 'Recording attribution link',
      validate: validateHttpsLink,
    },
  ],
}
