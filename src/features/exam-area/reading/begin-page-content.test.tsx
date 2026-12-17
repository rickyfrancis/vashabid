import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import type { ItemTaskView } from '../item-tasks/types'
import { BeginPageContent } from './begin-page-content'

const { beginReading } = vi.hoisted(() => ({ beginReading: vi.fn() }))
vi.mock('./actions', () => ({ beginReading }))

const task: ItemTaskView = { again: 0, id: 21, open: null, part: 'lesen-2', timesDone: 0, topic: 'freizeit' }
const show = (extra: Partial<ItemTaskView> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <BeginPageContent task={{ ...task, ...extra }} />
    </NextIntlClientProvider>,
  )
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))

beforeEach(() => beginReading.mockReset().mockResolvedValue(undefined))

test('a task begins with explanations or as in the exam, and says how long that takes (#139)', async () => {
  show()
  expect(screen.getByRole('heading', { name: 'Lesen Teil 2' })).toBeVisible()
  expect(screen.getByText(/^10 minutes, no help/)).toBeVisible()
  expect(screen.queryByText(/first try/)).toBeNull()
  await press('Practise')
  await press('As in the exam')
  expect(beginReading.mock.calls.map((call) => call.slice(0, 3))).toEqual([[21, 'practice', 'en'], [21, 'exam', 'en']])
})

test('what was wrong can be done alone once it is due, and a repetition is called one', async () => {
  show({ again: 2, timesDone: 1 })
  expect(screen.getByText(/^You have done this task once/)).toBeVisible()
  await press('Only what was wrong (2 questions)')
  expect(beginReading.mock.calls[0].slice(0, 3)).toEqual([21, 'again', 'en'])
})

test('when it could not begin, the page says so and the same button tries again', async () => {
  beginReading.mockResolvedValueOnce({ kind: 'failed' })
  show()
  expect(screen.queryByRole('alert')).toBeNull()
  await press('As in the exam')
  expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Please try again.')
  await press('As in the exam')
  expect(beginReading).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).toBeNull()
})
