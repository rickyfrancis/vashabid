import type { NounArticle } from '@/features/words/forms'

export interface GenderRuleViewModel {
  /** The rule's id on the page, which word pages link to. */
  anchor: string
  article: NounArticle
  ending: string
  examples: string[]
  exceptions: string[]
  families: null | number
  familyExceptions: null | number
  listedOnWikipedia: boolean
  listWordExceptions: null | number
  listWords: null | number
  note: null | string
  nouns: null | number
  reliability: null | number
  typeReliability: null | number
}

export interface GenderRulesPageViewModel {
  /** Where the rules can be compared: Wikipedia's "Grammatical gender in German". */
  referenceUrl: string
  rules: GenderRuleViewModel[]
  /** The weaker endings (#280), the ones most list words have first. */
  tendencies: GenderRuleViewModel[]
}
