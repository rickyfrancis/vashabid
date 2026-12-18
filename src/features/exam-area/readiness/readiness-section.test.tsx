import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { FrequentMistakes } from './mistakes'
import { readiness, type Evidence } from './readiness'
import { ReadinessSection } from './readiness-section'

const letter = (day: string, points: number, first = true): Evidence => ({ area: 'schreiben', day, first, kind: 'letter', max: 20, points })
const evidence: Evidence[] = [letter('2026-06-01', 10), letter('2026-06-02', 12), letter('2026-06-12', 14), letter('2026-06-13', 16), letter('2026-06-14', 20, false)]
const areas = readiness(evidence, { areas: ['hoeren', 'lesen', 'schreiben', 'sprechen'], today: '2026-06-15' })
const noMistakes: FrequentMistakes = { kinds: [], topics: [] }

const show = (mistakes = noMistakes, locale: 'bn' | 'en' = 'en', shown = areas) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ReadinessSection areas={shown} mistakes={mistakes} />
    </NextIntlClientProvider>,
  )

describe('readiness on Results (#161)', () => {
  test('one card per area, with its German name; never a number for all', () => {
    show()
    const section = screen.getByRole('region', { name: 'How ready you are' })
    const cards = within(section).getAllByRole('region')
    expect(cards.map((card) => card.getAttribute('aria-label') ?? card.textContent?.split('\n')[0])).toHaveLength(4)
    for (const german of ['Hören', 'Lesen', 'Schreiben', 'Sprechen']) expect(within(section).getAllByText(german, { exact: false })[0].closest('[lang="de"]')).not.toBeNull()
  })

  test('an area with too little evidence says so, with its rule, and guesses nothing', () => {
    show()
    const hoeren = screen.getByRole('region', { name: /Listening/ })
    expect(within(hoeren).getByText('Not enough data yet.')).toBeVisible()
    expect(within(hoeren).getByText(/at least 20 items/)).toBeVisible()
    expect(within(hoeren).queryByText(/to B1/)).toBeNull()
  })

  test('the rule names what counts: mock exams and papers for Writing and Speaking; papers not for Listening and Reading, and why', () => {
    show()
    const paragraph = (text: RegExp) => (_: string, element: Element | null) => element?.tagName === 'P' && text.test(element.textContent ?? '')
    const rule = within(screen.getByRole('region', { name: /Listening/ })).getByText(paragraph(/Practice exams on paper do not count here: they give Hören and Lesen as one sum\./))
    expect(rule.querySelector('[lang="de"]')).toHaveTextContent('Hören')
    expect(within(screen.getByRole('region', { name: /Speaking/ })).getByText('Readiness needs at least 3 results: graded spoken parts, mock exams or practice exams on paper.')).toBeVisible()
    show(noMistakes, 'bn', readiness([], { areas: ['schreiben'], today: '2026-06-15' }))
    expect(screen.getByText(/মক পরীক্ষা বা কাগজে দেওয়া অনুশীলন পরীক্ষা/)).toBeVisible()
  })

  test('an area with enough: the latest level, the points, the gap to B1, the change since last week', () => {
    show()
    const schreiben = screen.getByRole('region', { name: /Writing/ })
    // The newest two letters: 14 and 16, so 15 of 20, the line of B1.
    expect(within(schreiben).getByText('Latest level: B1')).toBeVisible()
    expect(within(schreiben).getByText('15 of 20')).toBeVisible()
    expect(within(schreiben).getByText('B1 reached.')).toBeVisible()
    expect(within(schreiben).getByText('+4 since last week')).toBeVisible()
    expect(within(schreiben).getByText('A2 from 7, B1 from 15.')).toBeVisible()
  })

  test('the gap to B1 below it', () => {
    show(noMistakes, 'en', readiness([letter('2026-06-01', 10), letter('2026-06-02', 12)], { areas: ['schreiben'], today: '2026-06-15' }))
    const schreiben = screen.getByRole('region', { name: /Writing/ })
    expect(within(schreiben).getByText('Latest level: A2')).toBeVisible()
    expect(within(schreiben).getByText('4 points to B1')).toBeVisible()
  })

  test('the results over time, a repeat marked as such', () => {
    show()
    const schreiben = screen.getByRole('region', { name: /Writing/ })
    const rows = within(within(schreiben).getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(5)
    expect(rows[4]).toHaveTextContent(/Repeat, not counted/)
  })

  test('frequent mistakes link to the grammar topic and name the mistake cards', () => {
    show({
      kinds: [{ area: 'sprechen', criterion: 'fluency', times: 3 }],
      topics: [{ cards: 2, sources: ['letter', 'item'], times: 4, topic: { name: 'Perfekt', slug: 'perfect' } }],
    })
    const mistakes = screen.getByRole('region', { name: 'Mistakes that come back' })
    expect(within(mistakes).getByRole('link', { name: /Perfekt/ })).toHaveAttribute('href', '/en/grammar/perfect#exercises')
    expect(within(mistakes).getByText(/4 times, in letters and items/)).toBeVisible()
    expect(within(mistakes).getByRole('link', { name: '2 mistake cards' })).toHaveAttribute('href', '/en/review')
    expect(within(mistakes).getByText('Flüssigkeit')).toHaveAttribute('lang', 'de')
  })

  test('in Bangla, with the German exam terms kept', () => {
    show(noMistakes, 'bn')
    const section = screen.getByRole('region', { name: 'আপনি কতটা প্রস্তুত' })
    expect(within(section).getAllByText('Schreiben')[0]).toHaveAttribute('lang', 'de')
    expect(within(section).getAllByText('এখনো যথেষ্ট তথ্য নেই।').length).toBeGreaterThan(0)
  })
})
