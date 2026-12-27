import { describe, expect, test } from 'vitest'

import { render, screen } from '@/test/render'

import { SupportModeProvider } from './support-mode-provider'
import type { SupportMode } from './support-mode'
import { Translation } from './translation'

const inMode = (mode: SupportMode, bangla?: null | string, english: null | string = 'There is bread.') =>
  render(
    <SupportModeProvider initialMode={mode}>
      <Translation bangla={bangla} english={english} />
    </SupportModeProvider>,
  )

const english = () => screen.queryByText('There is bread.')
const bangla = () => screen.queryByText('রুটি আছে')

describe('a translation in the support language', () => {
  test('is English for an English reader, whatever else there is', () => {
    inMode('en', 'রুটি আছে')
    expect(english()).toHaveAttribute('lang', 'en')
    expect(bangla()).not.toBeInTheDocument()
  })

  test('is Bangla for a Bangla reader', () => {
    inMode('bn', 'রুটি আছে')
    expect(bangla()).toHaveAttribute('lang', 'bn')
    expect(english()).not.toBeInTheDocument()
  })

  test('is both for a reader of both', () => {
    inMode('both', 'রুটি আছে')
    expect(english()).toBeInTheDocument()
    expect(bangla()).toBeInTheDocument()
  })

  test.each(['bn', 'both'] as const)('falls back to English where there is no Bangla (%s)', (mode) => {
    inMode(mode, null)
    expect(english()).toBeInTheDocument()
  })

  test('is Bangla alone where there is no English', () => {
    inMode('both', 'রুটি আছে', null)
    expect(bangla()).toBeInTheDocument()
  })

  test('needs no support mode where there is only English', () => {
    render(<Translation english="There is bread." />)
    expect(english()).toBeInTheDocument()
  })
})
