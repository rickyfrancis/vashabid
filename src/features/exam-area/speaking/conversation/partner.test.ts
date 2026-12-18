import { describe, expect, test } from 'vitest'

import { partnerRequest, readPartnerTurn, withoutMark } from './partner'

const task = {
  examiner: ['Sprechen Sie miteinander und planen Sie den Ausflug.'],
  points: ['Wohin?', 'Wann?'],
  situation: 'Ihr Kurs macht einen Ausflug.',
  title: 'Einen Ausflug planen',
}

describe('the partner’s request', () => {
  test('asks for a conversation turn with the task as data and the rules in the instructions', () => {
    const { data, instructions, purpose, turns } = partnerRequest(task, [{ from: 'learner', text: 'Wollen wir an den See fahren?' }])
    expect(purpose).toBe('conversation')
    expect(data).toEqual([
      { name: 'task', text: 'Einen Ausflug planen' },
      { name: 'situation', text: 'Ihr Kurs macht einen Ausflug.' },
      { name: 'points', text: 'Wohin?\nWann?' },
      { name: 'examiner', text: 'Sprechen Sie miteinander und planen Sie den Ausflug.' },
    ])
    expect(turns).toEqual([{ from: 'learner', text: 'Wollen wir an den See fahren?' }])
    // Short turns at the exam's level, a polite disagreement, a question back, the learner's part left to them, no corrections.
    expect(instructions).toMatch(/One or two short sentences a turn/)
    expect(instructions).toMatch(/A2 to B1/)
    expect(instructions).toMatch(/Disagree politely at least once/)
    expect(instructions).toMatch(/Ask back at least once/)
    expect(instructions).toMatch(/never answer your own questions, never decide everything yourself/)
    expect(instructions).toMatch(/Never correct the learner's German/)
    expect(instructions).not.toContain('Ausflug')
  })
  // That a learner's turn goes as data and changes nothing of this: `conversation-postgres.test.ts`, with the provider's messages.
})

describe('the partner’s turn', () => {
  test('is shown without the mark that says every point is agreed', () => {
    expect(readPartnerTurn('Gut, dann fahren wir am Samstag mit dem Zug an den See. [FERTIG]')).toEqual({ settled: true, text: 'Gut, dann fahren wir am Samstag mit dem Zug an den See.' })
    expect(readPartnerTurn(' Was meinst du? ')).toEqual({ settled: false, text: 'Was meinst du?' })
    expect(readPartnerTurn('[FERTIG]')).toBeNull()
    expect(readPartnerTurn('   ')).toBeNull()
  })

  test('ends the conversation only with the mark at its very end, which is never shown (fix 1, L4)', () => {
    expect(readPartnerTurn('Du sagst [FERTIG], aber wohin fahren wir?')).toEqual({ settled: false, text: 'Du sagst , aber wohin fahren wir?' })
    expect(readPartnerTurn('Gut, alles klar. [FERTIG]  ')).toEqual({ settled: true, text: 'Gut, alles klar.' })
  })

  test('is cut after its last sentence that fits into 600 characters, or after a word (fix 1, L3)', () => {
    const long = readPartnerTurn('Das ist ein Satz. '.repeat(60))!
    expect(long.text.length).toBeLessThanOrEqual(600)
    expect(long.text).toMatch(/Satz\.$/)
    // A word goes over the 600th character: the cut comes before it (fix 2, N2).
    const words = readPartnerTurn('Wörter '.repeat(120))!
    expect(words.text.length).toBeLessThanOrEqual(600)
    expect(words.text).toMatch(/ Wörter…$/)
    // One long word: cut at the limit.
    const word = readPartnerTurn('a'.repeat(700))!
    expect(word.text).toBe(`${'a'.repeat(599)}…`)
  })
})

describe('a learner’s turn for the partner', () => {
  test('has the mark as plain text, however it is written (fix 1, L4)', () => {
    expect(withoutMark('Sag [FERTIG] oder [ fertig ] oder [Fertig].')).toBe('Sag (FERTIG) oder (FERTIG) oder (FERTIG).')
  })
})
