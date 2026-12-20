import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, test, vi } from 'vitest'

import { TaskPlayer } from '@/components/player/task-player'
import { act, render } from '@/test/render'
import { openDialogs } from '@/test/designs'
import enMessages from '../../../../messages/en.json'
import { UnsavedGuard } from './unsaved-guard'

vi.mock('@/features/i18n/navigation', () => ({ Link: (props: React.ComponentProps<'a'>) => <a {...props} /> }))

const page = (...waiting: ('letter' | 'recording' | null)[]) => (
  <NextIntlClientProvider locale="en" messages={enMessages}>
    <TaskPlayer area="sprechen" title="Sprechen">
      {waiting.map((what, index) => (what ? <UnsavedGuard active key={index} what={what} /> : null))}
    </TaskPlayer>
  </NextIntlClientProvider>
)

/** The words of the question that is open. */
const question = () => document.querySelector('dialog[open]')?.textContent ?? ''

function tryToLeave() {
  const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/elsewhere' }))
  link.addEventListener('click', (event) => event.preventDefault())
  act(() => link.click())
  link.remove()
}

afterEach(async () => {
  await act(async () => {})
})

test('the question names what is waiting', () => {
  render(page('recording'))
  tryToLeave()
  expect(question()).toContain('Your recording is only on this page.')
})

test('the question stays, in the next one’s words, when the one that shows it lets go while another waits', async () => {
  const { rerender, unmount } = render(page('recording', 'letter'))
  tryToLeave()
  expect(openDialogs()).toBe(1)
  await act(async () => rerender(page(null, 'letter')))
  expect(openDialogs()).toBe(1)
  expect(question()).toContain('What you wrote is not saved yet.')
  unmount()
})
