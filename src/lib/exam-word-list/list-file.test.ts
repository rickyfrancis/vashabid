// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { exampleListFile, formatListFindings, hasListErrors, readExamWordList } from './list-file'

let directory: string
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'exam-word-list-'))
})
afterEach(() => rmSync(directory, { force: true, recursive: true }))

/** A list file with these lines, the header first. */
function listFile(...lines: string[]): string {
  const file = path.join(directory, 'list.csv')
  writeFileSync(file, ['lemma,wordType,topics,word', ...lines].join('\n'))
  return file
}

const problems = (file: string) =>
  readExamWordList(file).findings.map(({ field, line, message }) => ({ field, line, message }))

test('reads each entry with its lemma, word type, exam topics and the word that settles a doubt', () => {
  const list = readExamWordList(
    listFile('# Wohnen', 'Miete,noun,wohnen', '', 'erfahren,verb,arbeit;medien,erfahren-verb', 'ab,preposition,'),
  )
  expect(list.findings).toEqual([])
  expect(list.entries).toEqual([
    { importKey: 'Miete|noun', lemma: 'Miete', line: 3, topics: ['wohnen'], word: null, wordType: 'noun' },
    {
      importKey: 'erfahren|verb',
      lemma: 'erfahren',
      line: 5,
      topics: ['arbeit', 'medien'],
      word: 'erfahren-verb',
      wordType: 'verb',
    },
    { importKey: 'ab|preposition', lemma: 'ab', line: 6, topics: [], word: null, wordType: 'preposition' },
  ])
})

test('reads a lemma as Wörter writes it, composed (NFC), however the file wrote it', () => {
  const decomposed = 'Ma\u0308dchen'
  expect(decomposed).not.toBe('Mädchen')
  const list = readExamWordList(listFile(`${decomposed},noun,person`, 'Mädchen,noun,kinder'))

  expect(list.findings).toEqual([{ field: 'lemma', line: 3, message: 'Mädchen (noun) is already on line 2' }])
  expect(list.entries).toEqual([
    { importKey: 'Mädchen|noun', lemma: 'Mädchen', line: 2, topics: ['person'], word: null, wordType: 'noun' },
  ])
})

test('names the line and the field of each mistake', () => {
  expect(
    problems(
      listFile(
        'Miete,nomen,wohnen',
        ',verb,arbeit',
        'Arzt,noun,gesundheit;doktor',
        'Arzt,noun,gesundheit;gesundheit',
        'der Termin,noun,aemter',
        'Konto,noun,banken,Konto Bank',
        'Bank,noun',
        'Bank,noun,banken,bank,more',
        '"Ticket",noun,mobilitaet',
        'Miete,noun,wohnen',
        'Miete,noun,banken',
      ),
    ),
  ).toEqual([
    { field: 'wordType', line: 2, message: 'is "nomen", not one of noun, verb, adjective, adverb, preposition, conjunction, interjection, pronoun, numeral, article-determiner, preposition-contraction, particle' },
    { field: 'lemma', line: 3, message: 'is empty' },
    { field: 'topics', line: 4, message: 'has "doktor", not one of aemter, arbeit, arbeitssuche, ausbildung, banken, einkaufen, freizeit, gesundheit, kinder, medien, mobilitaet, person, unterricht, wohnen' },
    { field: 'topics', line: 5, message: 'has "gesundheit" twice' },
    { field: 'lemma', line: 6, message: 'is "der Termin": write a noun without its article' },
    { field: 'word', line: 7, message: 'is "Konto Bank", not a slug: lower-case letters, digits and hyphens' },
    { field: undefined, line: 8, message: 'has 2 fields: lemma, wordType, topics and, if needed, word' },
    { field: undefined, line: 9, message: 'has 5 fields: lemma, wordType, topics and, if needed, word' },
    { field: undefined, line: 10, message: 'holds a quotation mark: the file has no quoting, write the values as they are' },
    { field: 'lemma', line: 12, message: 'Miete (noun) is already on line 11' },
  ])
})

test('a file must begin with its header and hold entries', () => {
  const file = path.join(directory, 'list.csv')
  writeFileSync(file, 'Miete,noun,wohnen\n')
  expect(problems(file)).toEqual([{ field: undefined, line: 1, message: 'must be the header "lemma,wordType,topics,word"' }])
  expect(problems(listFile('# nothing yet'))).toEqual([{ field: undefined, line: 1, message: 'the file holds no entries' }])
  expect(() => readExamWordList(path.join(directory, 'none.csv'))).toThrow(/There is no file/)
})

test('the findings are printed by line, then how many', () => {
  const list = readExamWordList(listFile('Miete,nomen,wohnen', 'Arzt,noun,gesundheit'))
  expect(hasListErrors(list)).toBe(true)
  expect(formatListFindings(list)).toBe(
    'line 2: error: wordType is "nomen", not one of noun, verb, adjective, adverb, preposition, conjunction, interjection, pronoun, numeral, article-determiner, preposition-contraction, particle\n' +
      '1 list entries read: 1 errors.',
  )
})

test('the example in the repository is a correct list', () => {
  const list = readExamWordList(exampleListFile)
  expect(list.findings).toEqual([])
  expect(list.entries.length).toBeGreaterThan(10)
})
