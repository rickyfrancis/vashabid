import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { StrategyScreen, StudyListScreen } from './study-screens'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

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
    expect(screen.getByRole('link', { name: 'Learning' })).toHaveAttribute('href', '/exam/practise/learning')
    expect(screen.getByRole('link', { name: /How the writing part works/ })).toHaveAttribute('href', '/exam/practise/learning/writing/how')
    expect(screen.getByRole('heading', { level: 2, name: 'Letters' })).toBeVisible()
    expect(screen.getByText('1 of 2 studied')).toBeVisible()
    expect(screen.getByRole('link', { name: /Die Heizung ist kalt/ })).toHaveAttribute('href', '/exam/practise/learning/writing/letters/heizung')
  })

  test('the strategy page leads back to Schreiben', () => {
    show(<StrategyScreen pages={[page]} />)
    expect(screen.getByRole('link', { name: 'Schreiben' })).toHaveAttribute('href', '/exam/practise/learning/writing')
  })
})
