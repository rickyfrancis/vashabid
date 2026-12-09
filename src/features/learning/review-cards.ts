import type { CardFacts, ReviewCardType } from './review-types'

/** The noun parts a gender-and-plural card asks; neither when the noun has nothing to ask. */
export function nounPartsAsked(facts: CardFacts): { gender: boolean; plural: boolean } {
  if (facts.wordType !== 'noun') return { gender: false, plural: false }
  return {
    // A plural-only noun (die Leute) has an article but no gender, and no other plural.
    gender: facts.gender !== null && !facts.pluralOnly,
    plural: facts.plural !== null && !facts.pluralOnly && !facts.singularOnly,
  }
}

/** Strong, irregular and mixed verbs, as long as both past forms are known. */
export function asksPrincipalParts(facts: CardFacts): boolean {
  const irregular = facts.irregular || facts.verbType === 'strong' || facts.verbType === 'mixed'
  return facts.wordType === 'verb' && irregular && Boolean(facts.praeteritum && facts.partizip2)
}

/**
 * The review cards a word gets (spec #15): a meaning card for every word; a
 * gender-and-plural card for a noun with a gender or a plural to ask; a
 * principal-parts card for a strong, irregular or mixed verb.
 */
export function cardTypesFor(facts: CardFacts): ReviewCardType[] {
  const types: ReviewCardType[] = ['meaning']
  const noun = nounPartsAsked(facts)
  if (noun.gender || noun.plural) types.push('gender-and-plural')
  if (asksPrincipalParts(facts)) types.push('principal-parts')
  return types
}
