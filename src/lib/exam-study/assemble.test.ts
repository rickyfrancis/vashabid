import { expect, test } from 'vitest'

import type { StudyLetter } from '@/features/exam/study-types'
import { a2LetterText, b1LetterText, variantLetterTexts } from './assemble'
import { exampleLetter } from './test-support/example-letter'

const head = 'Sehr geehrte Frau Dr. Arnold,\n\nich habe nächsten Dienstag um 9 Uhr einen Termin bei Ihnen.\n\n'

test('the B1 letter is the greeting, the opening, one paragraph for each point in order, the closing, the sign-off and the signature', () => {
  expect(b1LetterText(exampleLetter)).toBe(
    head +
      'Leider muss ich den Termin verschieben, deshalb schreibe ich Ihnen. Ich hoffe, dass das kein Problem für Sie ist.\n\n' +
      'Am Dienstag schreibe ich in meinem Deutschkurs einen Test, den ich nicht verpassen darf. Der Kurs fängt um halb neun an, und ich kann nicht früher gehen.\n\n' +
      'Ich könnte am Donnerstag oder am Freitag nach 14 Uhr kommen. Wenn das nicht geht, rufe ich Sie an, damit wir einen anderen Tag finden.\n\n' +
      'Außerdem möchte ich fragen, ob ich meine alten Untersuchungsergebnisse mitbringen soll. Ich habe sie zu Hause und kann sie gern kopieren.\n\n' +
      'Vielen Dank für Ihre Hilfe.\n\nMit freundlichen Grüßen\nSamira Haddad',
  )
})

test('the A2 letter has the A2 sentences of each point with the same greeting, opening, closing and sign-off', () => {
  expect(a2LetterText(exampleLetter)).toBe(
    head +
      'Ich kann nicht kommen. Ich möchte einen neuen Termin.\n\nIch habe einen Test. Der Test ist am Dienstag.\n\nIch kann am Donnerstag kommen.\n\nSoll ich Papiere mitbringen?\n\n' +
      'Vielen Dank für Ihre Hilfe.\n\nMit freundlichen Grüßen\nSamira Haddad',
  )
})

test('the points are in the order of the task, whatever the order of the sections', () => {
  const turned: StudyLetter = { ...exampleLetter, sections: [...exampleLetter.sections].reverse() }
  expect(b1LetterText(turned)).toBe(b1LetterText(exampleLetter))
})

test('the variant letters put every variant at its first, and then at its second, option', () => {
  const letters = variantLetterTexts(exampleLetter)!
  expect(letters.first).toContain('Leider muss ich meinen Termin verlegen, deshalb schreibe ich Ihnen.')
  expect(letters.first).toContain('Ich danke Ihnen im Voraus für Ihre Hilfe.')
  expect(letters.second).toContain('Leider muss ich den Termin absagen und neu vereinbaren, deshalb schreibe ich Ihnen.')
  expect(letters.second).toContain('Vielen Dank für Ihre Mühe.')
  // Everything else is as in the B1 letter.
  expect(letters.first.replace('meinen Termin verlegen', 'den Termin verschieben').replace('Ich danke Ihnen im Voraus für Ihre Hilfe.', 'Vielen Dank für Ihre Hilfe.')).toBe(b1LetterText(exampleLetter))
})

test('a variant with one option only is used at its second, too; a letter without variants has no variant letters', () => {
  const [section] = exampleLetter.sections
  const [first, second] = section.sentences
  const one: StudyLetter = {
    ...exampleLetter,
    sections: [{ ...section, sentences: [{ ...first, variants: [{ options: ['Ich muss absagen'], text: 'Leider muss ich den Termin verschieben' }] }, second] }, ...exampleLetter.sections.slice(1)],
  }
  const letters = variantLetterTexts(one)!
  expect(letters.second).toContain('Ich muss absagen, deshalb')
  const without: StudyLetter = { ...exampleLetter, closing: [{ ...exampleLetter.closing[0], variants: undefined }], sections: [{ ...section, sentences: [{ ...first, variants: undefined }, second] }, ...exampleLetter.sections.slice(1)] }
  expect(variantLetterTexts(without)).toBeNull()
})

test('puts an option in as it is written, also when it has the signs that a replacement pattern would act on', () => {
  const [section] = exampleLetter.sections
  const [first, second] = section.sentences
  const dollar: StudyLetter = {
    ...exampleLetter,
    sections: [{ ...section, sentences: [{ ...first, variants: [{ options: ["Ich muss $& absagen, $' $1", 'Anders'], text: 'Leider muss ich den Termin verschieben' }] }, second] }, ...exampleLetter.sections.slice(1)],
  }
  expect(variantLetterTexts(dollar)!.first).toContain("Ich muss $& absagen, $' $1, deshalb")
})

test('fails loudly when a piece of a variant is not in its sentence when its turn comes', () => {
  const [section] = exampleLetter.sections
  const [first, second] = section.sentences
  const lost: StudyLetter = {
    ...exampleLetter,
    sections: [{ ...section, sentences: [{ ...first, variants: [{ options: ['a', 'b'], text: 'Leider muss' }, { options: ['c', 'd'], text: 'Leider muss ich' }] }, second] }, ...exampleLetter.sections.slice(1)],
  }
  expect(() => variantLetterTexts(lost)).toThrow(/p1s1: the variant text "Leider muss ich" is not in the sentence/)
})

test('finds every variant in the sentence as it was written, so an option may say what a later variant replaces', () => {
  const [section] = exampleLetter.sections
  const [first, second] = section.sentences
  const sentence = { ...first, phrases: undefined, german: 'Leider kann ich nicht, aber ich komme später.', variants: [{ options: ['Schade, aber', 'Leider aber'], text: 'Leider' }, { options: ['jedoch', 'doch'], text: 'aber' }] }
  const letters = variantLetterTexts({ ...exampleLetter, sections: [{ ...section, sentences: [sentence, second] }, ...exampleLetter.sections.slice(1)] })!
  expect(letters.first).toContain('Schade, aber kann ich nicht, jedoch ich komme später.')
  expect(letters.second).toContain('Leider aber kann ich nicht, doch ich komme später.')
})
