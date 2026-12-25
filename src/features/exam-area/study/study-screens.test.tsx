import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { StrategyScreen, StudyLetterScreen, StudyListScreen } from './study-screens'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

// Only the frame of the letter's page is looked at here.
vi.mock('./letter-reader', () => ({ LetterReader: () => null }))
vi.mock('./study-audio', () => ({ ReadLetterButton: () => null, StudyAudio: ({ children }: { children: React.ReactNode }) => children }))

const letters = [
  { key: 'heizung', order: 1, register: 'formal' as const, title: 'Die Heizung ist kalt', topic: 'wohnen' as const },
  { key: 'einladung', order: 2, register: 'informal' as const, title: 'Eine Einladung', topic: 'freizeit' as const },
]
const page = { body: 'Text', language: 'en' as const, part: 'schreiben', title: 'How the writing part works' }
const show = (children: React.ReactNode) => render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">{children}</NextIntlClientProvider>)

describe('the pages under Learning → Schreiben (#206)', () => {
  test('Schreiben leads back to Learning and holds the strategy page and the letters with what has been studied', () => {
    show(<StudyListScreen letters={letters} strategy={page} studied={['heizung']} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Learning' })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning')
    expect(screen.getByRole('link', { name: /How the writing part works/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing/how')
    expect(screen.getByRole('heading', { level: 2, name: 'Letters' })).toHaveAttribute('id', 'letters')
    expect(screen.getByText('1 of 2 studied')).toBeVisible()
    expect(screen.getByRole('link', { name: /Die Heizung ist kalt/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing/letters/heizung')
  })

  test('the strategy page leads back to Schreiben', () => {
    show(<StrategyScreen pages={[page]} />)
    const back = screen.getByRole('link', { name: 'Schreiben' })
    expect(back).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing')
    expect(within(back).getByText('Schreiben')).toHaveAttribute('lang', 'de')
  })

  test('a letter leads back to the Letters on the Schreiben page', () => {
    show(<StudyLetterScreen account={7} letters={letters} studied={false} view={{ letter: { title: 'Die Heizung ist kalt' } as never, phrases: {} }} />)
    expect(screen.getByRole('link', { name: 'Letters' })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing#letters')
  })
})
