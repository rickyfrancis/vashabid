import { describe, expect, test } from 'vitest'

import type { StudyLetter } from '@/features/exam/study-types'
import { dropLinks, linkProblems, structureProblems } from './check'
import { exampleLetter, examplePhrases } from './test-support/example-letter'

const phrases = new Map(examplePhrases.map((phrase) => [phrase.key, phrase]))
const edit = (change: (letter: StudyLetter) => void): StudyLetter => {
  const letter = structuredClone(exampleLetter)
  change(letter)
  return letter
}

describe('the structure of a study letter', () => {
  test('has none to complain about in a good letter', () => {
    expect(structureProblems(exampleLetter)).toEqual([])
  })

  test.each([
    ['a point twice and one missing', (l: StudyLetter) => void (l.sections[3].point = 3), /point 4 has no section|point 3 is there twice/],
    ['three sections', (l: StudyLetter) => void l.sections.pop(), /it needs four/],
    ['one sentence in a point', (l: StudyLetter) => void l.sections[0].sentences.pop(), /point 1 has 1 sentence at B1, it needs 2 or 3/],
    ['four sentences in a point', (l: StudyLetter) => void l.sections[0].sentences.push(structuredClone(l.sections[0].sentences[0]), structuredClone(l.sections[0].sentences[0])), /point 1 has 4 sentences/],
    ['no A2 sentence in a point', (l: StudyLetter) => void (l.sections[1].a2 = []), /point 2 has no A2 sentence/],
    ['a letter that is too short', (l: StudyLetter) => void l.sections.forEach((section) => (section.sentences[0].german = 'Ich komme nicht.')), /words, it needs 100 to 140/],
    ['a variant text that is in its sentence twice', (l: StudyLetter) => void (l.sections[1].sentences[0].variants = [{ options: ['ein Test', 'eine Prüfung'], text: 'ich' }]), /p2s1: the variant text "ich" is in the sentence \d+ times/],
    ['variants whose texts overlap', (l: StudyLetter) => void (l.sections[0].sentences[0].variants!.push({ options: ['Ich muss', 'Ich werde'], text: 'muss ich den' })), /p1s1: the variant texts "Leider muss ich den Termin verschieben" and "muss ich den" overlap/],
    ['an id used twice', (l: StudyLetter) => void (l.closing[0].id = 'o1'), /id o1 is used twice/],
    ['a variant whose text is not in the sentence', (l: StudyLetter) => void (l.closing[0].variants![0].text = 'Danke schön'), /c1: the variant text "Danke schön" is not in the sentence/],
    ['a phrase table entry that is no sentence id of the B1 letter', (l: StudyLetter) => void (l.phraseTable[0].sentence = 'p1a1'), /phrase table: "p1a1" is not the id of a sentence of the B1 letter/],
  ])('finds %s', (_what, change, said) => {
    expect(structureProblems(edit(change)).join('\n')).toMatch(said)
  })

  test('has a letter that is too long', () => {
    const long = edit((l) => void (l.sections[0].sentences[0].german += ` ${'Das ist wichtig für mich. '.repeat(10)}`))
    expect(structureProblems(long).join('\n')).toMatch(/words, it needs 100 to 140/)
  })
})

describe('phrase links', () => {
  test('are fine when the key is known, the register fits and the text stands in the sentence', () => {
    expect(linkProblems(exampleLetter, phrases)).toEqual([])
  })

  test.each([
    ['an unknown key', (l: StudyLetter) => void (l.sections[0].sentences[0].phrases![0].phrase = 'gibt-es-nicht'), /p1s1: no exam phrase "gibt-es-nicht"/],
    ['a text that is not in the sentence', (l: StudyLetter) => void (l.sections[0].sentences[0].phrases![0].text = 'Ich bedaure'), /p1s1: "Ich bedaure" is not in the sentence/],
    ['a phrase for the other register', (l: StudyLetter) => void (l.sections[0].sentences[0].phrases![0].phrase = 'beispiel-vorschlagen'), /p1s1: "beispiel-vorschlagen" is for informal letters/],
  ])('finds %s', (_what, change, said) => {
    const problems = linkProblems(edit(change), phrases)
    expect(problems).toHaveLength(1)
    expect(problems[0].message).toMatch(said)
  })

  test('fit any register in a semi-formal letter, and "both" fits every one', () => {
    const semi = edit((l) => void (l.register = 'semi-formal', (l.sections[0].sentences[0].phrases![0].phrase = 'beispiel-vorschlagen')))
    expect(linkProblems(semi, phrases)).toEqual([])
    const informal = edit((l) => void ((l.register = 'informal'), (l.sections[0].sentences[0].phrases = [{ phrase: 'beispiel-danken', text: 'Vielen Dank' }]), (l.closing[0].phrases = [{ phrase: 'beispiel-danken', text: 'Vielen Dank' }])))
    expect(linkProblems(informal, phrases)).toEqual([expect.objectContaining({ id: 'p1s1' })])
  })

  test('are wrong when the text is in the sentence twice, or two links overlap', () => {
    const twice = edit((l) => void (l.sections[1].sentences[0].phrases = [{ phrase: 'beispiel-verschieben', text: 'ich' }]))
    expect(linkProblems(twice, phrases)[0].message).toMatch(/p2s1: "ich" is in the sentence \d+ times/)
    const overlap = edit((l) => void l.sections[0].sentences[0].phrases!.push({ phrase: 'beispiel-verschieben', text: 'muss ich den' }))
    expect(linkProblems(overlap, phrases).map(({ message }) => message)).toEqual([expect.stringMatching(/p1s1: "Leider muss ich" and "muss ich den" overlap/)])
  })

  test('are dropped, and only the wrong ones', () => {
    const letter = edit((l) => void l.sections[0].sentences[0].phrases!.push({ phrase: 'gibt-es-nicht', text: 'Leider' }))
    const dropped = dropLinks(letter, linkProblems(letter, phrases))
    expect(dropped.sections[0].sentences[0].phrases).toEqual([{ phrase: 'beispiel-verschieben', text: 'Leider muss ich' }])
    expect(linkProblems(dropped, phrases)).toEqual([])
    // A sentence left with no link has no list at all.
    const alone = edit((l) => void (l.sections[0].sentences[0].phrases = [{ phrase: 'gibt-es-nicht', text: 'Leider' }]))
    expect(dropLinks(alone, linkProblems(alone, phrases)).sections[0].sentences[0]).not.toHaveProperty('phrases')
  })
})
