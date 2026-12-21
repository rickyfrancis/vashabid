// @vitest-environment node
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { readFolder, writeLetter } from './study-folder'
import { bundleFolder } from './test-support/bundle-folder'
import { exampleLetter } from './test-support/example-letter'

let folder: string
beforeEach(() => {
  folder = bundleFolder()
  writeLetter(folder, exampleLetter)
})
afterEach(() => rmSync(folder, { recursive: true }))

test('reads the letters of the study folder', () => {
  expect(readFolder(folder).letters.map(({ key }) => key)).toEqual(['arzttermin-verschieben'])
  expect(readFolder(folder).problems).toEqual([])
})

test('refuses a letter whose key is not the name of its file', () => {
  renameSync(`${folder}/study/arzttermin-verschieben.json`, `${folder}/study/anders.json`)
  expect(readFolder(folder).problems).toEqual(['study: the letter "arzttermin-verschieben" must be in the file arzttermin-verschieben.json'])
})

test('refuses what the import refuses: a phrase that the bundle does not have, and a letter that breaks a rule of the format', () => {
  const letter = structuredClone(exampleLetter)
  letter.sections[0].sentences[0].phrases = [{ phrase: 'gibt-es-nicht', text: 'Leider muss ich' }]
  writeLetter(folder, letter)
  writeLetter(folder, { ...exampleLetter, key: 'zweiter', order: 2, points: ['eins'] as never })
  const { problems } = readFolder(folder)
  expect(problems).toEqual(expect.arrayContaining([expect.stringMatching(/^study\/arzttermin-verschieben\.json: .*is not an exam phrase of the bundle/), expect.stringMatching(/^study\/zweiter\.json: points /)]))
})

test('refuses a folder whose phrases the import refuses', () => {
  writeFileSync(`${folder}/phrases/kaputt.json`, '[{}]')
  expect(readFolder(folder).problems).toEqual(expect.arrayContaining([expect.stringMatching(/^phrases\/kaputt\.json: /)]))
})

test('skips a report that an earlier version left in the study folder, and says so', () => {
  writeFileSync(`${folder}/study/report.json`, '{}')
  const read = readFolder(folder)
  expect(read.problems).toEqual([])
  expect(read.warnings).toEqual(['study/report.json is a report of an earlier version and is skipped: the report is now at the root of the bundle, study-report.json'])
})

test('does not read what a rewrite keeps outside the letters', () => {
  mkdirSync(`${folder}/study/.rewrites`)
  writeFileSync(`${folder}/study/.rewrites/arzttermin-verschieben.1.json`, '{}')
  expect(readFolder(folder).problems).toEqual([])
})
