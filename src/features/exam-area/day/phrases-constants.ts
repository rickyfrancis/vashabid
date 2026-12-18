/** An exam phrase of the learner's phrase cards (#147), as the exam day page shows it. */
export interface DayPhrase {
  english: string
  german: string
  id: number
}

/** Before the learner chooses, the first phrase cards they got; and the most they may choose. */
export const FIRST_PHRASES = 6
export const MOST_PHRASES = 10
