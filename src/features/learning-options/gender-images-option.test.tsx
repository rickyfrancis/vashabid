import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { defaultLearningSetup } from './options'
import { LearningOptionsService } from './service'

vi.mock('./actions', () => ({ saveLearningOptions: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { LearningOptionsForm } from './learning-options-form'

// The settings page's switch for the gender images (#86).

function renderForm(genderImages: boolean | undefined, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <LearningOptionsForm batches={[1]} genderImages={genderImages} setup={defaultLearningSetup} signedIn={genderImages !== undefined} />
    </NextIntlClientProvider>,
  )
}

describe('the gender images switch', () => {
  test('shows what the learner chose, with what it does; a visitor has none', () => {
    const { unmount } = renderForm(true)
    expect(screen.getByRole('checkbox', { name: /Gender images/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Gender images/ })).toHaveAccessibleDescription(/same scene for every noun of a gender/)
    unmount()

    const off = renderForm(false)
    expect(screen.getByRole('checkbox', { name: /Gender images/ })).not.toBeChecked()
    off.unmount()

    renderForm(undefined)
    expect(screen.queryByRole('checkbox', { name: /Gender images/ })).toBeNull()
  })

  test('in Bangla', () => {
    renderForm(true, 'bn')

    expect(screen.getByTestId('gender-images-option')).toHaveAccessibleDescription(bnMessages.MemoryHooks.genderOptionDescription)
  })

  test.each([true, false])("saves %s to the learner's profile with the other options", async (genderImages) => {
    const profiles = { findByUser: vi.fn().mockResolvedValue({ id: 3 }), updateLearningOptions: vi.fn().mockResolvedValue(undefined) }
    const service = new LearningOptionsService(profiles, { apply: vi.fn().mockResolvedValue(undefined) })

    const result = await service.save({ ...defaultLearningSetup, genderImages }, { user: { id: 7 }, userId: 7 })

    expect(result).toEqual({ kind: 'success', setup: defaultLearningSetup })
    expect(profiles.updateLearningOptions.mock.calls[0][1]).toEqual({
      genderImages,
      learningOptions: defaultLearningSetup.options,
      startingBatch: 1,
    })
  })
})
