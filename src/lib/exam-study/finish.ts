import type { StudyLetter, StudySentence } from '@/features/exam/study-types'

/** A sentence as the letter step answers it: the command gives the id, and the audio comes later. */
export type DraftSentence = Omit<StudySentence, 'audio' | 'id'>
export type Draft = Omit<StudyLetter, 'points' | 'closing' | 'greeting' | 'key' | 'opening' | 'order' | 'sections' | 'signOff'> & {
  closing: DraftSentence[]
  points: string[]
  greeting: DraftSentence
  opening: DraftSentence[]
  sections: (Omit<StudyLetter['sections'][number], 'a2' | 'sentences'> & { a2: DraftSentence[]; sentences: DraftSentence[] })[]
  signOff: DraftSentence
}

const TRANSLITERATION: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }
const MAX_KEY = 60

/** A key from a title: lower-case letters, digits and hyphens, like the keys of the bundle; another number where it is taken. */
export function keyOf(title: string, taken: readonly string[]): string {
  const base =
    title
      .toLowerCase()
      .replace(/[äöüß]/g, (letter) => TRANSLITERATION[letter])
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_KEY)
      .replace(/-+$/, '') || 'brief'
  let key = base
  for (let number = 2; taken.includes(key); number += 1) key = `${base.slice(0, MAX_KEY - String(number).length - 1)}-${number}`
  return key
}

/** What the command decides on: the task of the letter, as the situations step chose it. */
export type Task = Pick<StudyLetter, 'points' | 'register' | 'situation' | 'title' | 'topic'>

/**
 * The study letter of the answer of the letter step: the task is the candidate's (the answer repeats it, but the choice of
 * the situations step stands), ids go by place (`g`, `o1`, `p1s1`, `p1a1`, `c1`, `so`), the key comes from the title.
 */
export function finishLetter(draft: Draft, candidate: Task, { existingKeys, order }: { existingKeys: readonly string[]; order: number }): StudyLetter {
  // The format has no empty lists, and the model answers one where a sentence has nothing to mark.
  const bare = ({ phrases, variants, ...sentence }: DraftSentence) => ({ ...sentence, ...(phrases?.length ? { phrases } : {}), ...(variants?.length ? { variants } : {}) })
  const numbered = (prefix: string, sentences: DraftSentence[]) => sentences.map((sentence, index) => ({ ...bare(sentence), id: `${prefix}${index + 1}` }))
  // Only what a task is: a candidate of the situations step also names who is written to.
  const { points, register, situation, title, topic } = candidate
  return {
    ...draft,
    points,
    register,
    situation,
    title,
    topic,
    closing: numbered('c', draft.closing),
    greeting: { ...bare(draft.greeting), id: 'g' },
    key: keyOf(title, existingKeys),
    opening: numbered('o', draft.opening),
    order,
    sections: draft.sections.map((section) => ({ ...section, a2: numbered(`p${section.point}a`, section.a2), sentences: numbered(`p${section.point}s`, section.sentences) })),
    signOff: { ...bare(draft.signOff), id: 'so' },
  }
}

/**
 * The phrase table names sentences by id in the file. The model answers with the German of a sentence: this maps each entry to
 * the id of the B1 sentence whose German it equals, and drops, and names, an entry that equals none.
 */
export function phraseTableIds(letter: StudyLetter): { dropped: string[]; letter: StudyLetter } {
  const ids = new Map([letter.greeting, ...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing].map(({ german, id }) => [german, id]))
  const known = new Set(ids.values())
  const dropped: string[] = []
  const phraseTable = letter.phraseTable.flatMap(({ purpose, sentence }) => {
    const id = known.has(sentence) ? sentence : ids.get(sentence)
    if (id) return [{ purpose, sentence: id }]
    dropped.push(`phrase table: "${sentence}" is no sentence of the B1 letter`)
    return []
  })
  return { dropped, letter: { ...letter, phraseTable } }
}
