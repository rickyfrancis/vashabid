import type { ExamPart, ExamTopic, examTaskLevels, itemTypes, scriptRoles, scriptStages, voiceAgeGroups, voiceGenders } from './parts'

/** An exam item as a learner answers it. Options, statements and ads are `a`, `b`, `c` … by their place. */
export interface ExamItemView {
  options: string[]
  /** The question, statement or situation; null for a gap and for an opinion. */
  prompt: null | string
  type: (typeof itemTypes)[number]
}

export interface ExamPhotoView {
  alt: string
  credit: { attribution: null | string; licenseName: null | string; licenseUrl: null | string; sourceUrl: null | string }
  url: string
}

/**
 * An exam task as a page may show it to somebody who has not answered yet:
 * without right answers, explanations, transcript, model answer, the words
 * of examiner and partner, and the title, which may tell what happens.
 */
export interface ExamTaskView {
  /** Hören 4: the statement of the example, which the exam solves itself. */
  exampleAnswer: null | string
  id: number
  items: ExamItemView[]
  level: (typeof examTaskLevels)[number]
  part: ExamPart
  photo: ExamPhotoView | null
  points: string[]
  pool: string
  situation: null | string
  statements: string[]
  texts: { body: string; heading: null | string }[]
  topic: ExamTopic
}

export interface ExamExplanation {
  english: string
  german: string
}

export interface ExamTranscript {
  place: null | string
  speakers: {
    ageGroup: (typeof voiceAgeGroups)[number]
    gender: (typeof voiceGenders)[number]
    key: string
    name: string
  }[]
  turns: { speaker: string; text: string }[]
}

/** The task with everything: only for a learner who has answered, or for the server's own work. */
export interface ExamTaskWithAnswers {
  /** The right answers, item by item. */
  answers: string[]
  exampleSpeaker: null | string
  /** Schreiben: what makes the model answer good. */
  explanation: ExamExplanation | null
  /** The explanations, item by item. */
  explanations: ExamExplanation[]
  /** Wörter's id of the grammar topic of each item, if it names one (#147). */
  grammarTopics: (null | string)[]
  /** Hören 4: whose opinion each item asks for. */
  itemSpeakers: (null | string)[]
  key: null | string
  modelAnswer: null | string
  script: { role: (typeof scriptRoles)[number]; stage: (typeof scriptStages)[number]; text: string }[]
  task: ExamTaskView
  title: string
  transcript: ExamTranscript | null
}

/** A whole practice exam; its tasks come without answers. */
export interface ExamFormView {
  id: number
  number: number
  tasks: ExamTaskView[]
  title: string
}

/**
 * What asking for a practice exam gives. Incomplete: a part misses tasks, or
 * the form names one that learners can't get (retired, unpublished). The
 * points from which A2 and B1 are reached only hold for a whole exam, so an
 * incomplete one comes without its tasks.
 */
export type ExamFormResult = { form: ExamFormView; kind: 'excerpt' | 'whole' } | { kind: 'incomplete' }
