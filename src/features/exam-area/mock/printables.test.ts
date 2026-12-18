import { describe, expect, test } from 'vitest'

import { answerSheetHtml, keyHtml, letterHtml, questionsHtml, type PrintForm, type PrintLabels } from './printables'

const labels: PrintLabels = {
  aiGrade: 'Grade by AI',
  answerSheet: 'Answer sheet',
  key: 'Answer key',
  letter: 'The letter',
  letterLines: 'Your letter (Schreiben)',
  name: 'Name',
  points: 'Points',
  questions: 'Questions',
  ratingSheet: 'Rating sheet',
  recordingsOnScreen: 'The recordings play on screen.',
  task: 'Task',
  taskChoice: 'Task A or B',
  total: 'Total',
  why: 'Why',
}

const form: PrintForm = {
  form: { number: 99, title: 'Übungssatz <99>' },
  hasLetter: true,
  questions: true,
  items: [
    { choices: ['a', 'b', 'c'], number: 1, part: 'hoeren-1' },
    { choices: ['richtig', 'falsch'], number: 21, part: 'lesen-1' },
  ],
  key: [
    { explanation: { english: 'She says: tomorrow.', german: 'Sie sagt: morgen.' }, number: 1, right: 'b' },
    { explanation: { english: 'It says so.', german: 'Steht im Text.' }, number: 21, right: 'richtig' },
  ],
  tasks: [
    { items: [{ number: 1, options: ['Heute.', 'Morgen.', 'Nie.'], prompt: 'Wann?' }], letter: null, part: 'hoeren-1', situation: null, statements: [], texts: [] },
    { items: [{ number: 21, options: [], prompt: 'Der Kurs ist am Montag.' }], letter: null, part: 'lesen-1', situation: null, statements: [], texts: [{ body: 'Der Kurs ist am Montag & Dienstag.', heading: 'Kurse' }] },
    { items: [], letter: 'A', part: 'schreiben', situation: 'Sie sind krank.', statements: [], texts: [], points: ['Grund', 'Termin'] },
  ],
}

describe('the files of a form to print (#151)', () => {
  test('the answer sheet: a box for each mark of each item, lines for the letter, a place for a name left empty', () => {
    const html = answerSheetHtml(form, labels, 'en')
    expect(html).toMatch(/^<!DOCTYPE html>/)
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('Übungssatz &lt;99&gt;')
    // 3 and 2 marks, and task A or B.
    expect(html.match(/class="box"/g)).toHaveLength(7)
    expect(html).toContain('richtig')
    expect(html.match(/class="line"/g)?.length).toBeGreaterThanOrEqual(15)
    expect(html).toContain('Name')
    expect(html).not.toMatch(/Morgen|Sie sagt/)
  })

  test('the questions: the tasks in German, with nothing of the answers', () => {
    const html = questionsHtml(form, labels, 'bn')
    expect(html).toContain('<html lang="bn">')
    expect(html).toContain('lang="de"')
    expect(html).toContain('Der Kurs ist am Montag &amp; Dienstag.')
    expect(html).toContain('Sie sind krank.')
    expect(html).toContain('The recordings play on screen.')
    expect(html).not.toMatch(/Sie sagt|Steht im Text|Answer key/)
  })

  test('the answer key: right answers and why, apart from the questions', () => {
    const html = keyHtml(form, labels, 'en')
    expect(html).toContain('Sie sagt: morgen.')
    expect(html).toContain('<td>1</td><td><strong lang="de">b</strong></td>')
    expect(html).not.toContain('Der Kurs ist am Montag &amp; Dienstag.')
  })

  test("the letter for a person to rate: the task, the letter and an empty rating sheet; the AI's grade only if asked, no name unless given", () => {
    const letter = { aiGrade: { criteria: { communication: 4, correctness: 3, task: 5, vocabulary: 4 }, points: 16 }, task: form.tasks[2], text: 'Sehr geehrte Damen und Herren,\n\nich bin krank.' }
    const plain = letterHtml({ ...letter, aiGrade: null }, null, labels, 'en')
    expect(plain).toContain('ich bin krank.')
    expect(plain).toContain('<td lang="de">Korrektheit</td>')
    expect(plain).not.toContain('Grade by AI')
    expect(plain).not.toMatch(/Name:/)

    const withGrade = letterHtml(letter, 'Learner 7', labels, 'en')
    expect(withGrade).toContain('Grade by AI')
    expect(withGrade).toContain('16')
    expect(withGrade).toContain('Name: Learner 7')
  })
})
