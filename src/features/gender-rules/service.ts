import type { GenderRule } from '@payload-types'

import { cleanText } from '@/lib/content'
import { genderRuleAnchor } from './anchor'
import { GenderRuleRepository } from './repository'
import { genderTendencies, tendencyShare, type GenderTendency } from './tendencies'
import type { GenderRuleViewModel, GenderRulesPageViewModel } from './types'

/** The reference Wörter compares its measured rules with. */
export const GENDER_RULES_REFERENCE_URL =
  'https://en.wikipedia.org/wiki/Grammatical_gender_in_German'

/** Wörter keeps examples as one comma-separated line. */
function listOf(value: null | string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function figure(value: null | number | undefined): null | number {
  return typeof value === 'number' ? value : null
}

function toRule(rule: GenderRule): GenderRuleViewModel | null {
  const ending = cleanText(rule.ending)
  if (!ending) return null

  return {
    anchor: genderRuleAnchor(ending),
    article: rule.article,
    ending,
    examples: listOf(rule.examples),
    exceptions: listOf(rule.exceptionsExample),
    families: figure(rule.families),
    familyExceptions: figure(rule.familyExceptions),
    listedOnWikipedia: rule.listedOnWikipedia === true,
    listWordExceptions: figure(rule.listWordExceptions),
    listWords: figure(rule.listWords),
    note: cleanText(rule.note),
    nouns: figure(rule.nouns),
    reliability: figure(rule.reliability),
    typeReliability: figure(rule.typeReliability),
  }
}

function tendencyAsRule(tendency: GenderTendency): GenderRuleViewModel {
  const { article, ending, examples, exceptions, listWordExceptions, listWords } = tendency
  return {
    anchor: genderRuleAnchor(ending),
    article,
    ending,
    examples: [...examples],
    exceptions: [...exceptions],
    families: null,
    familyExceptions: null,
    listedOnWikipedia: false,
    listWordExceptions,
    listWords,
    note: null,
    nouns: null,
    reliability: tendencyShare(tendency),
    typeReliability: null,
  }
}

export class GenderRuleService {
  constructor(
    private readonly repository: Pick<GenderRuleRepository, 'findAllPublished'> =
      new GenderRuleRepository(),
  ) {}

  /** The gender rules overview: every published rule, in the repository's order. */
  async getOverviewPage(): Promise<GenderRulesPageViewModel> {
    const rules = await this.repository.findAllPublished()
    return {
      referenceUrl: GENDER_RULES_REFERENCE_URL,
      rules: rules.map(toRule).filter((rule) => rule !== null),
      tendencies: genderTendencies.map(tendencyAsRule),
    }
  }
}
