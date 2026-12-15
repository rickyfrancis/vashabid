/** The genders of the gender images, each with its article. */
export const genders = ['masculine', 'feminine', 'neuter'] as const
export type Gender = (typeof genders)[number]

export const genderOfArticle = { das: 'neuter', der: 'masculine', die: 'feminine' } as const satisfies Record<string, Gender>

/**
 * The gender images as they are until editors change them: what happens to a
 * thing of each gender, and a drawing of it kept in the repo
 * (`public/gender-images/`).
 */
export const defaultGenderScheme: Record<Gender, { bangla: string; drawing: string; english: string }> = {
  feminine: {
    bangla: 'স্ত্রীলিঙ্গ শব্দ জমে যায়: কল্পনা করুন, জিনিসটি বরফের খণ্ডের ভেতরে জমে আছে।',
    drawing: '/gender-images/feminine.svg',
    english: 'A feminine word freezes: picture the thing stuck fast inside a block of ice.',
  },
  masculine: {
    bangla: 'পুংলিঙ্গ শব্দ বিস্ফোরিত হয়: কল্পনা করুন, জিনিসটি আগুনের ফুলকি ছড়িয়ে ফেটে যাচ্ছে।',
    drawing: '/gender-images/masculine.svg',
    english: 'A masculine word explodes: picture the thing bursting apart in flames and sparks.',
  },
  neuter: {
    bangla: 'ক্লীবলিঙ্গ শব্দ চুরমার হয়: কল্পনা করুন, জিনিসটি কাচের মতো ভেঙে টুকরো টুকরো হচ্ছে।',
    drawing: '/gender-images/neuter.svg',
    english: 'A neuter word shatters: picture the thing breaking to pieces like glass.',
  },
}
