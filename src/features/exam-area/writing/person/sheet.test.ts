// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { gradeOf, type Verdict } from '../grade'
import type { LetterSheet } from '../types'
import { sheetHtml, sheetText } from './sheet'

const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: 'Why.', german: 'Warum.' } })
const sheet: LetterSheet = {
  grade: gradeOf({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') } as Verdict),
  task: { points: ['Grund für Ihr Schreiben', 'Wie lange Sie fehlen', 'Was Sie üben können', 'Frage nach dem Material'], situation: 'Sie besuchen einen Nähkurs. Schreiben Sie an Frau Lorenz.' },
  text: 'Liebe Frau Lorenz,\n\nich kann nicht kommen, weil ich bin krank. <script>alert(1)</script> & Co.',
}
const hint = 'To print it, use the print command of your browser.'
const rows = (page: string) => [...page.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => row)

describe('the sheet for a person (#157)', () => {
  test('has the task, the letter and an empty rating table with the four official criteria and their levels, in German', () => {
    const page = sheetHtml(sheet, { grade: false, hint, lang: 'en' })
    expect(page).toMatch(/^<!DOCTYPE html>\n<html lang="de">/)
    expect(page).toContain('<title>Ein Brief zur Bewertung</title>')
    expect(page).toContain('Sie besuchen einen Nähkurs. Schreiben Sie an Frau Lorenz.')
    for (const point of sheet.task.points) expect(page).toContain(point)
    expect(page).toContain('Liebe Frau Lorenz,')
    expect(page).toMatch(/Bitte bewerten Sie ihn nach den vier Kriterien/)
    for (const criterion of ['Aufgabenbewältigung', 'Kommunikative Gestaltung', 'Korrektheit', 'Wortschatz']) expect(page).toContain(criterion)
    expect(page).toMatch(/Lehrkraft[\s\S]*Prüferin oder Prüfer[\s\S]*Andere Person/)
    expect(page).toContain('Gesamt: ____ von 20 Punkten')
    expect(page).toContain('@media print')
    // The hint around the sheet is in the learner's language, and not printed.
    expect(page).toContain(`<p class="hint" lang="en">${hint}</p>`)
  })

  test('names each level in its column header, and its boxes say which they are (review 1)', () => {
    const [head, task] = rows(sheetHtml(sheet, { grade: false, hint, lang: 'en' }))
    expect([...head.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map(([, text]) => text)).toEqual([
      'Kriterium', 'B1, deutlich (5)', 'B1 (4)', 'A2, deutlich (3)', 'A2 (2)', 'A1 (1)', 'nicht erreicht (0)', 'Anmerkung',
    ])
    expect(task).toContain('aria-label="Aufgabenbewältigung: B1, deutlich (5)"')
    expect(task).not.toMatch(/<td>[^<]*B1, deutlich/)
  })

  test('has a box for a name on the page, which is never filled in by the server (review 1)', () => {
    const page = sheetHtml(sheet, { grade: false, hint, lang: 'bn' })
    expect(page).toMatch(/<label>Name \(wenn gewünscht\): <input autocomplete="off" type="text"><\/label>/)
    expect(page).not.toMatch(/value=/)
  })

  test('shows what was written as text, never as markup', () => {
    const page = sheetHtml(sheet, { grade: false, hint: '<b>Hinweis</b>', lang: 'en' })
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co.')
    expect(page).toContain('&lt;b&gt;Hinweis&lt;/b&gt;')
  })

  test("has the AI's grade only if the learner ticks it", () => {
    const plain = sheetHtml(sheet, { grade: false, hint, lang: 'en' })
    expect(plain).not.toMatch(/Übungsschätzung/)
    expect(plain).not.toMatch(/14 von 20/)
    const full = sheetHtml(sheet, { grade: true, hint, lang: 'en' })
    expect(full).toMatch(/Bewertung durch eine KI: eine Übungsschätzung, kein Prüfungsergebnis/)
    expect(full).toContain('14 von 20 Punkten')
  })

  test('copies as plain text, in German', () => {
    const text = sheetText(sheet, { grade: false })
    expect(text).toMatch(/^Ein Brief zur Bewertung\n/)
    expect(text).toContain('Sie besuchen einen Nähkurs.')
    expect(text).toContain('<script>alert(1)</script> & Co.')
    expect(text).toMatch(/Aufgabenbewältigung: __ \/ 5/)
    expect(text).toMatch(/5 = B1, deutlich/)
    expect(text).not.toMatch(/14 von 20/)
    expect(sheetText(sheet, { grade: true })).toMatch(/Übungsschätzung[\s\S]*Aufgabenbewältigung: 5 \/ 5/)
  })
})
