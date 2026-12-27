import { describe, expect, test } from 'vitest'

import type { StudyLetter } from '@/features/exam/study-types'
import { checkStudyLetter } from '@/lib/exam-import/study-schema'
import { dropLinks, linkProblems, structureProblems } from './check'
import { finishLetter, phraseTableIds } from './finish'
import { exampleDraft, exampleLetter, examplePhrases } from './test-support/example-letter'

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
    ['a point twice and one missing', (l: StudyLetter) => void (l.sections[3].point = 3), /sections\[3\]\.point: must be 4/],
    ['three sections', (l: StudyLetter) => void l.sections.pop(), /sections: must hold 4 sections/],
    ['one sentence in a point', (l: StudyLetter) => void l.sections[0].sentences.pop(), /sections\[0\]\.sentences: must hold 2 to 3 sentences/],
    ['four sentences in a point', (l: StudyLetter) => void l.sections[0].sentences.push(structuredClone(l.sections[0].sentences[0]), structuredClone(l.sections[0].sentences[0])), /sections\[0\]\.sentences: must hold 2 to 3 sentences/],
    ['no A2 sentence in a point', (l: StudyLetter) => void (l.sections[1].a2 = []), /sections\[1\]\.a2: must hold 1 to 2 sentences/],
    ['a letter that is too short', (l: StudyLetter) => void l.sections.forEach((section) => (section.sentences[0].german = 'Ich komme nicht.')), /words, it needs 100 to 140/],
    ['a variant text that is in its sentence twice', (l: StudyLetter) => void (l.sections[1].sentences[0].variants = [{ options: ['ein Test', 'eine Prüfung'], text: 'ich' }]), /sections\[1\]\.sentences\[0\]\.variants\[0\]\.text: stands \d+ times/],
    ['variants whose texts overlap', (l: StudyLetter) => void (l.sections[0].sentences[0].variants!.push({ options: ['Ich muss', 'Ich werde'], text: 'ich den Termin' })), /variants\[1\]\.text: overlaps "den Termin verschieben"/],
    ['an id used twice', (l: StudyLetter) => void (l.closing[0].id = 'o1'), /closing\[0\]\.id: repeats the sentence id "o1"/],
    ['a variant whose text is not in the sentence', (l: StudyLetter) => void (l.closing[0].variants![0].text = 'Danke schön'), /closing\[0\]\.variants\[0\]\.text: is not in the sentence/],
    ['a phrase table entry that is no sentence id of the B1 letter', (l: StudyLetter) => void (l.phraseTable[0].sentence = 'p1a1'), /phrase table: "p1a1" is not the id of a sentence of the B1 letter/],
  ])('finds %s', (_what, change, said) => {
    expect(structureProblems(edit(change)).join('\n')).toMatch(said)
  })

  test('has a letter that is too long', () => {
    const long = edit((l) => void (l.sections[0].sentences[0].german += ` ${'Das ist wichtig für mich. '.repeat(10)}`))
    expect(structureProblems(long).join('\n')).toMatch(/words, it needs 100 to 140/)
  })
})

describe('the format of the bundle', () => {
  test('is what the example letter of the tests keeps to', () => {
    expect(checkStudyLetter(exampleLetter)).not.toHaveProperty('problems')
  })

  test('is what a finished letter keeps to: no empty lists, and nothing that the format does not know', () => {
    const draft = exampleDraft()
    draft.opening[0].phrases = []
    draft.opening[0].variants = []
    const { points, register, situation, title, topic } = draft
    const candidate = { points, recipient: 'Frau Dr. Arnold', register, situation, title, topic }
    const { letter } = phraseTableIds(finishLetter(draft, candidate, { existingKeys: [], order: 1 }))
    expect(checkStudyLetter(letter)).not.toHaveProperty('problems')
  })

  test('has a phrase and a variant of one sentence apart: the link that overlaps a variant is dropped', () => {
    const overlapping = edit((l) => void (l.sections[0].sentences[0].phrases = [{ phrase: 'beispiel-verschieben', text: 'muss ich den Termin' }]))
    const links = linkProblems(overlapping, phrases)
    expect(links.map(({ message }) => message)).toEqual([expect.stringMatching(/p1s1: "muss ich den Termin" overlaps the variant/)])
    expect(structureProblems(dropLinks(overlapping, links))).toEqual([])
  })
})

