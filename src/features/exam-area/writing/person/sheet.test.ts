// @vitest-environment node
import { createTranslator } from 'next-intl'
import { describe, expect, test } from 'vitest'

import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { gradeOf, type Verdict } from '../grade'
import type { LetterSheet } from '../types'
import { sheetHtml, sheetText, type Words } from './sheet'

const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: 'Why.', german: 'Warum.' } })
const sheet: LetterSheet = {
  grade: gradeOf({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') } as Verdict),
  task: { points: ['Grund für Ihr Schreiben', 'Wie lange Sie fehlen', 'Was Sie üben können', 'Frage nach dem Material'], situation: 'Sie besuchen einen Nähkurs. Schreiben Sie an Frau Lorenz.' },
  text: 'Liebe Frau Lorenz,\n\nich kann nicht kommen, weil ich bin krank. <script>alert(1)</script> & Co.',
}
const words = (locale: 'bn' | 'en') =>
  createTranslator({ locale, messages: locale === 'en' ? enMessages : bnMessages, namespace: 'ExamWriting' }) as unknown as Words

describe('the sheet for a person (#157)', () => {
  test('has the task, the letter and an empty rating sheet with the four official criteria and their levels', () => {
    const page = sheetHtml(sheet, { grade: false, lang: 'en', name: null, words: words('en') })
    expect(page).toMatch(/^<!DOCTYPE html>/)
    expect(page).toContain('Sie besuchen einen Nähkurs. Schreiben Sie an Frau Lorenz.')
    for (const point of sheet.task.points) expect(page).toContain(point)
    expect(page).toContain('Liebe Frau Lorenz,')
    for (const criterion of ['Aufgabenbewältigung', 'Kommunikative Gestaltung', 'Korrektheit', 'Wortschatz']) expect(page).toContain(criterion)
    for (const level of ['B1, clearly', 'A2, clearly', 'A1', 'not reached']) expect(page).toContain(level)
    expect(page).toMatch(/Teacher[\s\S]*Examiner[\s\S]*Other/)
    expect(page).toContain('@media print')
    expect(page).toContain('lang="de"')
  })

  test('shows what was written as text, never as markup', () => {
    const page = sheetHtml(sheet, { grade: false, lang: 'en', name: '<b>Ada</b>', words: words('en') })
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co.')
    expect(page).toContain('&lt;b&gt;Ada&lt;/b&gt;')
  })

  test("has the AI's grade only if the learner ticks it, and the learner's name only if they add it", () => {
    const plain = sheetHtml(sheet, { grade: false, lang: 'en', name: null, words: words('en') })
    expect(plain).not.toMatch(/practice estimate/i)
    expect(plain).not.toMatch(/14 of 20/)
    expect(plain).not.toMatch(/Name/)
    const full = sheetHtml(sheet, { grade: true, lang: 'en', name: 'Ada', words: words('en') })
    expect(full).toMatch(/practice estimate/i)
    expect(full).toContain('14 of 20')
    expect(full).toContain('Ada')
  })

  test('copies as plain text, in Bangla too', () => {
    const text = sheetText(sheet, { grade: false, name: null, words: words('en') })
    expect(text).toContain('Sie besuchen einen Nähkurs.')
    expect(text).toContain('<script>alert(1)</script> & Co.')
    expect(text).toMatch(/Aufgabenbewältigung.*\/ 5/)
    expect(text).not.toMatch(/14 of 20/)
    expect(sheetText(sheet, { grade: true, name: 'Ada', words: words('bn') })).toMatch(/Ada[\s\S]*Aufgabenbewältigung[\s\S]*AI/)
  })
})
