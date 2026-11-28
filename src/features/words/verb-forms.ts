/**
 * The grammatical values of verb forms (#21), as stable values the Wörter
 * import maps Wörter's German names to.
 */

/** Tenses and moods in the order German grammars (and Wörter) list them. */
export const verbTenses = [
  'present',
  'preterite',
  'perfect',
  'pluperfect',
  'future-1',
  'future-2',
  'subjunctive-1',
  'subjunctive-2',
  'subjunctive-2-wuerde',
  'imperative',
] as const
export type VerbTense = (typeof verbTenses)[number]

/** The German names learners meet (Präsens, Konjunktiv II…). */
export const verbTenseNames: Record<VerbTense, string> = {
  'future-1': 'Futur I',
  'future-2': 'Futur II',
  imperative: 'Imperativ',
  perfect: 'Perfekt',
  pluperfect: 'Plusquamperfekt',
  present: 'Präsens',
  preterite: 'Präteritum',
  'subjunctive-1': 'Konjunktiv I',
  'subjunctive-2': 'Konjunktiv II',
  'subjunctive-2-wuerde': 'Konjunktiv II (würde)',
}

/** The persons of a conjugation table; `formal` is the imperative's Sie. */
export const verbPersons = [
  'first-singular',
  'second-singular',
  'third-singular',
  'first-plural',
  'second-plural',
  'third-plural',
  'formal',
] as const
export type VerbPerson = (typeof verbPersons)[number]

/** The pronouns a conjugation table shows. */
export const verbPersonNames: Record<VerbPerson, string> = {
  'first-plural': 'wir',
  'first-singular': 'ich',
  formal: 'Sie',
  'second-plural': 'ihr',
  'second-singular': 'du',
  'third-plural': 'sie/Sie',
  'third-singular': 'er/sie/es',
}

/** The auxiliary of the perfect tenses; a verb may take both. */
export const verbAuxiliaries = ['haben', 'sein'] as const
export type VerbAuxiliary = (typeof verbAuxiliaries)[number]

/** Wörter's verb types: regular (weak), strong, and mixed (rennen, wissen). */
export const verbTypes = ['regular', 'strong', 'mixed'] as const
export type VerbType = (typeof verbTypes)[number]

export const verbTypeNames: Record<VerbType, string> = {
  mixed: 'Irregular (mixed)',
  regular: 'Regular',
  strong: 'Irregular (strong)',
}

/** How a verb is used without an accusative object (Wörter's transitivity). */
export const verbTransitivities = [
  'intransitive',
  'reflexive',
  'prepositional',
  'clause',
  'unknown',
] as const
export type VerbTransitivity = (typeof verbTransitivities)[number]

export const verbTransitivityNames: Record<VerbTransitivity, string> = {
  clause: 'With a clause',
  intransitive: 'Intransitive',
  prepositional: 'With a prepositional object',
  reflexive: 'Reflexive',
  unknown: 'Unknown',
}

/** The case of the reflexive pronoun: sich (Akk) or sich (Dat). */
export const verbReflexives = ['accusative', 'dative'] as const
export type VerbReflexive = (typeof verbReflexives)[number]

export const verbReflexiveNames: Record<VerbReflexive, string> = {
  accusative: 'sich',
  dative: 'sich (Dat)',
}

/** How often the verb is used reflexively, as Wörter measured it. */
export const verbReflexiveUses = ['only', 'often', 'also'] as const
export type VerbReflexiveUse = (typeof verbReflexiveUses)[number]

export const verbReflexiveUseNames: Record<VerbReflexiveUse, string> = {
  also: 'Also reflexive',
  often: 'Often reflexive',
  only: 'Only reflexive',
}
