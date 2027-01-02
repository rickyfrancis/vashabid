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
    show(<StudyListScreen letters={letters} further={[]} strategy={page} studied={['heizung']} />)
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

describe('the topic credit and further pages (#282)', () => {
  const credited = [{ ...letters[0], topicIdea: 'Beispiel-Verlag' }, letters[1]]
  const further = [
    { ...page, order: 1, page: 'blocks', title: 'Building blocks' },
    { ...page, order: 2, page: 'mistakes', title: 'Typical mistakes' },
  ]

  test('the row of a letter shows the credit after topic and register; a letter without one shows nothing', () => {
    show(<StudyListScreen letters={credited} further={[]} strategy={page} studied={[]} />)
    const row = screen.getByRole('link', { name: /Die Heizung ist kalt/ })
    expect(row).toHaveTextContent(/Formal.*Topic idea: Beispiel-Verlag/)
    expect(within(row).getByText('Topic idea: Beispiel-Verlag')).toHaveClass('ds-badge', 'ds-badge-neutral')
    expect(screen.getByRole('link', { name: /Eine Einladung/ })).not.toHaveTextContent('Topic idea')
  })

  test('the page of a letter shows the credit, without a link', () => {
    const view = { letter: { title: 'Die Heizung ist kalt', topicIdea: 'Beispiel-Verlag' } as never, phrases: {} }
    show(<StudyLetterScreen account={7} letters={credited} studied={false} view={view} />)
    expect(screen.getByText('Topic idea: Beispiel-Verlag').closest('a')).toBeNull()
  })

  test('the further pages are listed under the strategy page, in order, each with its own address', () => {
    show(<StudyListScreen letters={letters} further={further} strategy={page} studied={[]} />)
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href')).filter((href) => href?.includes('/how'))
    expect(links).toEqual(['/exams/dtz-b1/practise/learning/writing/how', '/exams/dtz-b1/practise/learning/writing/how/blocks', '/exams/dtz-b1/practise/learning/writing/how/mistakes'])
    expect(screen.getByRole('link', { name: 'Building blocks' })).toBeVisible()
  })

  test('further pages are listed also where there is no main page', () => {
    show(<StudyListScreen letters={[]} further={further} strategy={null} studied={[]} />)
    expect(screen.getByRole('link', { name: 'Typical mistakes' })).toBeVisible()
    expect(screen.queryByRole('link', { name: /How the writing part works/ })).toBeNull()
  })
})
