interface HookTextSeed {
  keyword: string
  scene: string
}

export interface MemoryHookSeed {
  bangla?: HookTextSeed & { reviewed: boolean }
  english: HookTextSeed
  /** The slug of a word of the seed fixture. */
  word: string
}

/** A few example editors' hooks, invented for Vashabid: one with reviewed Bangla, one whose Bangla waits for review. */
export const memoryHookSeeds: readonly MemoryHookSeed[] = [
  {
    bangla: {
      keyword: 'ফাও',
      reviewed: true,
      scene: 'এক মহিলা দোকানে ঢুকে গম্ভীর মুখে বলছেন, সবকিছু তাঁর ফাও চাই।',
    },
    english: {
      keyword: 'frown',
      scene: 'A woman frowns at the cow on her sofa until the cow says sorry.',
    },
    word: 'die-frau',
  },
  {
    bangla: {
      keyword: 'মেঝে',
      reviewed: false,
      scene: 'একটি মেয়ে মেঝেতে বসে মেঝের সঙ্গেই লুডু খেলছে।',
    },
    english: {
      keyword: 'maid + hen',
      scene: 'A girl dressed as a maid chases a hen around the kitchen table.',
    },
    word: 'das-maedchen',
  },
  {
    english: {
      keyword: 'haze',
      scene: 'A hare so full of angst that it only comes out when the haze hides it.',
    },
    word: 'der-angsthase',
  },
]
