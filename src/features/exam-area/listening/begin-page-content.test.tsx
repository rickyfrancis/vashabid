import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { ItemTaskView } from '../item-tasks/types'
import { BeginListeningContent } from './begin-page-content'

const { beginListening } = vi.hoisted(() => ({ beginListening: vi.fn() }))
vi.mock('./actions', () => ({ beginListening }))

const task: ItemTaskView = { again: 0, id: 21, open: null, part: 'hoeren-3', timesDone: 0, topic: 'arbeit' }
const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <BeginListeningContent seconds={44.2} task={task} />
    </NextIntlClientProvider>,
  )

beforeEach(() => beginListening.mockReset().mockResolvedValue(undefined))

test('a listening task begins as practice or as in the exam, which says its reading, recording and answering time (#146)', async () => {
  show()
  expect(screen.getByRole('heading', { name: 'Hören Teil 3' })).toBeVisible()
  expect(screen.getByText(/^0:20 to read, the recording once \(0:45\), then 0:20 to answer/)).toBeVisible()
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Practise' })))
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'As in the exam' })))
  expect(beginListening.mock.calls.map((call) => call.slice(0, 3))).toEqual([[21, 'practice', 'en'], [21, 'exam', 'en']])
})

test('in Bangla, with the part in German beside it', () => {
  show('bn')
  expect(screen.getByRole('heading', { name: 'Hören Teil 3' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'পরীক্ষার মতো' })).toBeVisible()
})
