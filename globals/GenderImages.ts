import type { Field, GlobalConfig } from 'payload'

import { enforceGenderImageLicenses, enforceRestoredGenderImageLicenses } from '../collections/hooks/memory-hooks'
import { defaultGenderScheme, genderOfArticle, type Gender } from '../src/features/memory-hooks/gender-scheme'
import { isAdminOrEditor } from '../src/lib/payload/access'

const genderFields = (article: keyof typeof genderOfArticle): Field => {
  const gender: Gender = genderOfArticle[article]
  return {
    name: gender,
    type: 'group',
    fields: [
      {
        name: 'image',
        type: 'upload',
        admin: {
          description: 'Optional: without one, Vashabid’s own drawing shows. It needs a license name.',
        },
        label: 'Image',
        relationTo: 'media',
      },
      {
        name: 'english',
        type: 'textarea',
        admin: { description: 'What happens to things of this gender, as learners read it in English.' },
        defaultValue: defaultGenderScheme[gender].english,
        label: 'Description in English',
        required: true,
      },
      {
        name: 'bangla',
        type: 'textarea',
        admin: { description: 'The same in Bangla.' },
        defaultValue: defaultGenderScheme[gender].bangla,
        label: 'Description in Bangla',
        required: true,
      },
    ],
    label: `${gender[0].toUpperCase()}${gender.slice(1)} (${article})`,
  }
}

/**
 * The gender images (#86): one fixed scene per gender, which a learner
 * pictures a noun in to remember its gender. Editors own the scheme; a
 * learner can switch it off in the learning options.
 */
export const GenderImages: GlobalConfig = {
  slug: 'gender-images',
  access: {
    read: () => true,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    description:
      'One scene per gender, shown on every noun’s word page and on its review cards once the answer is shown. Saving changes what learners see at once.',
  },
  fields: [genderFields('der'), genderFields('die'), genderFields('das')],
  hooks: {
    beforeOperation: [enforceRestoredGenderImageLicenses],
    beforeValidate: [enforceGenderImageLicenses],
  },
  label: 'Gender images',
  versions: { drafts: false, max: 50 },
}