describe('a phrase link that the format cannot read', () => {
  test('does not stop the rules of the whole letter from being checked', () => {
    const broken = edit((l) => void ((l.sections[0].sentences[0].phrases = [{ phrase: 'Not A Key', text: 'Leider muss ich' }]), (l.closing[0].id = 'o1')))
    expect(structureProblems(broken).join('\n')).toMatch(/repeats the sentence id "o1"/)
    expect(linkProblems(broken, phrases).map(({ message }) => message)).toEqual([expect.stringMatching(/no exam phrase "Not A Key"/)])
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
    const informal = edit((l) => void ((l.register = 'informal'), (l.sections[0].sentences[0].phrases = [{ phrase: 'beispiel-danken', text: 'Vielen Dank' }]), (l.closing[0].phrases = [{ phrase: 'beispiel-danken', text: 'Vielen Dank' }]), delete l.closing[0].variants))
    expect(linkProblems(informal, phrases)).toEqual([expect.objectContaining({ id: 'p1s1' })])
  })

  test('are wrong when the text is in the sentence twice, or two links overlap', () => {
    const twice = edit((l) => void (l.sections[1].sentences[0].phrases = [{ phrase: 'beispiel-verschieben', text: 'ich' }]))
    expect(linkProblems(twice, phrases)[0].message).toMatch(/p2s1: "ich" is in the sentence \d+ times/)
    const overlap = edit((l) => void l.sections[0].sentences[0].phrases!.push({ phrase: 'beispiel-verschieben', text: 'muss ich' }))
    expect(linkProblems(overlap, phrases).map(({ message }) => message)).toEqual([expect.stringMatching(/p1s1: "Leider muss ich" and "muss ich" overlap/)])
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

describe('after a greeting that ends with a comma', () => {
  const opening = (german: string, greeting = 'Sehr geehrte Frau Dr. Arnold,') =>
    edit((l) => void ((l.greeting.german = greeting), (l.opening[0].german = german), (l.opening[0].variants = undefined), (l.opening[0].phrases = undefined)))
  const rest = 'habe nächsten Dienstag um 9 Uhr einen Termin bei Ihnen.'

  test('a letter that goes on with "Ich" fails, and passes once it goes on with "ich"', () => {
    expect(structureProblems(opening(`Ich ${rest}`))).toEqual([expect.stringContaining('opening: "Ich" follows the comma of the greeting: write "ich"')])
    expect(structureProblems(opening(`ich ${rest}`))).toEqual([])
  })

  test.each(['Wir', 'Vielen', 'Leider', 'Heute', 'Gestern', 'Seit', 'Mein', 'Meine', 'Morgen', 'Herzlichen'])('"%s" is no noun and takes a small letter', (word) => {
    expect(structureProblems(opening(`${word} ${rest}`)).join('\n')).toContain(`write "${word.toLowerCase()}"`)
  })

  test.each(['Sie', 'Ihnen', 'Ihr', 'Ihre', 'Frau', 'Dienstag', 'Du'])('"%s" may keep its capital', (word) => {
    expect(structureProblems(opening(`${word} ${rest}`))).toEqual([])
  })

  test('where the greeting ends otherwise, a capital starts a new sentence', () => {
    expect(structureProblems(opening(`Ich ${rest}`, 'Hallo Frau Arnold!'))).toEqual([])
  })

  const variants = (options: string[], text = 'ich habe') => edit((l) => void (l.opening[0].variants = [{ options, text }]))

  test('a variant of the first words goes on with a small letter too', () => {
    expect(structureProblems(variants(['ich hätte', 'Ich besitze']))).toEqual([expect.stringContaining('opening variant: "Ich" follows the comma of the greeting: write "ich"')])
    expect(structureProblems(variants(['ich hätte', 'mir gehört']))).toEqual([])
  })

  test('a variant later in the sentence is not at its start', () => {
    expect(structureProblems(variants(['Ich-Termin', 'Heute-Termin'], 'einen Termin'))).toEqual([])
  })

  test('a phrase or variant copied with the capital no longer matches, and is found', () => {
    const letter = edit((l) => void (l.opening[0].phrases = [{ phrase: 'beispiel-verschieben', text: 'Ich habe' }]))
    expect(linkProblems(letter, phrases).map(({ message }) => message)).toContainEqual(expect.stringContaining('"Ich habe" is not in the sentence'))
    expect(structureProblems(variants(['ich hätte', 'mir gehört'], 'Ich habe')).join('\n')).toMatch(/opening\[0\]\.variants\[0\]\.text: is not in the sentence/)
  })
})
