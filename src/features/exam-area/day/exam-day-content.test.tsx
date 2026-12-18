import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ExamDayContent } from './exam-day-content'
import type { DayPhrase } from './phrases-constants'

const { actions } = vi.hoisted(() => ({ actions: { saveDayPhrases: vi.fn() } }))
vi.mock('./actions', () => actions)

const all: DayPhrase[] = [
  { english: 'Unfortunately I have to …', german: 'Leider muss ich …', id: 1 },
  { english: 'I would like to …', german: 'Ich möchte …', id: 2 },
  { english: 'Could you please …', german: 'Könnten Sie bitte …', id: 3 },
]
const show = (locale: 'bn' | 'en' = 'en', chosen = all.slice(0, 2), examDate: null | string = '2026-06-20') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ExamDayContent examDate={examDate} phrases={{ all, chosen }} />
    </NextIntlClientProvider>,
  )

beforeEach(() => actions.saveDayPhrases.mockReset().mockResolvedValue(true))

describe('the exam day page (#161)', () => {
  test('what to bring, the order of the day with the times of each part, the rules in the room and what is allowed', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Exam day' })).toBeVisible()
    expect(screen.getByText(/June 20, 2026/)).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'What to bring' })).getByText(/photo ID/)).toBeVisible()
    const order = within(screen.getByRole('region', { name: 'The order of the day' }))
    const parts = order.getAllByRole('listitem')
    expect(parts.map((part) => part.textContent)).toEqual(['Hören: about 25 minutes', 'Lesen: 45 minutes', 'Schreiben: 30 minutes', 'Sprechen: about 16 minutes, with a partner'])
    expect(order.getByText('Hören')).toHaveAttribute('lang', 'de')
    expect(within(screen.getByRole('region', { name: 'Rules in the room' })).getAllByRole('listitem').length).toBeGreaterThan(2)
    expect(within(screen.getByRole('region', { name: 'What is allowed' })).getAllByRole('listitem').length).toBeGreaterThan(1)
  })

  test('the learner’s own phrases, in German with the English', () => {
    show()
    const phrases = within(screen.getByRole('region', { name: 'Your phrases to read before' }))
    const items = within(phrases.getAllByRole('list')[0]).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('Leider muss ich …')).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText('Unfortunately I have to …')).toBeVisible()
  })

  test('the phrases can be chosen anew', async () => {
    show()
    fireEvent.click(screen.getByText('Choose phrases', { selector: 'summary' }))
    const form = within(screen.getByRole('group', { name: 'Choose phrases' }))
    expect(form.getByRole('checkbox', { name: /Leider muss ich/ })).toBeChecked()
    expect(form.getByRole('checkbox', { name: /Könnten Sie bitte/ })).not.toBeChecked()
    await act(async () => void fireEvent.click(form.getByRole('checkbox', { name: /Leider muss ich/ })))
    await act(async () => void fireEvent.click(form.getByRole('checkbox', { name: /Könnten Sie bitte/ })))
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save phrases' })))
    expect(actions.saveDayPhrases).toHaveBeenCalledWith([2, 3])
    expect(await screen.findByText('Saved.')).toBeVisible()
  })

  test('without phrase cards it says where they come from', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <ExamDayContent examDate={null} phrases={{ all: [], chosen: [] }} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText(/no phrase cards yet/)).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Choose phrases' })).toBeNull()
  })

  test('can be printed', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Print this page' }))
    expect(print).toHaveBeenCalled()
  })

  test('in Bangla, the German exam terms stay German', () => {
    show('bn')
    expect(screen.getByRole('heading', { level: 1, name: 'পরীক্ষার দিন' })).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'দিনের ক্রম' })).getByText('Schreiben')).toHaveAttribute('lang', 'de')
  })
})
