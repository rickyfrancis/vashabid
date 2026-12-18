/**
 * The test "Leben in Deutschland" (#152), the second test at the end of the integration course: 33 questions of the public
 * question catalogue, each with four options, in 60 minutes. The catalogue has general questions and ten for each federal
 * state. The states and topics are fixed here, so that the interface can name them; the questions stay German.
 */

/** The 16 federal states, with their German names. A catalogue question is general, or for one of them. */
export const federalStates = {
  'baden-wuerttemberg': 'Baden-Württemberg',
  bayern: 'Bayern',
  berlin: 'Berlin',
  brandenburg: 'Brandenburg',
  bremen: 'Bremen',
  hamburg: 'Hamburg',
  hessen: 'Hessen',
  'mecklenburg-vorpommern': 'Mecklenburg-Vorpommern',
  niedersachsen: 'Niedersachsen',
  'nordrhein-westfalen': 'Nordrhein-Westfalen',
  'rheinland-pfalz': 'Rheinland-Pfalz',
  saarland: 'Saarland',
  sachsen: 'Sachsen',
  'sachsen-anhalt': 'Sachsen-Anhalt',
  'schleswig-holstein': 'Schleswig-Holstein',
  thueringen: 'Thüringen',
} as const
export type FederalState = keyof typeof federalStates
export const federalStateKeys = Object.keys(federalStates) as FederalState[]

export const isFederalState = (value: unknown): value is FederalState => typeof value === 'string' && Object.hasOwn(federalStates, value)

/**
 * The topics of the catalogue questions, with their German names: the catalogue itself has none, so the bundle gives each
 * question one. `bundesland` is the topic of every state question, and of nothing else.
 */
export const lidTopics = {
  grundgesetz: 'Grundgesetz und Grundrechte',
  staat: 'Staat und Verfassungsorgane',
  wahlen: 'Wahlen und Parteien',
  recht: 'Rechtsstaat und Gerichte',
  geschichte: 'Geschichte und Verantwortung',
  europa: 'Deutschland in Europa',
  gesellschaft: 'Mensch und Gesellschaft',
  bundesland: 'Das Bundesland',
} as const
export type LidTopic = keyof typeof lidTopics
export const lidTopicKeys = Object.keys(lidTopics) as LidTopic[]
export const STATE_TOPIC = 'bundesland' satisfies LidTopic
/** The topics of the general questions. */
export const generalTopicKeys = lidTopicKeys.filter((topic) => topic !== STATE_TOPIC)

/** The four options of a question go by place: the first is `a`. */
export const lidAnswers = ['a', 'b', 'c', 'd'] as const
export type LidAnswer = (typeof lidAnswers)[number]

/** The test as the real one: 30 general and 3 state questions, 60 minutes, 15 right to pass, 17 for naturalisation. */
export const lidTest = { generalQuestions: 30, minutes: 60, naturalisation: 17, pass: 15, stateQuestions: 3 } as const

/** A question's identity in the catalogue: its number among the general questions, or among its state's. */
export const lidQuestionKey = (number: number, state: FederalState | null): string => `${state ?? 'allgemein'}-${number}`
